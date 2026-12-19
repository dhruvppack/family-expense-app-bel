import { useEffect, useMemo, useState } from 'react';
import { demoMode } from '../config';
import { useStore } from '../lib/store';
import type { Entry, Range } from '../lib/types';
import { FIXED_VIA, inRange, isIncome, net, pctChange, summarize, type Summary } from '../lib/rules';
import { MON3, MONTHS, clampDay, daysBetween, daysInMonth, fmtDate, iso, monthRange, parts, todayISO, weekday } from '../lib/dates';
import { eur, eurK, pct } from '../lib/format';
import { Card, Delta, Icon, Seg, Select, Sheet, go, useCatColor, usePersonColor, usePhone } from '../components/ui';
import { useYears } from '../components/period';
import { INCOME_CATS } from '../lib/rules';

const INCOME_NAMES = INCOME_CATS.map((c) => c.cat);

type Lens = 'inout' | 'yoy' | 'fv';
type PeriodSel = { kind: 'year' } | { kind: 'month'; m: number } | { kind: 'quarter'; q: number } | { kind: 'custom'; from: string; to: string };

/** the chosen period inside a year, never past today */
function periodRange(y: number, p: PeriodSel, today: string): Range {
  let start = iso(y, 1, 1);
  let end = iso(y, 12, 31);
  if (p.kind === 'month') { const r = monthRange(`${y}-${String(p.m).padStart(2, '0')}`); start = r.start; end = r.end; }
  if (p.kind === 'quarter') { start = iso(y, p.q * 3 - 2, 1); end = monthRange(`${y}-${String(p.q * 3).padStart(2, '0')}`).end; }
  if (p.kind === 'custom') { start = p.from < p.to ? p.from : p.to; end = p.from < p.to ? p.to : p.from; }
  if (end > today) end = today;
  if (start > end) start = end;
  return { start, end };
}
interface SavedFilters {
  year?: string; who?: string; lens?: Lens; selMonth?: number; selCat?: string | null;
  heatSort?: 'big' | 'change'; per?: PeriodSel; cats?: string[]; vias?: string[];
}
const FILTER_KEY = (demoMode ? 'demo.' : 'fea.') + 'reportFilters';
function loadFilters(): SavedFilters {
  try {
    const f = JSON.parse(localStorage.getItem(FILTER_KEY) || '{}') as SavedFilters;
    // a custom range belongs to its year; drop it if it no longer fits
    if (f.per?.kind === 'custom' && (!f.year || !f.per.from?.startsWith(f.year))) f.per = { kind: 'year' };
    return f && typeof f === 'object' ? f : {};
  } catch {
    return {};
  }
}
function saveFilters(f: SavedFilters) {
  try { localStorage.setItem(FILTER_KEY, JSON.stringify(f)); } catch { /* private mode: not remembered */ }
}

/** same dates n years earlier (29 Feb → 28 Feb) */
function shiftYear(r: Range, n: number): Range {
  const sh = (d: string) => { const [y, m, dd] = parts(d); return clampDay(y + n, m, dd); };
  return { start: sh(r.start), end: sh(r.end) };
}
const HOLIDAY = 'Holiday Trip';
const MONEY = '#7CC7A0';

function heat(r: number, v: number): [string, string] {
  if (v < 0.5) return ['var(--thead)', '#8A94A0'];
  if (r < 0.6) return ['#E3F2EF', '#33404D'];
  if (r < 0.9) return ['#BFE3DC', '#15202B'];
  if (r < 1.15) return ['#8FCFC3', '#15202B'];
  if (r < 1.6) return ['#3FA597', '#FFFFFF'];
  return ['#0F6E66', '#FFFFFF'];
}

