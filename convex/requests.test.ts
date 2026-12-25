import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api, internal } from "./_generated/api";
import schema from "./schema";
import { setupWorld, TODAY, useFixedClock } from "./test.setup";

beforeEach(useFixedClock);
afterEach(() => void vi.useRealTimers());

const passDays = (days: number) =>
  vi.setSystemTime(Date.now() + days * 86_400_000);

describe("permissions", () => {
  test("rejects anonymous callers", async () => {
    const { toolId, request } = await setupWorld();
    const requestId = await request(TODAY, "2027-03-12");
    const anonymous = convexTest(schema, import.meta.glob("./**/*.{js,ts}"));
    for (const call of [
      anonymous.mutation(api.requests.create, {
        toolId,
        startDate: TODAY,
        endDate: TODAY,
      }),
      anonymous.mutation(api.requests.approve, { requestId }),
      anonymous.mutation(api.requests.decline, { requestId }),
      anonymous.mutation(api.requests.cancel, { requestId }),
      anonymous.mutation(api.requests.markReturned, { requestId }),
      anonymous.query(api.requests.listMine, { today: TODAY }),
      anonymous.query(api.requests.listIncoming, { today: TODAY }),
    ]) {
      await expect(call).rejects.toThrow("unauthenticated");
    }
  });

  test.each(["approve", "decline", "markReturned"] as const)(
    "%s is for the owner only",
    async (action) => {
      const { borrower, other, admin, request } = await setupWorld();
      const requestId = await request(TODAY, "2027-03-12");
      for (const caller of [borrower, other, admin]) {
        await expect(
          caller.mutation(api.requests[action], { requestId }),
        ).rejects.toThrow("forbidden");
      }
    },
  );

  test("cancel is refused to strangers, admins and, while pending, the owner", async () => {
    const { owner, other, admin, request } = await setupWorld();
    const requestId = await request(TODAY, "2027-03-12");
    for (const caller of [owner, other, admin]) {
      await expect(
        caller.mutation(api.requests.cancel, { requestId }),
      ).rejects.toThrow("forbidden");
    }
  });

  test("lists only the caller's own side of each request", async () => {
    const { owner, borrower, other, request } = await setupWorld();
    await request(TODAY, "2027-03-12");
    const today = { today: TODAY };

    expect(await borrower.query(api.requests.listMine, today)).toHaveLength(1);
    expect(await owner.query(api.requests.listIncoming, today)).toHaveLength(1);
    expect(await other.query(api.requests.listMine, today)).toEqual([]);
    expect(await other.query(api.requests.listIncoming, today)).toEqual([]);
    expect(await borrower.query(api.requests.listIncoming, today)).toEqual([]);
  });
});

describe("creating requests", () => {
  test("refuses your own tool", async () => {
    const { owner, request } = await setupWorld();
    await expect(request(TODAY, TODAY, owner)).rejects.toThrow("own_tool");
  });

  test("validates the dates", async () => {
    const { request } = await setupWorld();
    await expect(request("2027-03-09", TODAY)).rejects.toThrow("invalid_dates");
  });

  test("refuses a second overlapping pending request from one person", async () => {
    const { other, request } = await setupWorld();
    await request("2027-03-12", "2027-03-15");
    await expect(request("2027-03-15", "2027-03-16")).rejects.toThrow(
      "duplicate_request",
    );
    await request("2027-03-16", "2027-03-17");
    await request("2027-03-12", "2027-03-15", other);
  });

  test("refuses dates that are already lent", async () => {
    const { owner, other, request } = await setupWorld();
    const loan = await request("2027-03-12", "2027-03-15");
    await owner.mutation(api.requests.approve, { requestId: loan });

    await expect(request("2027-03-15", "2027-03-18", other)).rejects.toThrow(
      "unavailable",
    );
    await request("2027-03-16", "2027-03-18", other);
  });
});

