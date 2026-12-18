import { useEffect, useMemo, useState } from 'react';
import { useStore } from '../lib/store';
import type { Entry, Range } from '../lib/types';
import {
  compareLabel, compareRange, costTag, daysElapsed, effRange, fullRange, sameDays, isCurrent, isIncome, net, pctChange, periodLabel, summarize,
  type Compare, type Period,
} from '../lib/rules';
import { addDays, addMonths, daysBetween, fmtDate, MONTHS, monthLabel, todayISO } from '../lib/dates';
import { eur, pct } from '../lib/format';
import { Amount, Card, FilterSelect, CatIcon, CostTag, Delta, Icon, Seg, Select, go, useCatColor, usePersonColor, usePhone } from '../components/ui';
import { PairBars, PersonSplit, Treemap, Waterfall, gaugeView } from '../components/charts';
import { PeriodPicker, loadPeriod, switchMode, useMonths, useYears } from '../components/period';

type Tone = 'good' | 'bad' | 'flat';
const tone = (v: number, higherIsGood: boolean): Tone => (!isFinite(v) || Math.abs(v) < 0.5 ? 'flat' : (v > 0) === higherIsGood ? 'good' : 'bad');
const arrow = (v: number) => (!isFinite(v) ? '' : v > 0 ? '▲ ' : v < 0 ? '▼ ' : '');

