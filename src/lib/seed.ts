// Sample data for demo mode (no Microsoft sign-in configured). Deterministic.
import type { Entry } from './types';
import { addMonths, daysInMonth, iso, todayISO } from './dates';

function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

export function sampleEntries(today = todayISO()): Entry[] {
  const r = rng(42);
  const pick = <T,>(a: T[]) => a[Math.floor(r() * a.length)];
  const amt = (lo: number, hi: number) => Math.round((lo + r() * (hi - lo)) * 100) / 100;
  const out: Entry[] = [];
  let id = 0;
  const add = (date: string, person: string, category: string, via: string, spent: number | null, received: number | null, note = '') => {
    if (date > today) return;
    out.push({ id: 's' + id++, date, person, category, via, spent, received, note });
  };

  let key = '2024-01';
  const last = today.slice(0, 7);
  while (key <= last) {
    const y = +key.slice(0, 4);
    const m = +key.slice(5, 7);
    const dim = daysInMonth(y, m);
    const d = (n: number) => iso(y, m, Math.min(n, dim));
    const twins = key >= '2025-11';
    const dayCare = key >= '2026-11';

    // income
    add(d(27), 'Dhruv', 'Salary Received', 'Bank Acc', null, 4850 + (y - 2024) * 120, 'Salary');
    add(d(26), 'Riddhi', 'Salary Received', 'Bank Acc', null, key >= '2025-10' && key <= '2026-02' ? 1900 : 2950 + (y - 2024) * 80, 'Salary');
    if (twins) add(d(10), 'Kids', 'Parentia', 'Bank Acc', null, 2 * 182.4, 'Child benefit');
    add(d(6), 'Dhruv', 'Sodexo', 'Sodexo', null, 168, 'Meal cheques');
    add(d(6), 'Riddhi', 'Monizze', 'Monizze', null, 140, 'Meal cheques');
    if (r() < 0.25) add(d(1 + Math.floor(r() * 25)), 'Dhruv', 'Received', 'Cash', null, amt(40, 200), 'Cash from friends');

    // fixed (Bank Acc)
    add(d(5), 'Dhruv', 'Home Loan Payment', 'Bank Acc', 1265.4, null, 'KBC home loan');
    add(d(12), 'Dhruv', 'Electricity & Gas', 'Bank Acc', amt(150, 230), null, 'Engie');
    add(d(15), 'Riddhi', 'Internet & Phone', 'Bank Acc', 72.5, null, 'Proximus');
    add(d(20), 'Dhruv', 'Insurance', 'Bank Acc', 96.8, null, 'AG Insurance');
    if (dayCare) add(d(3), 'Kids', 'Day Care', 'Bank Acc', 485, null, 'Crèche');
    if (twins) for (const w of [7, 14, 21, 28]) add(d(w), 'Riddhi', 'Baby Sitter', 'Bank Acc', 120, null, 'Weekly sitter');
    if (m % 3 === 1) add(d(18), 'Dhruv', 'Gym & Fitness', 'Bank Acc', 89, null, 'Basic-Fit quarter');

    // variable
    const groceryN = 9 + Math.floor(r() * 5);
    for (let i = 0; i < groceryN; i++)
      add(d(1 + Math.floor(r() * dim)), pick(['Dhruv', 'Riddhi', 'Riddhi']), 'Grocery', pick(['Debit Card', 'Card', 'Debit Card', 'Cash']), amt(18, 135), null,
        pick(['Delhaize', 'Colruyt', 'Lidl Ixelles', 'Carrefour Market', 'Aldi', 'Indian store']));
    const eatN = 3 + Math.floor(r() * 4);
    for (let i = 0; i < eatN; i++) {
      const sp = amt(22, 110);
      const back = r() < 0.15 ? Math.round(sp * 0.6) : null;
      add(d(1 + Math.floor(r() * dim)), pick(['Dhruv', 'Riddhi']), 'Eating Out', pick(['Sodexo', 'Monizze', 'Card', 'Sodexo']), sp, back,
        back ? 'Dinner with friends – paid back' : pick(['Pizza Bros', 'Le Pain Quotidien', 'Bombay Palace', 'Sushi Shop', 'Exki']));
    }
    for (let i = 0; i < 2; i++) add(d(1 + Math.floor(r() * dim)), pick(['Dhruv', 'Riddhi']), 'Personal Hygiene & Grooming', pick(['Debit Card', 'Card']), amt(9, 48), null, pick(['Kruidvat', 'Di', 'Hair cut']));
    if (twins) for (let i = 0; i < 3; i++) add(d(1 + Math.floor(r() * dim)), 'Kids', 'Baby Products', pick(['Debit Card', 'Card']), amt(15, 70), null, pick(['Kruidvat', 'Pampers', 'Dreambaby']));
    if (r() < 0.6) add(d(1 + Math.floor(r() * dim)), pick(['Dhruv', 'Riddhi', 'Kids']), 'Medical Exps', pick(['Card', 'Debit Card']), amt(25, 140), null, pick(['Doctor visit', 'Pediatrician', 'Dentist']));
    if (r() < 0.7) add(d(1 + Math.floor(r() * dim)), pick(['Dhruv', 'Riddhi']), 'Pharmacy', pick(['Card', 'Cash']), amt(8, 45), null, 'Pharmacy');
    for (let i = 0; i < 2; i++) add(d(1 + Math.floor(r() * dim)), 'Dhruv', 'Fuel', 'Card', amt(55, 85), null, pick(['TotalEnergies', 'Shell', 'Q8']));
    if (r() < 0.5) add(d(1 + Math.floor(r() * dim)), pick(['Dhruv', 'Riddhi']), 'Clothes', pick(['Card', 'Cash & Card']), amt(30, 160), null, pick(['Zara', 'H&M', 'C&A']));
    if (r() < 0.4) add(d(1 + Math.floor(r() * dim)), pick(['Dhruv', 'Riddhi']), 'Party', pick(['Card', 'Cash']), amt(40, 220), null, 'Birthday party');
    if (r() < 0.5) add(d(1 + Math.floor(r() * dim)), pick(['Dhruv', 'Riddhi']), 'Gifts', 'Card', amt(20, 90), null, 'Gift');
    add(d(9), 'Dhruv', 'Subscriptions', 'Card', 17.99, null, 'Netflix');
    if (r() < 0.6) add(d(1 + Math.floor(r() * dim)), pick(['Dhruv', 'Riddhi']), 'Others', pick(['Cash', 'Card', 'ECO Cheques']), amt(10, 80), null, pick(['Action', 'IKEA', 'Post office']));
    if (r() < 0.3) {
      const sp = amt(60, 240);
      add(d(1 + Math.floor(r() * dim)), 'Riddhi', 'Clothes', 'Card', sp, Math.round(sp * 0.4), 'Zalando – partly returned');
    }
    if (m === 7 || m === 8 || (m === 12 && y < 2026)) add(d(10), 'Dhruv', 'Holiday Trip', 'Card', amt(800, 1900), null, pick(['Flights India', 'Holiday Portugal', 'Ardennes weekend']));
    if (m === 4) add(d(22), 'Riddhi', 'Holiday Trip', 'Card', amt(300, 600), null, 'Easter trip');
    key = addMonths(key, 1);
  }
  out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  return out;
}
