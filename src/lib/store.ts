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
      emit({ sync: { ...state.sync, state: 'error', error: (e as Error).message } });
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

async function flushOutbox() {
  while (state.outbox.length) {
    const op = state.outbox[0];
    await runOp(op);
    emit({ outbox: state.outbox.slice(1) });
    if (op.type !== 'delete') emit({ entries: state.entries.map((e) => (e.id === op.entry.id ? { ...e, pending: false } : e)) });
    persist();
  }
}

/** optimistic write: screen updates at once, Excel follows */
async function write(op: Op) {
  if (demoMode) {
    persist();
    return;
  }
  emit({ outbox: [...state.outbox, op] });
  persist();
  if (syncing) await syncing.catch(() => undefined);
  try {
    emit({ sync: { ...state.sync, state: 'syncing' } });
    await flushOutbox();
    emit({ sync: { state: 'idle', last: Date.now() } });
    persist();
  } catch (e) {
    emit({
      sync: { ...state.sync, state: 'error', error: (e as Error).message },
      toast: { msg: 'Saved on this device – will write to Excel when back online', kind: 'error' },
    });
  }
}

const strip = (e: Entry): Entry => {
  const { pending: _p, ...rest } = e;
  return rest as Entry;
};

export function addEntry(e: Entry) {
  const entry = { ...strip(e), id: e.id || newId(), pending: !demoMode };
  emit({ entries: sortEntries([...state.entries, entry]) });
  if (entry.category && kindIsExpense(entry)) bumpRecent(entry.category);
  return write({ type: 'add', entry: strip(entry) });
}

export function updateEntry(old: Entry, next: Entry) {
  const entry = { ...strip(next), id: old.id, pending: !demoMode };
  emit({ entries: sortEntries(state.entries.map((e) => (e.id === old.id ? entry : e))) });
  // if the old row is still waiting to be added, just change the queued add
  const queued = state.outbox.findIndex((o) => o.type === 'add' && o.entry.id === old.id);
  if (queued > 0) {
    const ob = [...state.outbox];
    ob[queued] = { type: 'add', entry: strip(entry) };
    emit({ outbox: ob });
    persist();
    return Promise.resolve();
  }
  return write({ type: 'update', old: strip(old), entry: strip(entry) });
}

export function deleteEntry(e: Entry) {
  emit({ entries: state.entries.filter((x) => x.id !== e.id) });
  const queued = state.outbox.findIndex((o) => o.type === 'add' && o.entry.id === e.id);
  if (queued > 0) {
    emit({ outbox: state.outbox.filter((_, i) => i !== queued) });
    persist();
    return Promise.resolve();
  }
  return write({ type: 'delete', entry: strip(e) });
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
  toastTimer = setTimeout(() => emit({ toast: null }), undo ? 6000 : 3500);
}
export const closeToast = () => emit({ toast: null });

export function resetDemo() {
  emit({ entries: sampleEntries(), settings: defaultSettings() });
  set(K + 'settings', state.settings);
  persist();
}
