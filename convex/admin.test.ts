import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api } from "./_generated/api";
import { FIRST_PAGE, setupWorld, TODAY, useFixedClock } from "./test.setup";

beforeEach(useFixedClock);
afterEach(() => void vi.useRealTimers());

describe("admin functions", () => {
  test("are refused to everyone else", async () => {
    const { t, owner, borrower } = await setupWorld();
    for (const [caller, code] of [
      [t, "unauthenticated"],
      [owner, "forbidden"],
      [borrower, "forbidden"],
    ] as const) {
      for (const call of [
        caller.query(api.admin.listLoans, { today: TODAY }),
        caller.query(api.admin.listUsers, FIRST_PAGE),
        caller.mutation(api.admin.setTrustedLender, {
          userId: owner.id,
          trusted: true,
        }),
      ]) {
        await expect(call).rejects.toThrow(code);
      }
    }
  });

  test("list approved and returned loans, not other requests", async () => {
    const { owner, other, admin, request } = await setupWorld();
    const loan = await request(TODAY, "2027-03-12");
    await owner.mutation(api.requests.approve, { requestId: loan });
    await request("2027-03-20", "2027-03-21", other);

    const loans = await admin.query(api.admin.listLoans, { today: TODAY });
    expect(loans).toHaveLength(1);
    expect(loans[0]).toMatchObject({ ownerName: "Olive", borrowerName: "Ben" });
  });

  test("mark a lender as trusted without exposing emails", async () => {
    const { owner, borrower, admin } = await setupWorld();
    await admin.mutation(api.admin.setTrustedLender, {
      userId: owner.id,
      trusted: true,
    });

    const users = (await admin.query(api.admin.listUsers, { ...FIRST_PAGE }))
      .page;
    expect(users.find((user) => user.id === owner.id)?.trustedLender).toBe(
      true,
    );
    expect(JSON.stringify(users)).not.toContain("@");
    const tools = (
      await borrower.query(api.tools.list, { ...FIRST_PAGE, today: TODAY })
    ).page;
    expect(tools[0].ownerTrusted).toBe(true);
  });
});