export default function Dashboard() {
  const entries = useStore((s) => s.entries);
  const settings = useStore((s) => s.settings);
  const user = useStore((s) => s.user);
  const phone = usePhone();
  const catColor = useCatColor();
  const personColor = usePersonColor();

  const [period, setPeriodRaw] = useState<Period>(() => loadPeriod('dash.period'));
  const [cmp, setCmp] = useState<Compare>({ kind: 'lastYear' });
  const setPeriod = (p: Period) => {
    setPeriodRaw(p);
    sessionStorage.setItem('dash.period', JSON.stringify(p));
  };
  const months = useMonths(entries);
  const years = useYears(entries);
  const today = todayISO();
  const current = isCurrent(period, today);
  const opts = { salaryNextMonth: settings.salaryNextMonth };

  const range = effRange(period, today);
  const s = useMemo(() => summarize(entries, range, opts), [entries, range.start, range.end, opts.salaryNextMonth]);
  const c = useMemo(() => compareRange(period, cmp, today), [period.key, period.mode, cmp.kind, cmp.key, today]);
  const cs = useMemo(() => summarize(entries, c.range, opts), [entries, c.range.start, c.range.end, opts.salaryNextMonth]);

  const days = daysElapsed(period, today);
  const cdays = daysBetween(c.range.start, c.range.end);
  const avg = days ? s.spent / days : 0;
  const cavg = cdays ? cs.spent / cdays : 0;
  const left = s.money - s.spent;
  const cleft = cs.money - cs.spent;
  const vs = compareLabel(c.period);
  const unit = period.mode;
  const isM = unit === 'month';
  const monthName = isM ? MONTHS[+period.key.slice(5, 7) - 1] : '';

  const dSpent = pctChange(s.spent, cs.spent);
  const dMoney = pctChange(s.money, cs.money);
  const dAvg = pctChange(avg, cavg);
  const dLeft = left - cleft;

  const salaryFrom = isM ? MONTHS[+addMonths(period.key, -1).slice(5, 7) - 1] : '';
  const moneyNote = settings.salaryNextMonth
    ? isM ? `Salary received end of ${salaryFrom} ${eur(s.salary, { dec: false })} + other ${eur(s.money - s.salary, { dec: false })}` : `Salaries ${eur(s.salary, { dec: false })} + other ${eur(s.money - s.salary, { dec: false })}`
    : `Salary ${eur(s.salary, { dec: false })} + other ${eur(s.money - s.salary, { dec: false })}`;
  const overspent = left < 0;
  const leftLabel = current ? (isM ? 'Left this month' : 'Left this year') : overspent ? 'Overspent' : isM ? 'Left at month end' : 'Left at year end';

  const kpis = [
    { label: current ? (isM ? 'Spent this month' : 'Spent this year') : `Spent in ${isM ? monthName : period.key}`, v: eur(s.spent), d: `${arrow(dSpent)}${pct(Math.abs(dSpent))}`, t: tone(dSpent, false), note: vs, hl: true },
    { label: isM ? 'Money for this month' : 'Money for the year', v: eur(s.money), d: `${arrow(dMoney)}${pct(Math.abs(dMoney))}`, t: tone(dMoney, true), note: vs, sub: moneyNote },
    { label: leftLabel, v: eur(left), d: eur(dLeft, { sign: true, dec: false }), t: tone(dLeft, true), note: vs, sub: `Money for the ${unit} − spent`, red: overspent },
    { label: 'Meal cheques received', v: eur(s.mealSodexo + s.mealMonizze), d: `Used ${eur(s.mealUsed, { dec: false })}`, t: 'flat' as Tone, note: '', sub: `Sodexo ${eur(s.mealSodexo, { dec: false })} · Monizze ${eur(s.mealMonizze, { dec: false })}` },
    { label: 'Average per day', v: eur(avg), d: `${arrow(dAvg)}${pct(Math.abs(dAvg))}`, t: tone(dAvg, false), note: vs, sub: `${days} days` },
  ];

  const g = gaugeView({ money: s.money, spent: s.spent, target: settings.savingsTarget });

  // compared with last month / last year (or earlier years)
  const pair = useMemo(() => {
    const mk = (p: Period, label: string, isCur?: boolean) => {
      const r: Range = isCur ? range : current ? sameDays(p, today) : fullRange(p);
      const x = summarize(entries, r, opts);
      return { label, spent: x.spent, money: x.money, sub: eur(x.spent, { dec: false }), current: isCur };
    };
    if (isM) {
      const prev = addMonths(period.key, -1);
      const ly = addMonths(period.key, -12);
      return [
        mk({ mode: 'month', key: ly }, monthLabel(ly).replace(/^(\w{3})\w*/, '$1')),
        mk({ mode: 'month', key: prev }, monthLabel(prev).replace(/^(\w{3})\w*/, '$1')),
        mk(period, monthLabel(period.key).replace(/^(\w{3})\w*/, '$1'), true),
      ];
    }
    const y = +period.key;
    return [mk({ mode: 'year', key: String(y - 2) }, String(y - 2)), mk({ mode: 'year', key: String(y - 1) }, String(y - 1)), mk(period, period.key, true)];
  }, [entries, period.key, period.mode, opts.salaryNextMonth, today]);

  const people = settings.people
    .map((p) => ({ name: p.name, v: s.byPerson.get(p.name) || 0, color: p.color }))
    .filter((p) => p.v !== 0)
    .sort((a, b) => b.v - a.v);

  const cmpOptions: [string, string][] = isM
    ? [['lastYear', 'Same period last year'], ['prevMonth', 'Previous month'], ['month', 'Choose a month…']]
    : [['lastYear', 'Same period last year'], ['year', 'Choose a year…']];
  useEffect(() => {
    // reset comparison kinds that don't exist in the other view
    if ((cmp.kind === 'prevMonth' || cmp.kind === 'month') && !isM) setCmp({ kind: 'lastYear' });
    if (cmp.kind === 'year' && isM) setCmp({ kind: 'lastYear' });
  }, [isM]);

  const first = (user?.name || 'Dhruv').split(' ')[0];

  return (
    <>
      <header className="top">
        <div>
          <p className="only-phone" style={{ margin: '0 0 2px' }}>Hi {first}</p>
          <h1>Dashboard</h1>
          <p className="no-phone">{current ? `${periodLabel(period)} · to ${fmtDate(today)}` : periodLabel(period)}</p>
        </div>
        <div className="ctrls">
          <Seg label="View" value={period.mode} options={[['month', 'Month'], ['year', 'Year']]} onChange={(m) => setPeriod(switchMode(period, m))} />
          <PeriodPicker period={period} setPeriod={setPeriod} months={months} years={years} />
          <a href="#/add" className="btn pri no-phone"><Icon n="plus" />Add expense/income</a>
        </div>
      </header>
      <div className="scroll">
        <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: -6 }}>
          <span className="muted" style={{ fontSize: 13 }}>Compare with</span>
          <Select label="Compare with" bold value={cmp.kind} options={cmpOptions} onChange={(k) => setCmp(k === 'month' ? { kind: 'month', key: addMonths(period.key, -1) } : k === 'year' ? { kind: 'year', key: String(+period.key - 1) } : { kind: k as Compare['kind'] })} style={{ height: 36, fontSize: 13 }} />
          {cmp.kind === 'month' && (
            <Select label="Month to compare with" value={cmp.key!} options={months.filter((m) => m !== period.key).map((m) => [m, monthLabel(m)])} onChange={(k) => setCmp({ kind: 'month', key: k })} style={{ height: 36, fontSize: 13 }} />
          )}
          {cmp.kind === 'year' && (
            <Select label="Year to compare with" value={cmp.key!} options={years.filter((y) => y !== period.key).map((y) => [y, y])} onChange={(k) => setCmp({ kind: 'year', key: k })} style={{ height: 36, fontSize: 13 }} />
          )}
        </div>

        <div className="g g5">
          {kpis.map((k) => (
            <div key={k.label} className={'card kpi' + (k.hl ? ' hl' : '')}>
              <span className="lab" style={k.hl ? { color: 'var(--pri)' } : undefined}>{k.label}</span>
              <span className="v num" style={k.red ? { color: 'var(--bad)' } : undefined}>{k.v}</span>
              <span style={{ fontSize: 12, display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                <Delta text={k.d} tone={k.t} />
                {k.note && <span className="muted">{k.note}</span>}
              </span>
              {k.sub && <span className="note" style={{ fontSize: 12 }}>{k.sub}</span>}
            </div>
          ))}
        </div>

        {current && isM && settings.salaryNextMonth && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, background: 'var(--card)', border: '1px dashed #B7DFC3', borderRadius: 14, padding: '10px 16px', fontSize: 13, color: 'var(--ink2)' }}>
            <Icon n="M12 19V5M5 12l7-7 7 7" size={18} style={{ color: 'var(--rec)' }} />
            <span>Salary arriving at the end of {monthName} counts towards <b>{MONTHS[+addMonths(period.key, 1).slice(5, 7) - 1]}</b>.</span>
          </div>
        )}

        <div className="g g21">
          <Card>
            <div className="hd"><h2>Where the money went · by payment method</h2></div>
            <Waterfall money={s.money} byVia={[...s.byVia]} unit={unit} />
          </Card>
          <Card>
            <div className="hd"><h2>Saved vs spent</h2><Delta text={g.chip[0]} tone={g.chip[1] as Tone} /></div>
            {g.svg}
            <span className="note" style={{ fontSize: 12 }}>Savings target {settings.savingsTarget}% · change it in Settings</span>
          </Card>
        </div>

        <div className="g g21">
          <Card>
            <div className="hd"><h2>By category · fixed vs variable</h2><a className="link" href="#/reports">See trends</a></div>
            <Treemap fixed={s.fixed} variable={s.variable} catFixed={s.catFixed} catVariable={s.catVariable} color={catColor} onPick={(cat) => go(`/transactions?cat=${encodeURIComponent(cat)}&from=${range.start}&to=${range.end}`)} />
          </Card>
          <div className="col">
            <Card>
              <div className="hd"><h2>{isM ? 'Compared with last month and last year' : 'Compared with earlier years'}</h2></div>
              <PairBars items={pair} unit={unit} />
            </Card>
            <Card>
              <div className="hd"><h2>By person</h2></div>
              {people.length ? <PersonSplit rows={people} total={s.spent} /> : <div className="empty">No spending yet.</div>}
            </Card>
          </div>
        </div>

        <EntriesTable entries={entries} period={period} range={range} phone={phone} catColor={catColor} personColor={personColor} />
      </div>
    </>
  );
}

