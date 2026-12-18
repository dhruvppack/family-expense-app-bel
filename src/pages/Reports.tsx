import { useMemo, useState } from 'react';
import { useStore } from '../lib/store';
import type { Entry, Range } from '../lib/types';
import { FIXED_VIA, inRange, isIncome, net, pctChange, summarize, type Summary } from '../lib/rules';
import { MON3, clampDay, daysBetween, daysInMonth, fmtDate, iso, monthRange, parts, todayISO, weekday } from '../lib/dates';
import { eur, eurK, pct } from '../lib/format';
import { Card, Delta, Icon, Seg, Select, go, useCatColor, usePersonColor, usePhone } from '../components/ui';
import { useYears } from '../components/period';

type Lens = 'inout' | 'yoy' | 'fv';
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

  const [year, setYear] = useState(today.slice(0, 4));
  const [who, setWho] = useState<string>('');
  const [lens, setLens] = useState<Lens>('inout');
  const [selMonth, setSelMonth] = useState<number>(() => (year === today.slice(0, 4) ? +today.slice(5, 7) : 12));
  const [selCat, setSelCat] = useState<string | null>(null);
  const [heatSort, setHeatSort] = useState<'big' | 'change'>('big');
  const [heatAll, setHeatAll] = useState(false);

  const running = year === today.slice(0, 4);
  const lastMonth = running ? +today.slice(5, 7) : 12;
  const person = who || null;
  const opts = { salaryNextMonth: settings.salaryNextMonth };
  const effLens: Lens = person && lens === 'inout' ? 'yoy' : lens;

  const d = useMemo(() => {
    const y = +year;
    const yr: Range = { start: iso(y, 1, 1), end: running ? today : iso(y, 12, 31) };
    const [, tm, td] = parts(today);
    const lyr: Range = { start: iso(y - 1, 1, 1), end: running ? clampDay(y - 1, tm, td) : iso(y - 1, 12, 31) };
    const rel = entries.filter((e) => e.date >= iso(y - 1, 1, 1) || isIncome(e));
    const S = summarize(rel, yr, { ...opts, person });
    const L = summarize(rel, lyr, { ...opts, person });
    const fam = person ? summarize(rel, yr, opts) : S;
    const famL = person ? summarize(rel, lyr, opts) : L;
    const months: Summary[] = [];
    const lmonths: Summary[] = [];
    const fmonths: Summary[] = [];
    for (let m = 1; m <= 12; m++) {
      const r = monthRange(`${year}-${String(m).padStart(2, '0')}`);
      const rr = m === lastMonth && running ? { start: r.start, end: today } : r;
      months.push(m > lastMonth ? summarize([], r, opts) : summarize(rel, rr, { ...opts, person }));
      fmonths.push(m > lastMonth ? summarize([], r, opts) : person ? summarize(rel, rr, opts) : months[m - 1]);
      lmonths.push(summarize(rel, monthRange(`${y - 1}-${String(m).padStart(2, '0')}`), { ...opts, person }));
    }
    // months elapsed (current month counts as a fraction)
    const monthsEl = running ? lastMonth - 1 + +today.slice(8, 10) / daysInMonth(y, lastMonth) : 12;
    const yearEntries = rel.filter((e) => !isIncome(e) && inRange(e.date, yr) && (!person || e.person === person));
    return { S, L, fam, famL, months, lmonths, fmonths, monthsEl, yr, lyr, yearEntries };
  }, [entries, year, person, opts.salaryNextMonth, today]);

  const { S, L, fam, famL, months, lmonths, fmonths, monthsEl, yr, yearEntries } = d;
  const saved = fam.money - fam.spent;
  const savedPct = fam.money ? (saved / fam.money) * 100 : 0;
  const avgMonth = monthsEl ? S.spent / monthsEl : 0;
  const catAvg = (cat: string) => (S.byCat.get(cat) || 0) / Math.max(1, monthsEl);
  // the running month is only partly over: compare it with the same share of a usual month
  const monthShare = (m: number) => (running && m === lastMonth ? +today.slice(8, 10) / daysInMonth(+year, lastMonth) : 1);

  // ---------- insights ----------
  const insights = useMemo(() => {
    const out: { t: string; b: string }[] = [];
    let mi = 0;
    months.forEach((m, i) => { if (i < lastMonth && m.spent > months[mi].spent) mi = i; });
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
    if (person) out.push({ t: `${person}'s share`, b: `${person} spent ${eur(S.spent, { dec: false })}, ${pct(fam.spent ? (S.spent / fam.spent) * 100 : 0)} of family spending (${pct(famL.spent ? (L.spent / famL.spent) * 100 : 0)} last year).` });
    else out.push({ t: 'Fixed costs', b: fam.money ? `Fixed costs (Bank Acc) take ${pct((S.fixed / fam.money) * 100)} of money in – ${eur(S.fixed / Math.max(1, monthsEl), { dec: false })} a month.` : `Fixed costs ${eur(S.fixed, { dec: false })}.` });
    return out;
  }, [d, settings.savingsTarget]);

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
    const s = summarize(entries, yr, { ...opts, person: p.name });
    const top = [...s.byCat].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([c]) => c);
    return { name: p.name, color: p.color, total: s.spent, fixed: s.fixed, variable: s.variable, top };
  }).filter((p) => p.total !== 0), [entries, yr.start, yr.end, settings.people, opts.salaryNextMonth]);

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
        <div><h1>Reports</h1><p>{running ? `${year} to ${fmtDate(today)} · compared with the same days last year` : `${year} · compared with ${+year - 1}`}</p></div>
        <div className="ctrls">
          <Select label="Year" bold value={year} options={yearOpts} onChange={(y) => { setYear(y); setSelMonth(y === today.slice(0, 4) ? +today.slice(5, 7) : 12); setSelCat(null); }} />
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

        {/* top cards */}
        <div className="g g4 keep2">
          <div className="card kpi hl">
            <span className="lab" style={{ color: 'var(--pri)' }}>Spent{person ? ` · ${person}` : ''}</span>
            <span className="v num">{eur(S.spent, { dec: false })}</span>
            <span style={{ fontSize: 12, display: 'flex', gap: 6, flexWrap: 'wrap' }}><Delta text={pct(pctChange(S.spent, L.spent), true)} tone={pctChange(S.spent, L.spent) > 0 ? 'bad' : 'good'} /><span className="muted">vs {+year - 1}{running ? ' same days' : ''}</span></span>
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
              lens={effLens} max={chartMax} sel={selMonth} lastMonth={lastMonth} onSel={setSelMonth} phone={phone}
              data={months.map((m, i) => ({ spent: m.spent, money: fmonths[i].money, last: lmonths[i].spent, fixed: m.fixed, variable: m.variable }))}
            />
          </Card>
          <Card>
            <div className="hd">
              <h2>{MON3[selMonth - 1]} {year}</h2>
              <div style={{ display: 'flex', gap: 6 }}>
                <button className="ibtn" aria-label="Previous month" disabled={selMonth <= 1} onClick={() => setSelMonth(selMonth - 1)}><Icon n="left" /></button>
                <button className="ibtn" aria-label="Next month" disabled={selMonth >= lastMonth} onClick={() => setSelMonth(selMonth + 1)}><Icon n="right" /></button>
              </div>
            </div>
            <div className="g g3" style={{ gap: 8, gridTemplateColumns: 'repeat(3,minmax(0,1fr))' }}>
              {(person
                ? [['Spent', eur(sm.spent, { dec: false }), ''], ['Share of family', pct(smFam.spent ? (sm.spent / smFam.spent) * 100 : 0), ''], ['vs average', eur(sm.spent - avgMonth, { sign: true, dec: false }), sm.spent > avgMonth ? 'var(--bad)' : 'var(--rec)']]
                : [['Spent', eur(sm.spent, { dec: false }), ''], ['Money in', eur(smFam.money, { dec: false }), 'var(--rec)'], ['Saved', eur(smFam.money - sm.spent, { dec: false }), smFam.money - sm.spent < 0 ? 'var(--bad)' : '']]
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
                          const [bg, fg] = i >= lastMonth ? ['transparent', 'var(--muted)'] : heat(avg ? v / (avg * monthShare(i + 1)) : 0, Math.abs(v));
                          return (
                            <td key={i} title={`${r.c} · ${MON3[i]}: ${eur(v)}`} style={{ background: bg, color: fg, height: 30, borderRadius: 5, textAlign: 'center', fontSize: 11, fontVariantNumeric: 'tabular-nums' }}>
                              {phone || i >= lastMonth ? '' : Math.abs(v) < 0.5 ? '–' : v >= 1000 ? `${(v / 1000).toFixed(1).replace('.', ',')}k` : Math.round(v)}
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
          {cat ? <CategoryDetail cat={cat} year={year} S={S} L={L} months={months} lmonths={lmonths} lastMonth={lastMonth} monthsEl={monthsEl} yr={yr} entries={entries} color={catColor(cat)} personColor={personColor} /> : <Card><div className="empty">No categories yet.</div></Card>}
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
                  return <rect key={i} x={i * 20 + 3} y={120 - h} width={14} height={h} rx={2} fill={u > meal.rec[i] + 0.5 ? '#E08A1E' : '#8FCFC3'} opacity={i >= lastMonth ? 0 : 1} />;
                })}
                <polyline fill="none" stroke="var(--rec)" strokeWidth="1.5" strokeDasharray="4 3" vectorEffect="non-scaling-stroke"
                  points={meal.rec.slice(0, lastMonth).map((r, i) => `${i * 20 + 10},${120 - (r / mealMax) * 110}`).join(' ')} />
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
          <div className="hd"><h2>Export this report</h2><span className="muted" style={{ fontSize: 13 }}>{year}{person ? ` · ${person}` : ' · everyone'}</span></div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button className="btn" onClick={() => exportRows(entries, yr, person, 'xlsx', year)}><Icon n="down" size={18} />Excel (.xlsx)</button>
            <button className="btn" onClick={() => exportRows(entries, yr, person, 'csv', year)}><Icon n="down" size={18} />CSV</button>
            <button className="btn" onClick={() => window.print()}><Icon n="down" size={18} />PDF summary</button>
          </div>
          <span className="note" style={{ fontSize: 12 }}>Excel and CSV use the same 8 columns as the main sheet, filtered to the year and person shown. PDF: choose “Save as PDF” in the print window.</span>
        </Card>
      </div>
    </>
  );
}

