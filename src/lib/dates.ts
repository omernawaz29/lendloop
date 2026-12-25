const DAY_MS = 86_400_000;

export function addDays(date: string, days: number) {
  return new Date(Date.parse(date) + days * DAY_MS).toISOString().slice(0, 10);
}

const formatter = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  // Dates are whole days in UTC, so they must not shift with the viewer.
  timeZone: "UTC",
});

export function formatDate(date: string) {
  return formatter.format(Date.parse(date));
}

export function formatRange(startDate: string, endDate: string) {
  return startDate === endDate
    ? formatDate(startDate)
    : `${formatDate(startDate)} to ${formatDate(endDate)}`;
}
