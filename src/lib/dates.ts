// Date helpers working on ISO date strings (YYYY-MM-DD) – no time zones involved.

export const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const MON3 = MONTHS.map((m) => m.slice(0, 3));

const pad = (n: number) => String(n).padStart(2, '0');

export function iso(y: number, m: number, d: number): string {
  // m is 1-based; normalises overflow (e.g. month 13)
  const dt = new Date(Date.UTC(y, m - 1, d));
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
}

export function parts(s: string): [number, number, number] {
  return [+s.slice(0, 4), +s.slice(5, 7), +s.slice(8, 10)];
}

export function todayISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function addDays(s: string, n: number): string {
  const [y, m, d] = parts(s);
  return iso(y, m, d + n);
}

export function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** whole days from a to b inclusive */
export function daysBetween(a: string, b: string): number {
  const [y1, m1, d1] = parts(a);
  const [y2, m2, d2] = parts(b);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86400000) + 1;
}

export function dayName(s: string): string {
  const [y, m, d] = parts(s);
  return DAY_NAMES[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
}

export function weekday(s: string): number {
  const [y, m, d] = parts(s);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/** DD/MM/YYYY */
export function fmtDate(s: string): string {
  return `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}`;
}

/** parse DD/MM/YYYY or ISO */
export function parseDate(s: string): string | null {
  s = s.trim();
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s);
  if (m) return iso(+m[1], +m[2], +m[3]);
  m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(s);
  if (m) return iso(+m[3], +m[2], +m[1]);
  return null;
}

/** Excel serial date (1900 system) <-> ISO */
export function fromSerial(n: number): string {
  const ms = Math.round(n) * 86400000 + Date.UTC(1899, 11, 30);
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}
export function toSerial(s: string): number {
  const [y, m, d] = parts(s);
  return (Date.UTC(y, m - 1, d) - Date.UTC(1899, 11, 30)) / 86400000;
}

export const monthKey = (s: string) => s.slice(0, 7);
export const monthLabel = (key: string) => `${MONTHS[+key.slice(5, 7) - 1]} ${key.slice(0, 4)}`;
export const shortMonthLabel = (key: string) => `${MON3[+key.slice(5, 7) - 1]} ${key.slice(0, 4)}`;

export function addMonths(key: string, n: number): string {
  const y = +key.slice(0, 4);
  const m = +key.slice(5, 7) - 1 + n;
  const yy = y + Math.floor(m / 12);
  const mm = ((m % 12) + 12) % 12;
  return `${yy}-${pad(mm + 1)}`;
}

export function monthRange(key: string): { start: string; end: string } {
  const y = +key.slice(0, 4);
  const m = +key.slice(5, 7);
  return { start: iso(y, m, 1), end: iso(y, m, daysInMonth(y, m)) };
}

/** shortest fitting date for a day number in another month (31 -> 30/28) */
export function clampDay(y: number, m: number, d: number): string {
  return iso(y, m, Math.min(d, daysInMonth(y, m)));
}
