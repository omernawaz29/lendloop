import { describe, expect, test } from "vitest";
import { dayCount, isDate, rangesOverlap, requireLoanRange } from "./dates";

const range = (startDate: string, endDate: string) => ({ startDate, endDate });

describe("dates", () => {
  test("accepts only real calendar days", () => {
    expect(isDate("2028-02-29")).toBe(true);
    for (const bad of ["2027-02-29", "2027-13-01", "2027-3-1", "today", ""]) {
      expect(isDate(bad)).toBe(false);
    }
  });

  test("counts both ends", () => {
    expect(dayCount("2027-03-10", "2027-03-10")).toBe(1);
    expect(dayCount("2027-03-01", "2027-03-30")).toBe(30);
  });

  test("treats a shared boundary day as overlap, adjacency as none", () => {
    const first = range("2027-03-01", "2027-03-05");
    expect(rangesOverlap(first, range("2027-03-05", "2027-03-09"))).toBe(true);
    expect(rangesOverlap(first, range("2027-03-06", "2027-03-09"))).toBe(false);
  });

  test.each([
    ["past start", "2027-03-09", "2027-03-12"],
    ["reversed", "2027-03-12", "2027-03-11"],
    ["31 days", "2027-03-10", "2027-04-09"],
    ["91 days ahead", "2027-06-09", "2027-06-09"],
    ["malformed", "2027-03-10", "soon"],
  ])("rejects a loan range: %s", (_, startDate, endDate) => {
    expect(() => requireLoanRange(startDate, endDate, "2027-03-10")).toThrow(
      "invalid_dates",
    );
  });

  test("accepts today and a 30 day loan", () => {
    requireLoanRange("2027-03-10", "2027-03-10", "2027-03-10");
    requireLoanRange("2027-03-10", "2027-04-08", "2027-03-10");
    requireLoanRange("2027-06-08", "2027-06-08", "2027-03-10");
  });
});