describe("limits", () => {
  test("caps one person's pending requests for a tool", async () => {
    const { other, request } = await setupWorld();
    for (const day of ["12", "13", "14"]) {
      await request(`2027-03-${day}`, `2027-03-${day}`);
    }
    await expect(request("2027-03-15", "2027-03-15")).rejects.toThrow(
      "too_many_requests",
    );
    await request("2027-03-15", "2027-03-15", other);
  });

  test("keeps old open loans listed behind a long history", async () => {
    const { t, owner, borrower, request } = await setupWorld();
    const open = await request(TODAY, "2027-03-12");
    await owner.mutation(api.requests.approve, { requestId: open });
    await t.run(async (ctx) => {
      const loan = (await ctx.db.get(open))!;
      for (let i = 0; i < 200; i++) {
        await ctx.db.insert("borrowRequests", {
          toolId: loan.toolId,
          ownerId: loan.ownerId,
          borrowerId: borrower.id,
          startDate: "2027-04-01",
          endDate: "2027-04-01",
          status: "cancelled",
        });
      }
    });

    const incoming = await owner.query(api.requests.listIncoming, {
      today: TODAY,
    });
    expect(incoming.map((r) => r.id)).toContain(open);
  });
});

describe("a loan held up by an earlier one", () => {
  /** Ben has the drill 10-11 March; Cara is approved for 20-25 March. */
  async function setupQueue() {
    const world = await setupWorld();
    const first = await world.request(TODAY, "2027-03-11");
    const next = await world.request("2027-03-20", "2027-03-25", world.other);
    await world.owner.mutation(api.requests.approve, { requestId: first });
    await world.owner.mutation(api.requests.approve, { requestId: next });
    const seenBy = async (today: string) => {
      const [mine] = await world.other.query(api.requests.listMine, { today });
      return mine;
    };
    const giveBack = () =>
      world.owner.mutation(api.requests.markReturned, { requestId: first });
    const expire = () => world.t.mutation(internal.requests.expireBlocked, {});
    return { ...world, first, next, seenBy, giveBack, expire };
  }

  test("is blocked, not overdue, and cannot be marked returned", async () => {
    const { owner, next, seenBy } = await setupQueue();
    passDays(17);

    expect(await seenBy("2027-03-27")).toMatchObject({
      blocked: true,
      overdue: false,
      canCancel: true,
      canMarkReturned: false,
    });
    await expect(
      owner.mutation(api.requests.markReturned, { requestId: next }),
    ).rejects.toThrow("invalid_status");
  });

  test.each(["owner", "other"] as const)(
    "can be cancelled by the %s",
    async (side) => {
      const world = await setupQueue();
      passDays(11);
      await world[side].mutation(api.requests.cancel, {
        requestId: world.next,
      });
      expect(await world.statusOf(world.next)).toBe("cancelled");
    },
  );

  test("becomes unfulfilled once its whole period has passed", async () => {
    const { next, statusOf, expire } = await setupQueue();
    passDays(15);
    await expire();
    expect(await statusOf(next)).toBe("approved");

    passDays(1);
    await expire();
    expect(await statusOf(next)).toBe("unfulfilled");
  });

  test("becomes unfulfilled on a late return, even before the daily run", async () => {
    const { next, statusOf, giveBack } = await setupQueue();
    passDays(20);
    await giveBack();
    expect(await statusOf(next)).toBe("unfulfilled");
  });

  test("goes ahead after a return within its period and stays cancellable", async () => {
    const { other, next, seenBy, giveBack, statusOf } = await setupQueue();
    passDays(12);
    await giveBack();

    expect(await seenBy("2027-03-22")).toMatchObject({
      blocked: false,
      overdue: false,
      canCancel: true,
    });
    await other.mutation(api.requests.cancel, { requestId: next });
    expect(await statusOf(next)).toBe("cancelled");
  });

  test("once overdue after a late start, only the owner can close it", async () => {
    const { owner, other, next, seenBy, giveBack, expire } =
      await setupQueue();
    passDays(12);
    await giveBack();
    passDays(5);
    await expire();

    expect(await seenBy("2027-03-27")).toMatchObject({
      status: "approved",
      overdue: true,
      canCancel: false,
    });
    await expect(
      other.mutation(api.requests.cancel, { requestId: next }),
    ).rejects.toThrow("invalid_status");
    await owner.mutation(api.requests.cancel, { requestId: next });
  });

  test("offers no approval for a request that would clash", async () => {
    const { owner, request } = await setupWorld();
    const first = await request(TODAY, "2027-03-11");
    await request("2027-03-20", "2027-03-22");
    await owner.mutation(api.requests.approve, { requestId: first });
    passDays(3);

    const incoming = await owner.query(api.requests.listIncoming, {
      today: "2027-03-13",
    });
    const pending = incoming.find((r) => r.status === "pending");
    expect(pending).toMatchObject({ canApprove: false, canDecline: true });
  });
});

