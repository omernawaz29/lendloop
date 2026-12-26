import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api } from "./_generated/api";
import schema from "./schema";
import { FIRST_PAGE, setupWorld, TODAY, useFixedClock } from "./test.setup";

beforeEach(useFixedClock);
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

const details = {
  name: "Tent",
  category: "camping" as const,
  condition: "fair" as const,
  description: "Sleeps two.",
};

describe("listing tools", () => {
  test("shows the public only the name and category", async () => {
    const { t } = await setupWorld();
    const listed = (
      await t.query(api.tools.listPublic, { ...FIRST_PAGE, today: TODAY })
    ).page;
    expect(listed).toEqual([{ name: "Drill", category: "power_tools" }]);
  });

  test("hides tools on loan from the public, but not reserved ones", async () => {
    const { t, owner, request } = await setupWorld();
    const later = await request("2027-03-20", "2027-03-22");
    await owner.mutation(api.requests.approve, { requestId: later });
    expect(
      (await t.query(api.tools.listPublic, { ...FIRST_PAGE, today: TODAY }))
        .page,
    ).toHaveLength(1);

    vi.setSystemTime(new Date("2027-03-20T12:00:00Z"));
    const day = "2027-03-20";
    expect(
      (await t.query(api.tools.listPublic, { ...FIRST_PAGE, today: day })).page,
    ).toEqual([]);
  });

  test("refuses a public date far from the server's", async () => {
    const { t } = await setupWorld();
    for (const today of ["0000-01-01", "2027-03-12", "soon"]) {
      await expect(
        t.query(api.tools.listPublic, { ...FIRST_PAGE, today }),
      ).rejects.toThrow("invalid_dates");
    }
    await t.query(api.tools.listPublic, { ...FIRST_PAGE, today: "2027-03-11" });
  });

  test("shows signed-in users status, owner name and category filter", async () => {
    const { other, owner } = await setupWorld();
    await owner.mutation(api.tools.create, details);

    const camping = (
      await other.query(api.tools.list, {
        ...FIRST_PAGE,
        today: TODAY,
        category: "camping",
      })
    ).page;
    expect(camping).toHaveLength(1);
    expect(camping[0]).toMatchObject({
      name: "Tent",
      ownerName: "Olive",
      ownerTrusted: false,
      isMine: false,
      availability: "available",
    });
    expect(camping[0]).not.toHaveProperty("ownerId");
    expect(
      (await other.query(api.tools.list, { ...FIRST_PAGE, today: TODAY })).page,
    ).toHaveLength(2);
  });

  test("requires sign-in for everything but the public list", async () => {
    const { toolId } = await setupWorld();
    const anonymous = convexTest(schema, import.meta.glob("./**/*.{js,ts}"));
    for (const call of [
      anonymous.query(api.tools.list, { ...FIRST_PAGE, today: TODAY }),
      anonymous.query(api.tools.listMine, { ...FIRST_PAGE, today: TODAY }),
      anonymous.mutation(api.tools.create, details),
      anonymous.mutation(api.tools.update, { toolId, ...details }),
      anonymous.mutation(api.tools.remove, { toolId }),
    ]) {
      await expect(call).rejects.toThrow("unauthenticated");
    }
  });
});

describe("names", () => {
  test("refuses an enormous name before cleaning it", async () => {
    const { owner } = await setupWorld();
    await expect(
      owner.mutation(api.tools.create, {
        ...details,
        name: "a.".repeat(50_000),
      }),
    ).rejects.toThrow("invalid_name");
  });
});

describe("pagination", () => {
  test("caps the page size and continues from the cursor", async () => {
    // More listings than the daily limit allows one account.
    vi.stubEnv("ALLOW_DEV_TOOLS", "true");
    const { t, owner } = await setupWorld();
    for (let i = 0; i < 59; i++) {
      await owner.mutation(api.tools.create, details);
    }
    const page = (cursor: string | null) =>
      t.query(api.tools.listPublic, {
        today: TODAY,
        paginationOpts: { numItems: 1000, cursor },
      });

    const first = await page(null);
    expect(first.page).toHaveLength(50);
    expect(first.isDone).toBe(false);
    const rest = await page(first.continueCursor);
    expect(rest.page).toHaveLength(10);
    expect(rest.isDone).toBe(true);
  });
});

