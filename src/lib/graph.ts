// Microsoft sign-in (MSAL, redirect flow – works in an installed Home Screen app)
// and the Excel connector (Microsoft Graph workbook API). No server in between.
import { createStandardPublicClientApplication, InteractionRequiredAuthError, type AccountInfo, type IPublicClientApplication } from '@azure/msal-browser';
import { config } from '../config';
import type { Entry, Settings } from './types';
import { dayName, fromSerial, parseDate, toSerial } from './dates';
import { round2 } from './format';

const SCOPES = ['User.Read', 'Sites.ReadWrite.All'];
const G = 'https://graph.microsoft.com/v1.0';

let pca: IPublicClientApplication | null = null;
let account: AccountInfo | null = null;

export async function initAuth(): Promise<AccountInfo | null> {
  const app = await createStandardPublicClientApplication({
    auth: {
      clientId: config.clientId,
      authority: `https://login.microsoftonline.com/${config.tenantId}`,
      redirectUri: window.location.origin + '/',
    },
    cache: { cacheLocation: 'localStorage' },
  });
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
  await pca!.logoutRedirect({ account: account ?? undefined, postLogoutRedirectUri: window.location.origin + '/' });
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

interface Ids { siteId: string; itemId: string; webUrl: string; name: string }
let ids: Ids | null = null;

async function wb(): Promise<string> {
  if (!ids) {
    const cached = localStorage.getItem('fea.graphIds');
    if (cached) ids = JSON.parse(cached);
  }
  if (!ids) {
    if (!config.spHost) throw new Error('SharePoint host is not configured (VITE_SP_HOST)');
    const site = await g<{ id: string }>(`/sites/${config.spHost}:${config.sitePath}`);
    const path = config.filePath.split('/').map(encodeURIComponent).join('/');
    const item = await g<{ id: string; webUrl: string; name: string }>(`/sites/${site.id}/drive/root:/${path}`);
    ids = { siteId: site.id, itemId: item.id, webUrl: item.webUrl, name: item.name };
    localStorage.setItem('fea.graphIds', JSON.stringify(ids));
  }
  return `/sites/${ids.siteId}/drive/items/${ids.itemId}/workbook`;
}

export function fileInfo() {
  return ids ? { webUrl: ids.webUrl, name: ids.name, path: `${config.sitePath} › Shared Documents › ${config.filePath}` } : null;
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
  const rows = await readRows();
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

// ---------- settings sheet (A1 label, B1 JSON) ----------

export async function loadSettings(): Promise<Partial<Settings> | null> {
  const base = await wb();
  try {
    const r = await g<{ values: unknown[][] }>(`${base}/worksheets/${encodeURIComponent(config.settingsSheet)}/range(address='B1')?$select=values`);
    const s = String(r.values?.[0]?.[0] ?? '');
    return s ? JSON.parse(s) : null;
  } catch (e) {
    if ((e as { status?: number }).status === 404) return null;
    throw e;
  }
}

export async function saveSettings(s: Settings) {
  const base = await wb();
  const sheet = encodeURIComponent(config.settingsSheet);
  const body = JSON.stringify({ values: [['App settings (JSON) – edited by the app', JSON.stringify(s)]] });
  try {
    await g(`${base}/worksheets/${sheet}/range(address='A1:B1')`, { method: 'PATCH', body });
  } catch (e) {
    if ((e as { status?: number }).status !== 404) throw e;
    await g(`${base}/worksheets/add`, { method: 'POST', body: JSON.stringify({ name: config.settingsSheet }) });
    await g(`${base}/worksheets/${sheet}/range(address='A1:B1')`, { method: 'PATCH', body });
  }
}
