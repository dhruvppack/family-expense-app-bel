import { describe, expect, it } from 'vitest';
import type { Entry } from './types';
import { compareRange, costTag, daysElapsed, effRange, kind, net, summarize } from './rules';
import { fromSerial, toSerial } from './dates';
import { parseAmount, eur } from './format';

let n = 0;
const e = (date: string, category: string, via: string, spent: number | null, received: number | null = null, person = 'Dhruv'): Entry =>
  ({ id: String(n++), date, person, category, via, spent, received, note: '' });

describe('income rules', () => {
  it('classifies income rows', () => {
    expect(kind(e('2026-11-27', 'Salary Received', 'Bank Acc', null, 4000))).toBe('salary');
    expect(kind(e('2026-11-27', 'Salary Received', 'Card', null, 4000))).toBe('expense');
    expect(kind(e('2026-12-10', 'Parentia', 'Bank Acc', null, 300))).toBe('parentia');
    expect(kind(e('2026-12-06', 'Sodexo', 'Sodexo', null, 168))).toBe('meal');
    expect(kind(e('2026-12-06', 'Monizze', 'Monizze', null, 140))).toBe('meal');
    expect(kind(e('2026-12-06', 'Eating Out', 'Sodexo', 40))).toBe('expense');
    expect(kind(e('2026-12-06', 'Received', 'Cash', null, 50))).toBe('cashin');
    expect(kind(e('2025-06-25', 'Received', 'Bank Acc', null, 3360.89))).toBe('cashin');
    expect(kind(e('2025-03-09', 'Received', 'Debit Card', null, 10))).toBe('cashin');
    expect(kind(e('2026-07-01', 'ECO Cheques', 'ECO Cheques', null, 233.65))).toBe('eco');
    expect(kind(e('2026-07-01', 'Others', 'ECO Cheques', 20))).toBe('expense');
  });
  it('fixed = Bank Acc, income is neither', () => {
    expect(costTag(e('2026-12-05', 'Home Loan Payment', 'Bank Acc', 1200))).toBe('Fixed');
    expect(costTag(e('2026-12-05', 'Grocery', 'Card', 50))).toBe('Variable');
    expect(costTag(e('2026-12-05', 'Parentia', 'Bank Acc', null, 300))).toBe('Received');
  });
  it('net spent uses money back', () => {
    expect(net(e('2026-12-05', 'Eating Out', 'Card', 100, 80))).toBe(20);
  });
});

describe('summaries', () => {
  const rows = [
    e('2026-11-27', 'Salary Received', 'Bank Acc', null, 4000),
    e('2026-12-27', 'Salary Received', 'Bank Acc', null, 4100),
    e('2026-12-10', 'Parentia', 'Bank Acc', null, 300),
    e('2026-12-06', 'Sodexo', 'Sodexo', null, 168),
    e('2026-12-05', 'Home Loan Payment', 'Bank Acc', 1200),
    e('2026-12-08', 'Eating Out', 'Sodexo', 100, 80),
    e('2026-12-09', 'Grocery', 'Card', 50, null, 'Riddhi'),
  ];
  it('salary of 27/11 pays for December', () => {
    const s = summarize(rows, { start: '2026-12-01', end: '2026-12-31' }, { salaryNextMonth: true });
    // salary of 27/11 counts for December; the Sodexo of 06/12 counts for January
    expect(s.money).toBe(4000 + 300);
    expect(s.spent).toBe(1200 + 20 + 50);
    expect(s.fixed).toBe(1200);
    expect(s.variable).toBe(70);
    expect(s.mealUsed).toBe(20);
    expect(s.mealSodexo).toBe(0);
    const jan = summarize(rows, { start: '2027-01-01', end: '2027-01-31' }, { salaryNextMonth: true });
    expect(jan.mealSodexo).toBe(168);
    expect(jan.salary).toBe(4100);
  });
  it('person filter keeps family money', () => {
    const s = summarize(rows, { start: '2026-12-01', end: '2026-12-31' }, { salaryNextMonth: true, person: 'Riddhi' });
    expect(s.spent).toBe(50);
    expect(s.money).toBe(4300);
  });
});

describe('periods', () => {
  const today = '2026-12-17';
  it('month to date', () => {
    expect(effRange({ mode: 'month', key: '2026-12' }, today)).toEqual({ start: '2026-12-01', end: '2026-12-17' });
    expect(daysElapsed({ mode: 'month', key: '2026-12' }, today)).toBe(17);
    expect(daysElapsed({ mode: 'month', key: '2026-11' }, today)).toBe(30);
  });
  it('compare same days', () => {
    expect(compareRange({ mode: 'month', key: '2026-12' }, { kind: 'lastYear' }, today).range).toEqual({ start: '2025-12-01', end: '2025-12-17' });
    expect(compareRange({ mode: 'month', key: '2026-12' }, { kind: 'prevMonth' }, today).range).toEqual({ start: '2026-11-01', end: '2026-11-17' });
    expect(compareRange({ mode: 'year', key: '2026' }, { kind: 'lastYear' }, today).range).toEqual({ start: '2025-01-01', end: '2025-12-17' });
    expect(compareRange({ mode: 'month', key: '2026-10' }, { kind: 'lastYear' }, today).range).toEqual({ start: '2025-10-01', end: '2025-10-31' });
  });
});

describe('formats', () => {
  it('euro and parse', () => {
    expect(eur(1234.56)).toBe('€ 1.234,56');
    expect(parseAmount('1.234,56')).toBe(1234.56);
    expect(parseAmount('12,5')).toBe(12.5);
    expect(parseAmount('12.50')).toBe(12.5);
  });
  it('excel serial', () => {
    expect(fromSerial(toSerial('2026-12-18'))).toBe('2026-12-18');
    expect(fromSerial(45658)).toBe('2025-01-01');
  });
});

import { isLight } from './defaults';
describe('text on colours', () => {
  it('dark text on light swatches', () => {
    expect(isLight('#C6C639')).toBe(true);
    expect(isLight('#D99A0B')).toBe(true);
    expect(isLight('#3F6FA8')).toBe(false);
    expect(isLight('#1E7B34')).toBe(false);
  });
});
