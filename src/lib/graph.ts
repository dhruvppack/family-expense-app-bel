// Microsoft sign-in (MSAL, redirect flow – works in an installed Home Screen app)
// and the Excel connector (Microsoft Graph workbook API). No server in between.
// MSAL v3 – same version as Family Expense App - India (v5 needs an extra redirect-bridge page)
import { PublicClientApplication, InteractionRequiredAuthError, type AccountInfo } from '@azure/msal-browser';
import { config } from '../config';
import type { Entry } from './types';
import { dayName, fromSerial, parseDate, toSerial } from './dates';
import { round2 } from './format';

const SCOPES = config.scopes;
const G = 'https://graph.microsoft.com/v1.0';

let pca: PublicClientApplication | null = null;

/** e.g. https://dhruvppack.github.io/family-expense-app-bel/ */
export const appUrl = () => location.origin + location.pathname.replace(/[^/]*$/, '');
let account: AccountInfo | null = null;

export async function initAuth(): Promise<AccountInfo | null> {
  const app = new PublicClientApplication({
    auth: {
      clientId: config.clientId,
      authority: `https://login.microsoftonline.com/${config.tenantId}`,
      redirectUri: appUrl(),
    },
    cache: { cacheLocation: 'localStorage' },
  });
  await app.initialize();
  pca = app;
  const res = await app.handleRedirectPromise();
  account = res?.account ?? app.getAllAccounts()[0] ?? null;
  if (account) app.setActiveAccount(account);
  return account;
}

export async function signIn() {
  await pca!.loginRedirect({ scopes: SCOPES, prompt: 'select_account' });
}

export async function signOut() {
  localStorage.removeItem('fea.graphIds');
  await pca!.logoutRedirect({ account: account ?? undefined, postLogoutRedirectUri: appUrl() });
}

export const currentAccount = () => account;

async function token(): Promise<string> {
  if (!pca || !account) throw new Error('Not signed in');
  try {
    const r = await pca.acquireTokenSilent({ scopes: SCOPES, account });
    return r.accessToken;
  } catch (e) {
    if (e instanceof InteractionRequiredAuthError) {
      await pca.acquireTokenRedirect({ scopes: SCOPES, account });
    }
    throw e;
  }
}

