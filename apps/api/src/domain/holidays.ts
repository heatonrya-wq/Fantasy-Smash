// Days a special match suits, as dates (YYYY-MM-DD). The admin page suggests the ones that fall inside the season.

export interface Holiday { name: string; date: string }

const iso = (year: number, month: number, day: number) => new Date(Date.UTC(year, month - 1, day)).toISOString().slice(0, 10);
/** The nth weekday (0 is Sunday) of a month, or the last one for n = -1. */
function nth(year: number, month: number, weekday: number, n: number) {
  if (n < 0) { const last = new Date(Date.UTC(year, month, 0)); return iso(year, month, last.getUTCDate() - (last.getUTCDay() - weekday + 7) % 7); }
  return iso(year, month, 1 + (weekday - new Date(Date.UTC(year, month - 1, 1)).getUTCDay() + 7) % 7 + (n - 1) * 7);
}
/** Western Easter Sunday (the anonymous Gregorian method). */
function easter(y: number) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - c % 4) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), n = h + l - 7 * m + 114;
  return iso(y, Math.floor(n / 31), n % 31 + 1);
}

export const holidaysOf = (y: number): Holiday[] => [
  { name: 'New Year’s Day', date: iso(y, 1, 1) }, { name: 'Martin Luther King Jr. Day', date: nth(y, 1, 1, 3) }, { name: 'Valentine’s Day', date: iso(y, 2, 14) },
  { name: 'Presidents’ Day', date: nth(y, 2, 1, 3) }, { name: 'St. Patrick’s Day', date: iso(y, 3, 17) }, { name: 'Easter', date: easter(y) },
  { name: 'Memorial Day', date: nth(y, 5, 1, -1) }, { name: 'Juneteenth', date: iso(y, 6, 19) }, { name: 'Independence Day', date: iso(y, 7, 4) },
  { name: 'Labor Day', date: nth(y, 9, 1, 1) }, { name: 'Halloween', date: iso(y, 10, 31) }, { name: 'Veterans Day', date: iso(y, 11, 11) },
  { name: 'Thanksgiving', date: nth(y, 11, 4, 4) }, { name: 'Christmas Eve', date: iso(y, 12, 24) }, { name: 'Christmas Day', date: iso(y, 12, 25) }, { name: 'New Year’s Eve', date: iso(y, 12, 31) },
].sort((a, b) => a.date.localeCompare(b.date));

/** Holidays from one date to another, both included. */
export function holidaysBetween(from: string, to: string): Holiday[] {
  const first = Number(from.slice(0, 4)), years = Array.from({ length: Math.max(0, Number(to.slice(0, 4)) - first + 1) }, (_, i) => first + i);
  return years.flatMap(holidaysOf).filter(h => h.date >= from && h.date <= to);
}
