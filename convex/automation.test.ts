import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { sign, verify } from "./lib/signing";
import { EXPIRY_BATCH } from "./requests";
import { setupWorld, TODAY, useFixedClock } from "./test.setup";

const CALLBACK_SECRET = "callback-secret";
const WEBHOOK_SECRET = "webhook-secret";

beforeEach(() => {
  useFixedClock();
  vi.stubEnv("CALLBACK_SIGNING_SECRET", CALLBACK_SECRET);
  vi.stubEnv("WEBHOOK_SIGNING_SECRET", WEBHOOK_SECRET);
  vi.stubEnv("N8N_WEBHOOK_URL", "http://n8n.test/webhook");
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const passDays = (days: number) =>
  vi.setSystemTime(Date.now() + days * 86_400_000);
const passMinutes = (minutes: number) =>
  vi.setSystemTime(Date.now() + minutes * 60_000);
const timestamp = () => Math.floor(Date.now() / 1000).toString();

async function world() {
  const base = await setupWorld();
  const events = () =>
    base.t.run((ctx) => ctx.db.query("automationEvents").collect());
  const eventFor = async (key: string) =>
    (await events()).find((event) => event.key === key)!;
  /** Who each notification goes to, by key suffix. */
  const sentTo = async () => {
    const names = new Map(
      await base.t.run(async (ctx) =>
        (await ctx.db.query("users").collect()).map(
          (user) => [user._id, user.name] as const,
        ),
      ),
    );
    return (await events()).map(
      (event) =>
        `${event.key.split(":").slice(2).join(":") || event.key.split(":")[0]} ${names.get(event.recipientId)}`,
    );
  };
  const approve = (requestId: Id<"borrowRequests">) =>
    base.owner.mutation(api.requests.approve, { requestId });
  return { ...base, events, eventFor, sentTo, approve };
}

describe("signing", () => {
  const check = async (change: Partial<Parameters<typeof verify>[0]>) =>
    verify({
      secret: "s",
      message: "1.body",
      signature: await sign("s", "1.body"),
      timestamp: timestamp(),
      now: Date.now(),
      ...change,
    });

  test("accepts a fresh, correct signature", async () => {
    expect(await check({})).toBe(true);
  });

  test("rejects anything else", async () => {
    expect(await check({ message: "1.tampered" })).toBe(false);
    expect(await check({ secret: "other" })).toBe(false);
    expect(await check({ signature: "sha256=zz" })).toBe(false);
    expect(await check({ signature: null })).toBe(false);
    expect(await check({ timestamp: null })).toBe(false);
    expect(await check({ now: Date.now() + 301_000 })).toBe(false);
    expect(await check({ now: Date.now() - 301_000 })).toBe(false);
  });
});

describe("who is notified", () => {
  test("follows each change of a request", async () => {
    const { owner, borrower, request, approve, sentTo } = await world();
    const first = await request(TODAY, "2027-03-11");
    await approve(first);
    await owner.mutation(api.requests.markReturned, { requestId: first });
    const second = await request("2027-03-20", "2027-03-21");
    await borrower.mutation(api.requests.cancel, { requestId: second });
    const third = await request("2027-03-25", "2027-03-26");
    await approve(third);
    await owner.mutation(api.requests.cancel, { requestId: third });

    expect(await sentTo()).toEqual([
      "pending Olive",
      "approved Ben",
      "returned Ben",
      "pending Olive",
      "cancelled Olive",
      "pending Olive",
      "approved Ben",
      "cancelled Ben",
    ]);
  });

  test("includes borrowers declined automatically", async () => {
    const { other, request, approve, sentTo } = await world();
    const chosen = await request(TODAY, "2027-03-12");
    await request(TODAY, "2027-03-12", other);
    await approve(chosen);
    expect(await sentTo()).toContain("declined Cara");
  });

  test("tells both people once about a held-up loan, then when it lapses", async () => {
    const { t, other, request, approve, sentTo } = await world();
    const first = await request(TODAY, "2027-03-11");
    const next = await request("2027-03-20", "2027-03-22", other);
    await approve(first);
    await approve(next);
    const sweep = () => t.mutation(internal.requests.sweepBlocked, {});

    passDays(10);
    await sweep();
    await sweep();
    const blocked = (await sentTo()).filter((s) =>
      /^(owner|borrower) /.test(s),
    );
    expect(blocked).toEqual(["owner Olive", "borrower Cara"]);

    passDays(3);
    await sweep();
    expect(await sentTo()).toEqual(
      expect.arrayContaining([
        "unfulfilled:owner Olive",
        "unfulfilled:borrower Cara",
      ]),
    );
  });
});

describe("held-up, unanswered and removed requests", () => {
  const keysAndNames = async (sentTo: () => Promise<string[]>, word: string) =>
    (await sentTo()).filter((line) => line.includes(word));

  async function heldUp() {
    const base = await world();
    const out = await base.request(TODAY, "2027-03-11");
    const next = await base.request("2027-03-13", "2027-03-22", base.other);
    await base.approve(out);
    await base.approve(next);
    passDays(5);
    return { ...base, out, next };
  }

  test("tells the waiting borrower once when the tool is back", async () => {
    const { owner, out, sentTo } = await heldUp();
    await owner.mutation(api.requests.markReturned, { requestId: out });
    expect(await keysAndNames(sentTo, "ready")).toEqual(["ready Cara"]);
  });

  test("drops the tool-is-back email once the loan period is over", async () => {
    const { t, owner, out, next, eventFor } = await heldUp();
    await owner.mutation(api.requests.markReturned, { requestId: out });
    passDays(30);
    const fetcher = vi.fn(async () => Response.json({}));
    vi.stubGlobal("fetch", fetcher);
    const key = `ready:${next}`;
    await t.action(internal.delivery.deliver, {
      eventId: (await eventFor(key))._id,
    });

    expect(fetcher).not.toHaveBeenCalled();
    expect((await eventFor(key)).delivery).toBe("skipped");
  });

  test("expires a large backlog in batches", async () => {
    const { t, request, statusOf } = await world();
    const first = await request(TODAY, "2027-03-11");
    await t.run(async (ctx) => {
      const { toolId, ownerId, borrowerId, startDate, endDate } =
        (await ctx.db.get(first))!;
      const copy = { toolId, ownerId, borrowerId, startDate, endDate };
      for (let i = 0; i < EXPIRY_BATCH + 4; i++) {
        await ctx.db.insert("borrowRequests", { ...copy, status: "pending" });
      }
    });
    passDays(2);
    const left = () =>
      t.run(async (ctx) => {
        const all = await ctx.db.query("borrowRequests").collect();
        return all.filter((r) => r.status === "pending").length;
      });

    await t.mutation(internal.requests.expirePending, {});
    expect(await left()).toBe(5);
    await t.mutation(internal.requests.expirePending, {});
    expect(await left()).toBe(0);
    expect(await statusOf(first)).toBe("expired");
  });

  test("expires only requests whose dates have passed", async () => {
    const { t, request, statusOf, sentTo, admin } = await world();
    const stale = await request(TODAY, "2027-03-11");
    const open = await request("2027-03-20", "2027-03-21");
    passDays(2);
    await t.mutation(internal.requests.expirePending, {});
    await t.mutation(internal.requests.expirePending, {});

    expect(await statusOf(stale)).toBe("expired");
    expect(await statusOf(open)).toBe("pending");
    expect(await keysAndNames(sentTo, "expired")).toEqual(["expired Ben"]);
    expect(await admin.query(api.automation.failures, {})).toMatchObject({
      events: [],
    });
  });

  test("an admin removal cancels loans not handed over", async () => {
    const { admin, toolId, out, next, statusOf, sentTo } = await heldUp();
    await admin.mutation(api.tools.remove, { toolId });

    expect(await statusOf(out)).toBe("approved");
    expect(await statusOf(next)).toBe("cancelled");
    expect(await keysAndNames(sentTo, "removed")).toEqual([
      "removed:owner Olive",
      "removed:borrower Cara",
    ]);
  });

  test("an admin removal cancels upcoming loans", async () => {
    const { admin, toolId, request, approve, statusOf } = await world();
    const upcoming = await request("2027-03-20", "2027-03-21");
    await approve(upcoming);
    await admin.mutation(api.tools.remove, { toolId });
    expect(await statusOf(upcoming)).toBe("cancelled");
  });
});

describe("claiming and results", () => {
  async function pending() {
    const base = await world();
    const requestId = await base.request(TODAY, "2027-03-12");
    const key = `request:${requestId}:pending`;
    const claim = () => base.t.mutation(internal.automation.claim, { key });
    const report = (ok: boolean) =>
      base.t.mutation(internal.automation.reportResult, { key, ok });
    return { ...base, key, claim, report };
  }

  test("lets only one run claim an event until the claim expires", async () => {
    const { claim } = await pending();
    expect(await claim()).toEqual({ claimed: true });
    expect(await claim()).toEqual({ claimed: false, reason: "in_progress" });
    passMinutes(11);
    expect(await claim()).toEqual({ claimed: true });
  });

  test("never overwrites a success", async () => {
    const { claim, report, eventFor, key } = await pending();
    await claim();
    await report(true);
    const sentAt = (await eventFor(key)).sentAt;
    passMinutes(1);
    await report(true);
    await report(false);

    expect(await eventFor(key)).toMatchObject({ delivery: "sent", sentAt });
    expect(await claim()).toEqual({ claimed: false, reason: "sent" });
  });

  test("releases a failed notification so it can be retried", async () => {
    const { claim, report, eventFor, key } = await pending();
    await claim();
    await report(false);
    expect((await eventFor(key)).delivery).toBe("queued");
    expect(await claim()).toEqual({ claimed: true });
  });

  test("gives up after the last retry, and an admin can requeue", async () => {
    const { t, admin, owner, eventFor, key } = await pending();
    const eventId = (await eventFor(key))._id;
    const fail = () =>
      t.mutation(internal.automation.deliveryFailed, {
        eventId,
        error: "down",
      });

    for (let attempt = 1; attempt <= 4; attempt++) await fail();
    expect((await eventFor(key)).delivery).toBe("queued");
    await fail();
    expect(await eventFor(key)).toMatchObject({
      delivery: "failed",
      attempts: 5,
      lastError: "down",
    });

    const { events } = await admin.query(api.automation.failures, {});
    expect(events).toHaveLength(1);
    expect(JSON.stringify(events)).not.toContain("@");
    await expect(
      owner.mutation(api.automation.retry, { eventId }),
    ).rejects.toThrow("forbidden");
    await admin.mutation(api.automation.retry, { eventId });
    expect(await eventFor(key)).toMatchObject({
      delivery: "queued",
      attempts: 0,
    });
  });

  test("records each failed execution once", async () => {
    const { t, admin } = await world();
    const error = { executionId: "7", workflow: "w", node: "n", message: "m" };
    const record = () => t.mutation(internal.automation.recordError, error);
    expect(await record()).toEqual({ recorded: true });
    expect(await record()).toEqual({ recorded: false });
    const { errors } = await admin.query(api.automation.failures, {});
    expect(errors).toHaveLength(1);
  });
});

describe("delivery", () => {
  async function queued(response: () => Promise<Response>) {
    const base = await world();
    const requestId = await base.request(TODAY, "2027-03-12");
    const key = `request:${requestId}:pending`;
    const fetcher = vi.fn(response);
    vi.stubGlobal("fetch", fetcher);
    await base.t.action(internal.delivery.deliver, {
      eventId: (await base.eventFor(key))._id,
    });
    return { ...base, key, fetcher };
  }

  test("posts a signed payload holding only what is needed", async () => {
    const { fetcher, eventFor, key } = await queued(async () =>
      Response.json({}),
    );
    const [url, init] = fetcher.mock.calls[0] as unknown as [
      string,
      { body: string; headers: Record<string, string> },
    ];

    expect(url).toBe("http://n8n.test/webhook");
    expect(JSON.parse(init.body)).toEqual({
      key,
      status: "pending",
      toolName: "Drill",
      startDate: TODAY,
      endDate: "2027-03-12",
      recipientName: "Olive",
      recipientEmail: "olive@example.com",
      recipientRole: "owner",
      otherPartyName: "Ben",
    });
    const sentAt = init.headers["x-lendloop-timestamp"];
    expect(init.headers["x-lendloop-signature"]).toBe(
      await sign(WEBHOOK_SECRET, `${sentAt}.${init.body}`),
    );
    expect((await eventFor(key)).delivery).toBe("sent");
  });

  test.each([
    ["an error status", async () => new Response("", { status: 502 })],
    ["no connection", async () => Promise.reject(new Error("refused"))],
  ])("counts an attempt on %s", async (_, response) => {
    const { eventFor, key } = await queued(response);
    expect(await eventFor(key)).toMatchObject({
      delivery: "queued",
      attempts: 1,
    });
  });
});

describe("outdated notifications", () => {
  async function send(base: Awaited<ReturnType<typeof world>>, key: string) {
    const fetcher = vi.fn(async () => Response.json({}));
    vi.stubGlobal("fetch", fetcher);
    await base.t.action(internal.delivery.deliver, {
      eventId: (await base.eventFor(key))._id,
    });
    return fetcher.mock.calls.length;
  }

  test("are closed instead of sent once the request has moved on", async () => {
    const base = await world();
    const requestId = await base.request(TODAY, "2027-03-12");
    await base.borrower.mutation(api.requests.cancel, { requestId });
    const key = `request:${requestId}:pending`;

    expect(await send(base, key)).toBe(0);
    expect((await base.eventFor(key)).delivery).toBe("skipped");
    expect(await base.t.mutation(internal.automation.claim, { key })).toEqual({
      claimed: false,
      reason: "skipped",
    });
  });

  test("include a held-up notice after the tool came back", async () => {
    const base = await world();
    const first = await base.request(TODAY, "2027-03-11");
    const next = await base.request("2027-03-20", "2027-03-22", base.other);
    await base.approve(first);
    await base.approve(next);
    passDays(10);
    await base.t.mutation(internal.requests.sweepBlocked, {});
    const key = `blocked:${next}:borrower`;
    expect(await send(base, key)).toBe(1);

    await base.owner.mutation(api.requests.markReturned, { requestId: first });
    const ownerKey = `blocked:${next}:owner`;
    expect(await send(base, ownerKey)).toBe(0);
    expect((await base.eventFor(ownerKey)).delivery).toBe("skipped");
  });

  test("do not replace the reason n8n gave for a failure", async () => {
    const base = await world();
    const requestId = await base.request(TODAY, "2027-03-12");
    const key = `request:${requestId}:pending`;
    const eventId = (await base.eventFor(key))._id;
    await base.t.mutation(internal.automation.claim, { key, runId: "1" });
    await base.t.mutation(internal.automation.reportResult, {
      key,
      ok: false,
      error: "Mailbox unavailable",
    });
    await base.t.mutation(internal.automation.deliveryFailed, {
      eventId,
      error: "Webhook answered 502",
    });
    expect((await base.eventFor(key)).lastError).toBe("Mailbox unavailable");
  });
});

describe("overdue reminders", () => {
  async function lateLoan() {
    const base = await world();
    const requestId = await base.request(TODAY, "2027-03-11");
    await base.approve(requestId);
    passDays(3);
    const today = "2027-03-13";
    const key = `reminder:${requestId}:${today}`;
    const list = () => base.t.query(internal.automation.overdue, { today });
    const claim = (claimKey = key) =>
      base.t.mutation(internal.automation.claim, { key: claimKey });
    return { ...base, requestId, key, list, claim };
  }

  test("lists a loan until it has been reminded that day", async () => {
    const { t, key, list, claim } = await lateLoan();
    expect(await list()).toEqual([
      {
        key,
        toolName: "Drill",
        endDate: "2027-03-11",
        daysOverdue: 2,
        recipientName: "Ben",
        recipientEmail: "ben@example.com",
      },
    ]);
    expect(await claim()).toEqual({ claimed: true });
    expect(await list()).toEqual([]);
    await t.mutation(internal.automation.reportResult, { key, ok: true });
    expect(await claim()).toEqual({ claimed: false, reason: "sent" });
    expect(await list()).toEqual([]);
  });

  test("offers a failed reminder to the next run", async () => {
    const { t, key, list, claim } = await lateLoan();
    await claim();
    await t.mutation(internal.automation.reportResult, { key, ok: false });
    expect(await list()).toHaveLength(1);
    expect(await claim()).toEqual({ claimed: true });
  });

  test("lets the same run claim again, but no other", async () => {
    const { t, key } = await lateLoan();
    const claim = (runId: string) =>
      t.mutation(internal.automation.claim, { key, runId });
    expect(await claim("1")).toEqual({ claimed: true });
    expect(await claim("1")).toEqual({ claimed: true });
    expect(await claim("2")).toEqual({ claimed: false, reason: "in_progress" });
  });

  async function fail(base: Awaited<ReturnType<typeof lateLoan>>, key: string) {
    await base.claim(key);
    await base.t.mutation(internal.automation.reportResult, { key, ok: false });
  }

  test("keeps only the latest failure, and none once returned", async () => {
    const base = await lateLoan();
    const next = `reminder:${base.requestId}:2027-03-14`;
    await fail(base, base.key);
    passDays(1);
    await fail(base, next);
    expect((await base.eventFor(base.key)).delivery).toBe("skipped");
    expect((await base.eventFor(next)).delivery).toBe("failed");

    await base.owner.mutation(api.requests.markReturned, {
      requestId: base.requestId,
    });
    const { events } = await base.admin.query(api.automation.failures, {});
    expect(events).toEqual([]);
  });

  test("does not list a failure reported after the return", async () => {
    const base = await lateLoan();
    await base.claim();
    await base.owner.mutation(api.requests.markReturned, {
      requestId: base.requestId,
    });
    await base.t.mutation(internal.automation.reportResult, {
      key: base.key,
      ok: false,
    });
    expect((await base.eventFor(base.key)).delivery).toBe("skipped");
  });

  test("drops returned loans and refuses keys that are not due", async () => {
    const { owner, requestId, list, claim } = await lateLoan();
    const refused = { claimed: false, reason: "not_found" };
    expect(await claim(`reminder:${requestId}:2027-03-12`)).toEqual(refused);
    expect(await claim("reminder:nonsense:2027-03-13")).toEqual(refused);

    await owner.mutation(api.requests.markReturned, { requestId });
    expect(await list()).toEqual([]);
    expect(await claim()).toEqual(refused);
  });
});

describe("HTTP endpoints", () => {
  async function call(
    path: string,
    {
      body = "",
      method = body ? "POST" : "GET",
      signedPath = path,
      signedBody = body,
      secret = CALLBACK_SECRET,
      at = timestamp(),
    }: {
      body?: string;
      method?: string;
      signedPath?: string;
      signedBody?: string;
      secret?: string;
      at?: string;
    } = {},
  ) {
    const { t } = await world();
    return await t.fetch(path, {
      method,
      body: body || undefined,
      headers: {
        "x-lendloop-timestamp": at,
        "x-lendloop-signature": await sign(
          secret,
          `${at}.${method}.${signedPath}.${signedBody}`,
        ),
      },
    });
  }

  test("answer a correctly signed request", async () => {
    const overdue = await call("/automation/overdue");
    expect(overdue.status).toBe(200);
    expect(await overdue.json()).toEqual({ items: [] });

    const claim = await call("/automation/events/claim", {
      body: '{"key":"request:none:pending"}',
    });
    expect(await claim.json()).toEqual({
      claimed: false,
      reason: "not_found",
    });
  });

  test.each([
    ["a wrong secret", { secret: "guess" }],
    ["a signature for another path", { signedPath: "/automation/errors" }],
    ["a tampered body", { signedBody: '{"key":"other"}' }],
    ["a stale timestamp", { at: "1000" }],
  ])("refuse %s", async (_, change) => {
    const response = await call("/automation/events/claim", {
      body: '{"key":"k"}',
      ...change,
    });
    expect(response.status).toBe(401);
  });

  test("refuse a signed but malformed body", async () => {
    const bodies: string[] = ["not json", '{"key":1}', "null"];
    for (const body of bodies) {
      const response = await call("/automation/events/claim", { body });
      expect(response.status).toBe(400);
    }
  });
});

describe("activity", () => {
  test("appears on the request for both sides", async () => {
    const { borrower, request } = await world();
    await request(TODAY, "2027-03-12");
    const [mine] = await borrower.query(api.requests.listMine, {
      today: TODAY,
    });
    expect(mine.activity).toMatchObject([
      { notice: "pending", delivery: "queued", recipientName: "Olive" },
    ]);
  });
});