// ---------- entries table ----------

const PAGE = 60;

function EntriesTable({ entries, period, range, phone, catColor, personColor }: { entries: Entry[]; period: Period; range: Range; phone: boolean; catColor: (n: string) => string; personColor: (n: string) => string }) {
  const settings = useStore((s) => s.settings);
  const isM = period.mode === 'month';
  const current = isCurrent(period);
  const today = todayISO();
  const [f, setF] = useState({ date: 'all', cat: '', via: '', who: '', cost: '' });
  const [shown, setShown] = useState(PAGE);
  useEffect(() => { setF((x) => ({ ...x, date: 'all' })); setShown(PAGE); }, [period.key, period.mode]);

  const dateOpts: [string, string][] = isM
    ? [['all', 'All of month'], ...(current ? ([['today', 'Today'], ['7', 'Last 7 days']] as [string, string][]) : [])]
    : [['all', 'All of year'], ['thisMonth', current ? 'This month' : 'December'], ['3m', 'Last 3 months']];

  const rows = useMemo(() => {
    let r = range;
    if (f.date === 'today') r = { start: today, end: today };
    else if (f.date === '7') r = { start: addDays(today, -6), end: today };
    else if (f.date === 'thisMonth') r = { start: range.end.slice(0, 7) + '-01', end: range.end };
    else if (f.date === '3m') r = { start: addMonths(range.end.slice(0, 7), -2) + '-01', end: range.end };
    return entries
      .filter((e) => e.date >= r.start && e.date <= r.end)
      .filter((e) => (!f.cat || e.category === f.cat) && (!f.via || e.via === f.via) && (!f.who || e.person === f.who))
      .filter((e) => !f.cost || (f.cost === 'Fixed' ? costTag(e) === 'Fixed' : f.cost === 'Variable' ? costTag(e) === 'Variable' : costTag(e) !== 'Received'))
      .reverse();
  }, [entries, range.start, range.end, f, today]);

  const totSpent = rows.reduce((s, e) => s + net(e), 0);
  const totRec = rows.filter(isIncome).reduce((s, e) => s + (e.received || 0), 0);
  const filtered = f.date !== 'all' || f.cat || f.via || f.who || f.cost;
  const cats = useMemo(() => [...new Set(entries.filter((e) => e.date >= range.start && e.date <= range.end).map((e) => e.category))].sort(), [entries, range.start, range.end]);
  const show = rows.slice(0, shown);


  return (
    <Card>
      <div className="hd"><h2>Entries</h2><a className="link" href="#/transactions">Edit in Transactions</a></div>
      <div style={{ display: 'grid', gridTemplateColumns: `repeat(${phone ? 2 : 5}, minmax(0,1fr))`, gap: 10 }}>
        <FilterSelect label="Date" value={f.date} onChange={(v) => setF({ ...f, date: v })} options={dateOpts} />
        <FilterSelect label="Category" value={f.cat} onChange={(v) => setF({ ...f, cat: v })} options={[['', 'All categories'], ...cats.map((c) => [c, c] as [string, string])]} />
        <FilterSelect label="Payment method" value={f.via} onChange={(v) => setF({ ...f, via: v })} options={[['', 'All methods'], ...settings.vias.map((c) => [c, c] as [string, string])]} />
        <FilterSelect label="Person" value={f.who} onChange={(v) => setF({ ...f, who: v })} options={[['', 'Everyone'], ...settings.people.map((p) => [p.name, p.name] as [string, string])]} />
        <FilterSelect label="Cost" value={f.cost} onChange={(v) => setF({ ...f, cost: v })} options={[['', 'All entries'], ['Both', 'Fixed + variable'], ['Fixed', 'Fixed'], ['Variable', 'Variable']]} />
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, fontSize: 13, flexWrap: 'wrap' }}>
        <span className="muted">{rows.length} entries · spent {eur(totSpent)} · received {eur(totRec)}</span>
        {filtered && <button type="button" className="chip sm" onClick={() => setF({ date: 'all', cat: '', via: '', who: '', cost: '' })}>Clear filters ✕</button>}
      </div>
      {rows.length === 0 ? (
        <div className="empty">No entries match.</div>
      ) : phone ? (
        <div className="rows">
          {show.map((e) => (
            <a key={e.id} className="row" href={`#/transactions?edit=${e.id}`}>
              <CatIcon name={e.category} color={catColor(e.category)} />
              <div className="mid"><b>{e.category}</b><small>{e.person} · {e.via}{e.note ? ' · ' + e.note : ''}</small></div>
              <div className="amt"><Amount e={e} /><small>{costTag(e) === 'Received' ? <CostTag e={e} /> : costTag(e)} · {fmtDate(e.date).slice(0, 5)}</small></div>
            </a>
          ))}
        </div>
      ) : (
        <div className="tablewrap" style={{ maxHeight: 560 }}>
          <table className="t">
            <thead><tr><th>Date</th><th>Day</th><th>Person</th><th>Expense Category</th><th>Spent Via</th><th>Cost</th><th>Place / Note</th><th className="r">Amount</th></tr></thead>
            <tbody>
              {show.map((e) => (
                <tr key={e.id} onClick={() => go(`/transactions?edit=${e.id}`)} style={{ cursor: 'pointer' }}>
                  <td className="num">{fmtDate(e.date)}</td>
                  <td>{new Date(e.date + 'T12:00').toLocaleDateString('en-GB', { weekday: 'long' })}</td>
                  <td><span style={{ display: 'flex', alignItems: 'center', gap: 8 }}><span className="pdot" style={{ background: personColor(e.person) }} />{e.person}</span></td>
                  <td><span style={{ display: 'flex', alignItems: 'center', gap: 8 }}><span className="sw" style={{ background: catColor(e.category) }} />{e.category}</span></td>
                  <td>{e.via}</td>
                  <td><CostTag e={e} /></td>
                  <td className="muted">{e.note}</td>
                  <td className="r" style={{ fontWeight: 600 }}><Amount e={e} /></td>
                </tr>
              ))}
            </tbody>
            <tfoot><tr><td colSpan={6}>Total</td><td className="muted" style={{ fontWeight: 500 }}>Received {eur(totRec)}</td><td className="r num">{eur(totSpent)}</td></tr></tfoot>
          </table>
        </div>
      )}
      {rows.length > shown && <button className="btn" onClick={() => setShown(shown + PAGE * 2)}>Show more ({rows.length - shown} more)</button>}
    </Card>
  );
}
