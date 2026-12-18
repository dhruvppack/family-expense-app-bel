/** One row of the Excel table `Expenses`.
 *  Columns, in order: Date | Day | Person | Expense Category | Spent Via | Amount Received | Amount Spent | Place / Note */
export interface Entry {
  /** local id only – never written to Excel */
  id: string;
  /** ISO date YYYY-MM-DD */
  date: string;
  person: string;
  category: string;
  via: string;
  received: number | null;
  spent: number | null;
  note: string;
  /** true while a write to Excel is still pending */
  pending?: boolean;
}

export type Kind = 'salary' | 'parentia' | 'meal' | 'eco' | 'cashin' | 'expense';

export interface Category {
  name: string;
  color: string;
  fav?: boolean;
}

export interface Person {
  name: string;
  color: string;
}

export interface Settings {
  categories: Category[];
  people: Person[];
  vias: string[];
  savingsTarget: number; // percent, steps of 5
  salaryNextMonth: boolean;
  theme: 'light' | 'dark' | 'system';
  recent: string[]; // recently used expense categories
}

export interface Range {
  start: string; // inclusive ISO
  end: string; // inclusive ISO
}
