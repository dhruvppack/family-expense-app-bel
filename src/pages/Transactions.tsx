import { useEffect, useMemo, useState } from 'react';
import { deleteEntry, toast, updateEntry, useStore } from '../lib/store';
import type { Entry } from '../lib/types';
import { isIncome, kind, net, INCOME_CATS } from '../lib/rules';
import { addDays, dayName, fmtDate, monthRange, todayISO } from '../lib/dates';
import { amountInput, eur, parseAmount, round2 } from '../lib/format';
import { Amount, Card, FilterSelect, CatIcon, Confirm, CostTag, Icon, Select, Sheet, useCatColor, usePhone } from '../components/ui';
import { demoMode } from '../config';

type DateF = 'month' | 'today' | '7' | 'custom';
interface Filters { q: string; date: DateF; from: string; to: string; cat: string; via: string; who: string }

const PAGE = 150;

export default function Transactions({ params }: { params: URLSearchParams }) {
  const entries = useStore((s) => s.entries);
  const settings = useStore((s) => s.settings);
  const phone = usePhone();
  const catColor = useCatColor();
  const today = todayISO();
  const thisMonth = monthRange(today.slice(0, 7));

  const init = (): Filters => {
    const f: Filters = { q: '', date: 'month', from: thisMonth.start, to: today, cat: params.get('cat') || '', via: params.get('via') || '', who: params.get('who') || '' };
    if (params.get('from') && params.get('to')) Object.assign(f, { date: 'custom', from: params.get('from'), to: params.get('to') });
    const edit = params.get('edit');
    const e = edit && entries.find((x) => x.id === edit);
    if (e && !(e.date >= thisMonth.start)) {
      const r = monthRange(e.date.slice(0, 7));
      Object.assign(f, { date: 'custom', from: r.start, to: r.end });
    }
    return f;
  };
  const [f, setF] = useState<Filters>(init);
  const [selId, setSelId] = useState<string | null>(params.get('edit'));
  const [sheet, setSheet] = useState<'none' | 'summary' | 'edit'>(phone && params.get('edit') ? 'summary' : 'none');
  const [shown, setShown] = useState(PAGE);
  const [savedNote, setSavedNote] = useState('');
  useEffect(() => setShown(PAGE), [f]);

  const range = f.date === 'today' ? { start: today, end: today } : f.date === '7' ? { start: addDays(today, -6), end: today } : f.date === 'custom' ? { start: f.from <= f.to ? f.from : f.to, end: f.to >= f.from ? f.to : f.from } : thisMonth;

  const rows = useMemo(() => {
    const q = f.q.trim().toLowerCase();
    const qn = parseAmount(q);
    return entries
      .filter((e) => e.date >= range.start && e.date <= range.end)
      .filter((e) => (!f.cat || e.category === f.cat) && (!f.via || e.via === f.via) && (!f.who || e.person === f.who))
      .filter((e) => !q || e.note.toLowerCase().includes(q) || e.category.toLowerCase().includes(q) || e.person.toLowerCase().includes(q) ||
        (qn > 0 && (Math.abs((e.spent || 0) - qn) < 0.005 || Math.abs((e.received || 0) - qn) < 0.005 || Math.abs(net(e) - qn) < 0.005)))
      .reverse();
  }, [entries, range.start, range.end, f.q, f.cat, f.via, f.who]);

  const spent = rows.reduce((s, e) => s + net(e), 0);
  const received = rows.filter(isIncome).reduce((s, e) => s + (e.received || 0), 0);
  const anyFilter = f.q || f.cat || f.via || f.who || f.date !== 'month';
  const clear = () => setF({ q: '', date: 'month', from: thisMonth.start, to: today, cat: '', via: '', who: '' });

  // group by date
  const groups = useMemo(() => {
    const out: { date: string; items: Entry[]; total: number; rec: number }[] = [];
    for (const e of rows.slice(0, shown)) {
      let g = out[out.length - 1];
      if (!g || g.date !== e.date) { g = { date: e.date, items: [], total: 0, rec: 0 }; out.push(g); }
      g.items.push(e);
      g.total += net(e);
      if (isIncome(e)) g.rec += e.received || 0;
    }
    return out;
  }, [rows, shown]);

  const sel = entries.find((e) => e.id === selId) || null;
  // desktop: select first row by default
  useEffect(() => {
    if (!phone && (!sel || !rows.includes(sel)) && rows.length && !params.get('edit')) setSelId(rows[0].id);
  }, [rows, phone]);

  const catsAll = settings.categories.map((c) => c.name);

  const list = (
    <Card style={{ padding: phone ? 12 : 20 }}>
      {savedNote && <div className="delta good" style={{ alignSelf: 'flex-start', fontSize: 13 }}><Icon n="check" size={14} />{savedNote}</div>}
      {rows.length === 0 ? (
        <div className="empty">
          <b>No entries match</b>
          <span>Try another date range or clear the filters.</span>
          {anyFilter && <button className="btn" onClick={clear}>Clear filters</button>}
        </div>
      ) : (
        <div className="rows">
          {groups.map((g) => (
            <div key={g.date}>
              <div className="dayhd"><span>{dayName(g.date)} {fmtDate(g.date)}</span><span className="num">{g.items.some((x) => !isIncome(x)) || !g.rec ? eur(g.total) : ""}{g.rec ? <span className="rec">{g.items.some((x) => !isIncome(x)) ? " · " : ""}+{eur(g.rec)}</span> : null}</span></div>
              {g.items.map((e) => (
                <button key={e.id} type="button" className={'row' + (!phone && sel?.id === e.id ? ' sel' : '')} onClick={() => { setSelId(e.id); setSavedNote(''); if (phone) setSheet('summary'); }}>
                  <CatIcon name={e.category} color={catColor(e.category)} />
                  <div className="mid">
                    <b>{e.category}{e.pending ? <span className="muted" style={{ fontWeight: 400 }}> · saving…</span> : null}</b>
                    <small>{e.person} · {e.via}{e.note ? ' · ' + e.note : ''}</small>
                  </div>
                  <div className="amt"><Amount e={e} />{!phone && <div style={{ marginTop: 2 }}><CostTag e={e} /></div>}</div>
                </button>
              ))}
            </div>
          ))}
          {rows.length > shown && <button className="btn" style={{ marginTop: 12 }} onClick={() => setShown(shown + PAGE)}>Show more ({rows.length - shown} more)</button>}
        </div>
      )}
    </Card>
  );

  const onSaved = () => { setSavedNote(demoMode ? 'Saved (demo – not written to Excel)' : 'Saved to Excel'); setSheet('none'); };

  return (
    <>
      <header className="top">
        <div>
          <h1>Transactions</h1>
          <p>Showing {rows.length} of {entries.length} entries · {fmtDate(range.start)} – {fmtDate(range.end)}</p>
        </div>
        <div className="ctrls no-phone"><a href="#/add" className="btn pri"><Icon n="plus" />Add expense/income</a></div>
      </header>
      <div className="scroll">
        <Card style={{ gap: 12 }}>
          <div className="search"><Icon n="search" size={18} /><input placeholder="Search place, note, category or amount" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} aria-label="Search" />{f.q && <button className="link" onClick={() => setF({ ...f, q: '' })} aria-label="Clear search"><Icon n="x" size={16} /></button>}</div>
          <div style={{ display: 'grid', gridTemplateColumns: `repeat(${phone ? 2 : 4}, minmax(0,1fr))`, gap: 10 }}>
            <FilterSelect label="Date" value={f.date} onChange={(v) => setF({ ...f, date: v as DateF })} options={[['month', 'This month'], ['today', 'Today'], ['7', 'Last 7 days'], ['custom', 'Custom range…']]} />
            <FilterSelect label="Category" value={f.cat} onChange={(v) => setF({ ...f, cat: v })} options={[['', 'All categories'], ...catsAll.map((c) => [c, c] as [string, string])]} />
            <FilterSelect label="Payment method" value={f.via} onChange={(v) => setF({ ...f, via: v })} options={[['', 'All methods'], ...settings.vias.map((c) => [c, c] as [string, string])]} />
            <FilterSelect label="Person" value={f.who} onChange={(v) => setF({ ...f, who: v })} options={[['', 'Everyone'], ...settings.people.map((p) => [p.name, p.name] as [string, string])]} />
          </div>
          {f.date === 'custom' && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <label className="field"><span style={{ fontSize: 12, fontWeight: 600, color: 'var(--muted)' }}>From</span><input type="date" className="inp" value={f.from} onChange={(e) => e.target.value && setF({ ...f, from: e.target.value })} /></label>
              <label className="field"><span style={{ fontSize: 12, fontWeight: 600, color: 'var(--muted)' }}>To</span><input type="date" className="inp" value={f.to} onChange={(e) => e.target.value && setF({ ...f, to: e.target.value })} /></label>
            </div>
          )}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, fontSize: 13, flexWrap: 'wrap' }}>
            <span className="muted">{rows.length} entries · spent {eur(spent)} · received {eur(received)}</span>
            {anyFilter && <button type="button" className="chip sm" onClick={clear}>Clear filters ✕</button>}
          </div>
        </Card>

        {phone ? list : (
          <div className="split">
            {list}
            <div className="sticky">
              {sel ? <EditForm key={sel.id + (sel.pending ? 'p' : '')} entry={sel} onSaved={onSaved} onDeleted={() => setSelId(null)} /> : <Card><div className="empty">Select an entry to edit it.</div></Card>}
            </div>
          </div>
        )}
      </div>

      {phone && sel && sheet !== 'none' && (
        <Sheet onClose={() => setSheet('none')}>
          {sheet === 'summary' ? (
            <SummarySheet e={sel} onEdit={() => setSheet('edit')} onClose={() => setSheet('none')} />
          ) : (
            <EditForm entry={sel} inSheet onCancel={() => setSheet('summary')} onSaved={onSaved} onDeleted={() => { setSheet('none'); setSelId(null); }} />
          )}
        </Sheet>
      )}
    </>
  );
}