export default function Reports() {
  const entries = useStore((s) => s.entries);
  const settings = useStore((s) => s.settings);
  const phone = usePhone();
  const catColor = useCatColor();
  const personColor = usePersonColor();
  const today = todayISO();
  const years = useYears(entries);

  // filters are remembered on this device and come back the next time Reports opens
  const [saved0] = useState(loadFilters);
  const [year, setYear] = useState(saved0.year || today.slice(0, 4));
  const [who, setWho] = useState<string>(saved0.who || '');
  const [lens, setLens] = useState<Lens>(saved0.lens || 'inout');
  const [selMonthRaw, setSelMonth] = useState<number>(() => saved0.selMonth || +today.slice(5, 7));
  const [selCat, setSelCat] = useState<string | null>(saved0.selCat || null);
  const [heatSort, setHeatSort] = useState<'big' | 'change'>(saved0.heatSort || 'big');
  const [heatAll, setHeatAll] = useState(false);

  const [per, setPer] = useState<PeriodSel>(saved0.per || { kind: 'year' });
  const [cats, setCats] = useState<string[]>(saved0.cats || []);
  const [vias, setVias] = useState<string[]>(saved0.vias || []);
  useEffect(() => {
    saveFilters({ year, who, lens, selMonth: selMonthRaw, selCat, heatSort, per, cats, vias });
  }, [year, who, lens, selMonthRaw, selCat, heatSort, per, cats, vias]);

  const person = who || null;
  // chosen period inside the chosen year (never past today) and the same days one year earlier
  const yr = useMemo(() => periodRange(+year, per, today), [year, per, today]);
  const lyr = useMemo(() => shiftYear(yr, -1), [yr]);
  const mRange = (m: number): Range | null => {
    const r = monthRange(`${year}-${String(m).padStart(2, '0')}`);
    const start = r.start > yr.start ? r.start : yr.start;
    const end = r.end < yr.end ? r.end : yr.end;
    return start <= end ? { start, end } : null;
  };
  const active = MON3.map((_, i) => !!mRange(i + 1));
  const firstM = active.indexOf(true) + 1;
  const lastM = active.lastIndexOf(true) + 1;
  const filtered = cats.length > 0 || vias.length > 0;
  const opts = { salaryNextMonth: settings.salaryNextMonth };
  const effLens: Lens = person && lens === 'inout' ? 'yoy' : lens;

  const d = useMemo(() => {
    const y = +year;
    const pass = (e: Entry) => isIncome(e) || ((!cats.length || cats.includes(e.category)) && (!vias.length || vias.includes(e.via)));
    const all = entries.filter((e) => e.date >= iso(y - 2, 12, 1));
    const rel = filtered ? all.filter(pass) : all;
    const S = summarize(rel, yr, { ...opts, person });
    const L = summarize(rel, lyr, { ...opts, person });
    // F = family spending with the same category / payment filters; A = everything (money in and saved)
    const F = person ? summarize(rel, yr, opts) : S;
    const FL = person ? summarize(rel, lyr, opts) : L;
    const A = filtered || person ? summarize(all, yr, opts) : S;
    const AL = filtered || person ? summarize(all, lyr, opts) : L;
    const empty = summarize([], yr, opts);
    const months: Summary[] = [];
    const lmonths: Summary[] = [];
    const fmonths: Summary[] = [];
    const ffmonths: Summary[] = [];
    for (let m = 1; m <= 12; m++) {
      const r = mRange(m);
      ffmonths.push(r ? summarize(rel, r, opts) : empty);
      months.push(r ? summarize(rel, r, { ...opts, person }) : empty);
      fmonths.push(r ? summarize(all, r, opts) : empty);
      lmonths.push(r ? summarize(rel, shiftYear(r, -1), { ...opts, person }) : empty);
    }
    // length of the period in months (a part-month counts as a fraction)
    const monthsEl = Math.max(0.03, daysBetween(yr.start, yr.end) / (365.25 / 12));
    const yearEntries = rel.filter((e) => !isIncome(e) && inRange(e.date, yr) && (!person || e.person === person));
    return { S, L, F, FL, fam: A, famL: AL, months, lmonths, fmonths, ffmonths, monthsEl, yearEntries };
  }, [entries, year, person, opts.salaryNextMonth, yr.start, yr.end, cats, vias]);

  const { S, L, F, FL, fam, famL, months, lmonths, fmonths, ffmonths: fmonthsF, monthsEl, yearEntries } = d;
  const exportSet = filtered ? entries.filter((e) => (!cats.length || cats.includes(e.category)) && (!vias.length || vias.includes(e.via))) : entries;
  const selMonth = Math.min(Math.max(selMonthRaw, firstM), lastM);
  const saved = fam.money - fam.spent;
  const savedPct = fam.money ? (saved / fam.money) * 100 : 0;
  const avgMonth = monthsEl ? S.spent / monthsEl : 0;
  const catAvg = (cat: string) => (S.byCat.get(cat) || 0) / Math.max(1, monthsEl);
  // a month only partly in the period is compared with the same share of a usual month
  const monthShare = (m: number) => {
    const r = mRange(m);
    return r ? daysBetween(r.start, r.end) / daysInMonth(+year, m) : 0;
  };

  // ---------- insights ----------
  const insights = useMemo(() => {
    const out: { t: string; b: string }[] = [];
    let mi = 0;
    mi = firstM - 1;
    months.forEach((m, i) => { if (active[i] && m.spent > months[mi].spent) mi = i; });
    const mm = months[mi];
    let behind = '', ex = -Infinity;
    mm.byCat.forEach((v, c) => { const x = v - catAvg(c); if (x > ex) { ex = x; behind = c; } });
    out.push({ t: 'Most expensive month', b: mm.spent > 0 ? `${MON3[mi]} – ${eur(mm.spent, { dec: false })}, mostly ${behind} (${eur(mm.byCat.get(behind) || 0, { dec: false })}, ${eur(ex, { sign: true, dec: false })} vs its usual month).` : 'No spending yet this year.' });
    const changes = [...new Set([...S.byCat.keys(), ...L.byCat.keys()])]
      .filter((c) => c !== 'Others' && Math.max(S.byCat.get(c) || 0, L.byCat.get(c) || 0) > 300)
      .map((c) => ({ c, d: (S.byCat.get(c) || 0) - (L.byCat.get(c) || 0), p: pctChange(S.byCat.get(c) || 0, L.byCat.get(c) || 0) }))
      .sort((a, b) => b.d - a.d);
    const up = changes[0];
    const down = changes[changes.length - 1];
    out.push({ t: 'Biggest changes vs last year', b: changes.length ? `${up && up.d > 0 ? `${up.c} grew most (${eur(up.d, { sign: true, dec: false })}${isFinite(up.p) ? `, ${pct(up.p, true)}` : ''})` : 'No category grew'}; ${down && down.d < 0 ? `${down.c} fell most (${eur(down.d, { dec: false })}${isFinite(down.p) ? `, ${pct(down.p)}` : ''})` : 'none fell'}.` : 'Not enough data from last year to compare.' });
    const tgt = settings.savingsTarget;
    out.push({ t: 'Savings rate', b: fam.money ? `${pct(savedPct)} of money in was saved – ${savedPct >= tgt ? `above the ${tgt}% target` : `${Math.round(tgt - savedPct)} pts below the ${tgt}% target`}.` : 'No money in recorded yet.' });
    if (person) out.push({ t: `${person}'s share`, b: `${person} spent ${eur(S.spent, { dec: false })}, ${pct(F.spent ? (S.spent / F.spent) * 100 : 0)} of family spending (${pct(FL.spent ? (L.spent / FL.spent) * 100 : 0)} last year).` });
    else out.push({ t: 'Fixed costs', b: fam.money ? `Fixed costs (Bank Acc) take ${pct((S.fixed / fam.money) * 100)} of money in – ${eur(S.fixed / Math.max(1, monthsEl), { dec: false })} a month.` : `Fixed costs ${eur(S.fixed, { dec: false })}.` });
    return out;
  }, [d, settings.savingsTarget, firstM]);

  // ---------- month chart ----------
  const chartMax = Math.max(1, ...months.map((m, i) => (effLens === 'inout' ? Math.max(m.spent, fmonths[i].money) : effLens === 'yoy' ? Math.max(m.spent, lmonths[i].spent) : m.spent)));
  const sm = months[selMonth - 1];
  const smFam = fmonths[selMonth - 1];
  const topCats = [...sm.byCat].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).slice(0, 6);

  // ---------- heatmap ----------
  const heatRows = useMemo(() => {
    const cats = [...S.byCat].filter(([, v]) => Math.abs(v) >= 1).map(([c, v]) => ({ c, v, ch: pctChange(v, L.byCat.get(c) || 0), fixed: (S.catFixed.get(c) || 0) >= (S.catVariable.get(c) || 0) }));
    cats.sort((a, b) => (heatSort === 'big' ? b.v - a.v : Math.abs(isFinite(b.ch) ? b.ch : 0) - Math.abs(isFinite(a.ch) ? a.ch : 0)));
    return cats;
  }, [S, L, heatSort]);
  const heatShown = heatAll ? heatRows : heatRows.slice(0, 10);
  const cat = selCat && S.byCat.has(selCat) ? selCat : heatRows[0]?.c || null;

  // ---------- habits ----------
  const habits = useMemo(() => {
    const dow = [0, 0, 0, 0, 0, 0, 0];
    const tom = [0, 0, 0];
    for (const e of yearEntries) {
      if (e.via === FIXED_VIA || e.category === HOLIDAY) continue;
      const n = net(e);
      dow[weekday(e.date)] += n;
      const day = +e.date.slice(8, 10);
      tom[day <= 10 ? 0 : day <= 20 ? 1 : 2] += n;
    }
    const weeks = Math.max(1, daysBetween(yr.start, yr.end) / 7);
    const order = [1, 2, 3, 4, 5, 6, 0];
    const perWeek = order.map((i) => dow[i] / weeks);
    const perMonth = tom.map((v) => v / Math.max(1, monthsEl));
    return { perWeek, perMonth };
  }, [yearEntries, yr.start, yr.end, monthsEl]);
  const DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const topDow = habits.perWeek.indexOf(Math.max(...habits.perWeek));
  const avgDow = habits.perWeek.reduce((a, b) => a + b, 0) / 7;

  // ---------- people ----------
  const peopleRows = useMemo(() => settings.people.map((p) => {
    const s = summarize(filtered ? entries.filter((e) => isIncome(e) || ((!cats.length || cats.includes(e.category)) && (!vias.length || vias.includes(e.via)))) : entries, yr, { ...opts, person: p.name });
    const top = [...s.byCat].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([c]) => c);
    return { name: p.name, color: p.color, total: s.spent, fixed: s.fixed, variable: s.variable, top };
  }).filter((p) => p.total !== 0), [entries, yr.start, yr.end, settings.people, opts.salaryNextMonth, cats, vias]);

  // ---------- meal cheques ----------
  const meal = useMemo(() => {
    const rec = fmonths.map((m) => m.mealSodexo + m.mealMonizze);
    const used = months.map((m) => m.mealUsed);
    const tr = rec.reduce((a, b) => a + b, 0);
    const tu = used.reduce((a, b) => a + b, 0);
    return { rec, used, tr, tu };
  }, [months, fmonths]);
  const mealMax = Math.max(1, ...meal.rec, ...meal.used);

  // ---------- places & biggest ----------
  const places = useMemo(() => {
    const m = new Map<string, { n: number; t: number; label: string }>();
    for (const e of yearEntries) {
      const k = e.note.trim().toLowerCase();
      if (!k) continue;
      const x = m.get(k) || { n: 0, t: 0, label: e.note.trim() };
      x.n++; x.t += net(e);
      m.set(k, x);
    }
    return [...m.values()].sort((a, b) => b.t - a.t).slice(0, 8);
  }, [yearEntries]);
  const biggest = useMemo(() => [...yearEntries].sort((a, b) => net(b) - net(a)).slice(0, 8), [yearEntries]);

  const fmtV = (v: number) => (phone ? eurK(v) : eur(v, { dec: false }));
  const yearOpts: [string, string][] = years.map((y) => [y, y === today.slice(0, 4) ? `${y} · to ${fmtDate(today).slice(0, 5)}` : y]);

  return (
    <>
      <header className="top">
        <div><h1>Reports</h1><p>{fmtDate(yr.start)} – {fmtDate(yr.end)} · compared with {fmtDate(lyr.start)} – {fmtDate(lyr.end)}</p></div>
        <div className="ctrls">
          <Select label="Year" bold value={year} options={yearOpts} onChange={(y) => { setYear(y); setSelMonth(y === today.slice(0, 4) ? +today.slice(5, 7) : 12); setSelCat(null); if (per.kind === 'custom') setPer({ kind: 'year' }); }} />
        </div>
      </header>
      <div className="scroll" id="report">
        <div className="chips" role="group" aria-label="Show">
          <span className="muted" style={{ fontSize: 13, alignSelf: 'center', marginRight: 4 }}>Show</span>
          {[['', 'Everyone'], ...settings.people.map((p) => [p.name, p.name])].map(([v, l]) => (
            <button key={v} type="button" className={'chip sm' + (who === v ? ' on' : '')} onClick={() => setWho(v)}>
              {v && <span className="pdot" style={{ background: personColor(v) }} />}{l}
            </button>
          ))}
        </div>

        <FilterBar
          year={year} today={today} per={per} setPer={setPer} yr={yr}
          cats={cats} setCats={setCats} vias={vias} setVias={setVias}
          catOptions={settings.categories.map((c) => c.name).filter((c) => !INCOME_NAMES.includes(c))}
          viaOptions={settings.vias} catColor={catColor}
        />
        {filtered && <span className="note" style={{ fontSize: 12, marginTop: -8 }}>Spending figures follow the filters. Money in and Saved stay family totals for the period.</span>}

        {/* top cards */}
        <div className="g g4 keep2">
          <div className="card kpi hl">
            <span className="lab" style={{ color: 'var(--pri)' }}>Spent{person ? ` · ${person}` : ''}</span>
            <span className="v num">{eur(S.spent, { dec: false })}</span>
            <span style={{ fontSize: 12, display: 'flex', gap: 6, flexWrap: 'wrap' }}><Delta text={pct(pctChange(S.spent, L.spent), true)} tone={pctChange(S.spent, L.spent) > 0 ? 'bad' : 'good'} /><span className="muted">vs same period {+year - 1}</span></span>
          </div>
          <div className="card kpi">
            <span className="lab">Money in</span>
            <span className="v num rec">{eur(fam.money, { dec: false })}</span>
            <span style={{ fontSize: 12, display: 'flex', gap: 6, flexWrap: 'wrap' }}><Delta text={pct(pctChange(fam.money, famL.money), true)} tone={pctChange(fam.money, famL.money) >= 0 ? 'good' : 'bad'} /><span className="muted">vs {+year - 1}</span></span>
          </div>
          <div className="card kpi">
            <span className="lab">Saved</span>
            <span className="v num" style={{ color: saved < 0 ? 'var(--bad)' : undefined }}>{eur(saved, { dec: false })}</span>
            <span className="note" style={{ fontSize: 12 }}>{pct(savedPct)} of money in · target {settings.savingsTarget}%</span>
            <div style={{ position: 'relative', height: 8, borderRadius: 999, background: 'var(--soft)' }}>
              <div style={{ width: `${Math.max(0, Math.min(100, savedPct))}%`, height: '100%', borderRadius: 999, background: savedPct >= settings.savingsTarget ? 'var(--rec)' : '#E08A1E' }} />
              <div title={`Target ${settings.savingsTarget}%`} style={{ position: 'absolute', left: `${settings.savingsTarget}%`, top: -3, width: 3, height: 14, background: 'var(--ink)', borderRadius: 2 }} />
            </div>
          </div>
          <div className="card kpi">
            <span className="lab">Average month</span>
            <span className="v num">{eur(avgMonth, { dec: false })}</span>
            <span className="note" style={{ fontSize: 12 }}>Fixed {pct(S.spent ? (S.fixed / S.spent) * 100 : 0)} · {eur(S.fixed / Math.max(1, monthsEl), { dec: false })} a month</span>
          </div>
        </div>

        {/* insights */}
        <Card>
          <div className="hd"><h2>What stands out</h2><span className="muted no-phone" style={{ fontSize: 13 }}>Updated from your entries</span></div>
          <div className="g g4" style={{ gap: 12 }}>
            {insights.map((x) => (
              <div key={x.t} style={{ background: 'var(--thead)', border: '1px solid var(--line)', borderRadius: 12, padding: 14, display: 'flex', flexDirection: 'column', gap: 6 }}>
                <span className="lab">{x.t}</span>
                <span style={{ fontSize: 14 }}>{x.b}</span>
              </div>
            ))}
          </div>
        </Card>

        {/* month by month + month detail */}
        <div className="g g21">
          <Card>
            <div className="hd">
              <h2>Month by month</h2>
              <Seg small value={effLens} onChange={(l) => !(person && l === 'inout') && setLens(l)} options={[['inout', phone ? 'In vs spent' : 'Money in vs spent'], ['yoy', phone ? 'vs last year' : 'This year vs last year'], ['fv', phone ? 'Fixed/var.' : 'Fixed vs variable']]} label="Chart view" />
            </div>
            {person && <span className="note" style={{ fontSize: 12, marginTop: -6 }}>Money in vs spent is a family view – pick Everyone to use it.</span>}
            <div className="legend">
              {effLens === 'inout' && <><span><span className="sw" style={{ background: MONEY }} />Money in</span><span><span className="sw" style={{ background: 'var(--pri)' }} />Spent</span></>}
              {effLens === 'yoy' && <><span><span className="sw" style={{ background: 'var(--pri)' }} />{year}</span><span><span style={{ width: 16, borderTop: '2px dashed var(--muted)' }} />{+year - 1}</span></>}
              {effLens === 'fv' && <><span><span className="sw" style={{ background: '#3F6FA8' }} />Fixed</span><span><span className="sw" style={{ background: '#E08A1E' }} />Variable</span></>}
            </div>
            <MonthChart
              lens={effLens} max={chartMax} sel={selMonth} active={active} onSel={setSelMonth} phone={phone}
              data={months.map((m, i) => ({ spent: m.spent, money: fmonths[i].money, last: lmonths[i].spent, fixed: m.fixed, variable: m.variable }))}
            />
          </Card>
          <Card>
            <div className="hd">
              <h2>{MON3[selMonth - 1]} {year}</h2>
              <div style={{ display: 'flex', gap: 6 }}>
                <button className="ibtn" aria-label="Previous month" disabled={selMonth <= firstM} onClick={() => setSelMonth(selMonth - 1)}><Icon n="left" /></button>
                <button className="ibtn" aria-label="Next month" disabled={selMonth >= lastM} onClick={() => setSelMonth(selMonth + 1)}><Icon n="right" /></button>
              </div>
            </div>
            <div className="g g3" style={{ gap: 8, gridTemplateColumns: 'repeat(3,minmax(0,1fr))' }}>
              {(person
                ? [['Spent', eur(sm.spent, { dec: false }), ''], ['Share of family', pct(fmonthsF[selMonth - 1].spent ? (sm.spent / fmonthsF[selMonth - 1].spent) * 100 : 0), ''], ['vs average', eur(sm.spent - avgMonth, { sign: true, dec: false }), sm.spent > avgMonth ? 'var(--bad)' : 'var(--rec)']]
                : [['Spent', eur(sm.spent, { dec: false }), ''], ['Money in', eur(smFam.money, { dec: false }), 'var(--rec)'], ['Saved', eur(smFam.money - smFam.spent, { dec: false }), smFam.money - smFam.spent < 0 ? 'var(--bad)' : '']]
              ).map(([k, v, c]) => (
                <div key={k} style={{ display: 'flex', flexDirection: 'column', gap: 2 }}><span className="lab" style={{ fontSize: 11 }}>{k}</span><b className="num" style={{ fontSize: 17, color: c || undefined }}>{v}</b></div>
              ))}
            </div>
            <div className="bars">
              {topCats.map(([c, v]) => {
                const exp = catAvg(c) * monthShare(selMonth);
                const diff = v - exp;
                const usual = Math.abs(diff) < Math.max(15, exp * 0.1);
                return (
                  <div key={c} className="bar">
                    <div className="r"><span><span className="sw" style={{ background: catColor(c) }} />{c}</span><span style={{ display: 'flex', gap: 8, alignItems: 'center' }}><span className={'delta ' + (usual ? 'flat' : diff > 0 ? 'bad' : 'good')} style={{ fontSize: 11, padding: '1px 6px' }}>{usual ? 'usual' : eur(diff, { sign: true, dec: false })}</span><b className="num">{eur(v, { dec: false })}</b></span></div>
                    <div className="track"><div className="fill" style={{ width: `${(v / topCats[0][1]) * 100}%`, background: catColor(c) }} /></div>
                  </div>
                );
              })}
              {!topCats.length && <div className="empty">No spending in this month.</div>}
            </div>
          </Card>
        </div>

        {/* heatmap + category detail */}
        <div className="g g21">
          <Card>
            <div className="hd">
              <h2>Every category, month by month</h2>
              <Seg small value={heatSort} onChange={setHeatSort} options={[['big', 'Biggest first'], ['change', 'Most changed']]} label="Sort" />
            </div>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'separate', borderSpacing: 3, fontSize: 12, tableLayout: 'fixed', minWidth: phone ? 0 : 640 }}>
                <thead>
                  <tr>
                    <th style={{ textAlign: 'left', width: phone ? '30%' : '24%', fontWeight: 600, color: 'var(--muted)' }}>Category</th>
                    {MON3.map((m) => <th key={m} style={{ fontWeight: 600, color: 'var(--muted)', fontSize: 11 }}>{phone ? m[0] : m}</th>)}
                    <th style={{ textAlign: 'right', width: phone ? '16%' : '11%', fontWeight: 600, color: 'var(--muted)' }}>Total</th>
                  </tr>
                </thead>
                <tbody>
                  {heatShown.map((r) => {
                    const avg = catAvg(r.c);
                    return (
                      <tr key={r.c} onClick={() => setSelCat(r.c)} style={{ cursor: 'pointer', outline: cat === r.c ? '2px solid var(--pri)' : undefined }}>
                        <td style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', fontWeight: cat === r.c ? 700 : 500, fontSize: 13 }}>
                          <span className="pdot" style={{ background: r.fixed ? '#3F6FA8' : '#E08A1E', width: 8, height: 8, marginRight: 6 }} />{r.c}
                        </td>
                        {months.map((m, i) => {
                          const v = m.byCat.get(r.c) || 0;
                          const [bg, fg] = !active[i] ? ['transparent', 'var(--muted)'] : heat(avg ? v / (avg * monthShare(i + 1)) : 0, Math.abs(v));
                          return (
                            <td key={i} title={`${r.c} · ${MON3[i]}: ${eur(v)}`} style={{ background: bg, color: fg, height: 30, borderRadius: 5, textAlign: 'center', fontSize: 11, fontVariantNumeric: 'tabular-nums' }}>
                              {phone || !active[i] ? '' : Math.abs(v) < 0.5 ? '–' : v >= 1000 ? `${(v / 1000).toFixed(1).replace('.', ',')}k` : Math.round(v)}
                            </td>
                          );
                        })}
                        <td className="num" style={{ textAlign: 'right', fontWeight: 600, fontSize: 12 }}>
                          {heatSort === 'change' && isFinite(r.ch) ? <span className={'delta ' + (r.ch > 0 ? 'bad' : 'good')} style={{ fontSize: 10, padding: '1px 5px' }}>{pct(r.ch, true)}</span> : fmtV(r.v)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="legend" style={{ alignItems: 'center' }}>
              <span>Less</span>
              {['#E3F2EF', '#BFE3DC', '#8FCFC3', '#3FA597', '#0F6E66'].map((c) => <i key={c} style={{ width: 18, height: 12, borderRadius: 3, background: c, display: 'inline-block' }} />)}
              <span>More than usual for that category</span>
              <span><span className="pdot" style={{ background: '#3F6FA8', width: 8, height: 8 }} />Fixed</span>
              <span><span className="pdot" style={{ background: '#E08A1E', width: 8, height: 8 }} />Variable</span>
            </div>
            {heatRows.length > 10 && <button className="btn" onClick={() => setHeatAll(!heatAll)}>{heatAll ? 'Show top 10' : `Show all ${heatRows.length} categories`}</button>}
          </Card>
          {cat ? <CategoryDetail cat={cat} year={year} S={S} L={L} months={months} lmonths={lmonths} active={active} monthsEl={monthsEl} yr={yr} entries={exportSet} color={catColor(cat)} personColor={personColor} /> : <Card><div className="empty">No categories yet.</div></Card>}
        </div>

        {/* habits / people / meal cheques */}
        <div className="g g3">
          <Card>
            <div className="hd"><h2>When the money goes</h2></div>
            <span className="note" style={{ fontSize: 12, marginTop: -6 }}>Variable costs only, holidays left out</span>
            <span className="lab" style={{ fontSize: 11 }}>Average per week, by day</span>
            <div style={{ display: 'flex', gap: 6, alignItems: 'flex-end', height: 110 }}>
              {habits.perWeek.map((v, i) => {
                const mx = Math.max(1, ...habits.perWeek);
                return (
                  <div key={i} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, height: '100%', justifyContent: 'flex-end' }} title={`${DOW[i]}: ${eur(v)} a week`}>
                    <span className="num" style={{ fontSize: 10, color: 'var(--muted)' }}>{Math.round(v)}</span>
                    <div style={{ width: '100%', height: `${(v / mx) * 75}%`, background: i === topDow ? 'var(--pri)' : '#BFE3DC', borderRadius: '4px 4px 0 0' }} />
                  </div>
                );
              })}
            </div>
            <div style={{ display: 'flex', gap: 6 }}>{DOW.map((d2, i) => <span key={d2} style={{ flex: 1, textAlign: 'center', fontSize: 11, fontWeight: i === topDow ? 700 : 400, color: i === topDow ? 'var(--pri)' : 'var(--muted)' }}>{d2}</span>)}</div>
            <span style={{ fontSize: 13 }}>{avgDow > 0 ? <>{['Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays', 'Sundays'][topDow]} cost most – {eur(habits.perWeek[topDow], { dec: false })} a week, {pct(((habits.perWeek[topDow] - avgDow) / avgDow) * 100, true)} vs an average day.</> : 'No variable spending yet.'}</span>
            <span className="lab" style={{ fontSize: 11, marginTop: 4 }}>Average per month, by time of month</span>
            <div className="bars">
              {['Day 1–10', 'Day 11–20', 'Day 21–31'].map((l, i) => {
                const mx = Math.max(1, ...habits.perMonth);
                return (
                  <div key={l} className="bar">
                    <div className="r"><span>{l}</span><b className="num">{eur(habits.perMonth[i], { dec: false })}</b></div>
                    <div className="track"><div className="fill" style={{ width: `${(habits.perMonth[i] / mx) * 100}%`, background: 'var(--pri)' }} /></div>
                  </div>
                );
              })}
            </div>
          </Card>

          <Card>
            <div className="hd"><h2>Who spends</h2>{person && <button className="link" onClick={() => setWho('')}>Show everyone</button>}</div>
            <div className="rows">
              {peopleRows.map((p) => {
                const tot = Math.max(1, peopleRows.reduce((a, b) => a + b.total, 0));
                return (
                  <button key={p.name} type="button" className={'row' + (who === p.name ? ' sel' : '')} style={{ flexDirection: 'column', alignItems: 'stretch', gap: 6 }} onClick={() => setWho(who === p.name ? '' : p.name)}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <span className="pdot" style={{ background: p.color }} />
                      <b style={{ flex: 1 }}>{p.name}</b>
                      <span className="muted" style={{ fontSize: 13 }}>{pct((p.total / tot) * 100)}</span>
                      <b className="num">{eur(p.total, { dec: false })}</b>
                    </div>
                    <div className="track" style={{ height: 6 }}>
                      <div style={{ width: `${(Math.max(0, p.fixed) / Math.max(1, p.total)) * 100}%`, background: '#3F6FA8' }} />
                      <div style={{ width: `${(Math.max(0, p.variable) / Math.max(1, p.total)) * 100}%`, background: '#E08A1E' }} />
                    </div>
                    <small className="muted" style={{ fontSize: 12 }}>Fixed {eur(p.fixed, { dec: false })} · Variable {eur(p.variable, { dec: false })} · {p.top.join(', ')}</small>
                  </button>
                );
              })}
            </div>
          </Card>

          <Card className="wide-ipad">
            <div className="hd"><h2>Meal cheques</h2><span className="delta flat">{pct(meal.tr ? (meal.tu / meal.tr) * 100 : 0)} used</span></div>
            <div className="g g3" style={{ gap: 8, gridTemplateColumns: 'repeat(3,minmax(0,1fr))' }}>
              {[['Received', meal.tr, 'var(--rec)'], ['Used', meal.tu, ''], ['Not used', meal.tr - meal.tu, meal.tr - meal.tu < 0 ? 'var(--bad)' : '']].map(([k, v, c]) => (
                <div key={k as string} style={{ display: 'flex', flexDirection: 'column', gap: 2 }}><span className="lab" style={{ fontSize: 11 }}>{k}</span><b className="num" style={{ fontSize: 17, color: (c as string) || undefined }}>{eur(v as number, { dec: false })}</b></div>
              ))}
            </div>
            <div style={{ position: 'relative', height: 120 }}>
              <svg viewBox="0 0 240 120" width="100%" height="120" preserveAspectRatio="none" style={{ position: 'absolute', inset: 0 }} aria-hidden="true">
                {meal.used.map((u, i) => {
                  const h = (u / mealMax) * 110;
                  return <rect key={i} x={i * 20 + 3} y={120 - h} width={14} height={h} rx={2} fill={u > meal.rec[i] + 0.5 ? '#E08A1E' : '#8FCFC3'} opacity={active[i] ? 1 : 0} />;
                })}
                <polyline fill="none" stroke="var(--rec)" strokeWidth="1.5" strokeDasharray="4 3" vectorEffect="non-scaling-stroke"
                  points={meal.rec.map((r, i) => (active[i] ? `${i * 20 + 10},${120 - (r / mealMax) * 110}` : '')).filter(Boolean).join(' ')} />
              </svg>
            </div>
            <div style={{ display: 'flex' }}>{MON3.map((m) => <span key={m} style={{ flex: 1, textAlign: 'center', fontSize: 10, color: 'var(--muted)' }}>{m[0]}</span>)}</div>
            <div className="legend"><span><span className="sw" style={{ background: '#8FCFC3' }} />Used</span><span><span className="sw" style={{ background: '#E08A1E' }} />More than received</span><span><span style={{ width: 16, borderTop: '2px dashed var(--rec)' }} />Received</span></div>
          </Card>
        </div>

        {/* places + biggest */}
        <div className="g g2">
          <Card>
            <div className="hd"><h2>Top places</h2><span className="muted" style={{ fontSize: 13 }}>From Place / Note</span></div>
            <table className="t">
              <thead><tr><th>Place</th><th className="r">Visits</th><th className="r no-phone">Per visit</th><th className="r">Total</th></tr></thead>
              <tbody>{places.map((p) => <tr key={p.label}><td>{p.label}</td><td className="r num">{p.n}</td><td className="r num no-phone">{eur(p.t / p.n)}</td><td className="r num" style={{ fontWeight: 600 }}>{eur(p.t, { dec: false })}</td></tr>)}</tbody>
            </table>
          </Card>
          <Card>
            <div className="hd"><h2>Biggest single expenses</h2></div>
            <div className="rows">
              {biggest.map((e) => (
                <a key={e.id} className="row" href={`#/transactions?edit=${e.id}`} style={{ minHeight: 52 }}>
                  <span className="sw" style={{ background: catColor(e.category) }} />
                  <div className="mid"><b>{e.note || e.category}</b><small>{fmtDate(e.date)} · {e.category} · {e.person}</small></div>
                  <b className="num">{eur(net(e))}</b>
                </a>
              ))}
            </div>
          </Card>
        </div>

        <Card className="noprint">
          <div className="hd"><h2>Export this report</h2><span className="muted" style={{ fontSize: 13 }}>{fmtDate(yr.start)} – {fmtDate(yr.end)}{person ? ` · ${person}` : ' · everyone'}{filtered ? ' · filtered' : ''}</span></div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button className="btn" onClick={() => exportRows(exportSet, yr, person, 'xlsx', year)}><Icon n="down" size={18} />Excel (.xlsx)</button>
            <button className="btn" onClick={() => exportRows(exportSet, yr, person, 'csv', year)}><Icon n="down" size={18} />CSV</button>
            <button className="btn" onClick={() => window.print()}><Icon n="down" size={18} />PDF summary</button>
          </div>
          <span className="note" style={{ fontSize: 12 }}>Excel and CSV use the same 8 columns as the main sheet, with the rows for the period, person, categories and payment methods shown. PDF: choose “Save as PDF” in the print window.</span>
        </Card>
      </div>
    </>
  );
}

function MonthChart({ lens, data, max, sel, active, onSel, phone }: { lens: Lens; data: { spent: number; money: number; last: number; fixed: number; variable: number }[]; max: number; sel: number; active: boolean[]; onSel: (m: number) => void; phone: boolean }) {
  const H = 200;
  const W = 12 * 40;
  const y = (v: number) => H - (Math.max(0, v) / max) * (H - 16);
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H + 18}`} width="100%" style={{ display: 'block' }} role="img" aria-label="Spending month by month">
        {[0.25, 0.5, 0.75, 1].map((t) => <line key={t} x1="0" x2={W} y1={y(max * t)} y2={y(max * t)} stroke="var(--line)" strokeWidth="1" />)}
        {data.map((d, i) => {
          const x = i * 40;
          const future = !active[i];
          const on = sel === i + 1;
          return (
            <g key={i} onClick={() => !future && onSel(i + 1)} style={{ cursor: future ? 'default' : 'pointer' }} opacity={future ? 0.25 : 1}>
              <rect x={x} y={0} width={40} height={H} fill={on ? 'var(--pri2)' : 'transparent'} rx={6} />
              {lens === 'inout' && (<>
                <rect x={x + 7} y={y(d.money)} width={12} height={H - y(d.money)} fill={MONEY} rx={2}><title>{`Money in ${eur(d.money)}`}</title></rect>
                <rect x={x + 21} y={y(d.spent)} width={12} height={H - y(d.spent)} fill="var(--pri)" rx={2}><title>{`Spent ${eur(d.spent)}`}</title></rect>
              </>)}
              {lens === 'yoy' && <rect x={x + 10} y={y(d.spent)} width={20} height={H - y(d.spent)} fill="var(--pri)" rx={2}><title>{`Spent ${eur(d.spent)} · last year ${eur(d.last)}`}</title></rect>}
              {lens === 'fv' && (<>
                <rect x={x + 10} y={y(d.fixed)} width={20} height={H - y(d.fixed)} fill="#3F6FA8" rx={2}><title>{`Fixed ${eur(d.fixed)}`}</title></rect>
                <rect x={x + 10} y={y(d.fixed + d.variable)} width={20} height={Math.max(0, y(d.fixed) - y(d.fixed + d.variable))} fill="#E08A1E" rx={2}><title>{`Variable ${eur(d.variable)}`}</title></rect>
              </>)}
              <text x={x + 20} y={H + 14} fontSize="10" textAnchor="middle" fill={on ? 'var(--pri)' : 'var(--muted)'} fontWeight={on ? 700 : 400}>{phone ? MON3[i][0] : MON3[i]}</text>
            </g>
          );
        })}
        {lens === 'yoy' && (<>
          <polyline fill="none" stroke="var(--muted)" strokeWidth="2" strokeDasharray="5 4" points={data.map((d, i) => `${i * 40 + 20},${y(d.last)}`).join(' ')} />
          {data.map((d, i) => <circle key={i} cx={i * 40 + 20} cy={y(d.last)} r="3" fill="var(--card)" stroke="var(--muted)" strokeWidth="1.5" />)}
        </>)}
      </svg>
      <span className="note" style={{ fontSize: 12 }}>Click a month to see its detail.</span>
    </div>
  );
}

function CategoryDetail({ cat, year, S, L, months, lmonths, active, monthsEl, yr, entries, color, personColor }: { cat: string; year: string; S: Summary; L: Summary; months: Summary[]; lmonths: Summary[]; active: boolean[]; monthsEl: number; yr: Range; entries: Entry[]; color: string; personColor: (n: string) => string }) {
  const total = S.byCat.get(cat) || 0;
  const last = L.byCat.get(cat) || 0;
  const ch = pctChange(total, last);
  const per = months.map((m) => m.byCat.get(cat) || 0);
  const lper = lmonths.map((m) => m.byCat.get(cat) || 0);
  const hi = per.indexOf(Math.max(...per));
  const mx = Math.max(1, ...per, ...lper);
  const byPerson = new Map<string, number>();
  for (const e of entries) if (e.category === cat && !isIncome(e) && inRange(e.date, yr)) byPerson.set(e.person, (byPerson.get(e.person) || 0) + net(e));
  const pp = [...byPerson].sort((a, b) => b[1] - a[1]);
  const ppMax = Math.max(1, ...pp.map((x) => x[1]));
  return (
    <Card>
      <div className="hd"><h2 style={{ display: 'flex', alignItems: 'center', gap: 8 }}><span className="sw" style={{ background: color, width: 14, height: 14 }} />{cat}</h2></div>
      <div className="g g2" style={{ gap: 10, gridTemplateColumns: '1fr 1fr' }}>
        {[['Total', eur(total, { dec: false })], ['Per month', eur(total / Math.max(1, monthsEl), { dec: false })], ['vs last year', isFinite(ch) ? pct(ch, true) : '–'], ['Highest month', per[hi] > 0 ? `${MON3[hi]} · ${eur(per[hi], { dec: false })}` : '–']].map(([k, v]) => (
          <div key={k} style={{ display: 'flex', flexDirection: 'column', gap: 2 }}><span className="lab" style={{ fontSize: 11 }}>{k}</span><b className="num" style={{ fontSize: 16, color: k === 'vs last year' && isFinite(ch) ? (ch > 0 ? 'var(--bad)' : 'var(--rec)') : undefined }}>{v}</b></div>
        ))}
      </div>
      <div>
        <div style={{ display: 'flex', alignItems: 'flex-end', gap: 3, height: 90 }}>
          {per.map((v, i) => (
            <div key={i} style={{ flex: 1, display: 'flex', gap: 1, alignItems: 'flex-end', height: '100%' }} title={`${MON3[i]}: ${eur(v)} · last year ${eur(lper[i])}`}>
              <div style={{ flex: 1, height: `${(Math.max(0, v) / mx) * 100}%`, background: active[i] ? color : 'transparent', borderRadius: '2px 2px 0 0' }} />
              <div style={{ flex: 1, height: `${(Math.max(0, lper[i]) / mx) * 100}%`, background: 'var(--line2)', borderRadius: '2px 2px 0 0' }} />
            </div>
          ))}
        </div>
        <div style={{ display: 'flex', gap: 3 }}>{MON3.map((m) => <span key={m} style={{ flex: 1, textAlign: 'center', fontSize: 10, color: 'var(--muted)' }}>{m[0]}</span>)}</div>
        <div className="legend" style={{ marginTop: 6 }}><span><span className="sw" style={{ background: color }} />{year}</span><span><span className="sw" style={{ background: 'var(--line2)' }} />{+year - 1}</span></div>
      </div>
      <span className="lab" style={{ fontSize: 11 }}>Who spends it</span>
      <div className="bars">
        {pp.map(([p, v]) => (
          <div key={p} className="bar">
            <div className="r"><span><span className="pdot" style={{ background: personColor(p) }} />{p}</span><b className="num">{eur(v, { dec: false })}</b></div>
            <div className="track"><div className="fill" style={{ width: `${(Math.max(0, v) / ppMax) * 100}%`, background: personColor(p) }} /></div>
          </div>
        ))}
      </div>
      <span style={{ fontSize: 13 }}>{pct(S.spent ? (total / S.spent) * 100 : 0)} of spending in this period</span>
      <button className="link" style={{ alignSelf: 'flex-start' }} onClick={() => go(`/transactions?cat=${encodeURIComponent(cat)}&from=${yr.start}&to=${yr.end}`)}>See these entries in Transactions →</button>
    </Card>
  );
}

// ---------- export ----------

async function exportRows(entries: Entry[], yr: Range, person: string | null, kind: 'xlsx' | 'csv', year: string) {
  const rows = entries.filter((e) => inRange(e.date, yr) && (!person || e.person === person));
  const head = ['Date', 'Day', 'Person', 'Expense Category', 'Spent Via', 'Amount Received', 'Amount Spent', 'Place / Note'];
  const name = `Family expenses ${year}${person ? ' ' + person : ''}`;
  const { dayName, toSerial } = await import('../lib/dates');
  if (kind === 'csv') {
    const esc = (v: unknown) => { const s = v === null || v === undefined ? '' : String(v); return /[",;\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
    const lines = [head, ...rows.map((e) => [fmtDate(e.date), dayName(e.date), e.person, e.category, e.via, e.received ?? '', e.spent ?? '', e.note])].map((r) => r.map(esc).join(';'));
    download(new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }), name + '.csv');
    return;
  }
  const XLSX = await import('xlsx');
  const data = [head, ...rows.map((e) => [toSerial(e.date), dayName(e.date), e.person, e.category, e.via, e.received ?? null, e.spent ?? null, e.note])];
  const ws = XLSX.utils.aoa_to_sheet(data);
  for (let r = 1; r < data.length; r++) {
    for (const c of [5, 6]) { const cell = ws[XLSX.utils.encode_cell({ r, c })]; if (cell && cell.t === 'n') cell.z = '€ #,##0.00'; }
    const dc = ws[XLSX.utils.encode_cell({ r, c: 0 })]; if (dc) dc.z = 'dd/mm/yyyy';
  }
  ws['!cols'] = [12, 11, 9, 26, 12, 15, 13, 30].map((w) => ({ wch: w }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Expenses');
  const out = XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
  download(new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), name + '.xlsx');
}

function download(blob: Blob, name: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

// ---------- filters: period, categories, payment methods ----------

function FilterBar({ year, today, per, setPer, yr, cats, setCats, vias, setVias, catOptions, viaOptions, catColor }: {
  year: string; today: string; per: PeriodSel; setPer: (p: PeriodSel) => void; yr: Range;
  cats: string[]; setCats: (c: string[]) => void; vias: string[]; setVias: (v: string[]) => void;
  catOptions: string[]; viaOptions: string[]; catColor: (n: string) => string;
}) {
  const [open, setOpen] = useState<'cats' | 'vias' | null>(null);
  const y = +year;
  const curKey = today.slice(0, 7);
  const months = MON3.map((m, i) => [`m${i + 1}`, `${MONTHS[i]} ${year}`, `${year}-${String(i + 1).padStart(2, '0')}`] as const).filter((x) => x[2] <= curKey);
  const quarters = [1, 2, 3, 4].filter((q) => iso(y, q * 3 - 2, 1) <= today).map((q) => [`q${q}`, `Q${q} ${year} (${MON3[q * 3 - 3]}–${MON3[q * 3 - 1]})`] as const);
  const value = per.kind === 'year' ? 'year' : per.kind === 'month' ? `m${per.m}` : per.kind === 'quarter' ? `q${per.q}` : 'custom';
  const onPeriod = (v: string) => {
    if (v === 'year') setPer({ kind: 'year' });
    else if (v[0] === 'm') setPer({ kind: 'month', m: +v.slice(1) });
    else if (v[0] === 'q') setPer({ kind: 'quarter', q: +v.slice(1) });
    else setPer({ kind: 'custom', from: yr.start, to: yr.end });
  };
  const yMin = `${year}-01-01`;
  const yMax = `${year}-12-31` < today ? `${year}-12-31` : today;
  const label = (sel: string[], all: string) => (sel.length === 0 ? all : sel.length === 1 ? sel[0] : `${sel[0]} +${sel.length - 1}`);
  const any = per.kind !== 'year' || cats.length > 0 || vias.length > 0;
  const F = { fontSize: 12, fontWeight: 600, color: 'var(--muted)' } as const;
  return (
    <Card style={{ gap: 10, padding: 14 }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 10 }}>
        <label className="field"><span style={F}>Period</span>
          <Select label="Period" value={value} onChange={onPeriod} options={[
            ['year', `Whole year ${year}`],
            ...quarters.map((q) => [q[0], q[1]] as [string, string]),
            ...months.map((m) => [m[0], m[1]] as [string, string]),
            ['custom', 'Custom range…'],
          ]} />
        </label>
        <div className="field"><span style={F}>Categories</span>
          <button type="button" className="sel" style={{ textAlign: 'left', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} onClick={() => setOpen('cats')}>{label(cats, 'All categories')}</button>
        </div>
        <div className="field"><span style={F}>Payment methods</span>
          <button type="button" className="sel" style={{ textAlign: 'left', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} onClick={() => setOpen('vias')}>{label(vias, 'All methods')}</button>
        </div>
      </div>
      {per.kind === 'custom' && (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          <label className="field"><span style={F}>From</span><input type="date" className="inp" min={yMin} max={yMax} value={per.from} onChange={(e) => e.target.value && setPer({ ...per, from: e.target.value })} /></label>
          <label className="field"><span style={F}>To</span><input type="date" className="inp" min={yMin} max={yMax} value={per.to} onChange={(e) => e.target.value && setPer({ ...per, to: e.target.value })} /></label>
        </div>
      )}
      {any && (
        <div className="chips" style={{ gap: 6 }}>
          {per.kind !== 'year' && <button type="button" className="chip sm on" onClick={() => setPer({ kind: 'year' })}>{fmtDate(yr.start)} – {fmtDate(yr.end)} ✕</button>}
          {cats.map((c) => <button key={c} type="button" className="chip sm on" onClick={() => setCats(cats.filter((x) => x !== c))}><span className="sw" style={{ background: catColor(c) }} />{c} ✕</button>)}
          {vias.map((v) => <button key={v} type="button" className="chip sm on" onClick={() => setVias(vias.filter((x) => x !== v))}>{v} ✕</button>)}
          <button type="button" className="chip sm" onClick={() => { setPer({ kind: 'year' }); setCats([]); setVias([]); }}>Clear filters</button>
        </div>
      )}
      {open && (
        <PickMany
          title={open === 'cats' ? 'Categories' : 'Payment methods'}
          options={open === 'cats' ? catOptions : viaOptions}
          value={open === 'cats' ? cats : vias}
          color={open === 'cats' ? catColor : undefined}
          onDone={(v) => { (open === 'cats' ? setCats : setVias)(v); setOpen(null); }}
          onClose={() => setOpen(null)}
        />
      )}
    </Card>
  );
}

function PickMany({ title, options, value, color, onDone, onClose }: { title: string; options: string[]; value: string[]; color?: (n: string) => string; onDone: (v: string[]) => void; onClose: () => void }) {
  const [sel, setSel] = useState<string[]>(value);
  const [q, setQ] = useState('');
  const shown = options.filter((o) => o.toLowerCase().includes(q.toLowerCase()));
  const toggle = (o: string) => setSel(sel.includes(o) ? sel.filter((x) => x !== o) : [...sel, o]);
  return (
    <Sheet onClose={onClose}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <b style={{ fontSize: 17 }}>{title}</b>
        <span className="muted" style={{ fontSize: 13 }}>{sel.length ? `${sel.length} selected` : 'All'}</span>
      </div>
      {options.length > 8 && <div className="search"><Icon n="search" size={18} /><input placeholder={`Search ${title.toLowerCase()}`} value={q} onChange={(e) => setQ(e.target.value)} /></div>}
      <div style={{ display: 'flex', gap: 8 }}>
        <button type="button" className="chip sm" onClick={() => setSel([])}>All (no filter)</button>
        {q && <button type="button" className="chip sm" onClick={() => setSel([...new Set([...sel, ...shown])])}>Select these {shown.length}</button>}
      </div>
      <div style={{ overflow: 'auto', maxHeight: '45vh', display: 'flex', flexDirection: 'column' }}>
        {shown.map((o) => (
          <label key={o} className="row" style={{ minHeight: 44, padding: '8px 4px', cursor: 'pointer' }}>
            <input type="checkbox" checked={sel.includes(o)} onChange={() => toggle(o)} style={{ width: 20, height: 20, accentColor: 'var(--pri)' }} />
            {color && <span className="sw" style={{ background: color(o) }} />}
            <span className="mid">{o}</span>
          </label>
        ))}
        {!shown.length && <span className="note" style={{ padding: 8 }}>Nothing found.</span>}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: 10 }}>
        <button type="button" className="btn" onClick={onClose}>Cancel</button>
        <button type="button" className="btn pri" onClick={() => onDone(sel)}>Apply</button>
      </div>
    </Sheet>
  );
}
