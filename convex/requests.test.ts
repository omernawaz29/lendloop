import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api } from "./_generated/api";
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
