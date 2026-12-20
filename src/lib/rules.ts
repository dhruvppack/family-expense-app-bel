// Dhruv's rules: income detection, fixed vs variable, net spent, money for the period.
import type { Entry, Kind, Range } from './types';
import { addMonths, clampDay, daysBetween, iso, monthKey, monthRange, parts, todayISO } from './dates';

export const FIXED_VIA = 'Bank Acc';

export const INCOME_CATS: { cat: string; via: string; tag: string }[] = [
  { cat: 'Salary Received', via: 'Bank Acc', tag: 'Salary' },
  { cat: 'Parentia', via: 'Bank Acc', tag: 'Parentia' },
  { cat: 'Sodexo', via: 'Sodexo', tag: 'Meal cheques' },
  { cat: 'Monizze', via: 'Monizze', tag: 'Meal cheques' },
  { cat: 'ECO Cheques', via: 'ECO Cheques', tag: 'ECO cheques' },
  { cat: 'Received', via: 'Cash', tag: 'Cash in' },
];

export function kind(e: Pick<Entry, 'category' | 'via'>): Kind {
  const c = e.category;
  const v = e.via;
  if (c === 'Salary Received' && v === 'Bank Acc') return 'salary';
  if (c === 'Parentia' && v === 'Bank Acc') return 'parentia';
  if ((c === 'Sodexo' && v === 'Sodexo') || (c === 'Monizze' && v === 'Monizze')) return 'meal';
  if (c === 'ECO Cheques' && v === 'ECO Cheques') return 'eco';
  // money received by any method (cash, bank transfer, interest, a sale…)
  if (c === 'Received') return 'cashin';
  return 'expense';
}

export const isIncome = (e: Entry) => kind(e) !== 'expense';

/** net spent of an expense row = Amount Spent − Amount Received (money back). 0 for income rows. */
export function net(e: Entry): number {
  if (isIncome(e)) return 0;
  return (e.spent || 0) - (e.received || 0);
}

export const isFixed = (e: Entry) => !isIncome(e) && e.via === FIXED_VIA;

export function costTag(e: Entry): 'Fixed' | 'Variable' | 'Received' {
  if (isIncome(e)) return 'Received';
  return isFixed(e) ? 'Fixed' : 'Variable';
}

export function incomeTag(e: Entry): string {
  const k = kind(e);
  return k === 'salary' ? 'Salary' : k === 'parentia' ? 'Parentia' : k === 'meal' ? 'Meal cheques' : k === 'eco' ? 'ECO cheques' : k === 'cashin' ? (e.via === 'Cash' ? 'Cash in' : 'Received') : '';
}

/** Date an income row "counts" on. Salary counts for the month after its date. */
export function incomeDate(e: Entry, salaryNextMonth: boolean): string {
  // salary and meal cheques (Sodexo, Monizze) received this month pay for next month
  if (salaryNextMonth && (kind(e) === 'salary' || kind(e) === 'meal')) {
    const next = addMonths(monthKey(e.date), 1);
    return next + '-01';
  }
  return e.date;
}

export const inRange = (d: string, r: Range) => d >= r.start && d <= r.end;

export interface Summary {
  spent: number;
  fixed: number;
  variable: number;
  money: number;
  salary: number;
  parentia: number;
  mealSodexo: number;
  mealMonizze: number;
  cashin: number;
  eco: number;
  mealUsed: number;
  backTotal: number;
  received: number; // all Amount Received in range (income + money back)
  byVia: Map<string, number>;
  byCat: Map<string, number>;
  byPerson: Map<string, number>;
  catFixed: Map<string, number>;
  catVariable: Map<string, number>;
  count: number;
}

export interface SumOpts {
  salaryNextMonth: boolean;
  person?: string | null; // filter spending to one person (money stays family)
}

