// App state: local cache first (instant screens), Excel in the background.
import { useSyncExternalStore } from 'react';
import { get, set } from 'idb-keyval';
import { demoMode } from '../config';
import type { Entry, Settings } from './types';
import { defaultSettings, colorFor } from './defaults';
import { sampleEntries } from './seed';
// MSAL + Graph are only loaded when needed (not in demo mode) – keeps the first load small
const G = () => import('./graph');

type Op =
  | { type: 'add'; entry: Entry }
  | { type: 'update'; old: Entry; entry: Entry }
  | { type: 'delete'; entry: Entry };

export interface Toast {
  msg: string;
  undo?: () => void;
  kind?: 'ok' | 'error';
}

export interface State {
  status: 'loading' | 'signedOut' | 'ready';
  user: { name: string; email: string } | null;
  entries: Entry[];
  settings: Settings;
  sync: { state: 'idle' | 'syncing' | 'error'; last: number | null; error?: string };
  outbox: Op[];
  toast: Toast | null;
  authError: string | null;
}

let state: State = {
  status: 'loading',
  user: null,
  entries: [],
  settings: defaultSettings(),
  sync: { state: 'idle', last: null },
  outbox: [],
  toast: null,
  authError: null,
};

const subs = new Set<() => void>();
function emit(patch: Partial<State>) {
  state = { ...state, ...patch };
  subs.forEach((f) => f());
}
export const getState = () => state;
export function useStore<T>(sel: (s: State) => T): T {
  return useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    () => sel(state),
  );
}

const K = demoMode ? 'demo.' : 'fea.';
const sortEntries = (a: Entry[]) => [...a].sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : 0));
let uid = Date.now();
export const newId = () => 'n' + (uid++).toString(36);

function persist() {
  set(K + 'entries', state.entries);
  set(K + 'outbox', state.outbox);
  set(K + 'syncLast', state.sync.last);
}

// ---------- boot ----------

export async function boot() {
  const [entries, settings, outbox, last] = await Promise.all([
    get<Entry[]>(K + 'entries'),
    get<Settings>(K + 'settings'),
    get<Op[]>(K + 'outbox'),
    get<number>(K + 'syncLast'),
  ]);
  const st = { ...defaultSettings(), ...(settings || {}) };
  applyTheme(st.theme);
  emit({ settings: st, entries: entries || [], outbox: outbox || [], sync: { state: 'idle', last: last ?? null } });

  if (demoMode) {
    const signed = localStorage.getItem('demo.signedIn') === '1';
    if (!entries?.length) {
      emit({ entries: sampleEntries() });
      persist();
    }
    emit({ status: signed ? 'ready' : 'signedOut', user: signed ? { name: 'Dhruv', email: 'demo mode' } : null });
    return;
  }

  // returning user: show the cached data straight away, verify the sign-in in the background
  const known = localStorage.getItem('fea.user');
  if (known && entries?.length) emit({ status: 'ready', user: JSON.parse(known) });
  try {
    const acc = await (await G()).initAuth();
    if (!acc) {
      localStorage.removeItem('fea.user');
      return emit({ status: 'signedOut', user: null });
    }
    const user = { name: acc.name || acc.username, email: acc.username };
    localStorage.setItem('fea.user', JSON.stringify(user));
    emit({ status: 'ready', user });
    sync();
  } catch (e) {
    const err = e as { errorCode?: string; errorMessage?: string; message?: string };
    localStorage.removeItem('fea.user');
    emit({ status: 'signedOut', user: null, authError: [err.errorCode, err.errorMessage || err.message].filter(Boolean).join(' – ').slice(0, 400) });
  }
}

export async function signIn() {
  if (demoMode) {
    localStorage.setItem('demo.signedIn', '1');
    emit({ status: 'ready', user: { name: 'Dhruv', email: 'demo mode' } });
    return;
  }
  emit({ authError: null });
  try {
    await (await G()).signIn();
  } catch (e) {
    const err = e as { errorCode?: string; errorMessage?: string; message?: string };
    emit({ authError: [err.errorCode, err.errorMessage || err.message].filter(Boolean).join(' – ').slice(0, 400) });
  }
}

export async function signOut() {
  if (demoMode) {
    localStorage.removeItem('demo.signedIn');
    emit({ status: 'signedOut', user: null });
    return;
  }
  localStorage.removeItem('fea.user');
  await (await G()).signOut();
}

/** person chip that matches the signed-in user (default for new entries) */
export function defaultPerson(): string {
  const first = (state.user?.name || '').split(/\s+/)[0].toLowerCase();
  const p = state.settings.people.find((x) => x.name.toLowerCase() === first);
  return p?.name || state.settings.people[0]?.name || '';
}

// ---------- sync ----------

let syncing: Promise<void> | null = null;