async function g<T = any>(path: string, init: RequestInit = {}): Promise<T> {
  const t = await token();
  const res = await fetch(path.startsWith('http') ? path : G + path, {
    ...init,
    headers: { Authorization: `Bearer ${t}`, 'Content-Type': 'application/json', ...(init.headers || {}) },
  });
  if (!res.ok) {
    let msg = `${res.status}`;
    try {
      const j = await res.json();
      msg = j?.error?.message || msg;
    } catch { /* ignore */ }
    const err = new Error(msg) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
  if (res.status === 204) return undefined as T;
  const ct = res.headers.get('content-type') || '';
  return (ct.includes('json') ? res.json() : res.text()) as Promise<T>;
}

// ---------- workbook location ----------

interface Ids { itemId: string; webUrl: string; name: string }
let ids: Ids | null = null;
const filePath = () => `${config.folderPath}/${config.workbookName}`;

async function wb(): Promise<string> {
  if (!ids) {
    const cached = localStorage.getItem('fea.graphIds');
    if (cached) ids = JSON.parse(cached);
  }
  if (!ids) {
    const path = filePath().split('/').map(encodeURIComponent).join('/');
    const item = await g<{ id: string; webUrl: string; name: string }>(`/drives/${config.driveId}/root:/${path}`);
    ids = { itemId: item.id, webUrl: item.webUrl, name: item.name };
    localStorage.setItem('fea.graphIds', JSON.stringify(ids));
  }
  return `/drives/${config.driveId}/items/${ids.itemId}/workbook`;
}

export function fileInfo() {
  return ids ? { webUrl: ids.webUrl, name: ids.name, path: `Family › Documents › ${config.folderPath}` } : null;
}

// ---------- rows <-> entries ----------

const COLS = ['Date', 'Day', 'Person', 'Expense Category', 'Spent Via', 'Amount Received', 'Amount Spent', 'Place / Note'] as const;
let colIndex: Record<string, number> = Object.fromEntries(COLS.map((c, i) => [c, i]));
let colCount: number = COLS.length;

function num(v: unknown): number | null {
  if (v === '' || v === null || v === undefined) return null;
  if (typeof v === 'number') return round2(v);
  const s = String(v).replace(/[€\s]/g, '');
  const n = parseFloat(s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s);
  return isFinite(n) ? round2(n) : null;
}

function rowToEntry(row: unknown[], i: number): Entry | null {
  const v = (c: string) => row[colIndex[c]];
  const rawDate = v('Date');
  const date = typeof rawDate === 'number' ? fromSerial(rawDate) : parseDate(String(rawDate ?? ''));
  if (!date) return null;
  return {
    id: 'x' + i + '-' + date,
    date,
    person: String(v('Person') ?? '').trim(),
    category: String(v('Expense Category') ?? '').trim(),
    via: String(v('Spent Via') ?? '').trim(),
    received: num(v('Amount Received')),
    spent: num(v('Amount Spent')),
    note: String(v('Place / Note') ?? '').trim(),
  };
}

function entryToRow(e: Entry): unknown[] {
  const row: unknown[] = new Array(colCount).fill('');
  const set = (c: string, val: unknown) => {
    if (colIndex[c] !== undefined) row[colIndex[c]] = val;
  };
  set('Date', toSerial(e.date));
  set('Day', dayName(e.date));
  set('Person', e.person);
  set('Expense Category', e.category);
  set('Spent Via', e.via);
  set('Amount Received', e.received ?? '');
  set('Amount Spent', e.spent ?? '');
  set('Place / Note', e.note || '');
  return row;
}

const same = (a: Entry, b: Entry) =>
  a.date === b.date && a.person === b.person && a.category === b.category && a.via === b.via &&
  (a.received ?? null) === (b.received ?? null) && (a.spent ?? null) === (b.spent ?? null) && (a.note || '') === (b.note || '');

// ---------- table operations ----------

const T = () => `/tables/${encodeURIComponent(config.table)}`;

async function readRows(): Promise<unknown[][]> {
  const base = await wb();
  const [head, body] = await Promise.all([
    g<{ values: unknown[][] }>(`${base}${T()}/headerRowRange?$select=values`),
    g<{ values: unknown[][] }>(`${base}${T()}/dataBodyRange?$select=values`),
  ]);
  const h = head.values[0].map((x) => String(x).trim());
  colCount = h.length;
  colIndex = {};
  h.forEach((name, i) => (colIndex[name] = i));
  const missing = COLS.filter((c) => colIndex[c] === undefined);
  if (missing.length) throw new Error(`Excel table "${config.table}" is missing column(s): ${missing.join(', ')}`);
  // a new, empty Excel table has one blank data row: the first entry is written into it
  const blank = (r: unknown[]) => !r.some((c) => c !== '' && c !== null);
  blankFirstRow = body.values.length === 1 && blank(body.values[0]);
  return body.values.filter((r) => !blank(r));
}

export async function loadEntries(): Promise<Entry[]> {
  let rows: unknown[][];
  try {
    rows = await readRows();
  } catch (e) {
    // the workbook was replaced (new item id): look it up again by its path
    if ((e as { status?: number }).status !== 404 || !ids) throw e;
    ids = null;
    localStorage.removeItem('fea.graphIds');
    rows = await readRows();
  }
  const out: Entry[] = [];
  rows.forEach((r, i) => {
    const e = rowToEntry(r, i);
    if (e) out.push(e);
  });
  return out;
}

let blankFirstRow = false;

export async function addEntry(e: Entry) {
  const base = await wb();
  if (blankFirstRow) {
    await g(`${base}${T()}/rows/itemAt(index=0)`, { method: 'PATCH', body: JSON.stringify({ values: [entryToRow(e)] }) });
    blankFirstRow = false;
    return;
  }
  await g(`${base}${T()}/rows`, { method: 'POST', body: JSON.stringify({ values: [entryToRow(e)] }) });
}

/** re-read the table and find the first row equal to the entry (all eight values) */
async function findIndex(e: Entry): Promise<number> {
  const rows = await readRows();
  for (let i = 0; i < rows.length; i++) {
    const r = rowToEntry(rows[i], i);
    if (r && same(r, e)) return i;
  }
  throw new Error('Entry not found in Excel – it may have been changed by someone else. Sync and try again.');
}

export async function updateEntry(old: Entry, next: Entry) {
  const base = await wb();
  const i = await findIndex(old);
  await g(`${base}${T()}/rows/itemAt(index=${i})`, { method: 'PATCH', body: JSON.stringify({ values: [entryToRow(next)] }) });
}

export async function deleteEntry(e: Entry) {
  const base = await wb();
  const i = await findIndex(e);
  await g(`${base}${T()}/rows/itemAt(index=${i})`, { method: 'DELETE' });
}

// ---------- list sheets: Categories, People, Payment methods, Settings ----------
// Each is an Excel table on its own sheet. Rows can be typed in Excel or added from the app.

export const LISTS = {
  categories: { table: 'Categories', cols: ['Category', 'Colour', 'Favourite'] },
  people: { table: 'People', cols: ['Person', 'Colour'] },
  vias: { table: 'PaymentMethods', cols: ['Spent Via'] },
  settings: { table: 'Settings', cols: ['Setting', 'Value'] },
} as const;
export type ListName = keyof typeof LISTS;

export const SETTING_KEYS = { savingsTarget: 'Savings target %', salaryNextMonth: 'Salary counts for next month' } as const;

interface TableData { head: string[]; rows: unknown[][]; blankFirst: boolean }

async function readTable(table: string): Promise<TableData | null> {
  const base = await wb();
  const t = `/tables/${encodeURIComponent(table)}`;
  try {
    const [head, body] = await Promise.all([
      g<{ values: unknown[][] }>(`${base}${t}/headerRowRange?$select=values`),
      g<{ values: unknown[][] }>(`${base}${t}/dataBodyRange?$select=values`),
    ]);
    const blank = (r: unknown[]) => !r.some((c) => c !== '' && c !== null);
    return {
      head: head.values[0].map((x) => String(x).trim()),
      rows: body.values.filter((r) => !blank(r)),
      blankFirst: body.values.length === 1 && blank(body.values[0]),
    };
  } catch (e) {
    if ((e as { status?: number }).status === 404) return null; // sheet/table not there
    throw e;
  }
}

const str = (v: unknown) => String(v ?? '').trim();
const yes = (v: unknown) => /^(yes|y|true|1|ja|★)$/i.test(str(v));

export interface Lists {
  categories?: { name: string; color: string; fav: boolean }[];
  people?: { name: string; color: string }[];
  vias?: string[];
  savingsTarget?: number;
  salaryNextMonth?: boolean;
}

export async function loadLists(): Promise<Lists> {
  const [c, p, v, st] = await Promise.all([
    readTable(LISTS.categories.table), readTable(LISTS.people.table), readTable(LISTS.vias.table), readTable(LISTS.settings.table),
  ]);
  const out: Lists = {};
  const col = (d: TableData, name: string) => d.head.indexOf(name);
  if (c) {
    const [n, k, f] = ['Category', 'Colour', 'Favourite'].map((x) => col(c, x));
    out.categories = c.rows.map((r) => ({ name: str(r[n]), color: k >= 0 ? str(r[k]) : '', fav: f >= 0 && yes(r[f]) })).filter((x) => x.name);
  }
  if (p) {
    const [n, k] = ['Person', 'Colour'].map((x) => col(p, x));
    out.people = p.rows.map((r) => ({ name: str(r[n]), color: k >= 0 ? str(r[k]) : '' })).filter((x) => x.name);
  }
  if (v) {
    const n = col(v, 'Spent Via');
    out.vias = v.rows.map((r) => str(r[n >= 0 ? n : 0])).filter(Boolean);
  }
  if (st) {
    const [n, k] = ['Setting', 'Value'].map((x) => col(st, x));
    for (const r of st.rows) {
      const key = str(r[n]);
      if (key === SETTING_KEYS.savingsTarget) {
        const num = parseFloat(str(r[k]).replace('%', '').replace(',', '.'));
        if (isFinite(num)) out.savingsTarget = num <= 1 ? Math.round(num * 100) : Math.round(num);
      }
      if (key === SETTING_KEYS.salaryNextMonth) out.salaryNextMonth = yes(r[k]);
    }
  }
  return out;
}

function toRow(head: string[], rec: Record<string, unknown>): unknown[] {
  return head.map((h) => (h in rec ? rec[h] : ''));
}

/** add a row, or change the first row whose first column equals `key` */
export async function upsertListRow(list: ListName, rec: Record<string, unknown>) {
  const { table, cols } = LISTS[list];
  const d = await readTable(table);
  if (!d) throw new Error(`The Excel file has no "${table}" table`);
  const base = await wb();
  const t = `/tables/${encodeURIComponent(table)}`;
  const keyCol = d.head.indexOf(cols[0]);
  const key = str(rec[cols[0]]).toLowerCase();
  const i = d.rows.findIndex((r) => str(r[keyCol]).toLowerCase() === key);
  if (i >= 0) {
    const merged: Record<string, unknown> = Object.fromEntries(d.head.map((h, j) => [h, d.rows[i][j]]));
    Object.assign(merged, rec);
    // rows were filtered for blanks; a blank first row shifts the index by one
    const idx = i + (d.blankFirst ? 1 : 0);
    await g(`${base}${t}/rows/itemAt(index=${idx})`, { method: 'PATCH', body: JSON.stringify({ values: [toRow(d.head, merged)] }) });
  } else if (d.blankFirst) {
    await g(`${base}${t}/rows/itemAt(index=0)`, { method: 'PATCH', body: JSON.stringify({ values: [toRow(d.head, rec)] }) });
  } else {
    await g(`${base}${t}/rows`, { method: 'POST', body: JSON.stringify({ values: [toRow(d.head, rec)] }) });
  }
}