function MonthChart({ lens, data, max, sel, lastMonth, onSel, phone }: { lens: Lens; data: { spent: number; money: number; last: number; fixed: number; variable: number }[]; max: number; sel: number; lastMonth: number; onSel: (m: number) => void; phone: boolean }) {
  const H = 200;
  const W = 12 * 40;
  const y = (v: number) => H - (Math.max(0, v) / max) * (H - 16);
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H + 18}`} width="100%" style={{ display: 'block' }} role="img" aria-label="Spending month by month">
        {[0.25, 0.5, 0.75, 1].map((t) => <line key={t} x1="0" x2={W} y1={y(max * t)} y2={y(max * t)} stroke="var(--line)" strokeWidth="1" />)}
        {data.map((d, i) => {
          const x = i * 40;
          const future = i >= lastMonth;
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

function CategoryDetail({ cat, year, S, L, months, lmonths, lastMonth, monthsEl, yr, entries, color, personColor }: { cat: string; year: string; S: Summary; L: Summary; months: Summary[]; lmonths: Summary[]; lastMonth: number; monthsEl: number; yr: Range; entries: Entry[]; color: string; personColor: (n: string) => string }) {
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
              <div style={{ flex: 1, height: `${(Math.max(0, v) / mx) * 100}%`, background: i < lastMonth ? color : 'transparent', borderRadius: '2px 2px 0 0' }} />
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
      <span style={{ fontSize: 13 }}>{pct(S.spent ? (total / S.spent) * 100 : 0)} of all spending in {year}</span>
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
