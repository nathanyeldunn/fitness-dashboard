/** Shared date-math for plain "YYYY-MM-DD" calendar dates — always parsed/formatted in UTC so a stored date never shifts a day under a non-UTC local timezone. */

export function addDaysISO(dateISO: string, days: number): string {
  const d = new Date(`${dateISO}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function weekdayOfISO(dateISO: string): number {
  return new Date(`${dateISO}T00:00:00Z`).getUTCDay();
}

/** Whole days from `a` to `b` (positive if b is later) — UTC-based like addDaysISO, so it stays consistent with it. */
export function diffDaysISO(a: string, b: string): number {
  const msPerDay = 24 * 60 * 60 * 1000;
  return Math.round((new Date(`${b}T00:00:00Z`).getTime() - new Date(`${a}T00:00:00Z`).getTime()) / msPerDay);
}

/** Local wall-clock date, not UTC — "today" means the date on the user's own device. */
export function todayISO(): string {
  const d = new Date();
  const pad2 = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

/** Whole years between a birth date and an as-of date — accounts for whether the birthday has occurred yet this year. */
export function calculateAge(dobISO: string, asOfISO: string): number {
  const [by, bm, bd] = dobISO.split("-").map(Number);
  const [ay, am, ad] = asOfISO.split("-").map(Number);
  let age = ay - by;
  if (am < bm || (am === bm && ad < bd)) age -= 1;
  return age;
}
