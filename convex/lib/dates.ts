/** Whole days in UTC, written YYYY-MM-DD, so plain string order is date order. */
import { appError } from "./errors";

export const MAX_LOAN_DAYS = 30;
/** How far ahead a loan may start. */
export const MAX_ADVANCE_DAYS = 90;
const DAY_MS = 86_400_000;

/** Reads the clock: use in mutations only. Queries take `today` as an argument. */
export function currentDate() {
  return new Date().toISOString().slice(0, 10);
}

export function isDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const time = Date.parse(`${value}T00:00:00Z`);
  // Rejects dates such as 2027-02-30, which would otherwise roll over.
  return (
    !Number.isNaN(time) && new Date(time).toISOString().slice(0, 10) === value
  );
}

export function requireDate(value: string) {
  if (!isDate(value)) throw appError("invalid_dates");
  return value;
}

/**
 * For public queries, which must take the date from an untrusted caller: allows
 * only the server's date or a neighboring day.
 */
export function requireNearToday(value: string) {
  requireDate(value);
  if (Math.abs(Date.parse(value) - Date.parse(currentDate())) > DAY_MS) {
    throw appError("invalid_dates");
  }
  return value;
}

/** Number of days in a range, counting both ends. */
export function dayCount(startDate: string, endDate: string) {
  return (Date.parse(endDate) - Date.parse(startDate)) / DAY_MS + 1;
}

/** Whether two ranges share at least one day. */
export function rangesOverlap(
  a: { startDate: string; endDate: string },
  b: { startDate: string; endDate: string },
) {
  return a.startDate <= b.endDate && b.startDate <= a.endDate;
}

export function requireLoanRange(
  startDate: string,
  endDate: string,
  today: string,
) {
  requireDate(startDate);
  requireDate(endDate);
  if (
    startDate < today ||
    endDate < startDate ||
    dayCount(startDate, endDate) > MAX_LOAN_DAYS ||
    dayCount(today, startDate) - 1 > MAX_ADVANCE_DAYS
  ) {
    throw appError("invalid_dates");
  }
}
