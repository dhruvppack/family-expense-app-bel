import type { Settings } from './types';

// Fixed colours from the design handover; others take the next colour from a 12-step palette.
export const FIXED_CAT_COLORS: Record<string, string> = {
  Grocery: '#2E9E5B',
  'Eating Out': '#D99A0B',
  'Baby Sitter': '#C2477E',
  'Home Loan Payment': '#3F6FA8',
  'Medical Exps': '#D64545',
  'Gym & Fitness': '#1597A8',
  'Holiday Trip': '#F08C2E',
  Party: '#9B59B6',
  'Personal Hygiene & Grooming': '#D17BAA',
  Others: '#8A94A0',
};

export const PALETTE = ['#5B6CC2', '#2BA3A0', '#6E7F99', '#B5651D', '#7A9E2E', '#C0392B', '#1F78B4', '#8E6C8A', '#D4A017', '#16A085', '#7F8C8D', '#A0522D'];

/** true when a colour is light enough to need dark text on it */
export function isLight(hex: string): boolean {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return false;
  const n = parseInt(m[1], 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  const L = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  // pick the text colour with the better contrast
  return (L + 0.05) / 0.0526 > 1.05 / (L + 0.05);
}

export const INCOME_COLOR = '#1E7B34';

export const PEOPLE = [
  { name: 'Dhruv', color: '#2F5BD3' },
  { name: 'Riddhi', color: '#E8590C' },
  { name: 'Kids', color: '#8E44C9' },
];

export const VIAS = ['Card', 'Debit Card', 'Cash', 'Bank Acc', 'Sodexo', 'Monizze', 'ECO Cheques', 'Cash & Card'];

const EXPENSE_CATS = [
  'Grocery', 'Eating Out', 'Baby Sitter', 'Home Loan Payment', 'Medical Exps', 'Gym & Fitness', 'Holiday Trip', 'Party',
  'Personal Hygiene & Grooming', 'Electricity & Gas', 'Internet & Phone', 'Insurance', 'Day Care', 'Baby Products',
  'Kids Clothes', 'Clothes', 'Fuel', 'Car Maintenance', 'Public Transport', 'Home Maintenance', 'Gifts', 'Subscriptions',
  'Pharmacy', 'Others',
];
const INCOME_CATS = ['Salary Received', 'Parentia', 'Sodexo', 'Monizze', 'ECO Cheques', 'Received'];

export function colorFor(name: string, used: Set<string>): string {
  if (FIXED_CAT_COLORS[name]) return FIXED_CAT_COLORS[name];
  if (INCOME_CATS.includes(name)) return INCOME_COLOR;
  const free = PALETTE.find((c) => !used.has(c));
  if (free) return free;
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return PALETTE[h % PALETTE.length];
}

export function defaultSettings(): Settings {
  const used = new Set<string>();
  const categories = [...EXPENSE_CATS, ...INCOME_CATS].map((name) => {
    const color = colorFor(name, used);
    used.add(color);
    return { name, color, fav: ['Home Loan Payment', 'Medical Exps', 'Gym & Fitness'].includes(name) };
  });
  return {
    categories,
    people: PEOPLE.map((p) => ({ ...p })),
    vias: [...VIAS],
    savingsTarget: 60,
    salaryNextMonth: true,
    theme: 'light',
    recent: ['Grocery', 'Eating Out', 'Baby Sitter', 'Personal Hygiene & Grooming'],
  };
}
