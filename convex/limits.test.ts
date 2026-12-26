import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api } from "./_generated/api";
import { LISTINGS_PER_DAY, REQUESTS_PER_HOUR } from "./lib/limits";
import { setupWorld, useFixedClock } from "./test.setup";

beforeEach(useFixedClock);
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

const pass = (hours: number) =>
  vi.setSystemTime(Date.now() + hours * 3_600_000);

describe("rate limits", () => {
  test("cap borrow requests per hour, even when they are cancelled", async () => {
    const { borrower, other, request } = await setupWorld();
    const cycle = async () => {
      const requestId = await request("2027-03-20", "2027-03-21");
      await borrower.mutation(api.requests.cancel, { requestId });
    };
    for (let i = 0; i < REQUESTS_PER_HOUR; i++) await cycle();

    await expect(cycle()).rejects.toThrow("request_limit");
    await request("2027-03-20", "2027-03-21", other);
    pass(1.1);
    await cycle();
  });

  test("cap new listings per day, even when they are removed", async () => {
    const { owner } = await setupWorld();
    const list = () =>
      owner.mutation(api.tools.create, {
        name: "Saw",
        category: "other",
        condition: "good",
        description: "Sharp.",
      });
    // The world already holds one of this owner's listings.
    for (let i = 1; i < LISTINGS_PER_DAY; i++) {
      await owner.mutation(api.tools.remove, { toolId: await list() });
    }

    await expect(list()).rejects.toThrow("listing_limit");
    pass(25);
    await list();
  });

  test("can be switched off for local test runs", async () => {
    vi.stubEnv("ALLOW_DEV_TOOLS", "true");
    const { borrower, request } = await setupWorld();
    for (let i = 0; i <= REQUESTS_PER_HOUR; i++) {
      const requestId = await request("2027-03-20", "2027-03-21");
      await borrower.mutation(api.requests.cancel, { requestId });
    }
  });
});