describe("approving", () => {
  test("declines only the overlapping pending requests", async () => {
    const { owner, other, request, statusOf } = await setupWorld();
    const chosen = await request("2027-03-12", "2027-03-15");
    const clash = await request("2027-03-15", "2027-03-16", other);
    const clear = await request("2027-03-17", "2027-03-18", other);

    await owner.mutation(api.requests.approve, { requestId: chosen });

    expect(await statusOf(chosen)).toBe("approved");
    expect(await statusOf(clash)).toBe("declined");
    expect(await statusOf(clear)).toBe("pending");
  });

  test("refuses a request whose dates have passed", async () => {
    const { owner, request } = await setupWorld();
    const requestId = await request(TODAY, "2027-03-11");
    passDays(2);
    await expect(
      owner.mutation(api.requests.approve, { requestId }),
    ).rejects.toThrow("dates_passed");
  });

  test("is blocked by an overdue loan until it is returned", async () => {
    const { owner, other, request } = await setupWorld();
    const first = await request(TODAY, "2027-03-11");
    const next = await request("2027-03-20", "2027-03-22", other);
    await owner.mutation(api.requests.approve, { requestId: first });
    passDays(3);

    await expect(
      owner.mutation(api.requests.approve, { requestId: next }),
    ).rejects.toThrow("unavailable");
    await owner.mutation(api.requests.markReturned, { requestId: first });
    await owner.mutation(api.requests.approve, { requestId: next });
  });
});

describe("status changes", () => {
  test("finished requests cannot change again", async () => {
    const { owner, borrower, request } = await setupWorld();
    const requestId = await request(TODAY, "2027-03-12");
    await owner.mutation(api.requests.decline, { requestId });

    for (const call of [
      owner.mutation(api.requests.approve, { requestId }),
      owner.mutation(api.requests.decline, { requestId }),
      owner.mutation(api.requests.markReturned, { requestId }),
      borrower.mutation(api.requests.cancel, { requestId }),
    ]) {
      await expect(call).rejects.toThrow("invalid_status");
    }
  });

  test("a borrower can withdraw a pending request", async () => {
    const { borrower, request, statusOf } = await setupWorld();
    const requestId = await request(TODAY, "2027-03-12");
    await borrower.mutation(api.requests.cancel, { requestId });
    expect(await statusOf(requestId)).toBe("cancelled");
  });

  test.each(["owner", "borrower"] as const)(
    "the %s can call off a loan before it starts, freeing the dates",
    async (side) => {
      const world = await setupWorld();
      const requestId = await world.request("2027-03-12", "2027-03-15");
      await world.owner.mutation(api.requests.approve, { requestId });

      await expect(
        world.owner.mutation(api.requests.markReturned, { requestId }),
      ).rejects.toThrow("invalid_status");
      await world[side].mutation(api.requests.cancel, { requestId });

      expect(await world.statusOf(requestId)).toBe("cancelled");
      await world.request("2027-03-12", "2027-03-15", world.other);
    },
  );

  test("a started loan can be returned but not cancelled", async () => {
    const { owner, borrower, request, statusOf } = await setupWorld();
    const requestId = await request(TODAY, "2027-03-12");
    await owner.mutation(api.requests.approve, { requestId });

    for (const caller of [owner, borrower]) {
      await expect(
        caller.mutation(api.requests.cancel, { requestId }),
      ).rejects.toThrow("invalid_status");
    }
    await owner.mutation(api.requests.markReturned, { requestId });
    expect(await statusOf(requestId)).toBe("returned");
  });

  test("reports the actions open to each side and overdue loans", async () => {
    const { owner, borrower, request } = await setupWorld();
    const requestId = await request(TODAY, "2027-03-11");
    await owner.mutation(api.requests.approve, { requestId });
    const later = { today: "2027-03-12" };

    const [incoming] = await owner.query(api.requests.listIncoming, later);
    const [mine] = await borrower.query(api.requests.listMine, later);
    expect(incoming).toMatchObject({ overdue: true, canMarkReturned: true });
    expect(mine).toMatchObject({
      overdue: true,
      canMarkReturned: false,
      canCancel: false,
    });
  });
});