describe("split pages", () => {
  test("honors the end cursor the client sends for a split page", async () => {
    const { t, owner } = await setupWorld();
    for (let i = 0; i < 9; i++) {
      await owner.mutation(api.tools.create, details);
    }
    const page = (paginationOpts: {
      numItems: number;
      cursor: string | null;
      endCursor?: string;
    }) => t.query(api.tools.listPublic, { today: TODAY, paginationOpts });

    const first = await page({ numItems: 8, cursor: null });
    const reread = await page({
      numItems: 2,
      cursor: null,
      endCursor: first.continueCursor,
    });
    expect(reread.page).toHaveLength(8);
    expect(reread.continueCursor).toBe(first.continueCursor);
  });
});

describe("editing tools", () => {
  test("trims input and enforces lengths", async () => {
    const { owner } = await setupWorld();
    await expect(
      owner.mutation(api.tools.create, { ...details, name: "  " }),
    ).rejects.toThrow("invalid_name");
    await expect(
      owner.mutation(api.tools.create, { ...details, name: "x".repeat(81) }),
    ).rejects.toThrow("invalid_name");
    await expect(
      owner.mutation(api.tools.create, {
        ...details,
        description: "x".repeat(501),
      }),
    ).rejects.toThrow("invalid_description");
  });

  test("lets only the owner edit, not even an admin", async () => {
    const { owner, other, admin, toolId } = await setupWorld();
    for (const caller of [other, admin]) {
      await expect(
        caller.mutation(api.tools.update, { toolId, ...details }),
      ).rejects.toThrow("forbidden");
    }
    await owner.mutation(api.tools.update, { toolId, ...details });
    const mine = (
      await owner.query(api.tools.listMine, { ...FIRST_PAGE, today: TODAY })
    ).page;
    expect(mine[0].name).toBe("Tent");
  });
});

describe("removing tools", () => {
  test("is refused to other users", async () => {
    const { other, toolId } = await setupWorld();
    await expect(other.mutation(api.tools.remove, { toolId })).rejects.toThrow(
      "forbidden",
    );
  });

  test("archives, declines pending requests and keeps history", async () => {
    const { owner, toolId, request, statusOf } = await setupWorld();
    const pending = await request("2027-03-12", "2027-03-13");

    await owner.mutation(api.tools.remove, { toolId });

    expect(await statusOf(pending)).toBe("declined");
    expect(
      (await owner.query(api.tools.list, { ...FIRST_PAGE, today: TODAY })).page,
    ).toEqual([]);
    expect(
      (await owner.query(api.tools.listMine, { ...FIRST_PAGE, today: TODAY }))
        .page,
    ).toEqual([]);
    const incoming = await owner.query(api.requests.listIncoming, {
      today: TODAY,
    });
    expect(incoming[0]).toMatchObject({ toolName: "Drill", toolRemoved: true });
    await expect(
      owner.mutation(api.tools.update, { toolId, ...details }),
    ).rejects.toThrow("not_found");
    await expect(request("2027-03-20", "2027-03-21")).rejects.toThrow(
      "not_found",
    );
  });

  test("blocks the owner but not an admin while a loan is approved", async () => {
    const { owner, admin, toolId, request, statusOf } = await setupWorld();
    const loan = await request(TODAY, "2027-03-12");
    await owner.mutation(api.requests.approve, { requestId: loan });

    await expect(owner.mutation(api.tools.remove, { toolId })).rejects.toThrow(
      "tool_on_loan",
    );
    await admin.mutation(api.tools.remove, { toolId });

    expect(await statusOf(loan)).toBe("approved");
    await owner.mutation(api.requests.markReturned, { requestId: loan });
    expect(await statusOf(loan)).toBe("returned");
  });
});