export function sync(): Promise<void> {
  if (demoMode) {
    emit({ sync: { state: 'idle', last: Date.now() } });
    persist();
    return Promise.resolve();
  }
  if (syncing) return syncing;
  syncing = (async () => {
    emit({ sync: { ...state.sync, state: 'syncing' } });
    try {
      await flushOutbox();
      const [entries, lists] = await Promise.all([G().then((g) => g.loadEntries()), G().then((g) => g.loadLists())]);
      // keep any entries still waiting to be written
      const pending = state.entries.filter((e) => e.pending);
      emit({ entries: sortEntries([...entries, ...pending]), sync: { state: 'idle', last: Date.now() } });
      emit({ settings: mergeCategories(applyLists(state.settings, lists)) });
      set(K + 'settings', state.settings);
      persist();
    } catch (e) {
      emit({ sync: { ...state.sync, state: 'error', error: friendlyError(e) } });
    } finally {
      syncing = null;
    }
  })();
  return syncing;
}

/** lists typed in the Excel sheets are the source of truth for categories, people and payment methods */
function applyLists(s: Settings, l: import('./graph').Lists): Settings {
  const next = { ...s };
  if (l.categories?.length) {
    const used = new Set<string>();
    next.categories = l.categories.map((c) => {
      const color = /^#[0-9a-f]{6}$/i.test(c.color) ? c.color : colorFor(c.name, used);
      used.add(color);
      return { name: c.name, color, fav: c.fav };
    });
  }
  if (l.people?.length) {
    const old = new Map(s.people.map((p) => [p.name, p.color]));
    next.people = l.people.map((p) => ({ name: p.name, color: /^#[0-9a-f]{6}$/i.test(p.color) ? p.color : old.get(p.name) || '#6E7F99' }));
  }
  if (l.vias?.length) next.vias = l.vias;
  if (l.savingsTarget !== undefined) next.savingsTarget = l.savingsTarget;
  if (l.salaryNextMonth !== undefined) next.salaryNextMonth = l.salaryNextMonth;
  return next;
}

/** categories / payment methods / people used in entries but missing from the lists get added */
function mergeCategories(s: Settings): Settings {
  const cats = [...s.categories];
  const used = new Set(cats.map((c) => c.color));
  const vias = [...s.vias];
  const people = [...s.people];
  for (const e of state.entries) {
    if (e.category && !cats.some((c) => c.name === e.category)) {
      const color = colorFor(e.category, used);
      used.add(color);
      cats.push({ name: e.category, color });
    }
    if (e.via && !vias.includes(e.via)) vias.push(e.via);
    if (e.person && !people.some((p) => p.name === e.person)) people.push({ name: e.person, color: '#6E7F99' });
  }
  return { ...s, categories: cats, vias, people };
}

async function runOp(op: Op) {
  if (op.type === 'add') await (await G()).addEntry(op.entry);
  else if (op.type === 'update') await (await G()).updateEntry(op.old, op.entry);
  else await (await G()).deleteEntry(op.entry);
}

/** plain-language reason why Excel refused a change */
export function friendlyError(e: unknown): string {
  const err = e as { status?: number; message?: string; name?: string };
  if (!navigator.onLine || err.name === 'TypeError') return 'No internet connection';
  if (err.status === 423) return 'The Excel file is open (locked) – close it in Excel and try again';
  if (err.status === 401 || err.status === 403) return 'No access – sign out and sign in again';
  if (err.status === 404) return 'Excel file or table not found – check the file in SharePoint';
  if (err.status === 429 || err.status === 503 || err.status === 504) return 'Microsoft is busy – try again in a moment';
  return err.message || 'Unknown error';
}

/** changes queued by an older version of the app: try once, never let one block the others */
async function flushOutbox() {
  if (!state.outbox.length) return;
  const ops = state.outbox;
  emit({ outbox: [] });
  let failed = 0;
  for (const op of ops) {
    try {
      await runOp(op);
    } catch {
      failed++;
    }
  }
  persist();
  if (failed) toast(`${failed} older change(s) could not be written to Excel and were skipped`, 'error');
}

/** write one change to Excel; throws a plain-language error so the screen can say "not saved" */
async function write(op: Op) {
  if (demoMode) {
    persist();
    return;
  }
  if (syncing) await syncing.catch(() => undefined);
  emit({ sync: { ...state.sync, state: 'syncing' } });
  try {
    await runOp(op);
    emit({ sync: { state: 'idle', last: Date.now() } });
    persist();
  } catch (e) {
    const msg = friendlyError(e);
    emit({ sync: { ...state.sync, state: 'error', error: msg } });
    throw new Error(msg);
  }
}

const strip = (e: Entry): Entry => {
  const { pending: _p, ...rest } = e;
  return rest as Entry;
};

/** add an entry; resolves when it is in Excel, rejects (and removes it again) when it is not */
export async function addEntry(e: Entry) {
  const entry = { ...strip(e), id: e.id || newId(), pending: !demoMode };
  emit({ entries: sortEntries([...state.entries, entry]) });
  try {
    await write({ type: 'add', entry: strip(entry) });
  } catch (err) {
    emit({ entries: state.entries.filter((x) => x.id !== entry.id) });
    persist();
    throw err;
  }
  emit({ entries: state.entries.map((x) => (x.id === entry.id ? { ...x, pending: false } : x)) });
  if (entry.category && kindIsExpense(entry)) bumpRecent(entry.category);
  persist();
}

export async function updateEntry(old: Entry, next: Entry) {
  const entry = { ...strip(next), id: old.id, pending: !demoMode };
  emit({ entries: sortEntries(state.entries.map((e) => (e.id === old.id ? entry : e))) });
  try {
    await write({ type: 'update', old: strip(old), entry: strip(entry) });
  } catch (err) {
    emit({ entries: sortEntries(state.entries.map((e) => (e.id === old.id ? old : e))) });
    persist();
    throw err;
  }
  emit({ entries: state.entries.map((x) => (x.id === entry.id ? { ...x, pending: false } : x)) });
  persist();
}

export async function deleteEntry(e: Entry) {
  emit({ entries: state.entries.filter((x) => x.id !== e.id) });
  try {
    await write({ type: 'delete', entry: strip(e) });
  } catch (err) {
    emit({ entries: sortEntries([...state.entries, e]) });
    persist();
    throw err;
  }
  persist();
}

function kindIsExpense(e: Entry) {
  return !['Salary Received', 'Parentia', 'Sodexo', 'Monizze', 'ECO Cheques', 'Received'].includes(e.category);
}

function bumpRecent(cat: string) {
  const recent = [cat, ...state.settings.recent.filter((c) => c !== cat)].slice(0, 6);
  emit({ settings: { ...state.settings, recent } });
  set(K + 'settings', state.settings);
}

// ---------- settings ----------

/** change settings; list changes are written to their Excel sheet right away */
export function updateSettings(patch: Partial<Settings>) {
  const prev = state.settings;
  emit({ settings: { ...prev, ...patch } });
  if (patch.theme) applyTheme(patch.theme);
  set(K + 'settings', state.settings);
  if (demoMode) return;
  const next = state.settings;
  const jobs: [import('./graph').ListName, Record<string, unknown>][] = [];
  if (patch.categories) {
    for (const c of next.categories) {
      const o = prev.categories.find((x) => x.name === c.name);
      if (!o || o.color !== c.color || !!o.fav !== !!c.fav) jobs.push(['categories', { Category: c.name, Colour: c.color, Favourite: c.fav ? 'Yes' : 'No' }]);
    }
  }
  if (patch.people) {
    for (const p of next.people) {
      const o = prev.people.find((x) => x.name === p.name);
      if (!o || o.color !== p.color) jobs.push(['people', { Person: p.name, Colour: p.color }]);
    }
  }
  if (patch.vias) for (const v of next.vias) if (!prev.vias.includes(v)) jobs.push(['vias', { 'Spent Via': v }]);
  if (patch.savingsTarget !== undefined && patch.savingsTarget !== prev.savingsTarget) jobs.push(['settings', { Setting: 'Savings target %', Value: next.savingsTarget }]);
  if (patch.salaryNextMonth !== undefined && patch.salaryNextMonth !== prev.salaryNextMonth) jobs.push(['settings', { Setting: 'Salary counts for next month', Value: next.salaryNextMonth ? 'Yes' : 'No' }]);
  if (!jobs.length) return;
  listQueue = listQueue.then(async () => {
    const g = await G();
    for (const [list, rec] of jobs) await g.upsertListRow(list, rec);
  }).catch((e) => toast('Not saved to Excel: ' + (e as Error).message, 'error'));
}
let listQueue: Promise<void> = Promise.resolve();

export function applyTheme(t: Settings['theme']) {
  const dark = t === 'dark' || (t === 'system' && window.matchMedia?.('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
}

// ---------- toast ----------

let toastTimer: ReturnType<typeof setTimeout> | undefined;
export function toast(msg: string, kind: Toast['kind'] = 'ok', undo?: () => void) {
  clearTimeout(toastTimer);
  emit({ toast: { msg, kind, undo } });
  toastTimer = setTimeout(() => emit({ toast: null }), kind === 'error' ? 9000 : undo ? 6000 : 3500);
}
export const closeToast = () => emit({ toast: null });

export function resetDemo() {
  emit({ entries: sampleEntries(), settings: defaultSettings() });
  set(K + 'settings', state.settings);
  persist();
}