function SummarySheet({ e, onEdit, onClose }: { e: Entry; onEdit: () => void; onClose: () => void }) {
  const catColor = useCatColor();
  const [confirm, setConfirm] = useState(false);
  return (
    <>
      <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
        <CatIcon name={e.category} color={catColor(e.category)} />
        <div style={{ flex: 1, minWidth: 0 }}><b style={{ fontSize: 17 }}>{e.category}</b><div className="muted" style={{ fontSize: 13 }}>{dayName(e.date)} {fmtDate(e.date)}</div></div>
        <div style={{ fontSize: 20, fontWeight: 700 }}><Amount e={e} /></div>
      </div>
      <div className="rows" style={{ fontSize: 14 }}>
        {[['Person', e.person], ['Spent Via', e.via], ['Cost', <CostTag key="t" e={e} />], ['Place / Note', e.note || '–']].map(([k, v]) => (
          <div key={String(k)} style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 0', borderBottom: '1px solid var(--line)' }}><span className="muted">{k}</span><span>{v}</span></div>
        ))}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: 10 }}>
        <button className="btn danger" onClick={() => setConfirm(true)}><Icon n="trash" size={18} />Delete</button>
        <button className="btn pri" onClick={onEdit}><Icon n="edit" size={18} />Edit entry</button>
      </div>
      <button className="btn" onClick={onClose}>Close</button>
      {confirm && <Confirm title="Delete this entry?" text={`${e.category} · ${fmtDate(e.date)} will be removed from the Excel file.`} ok="Delete" onCancel={() => setConfirm(false)} onOk={() => { onClose(); deleteEntry(e).then(() => toast('✓ Entry deleted from Excel'), (x) => toast(`Not deleted – ${(x as Error).message}`, 'error')); }} />}
    </>
  );
}