export function summarize(entries: Entry[], r: Range, o: SumOpts): Summary {
  const s: Summary = {
    spent: 0, fixed: 0, variable: 0, money: 0, salary: 0, parentia: 0, mealSodexo: 0, mealMonizze: 0,
    cashin: 0, eco: 0, mealUsed: 0, backTotal: 0, received: 0,
    byVia: new Map(), byCat: new Map(), byPerson: new Map(), catFixed: new Map(), catVariable: new Map(), count: 0,
  };
  for (const e of entries) {
    const k = kind(e);
    if (k !== 'expense') {
      const d = incomeDate(e, o.salaryNextMonth);
      if (!inRange(d, r)) continue;
      const a = e.received || 0;
      s.money += a;
      if (k === 'salary') s.salary += a;
      else if (k === 'parentia') s.parentia += a;
      else if (k === 'cashin') s.cashin += a;
      else if (k === 'eco') s.eco += a;
      else if (e.category === 'Sodexo') s.mealSodexo += a;
      else s.mealMonizze += a;
      continue;
    }
    if (!inRange(e.date, r)) continue;
    if (o.person && e.person !== o.person) continue;
    const n = net(e);
    s.count++;
    s.spent += n;
    s.backTotal += e.received || 0;
    if (e.via === FIXED_VIA) {
      s.fixed += n;
      s.catFixed.set(e.category, (s.catFixed.get(e.category) || 0) + n);
    } else {
      s.variable += n;
      s.catVariable.set(e.category, (s.catVariable.get(e.category) || 0) + n);
    }
    if (e.via === 'Sodexo' || e.via === 'Monizze') s.mealUsed += n;
    s.byVia.set(e.via, (s.byVia.get(e.via) || 0) + n);
    s.byCat.set(e.category, (s.byCat.get(e.category) || 0) + n);
    s.byPerson.set(e.person, (s.byPerson.get(e.person) || 0) + n);
  }
  s.received = s.money + s.backTotal;
  return s;
}

// ---------- periods ----------

export type Mode = 'month' | 'year';

export interface Period {
  mode: Mode;
  key: string; // '2026-12' or '2026'
}

export function fullRange(p: Period): Range {
  if (p.mode === 'month') return monthRange(p.key);
  return { start: `${p.key}-01-01`, end: `${p.key}-12-31` };
}

export function isCurrent(p: Period, today = todayISO()): boolean {
  return p.mode === 'month' ? p.key === today.slice(0, 7) : p.key === today.slice(0, 4);
}

/** range used for the period: month/year to date for the current one */
export function effRange(p: Period, today = todayISO()): Range {
  const r = fullRange(p);
  if (r.end > today && r.start <= today) return { start: r.start, end: today };
  return r;
}

export function daysElapsed(p: Period, today = todayISO()): number {
  const r = effRange(p, today);
  if (r.start > today) return 0;
  return daysBetween(r.start, r.end);
}

export type CompareKind = 'lastYear' | 'prevMonth' | 'month' | 'year';

export interface Compare {
  kind: CompareKind;
  key?: string; // chosen month or year
}

/** comparison period + its range (same days when the main period is still running) */
export function compareRange(p: Period, c: Compare, today = todayISO()): { period: Period; range: Range } {
  let cp: Period;
  if (c.kind === 'prevMonth' && p.mode === 'month') cp = { mode: 'month', key: addMonths(p.key, -1) };
  else if ((c.kind === 'month' || c.kind === 'year') && c.key) cp = { mode: p.mode, key: c.key };
  else cp = p.mode === 'month' ? { mode: 'month', key: addMonths(p.key, -12) } : { mode: 'year', key: String(+p.key - 1) };

  const full = fullRange(cp);
  if (!isCurrent(p, today)) return { period: cp, range: full };
  // same days: Dec 1–17 → Nov 1–17; 1 Jan–17 Dec → 1 Jan–17 Dec last year
  const [, tm, td] = parts(today);
  if (p.mode === 'month') {
    const [cy, cm] = [+cp.key.slice(0, 4), +cp.key.slice(5, 7)];
    return { period: cp, range: { start: full.start, end: clampDay(cy, cm, td) } };
  }
  return { period: cp, range: { start: full.start, end: clampDay(+cp.key, tm, td) } };
}

/** full range of p, cut to the same day as today (for comparing with a running period) */
export function sameDays(p: Period, today = todayISO()): Range {
  const full = fullRange(p);
  const [, tm, td] = parts(today);
  if (p.mode === 'month') return { start: full.start, end: clampDay(+p.key.slice(0, 4), +p.key.slice(5, 7), td) };
  return { start: full.start, end: clampDay(+p.key, tm, td) };
}

export function periodLabel(p: Period): string {
  if (p.mode === 'year') return p.key;
  const [y, m] = [+p.key.slice(0, 4), +p.key.slice(5, 7)];
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
}

/** label for the comparison chip, e.g. "vs Dec 2025" or "vs 2025" */
export function compareLabel(cp: Period): string {
  if (cp.mode === 'year') return `vs ${cp.key}`;
  const [y, m] = [+cp.key.slice(0, 4), +cp.key.slice(5, 7)];
  return 'vs ' + new Date(Date.UTC(y, m - 1, 1)).toLocaleString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' });
}

export const pctChange = (now: number, before: number) => (before ? ((now - before) / Math.abs(before)) * 100 : NaN);

export function yearStart(y: number | string) {
  return iso(+y, 1, 1);
}
