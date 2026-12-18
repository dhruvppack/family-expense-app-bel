import { useMemo } from 'react';
import type { Entry } from '../lib/types';
import type { Mode, Period } from '../lib/rules';
import { addMonths, monthLabel, todayISO } from '../lib/dates';
import { Icon, Select } from './ui';

/** months (newest first) that have data, always including the current one */
export function useMonths(entries: Entry[]): string[] {
  return useMemo(() => {
    const s = new Set<string>(entries.map((e) => e.date.slice(0, 7)));
    s.add(todayISO().slice(0, 7));
    const cur = todayISO().slice(0, 7);
    return [...s].filter((k) => k <= cur).sort().reverse();
  }, [entries]);
}
export function useYears(entries: Entry[]): string[] {
  return useMemo(() => {
    const s = new Set<string>(entries.map((e) => e.date.slice(0, 4)));
    s.add(todayISO().slice(0, 4));
    const cur = todayISO().slice(0, 4);
    return [...s].filter((k) => k <= cur).sort().reverse();
  }, [entries]);
}

export function PeriodPicker({ period, setPeriod, months, years }: { period: Period; setPeriod: (p: Period) => void; months: string[]; years: string[] }) {
  const list = period.mode === 'month' ? months : years;
  const i = list.indexOf(period.key);
  const step = (d: number) => {
    // list is newest first: "previous" = older = higher index
    if (period.mode === 'month') setPeriod({ mode: 'month', key: addMonths(period.key, d) });
    else setPeriod({ mode: 'year', key: String(+period.key + d) });
  };
  const atNewest = i === 0;
  const atOldest = i === list.length - 1;
  return (
    <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
      <button type="button" className="ibtn" aria-label="Previous period" onClick={() => step(-1)} disabled={atOldest}><Icon n="left" /></button>
      <Select
        label="Choose period"
        bold
        value={period.key}
        onChange={(v) => setPeriod({ mode: period.mode, key: v })}
        options={list.map((k) => [k, period.mode === 'month' ? monthLabel(k) : k])}
        style={{ minWidth: period.mode === 'month' ? 160 : 90 }}
      />
      <button type="button" className="ibtn" aria-label="Next period" onClick={() => step(1)} disabled={atNewest}><Icon n="right" /></button>
    </div>
  );
}

export function loadPeriod(storeKey: string): Period {
  try {
    const p = JSON.parse(sessionStorage.getItem(storeKey) || '');
    if (p && (p.mode === 'month' || p.mode === 'year')) return p;
  } catch { /* none */ }
  return { mode: 'month', key: todayISO().slice(0, 7) };
}

export function switchMode(p: Period, mode: Mode): Period {
  if (mode === p.mode) return p;
  const today = todayISO();
  if (mode === 'year') return { mode, key: p.key.slice(0, 4) };
  return { mode, key: p.key === today.slice(0, 4) ? today.slice(0, 7) : `${p.key}-12` };
}