function EditForm({ entry, onSaved, onDeleted, onCancel, inSheet }: { entry: Entry; onSaved: () => void; onDeleted: () => void; onCancel?: () => void; inSheet?: boolean }) {
  const settings = useStore((s) => s.settings);
  const init = { date: entry.date, person: entry.person, via: entry.via, category: entry.category, spent: amountInput(entry.spent), received: amountInput(entry.received), note: entry.note };
  const [v, setV] = useState(init);
  const [confirm, setConfirm] = useState(false);
  const dirty = JSON.stringify(v) !== JSON.stringify(init);
  const income = kind({ category: v.category, via: v.via }) !== 'expense';
  const sp = parseAmount(v.spent);
  const rc = parseAmount(v.received);
  const set = (k: keyof typeof v) => (val: string) => setV({ ...v, [k]: val });
  const withCur = (list: string[], cur: string) => (list.includes(cur) ? list : [cur, ...list]);

  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const save = async () => {
    const next: Entry = { ...entry, date: v.date, person: v.person, via: v.via, category: v.category, note: v.note.trim(), spent: income ? null : sp || null, received: rc || null };
    setBusy(true); setErr('');
    try {
      await updateEntry(entry, next);
    } catch (x) {
      setBusy(false);
      setErr(`Not saved: ${(x as Error).message}`);
      toast(`Not saved – ${(x as Error).message}`, 'error');
      return;
    }
    setBusy(false);
    toast(demoMode ? '✓ Saved (demo – not in Excel)' : '✓ Changes saved to Excel');
    onSaved();
  };

  return (
    <Card style={inSheet ? { border: 0, padding: 0 } : undefined}>
      <div className="hd">
        <h2>Edit entry</h2>
        {inSheet && <button className="link" onClick={onCancel}>Cancel</button>}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2,minmax(0,1fr))', gap: 12 }}>
        <label className="field"><span className="flabel">Date</span><input type="date" className="inp" value={v.date} onChange={(e) => e.target.value && set('date')(e.target.value)} /></label>
        <label className="field"><span className="flabel">Day</span><input className="inp" readOnly value={dayName(v.date)} /></label>
        <label className="field"><span className="flabel">Person</span><Select large label="Person" value={v.person} onChange={set('person')} options={withCur(settings.people.map((p) => p.name), v.person).map((n) => [n, n])} /></label>
        <label className="field"><span className="flabel">Spent Via</span><Select large label="Spent Via" value={v.via} onChange={set('via')} options={withCur(settings.vias, v.via).map((n) => [n, n])} /></label>
      </div>
      <label className="field"><span className="flabel">Expense Category</span><Select large label="Expense Category" value={v.category} onChange={(c) => { const inc = INCOME_CATS.find((x) => x.cat === c); setV({ ...v, category: c, via: inc ? inc.via : v.via }); }} options={withCur(settings.categories.map((c) => c.name), v.category).map((n) => [n, n])} /></label>
      {income ? (
        <label className="field"><span className="flabel">Amount Received</span><input className="inp num" inputMode="decimal" value={v.received} onChange={(e) => set('received')(e.target.value)} /></label>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2,minmax(0,1fr))', gap: 12 }}>
          <label className="field"><span className="flabel">Amount Spent</span><input className="inp num" inputMode="decimal" value={v.spent} onChange={(e) => set('spent')(e.target.value)} /></label>
          <label className="field"><span className="flabel">Money back · Amount Received</span><input className="inp num" inputMode="decimal" placeholder="0,00" value={v.received} onChange={(e) => set('received')(e.target.value)} /></label>
        </div>
      )}
      {!income && <div style={{ fontSize: 14 }}>Net spent <b className="num">{eur(round2(sp - rc))}</b> <span className="muted">· {v.via === 'Bank Acc' ? 'Fixed cost' : 'Variable cost'}</span></div>}
      {income && <div style={{ fontSize: 14 }} className="rec">Income · {INCOME_CATS.find((x) => x.cat === v.category)?.tag}</div>}
      <label className="field"><span className="flabel">Place / Note</span><input className="inp" value={v.note} onChange={(e) => set('note')(e.target.value)} /></label>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        <button className="btn pri" style={{ flex: 2, height: inSheet ? 56 : 44 }} disabled={!dirty || busy} onClick={save}>{busy ? 'Saving to Excel…' : 'Save changes'}</button>
        {dirty && !inSheet && <button className="btn" onClick={() => setV(init)}>Cancel</button>}
        <button className="btn danger" onClick={() => setConfirm(true)}><Icon n="trash" size={18} />Delete</button>
      </div>
      {confirm && <Confirm title="Delete this entry?" text={`${entry.category} · ${fmtDate(entry.date)} · ${eur(net(entry) || entry.received || 0)} will be removed from the Excel file.`} ok="Delete" onCancel={() => setConfirm(false)} onOk={() => { setConfirm(false); onDeleted(); deleteEntry(entry).then(() => toast('✓ Entry deleted from Excel'), (x) => toast(`Not deleted – ${(x as Error).message}`, 'error')); }} />}
      {err && <div className="delta bad" role="alert" style={{ whiteSpace: 'normal', fontSize: 14, padding: '10px 14px', borderRadius: 12 }}>{err}</div>}
      <span className="note" style={{ fontSize: 12 }}>Changes are written back to the same row in Excel.</span>
    </Card>
  );
}
