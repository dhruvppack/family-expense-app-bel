import { useMemo, useRef, useState } from 'react';
import { addEntry, defaultPerson, deleteEntry, newId, toast, useStore } from '../lib/store';
import type { Entry } from '../lib/types';
import { INCOME_CATS, kind } from '../lib/rules';
import { dayName, todayISO } from '../lib/dates';
import { eur, parseAmount, round2 } from '../lib/format';
import { Card, Icon, Seg, go, usePhone } from '../components/ui';
import { demoMode } from '../config';

type Mode = 'exp' | 'rec';
const INCOME_NAMES = INCOME_CATS.map((c) => c.cat);

export default function AddEntry() {
  const settings = useStore((s) => s.settings);
  const phone = usePhone();
  const amtRef = useRef<HTMLInputElement>(null);

  const [mode, setMode] = useState<Mode>('exp');
  const [amt, setAmt] = useState('');
  const [back, setBack] = useState('');
  const [showBack, setShowBack] = useState(false);
  const [date, setDate] = useState(todayISO());
  const [person, setPerson] = useState(defaultPerson());
  const [cat, setCat] = useState(settings.recent[0] || 'Grocery');
  const [via, setVia] = useState('Card');
  const [note, setNote] = useState('');
  const [all, setAll] = useState(false);
  const [q, setQ] = useState('');
  const [err, setErr] = useState('');

  const rec = mode === 'rec';
  const expenseCats = settings.categories.filter((c) => !INCOME_NAMES.includes(c.name));
  const quick = useMemo(() => {
    const names = [...settings.recent, ...expenseCats.filter((c) => c.fav).map((c) => c.name)];
    const uniq = [...new Set(names)].filter((n) => expenseCats.some((c) => c.name === n));
    if (!uniq.includes(cat) && !INCOME_NAMES.includes(cat)) uniq.unshift(cat);
    return uniq.slice(0, 9);
  }, [settings.recent, settings.categories, cat]);
  const color = (n: string) => settings.categories.find((c) => c.name === n)?.color || '#8A94A0';
  const isFav = (n: string) => !!settings.categories.find((c) => c.name === n)?.fav;

  const amount = parseAmount(amt);
  const backAmt = parseAmount(back);
  const netV = round2(amount - backAmt);
  const useNet = !rec && showBack && backAmt > 0;

  const switchMode = (m: Mode) => {
    setMode(m);
    setErr('');
    if (m === 'rec') { setCat('Salary Received'); setVia('Bank Acc'); setShowBack(false); setBack(''); }
    else { setCat(settings.recent[0] || 'Grocery'); setVia('Card'); }
  };

  const pickIncome = (c: string) => {
    setCat(c);
    setVia(INCOME_CATS.find((x) => x.cat === c)!.via);
  };

  const [saving, setSaving] = useState(false);

  const save = async (another: boolean) => {
    if (saving) return;
    if (!(amount > 0)) { setErr('Enter an amount'); amtRef.current?.focus(); return; }
    if (useNet && backAmt > amount) { setErr('Money back is more than the amount paid'); return; }
    const e: Entry = {
      id: newId(), date, person, category: cat, via,
      spent: rec ? null : amount,
      received: rec ? amount : useNet ? backAmt : null,
      note: note.trim(),
    };
    if (rec && kind(e) === 'expense') { setErr(`${cat} must be received via ${INCOME_CATS.find((x) => x.cat === cat)?.via}`); return; }
    setErr('');
    setSaving(true);
    try {
      await addEntry(e);
    } catch (x) {
      setSaving(false);
      const why = (x as Error).message;
      setErr(`Not saved: ${why}`);
      toast(`Not saved – ${why}`, 'error');
      return;
    }
    setSaving(false);
    const where = demoMode ? 'demo – not in Excel' : 'in Excel';
    toast(`✓ Saved ${where} · ${cat} · ${eur(rec ? amount : useNet ? netV : amount)}`, 'ok', () => {
      deleteEntry(e).then(() => toast('Entry removed again'), (x) => toast(`Could not undo – ${(x as Error).message}`, 'error'));
    });
    if (another) {
      setAmt(''); setBack(''); setShowBack(false); setNote('');
      amtRef.current?.focus();
    } else {
      go('/');
    }
  };

  const saveLabel = saving ? 'Saving to Excel…' : (rec ? 'Save received' : 'Save expense') + (useNet ? ` · net ${eur(netV)}` : amount ? ` · ${eur(amount)}` : '');

  const filteredAll = expenseCats.filter((c) => c.name.toLowerCase().includes(q.toLowerCase()));

  const form = (
    <>
      <Seg full value={mode} options={[['exp', 'Expense'], ['rec', 'Received']]} onChange={switchMode} label="Type" />

      <div className="field">
        <label htmlFor="amt">{rec ? 'Amount received' : 'Amount spent'}</label>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, borderBottom: '2px solid var(--line2)', paddingBottom: 4 }}>
          <span style={{ fontSize: 34, fontWeight: 700, color: 'var(--muted)' }}>€</span>
          <input
            id="amt" ref={amtRef} autoFocus={!phone} inputMode="decimal" placeholder="0,00" value={amt}
            onChange={(e) => { setAmt(e.target.value.replace(/[^\d.,]/g, '')); setErr(''); }}
            onKeyDown={(e) => e.key === 'Enter' && save(false)}
            style={{ fontSize: 40, fontWeight: 700, border: 0, outline: 0, background: 'transparent', width: '100%', color: rec ? 'var(--rec)' : 'var(--ink)', fontVariantNumeric: 'tabular-nums' }}
          />
        </div>
        {!rec && !showBack && (
          <button type="button" className="link" style={{ alignSelf: 'flex-start', marginTop: 4 }} onClick={() => setShowBack(true)}>+ Money back – a return, or friends paying you back</button>
        )}
        {showBack && !rec && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, background: 'var(--soft)', borderRadius: 12, padding: 12, marginTop: 6 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <label htmlFor="back" style={{ fontSize: 13, fontWeight: 600 }}>Money back · Amount Received</label>
              <button type="button" className="link" onClick={() => { setShowBack(false); setBack(''); }}>Remove</button>
            </div>
            <input id="back" className="inp" inputMode="decimal" placeholder="0,00" value={back} onChange={(e) => setBack(e.target.value.replace(/[^\d.,]/g, ''))} />
            <span style={{ fontSize: 14 }}>You really spent <b className="num">{eur(netV)}</b></span>
          </div>
        )}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '3fr 2fr', gap: 12 }}>
        <div className="field">
          <label htmlFor="date">Date</label>
          <input id="date" type="date" className="inp" value={date} max="2100-12-31" onChange={(e) => e.target.value && setDate(e.target.value)} />
        </div>
        <div className="field">
          <span className="flabel">Day</span>
          <input className="inp" readOnly value={dayName(date)} aria-label="Day" />
        </div>
      </div>

      <div className="field">
        <span className="flabel">Person</span>
        <div className="chips">
          {settings.people.map((p) => (
            <button key={p.name} type="button" className={'chip' + (person === p.name ? ' on' : '')} onClick={() => setPerson(p.name)}>
              <span className="pdot" style={{ background: p.color }} />{p.name}
            </button>
          ))}
        </div>
      </div>

      <div className="field">
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
          <span className="flabel">Category</span>
          <span className="note" style={{ fontSize: 12 }}>{rec ? 'Picking one sets “Received via”' : 'Recent & ★ favourites'}</span>
        </div>
        <div className="chips">
          {(rec ? INCOME_NAMES : quick).map((n) => (
            <button key={n} type="button" className={'chip' + (cat === n ? ' on' : '')} onClick={() => (rec ? pickIncome(n) : setCat(n))}>
              <span className="sw" style={{ background: color(n) }} />{n}{!rec && isFav(n) ? ' ★' : ''}
            </button>
          ))}
          {!rec && (
            <button type="button" className="chip" onClick={() => setAll(!all)} style={{ borderStyle: 'dashed' }}>
              <Icon n="search" size={16} />{all ? 'Hide list' : `All ${expenseCats.length} categories`}
            </button>
          )}
        </div>
        {rec && <span className="note" style={{ fontSize: 12 }}>Salary Received → Bank Acc (counts for next month) · Parentia → Bank Acc · Sodexo / Monizze → meal cheques · ECO Cheques → ECO cheques · Received → any method (Cash by default)</span>}
        {all && !rec && (
          <div style={{ border: '1px solid var(--line)', borderRadius: 12, padding: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div className="search"><Icon n="search" size={18} /><input autoFocus placeholder="Search categories" value={q} onChange={(e) => setQ(e.target.value)} /></div>
            <div style={{ maxHeight: 240, overflow: 'auto', display: 'flex', flexDirection: 'column' }}>
              {filteredAll.map((c) => (
                <button key={c.name} type="button" className={'row' + (cat === c.name ? ' sel' : '')} style={{ minHeight: 44, padding: '8px 6px' }} onClick={() => { setCat(c.name); setAll(false); setQ(''); }}>
                  <span className="sw" style={{ background: c.color }} />
                  <span className="mid">{c.name}</span>
                  {c.fav && <span>★</span>}
                </button>
              ))}
              {!filteredAll.length && <span className="note" style={{ padding: 8 }}>No category found – add it in Settings.</span>}
            </div>
          </div>
        )}
      </div>

      <div className="field">
        <span className="flabel">{rec ? 'Received via' : 'Spent via'}</span>
        <div className="chips">
          {settings.vias.map((v) => (
            <button key={v} type="button" className={'chip sm' + (via === v ? ' on' : '')} onClick={() => setVia(v)}>{v}{!rec && v === 'Bank Acc' ? ' · fixed' : ''}</button>
          ))}
        </div>
      </div>

      <div className="field">
        <label htmlFor="note">Place / Note <span className="muted" style={{ fontWeight: 400 }}>(optional)</span></label>
        <input id="note" className="inp" placeholder="e.g. Delhaize" value={note} onChange={(e) => setNote(e.target.value)} />
      </div>

      {err && <div className="delta bad" role="alert" style={{ alignSelf: 'stretch', fontSize: 14, whiteSpace: 'normal', padding: '10px 14px', borderRadius: 12 }}>{err}</div>}

      <div style={{ display: 'flex', gap: 10, flexDirection: phone ? 'column' : 'row', ...(phone ? { position: 'sticky', bottom: -16, background: 'var(--card)', padding: '12px 0 16px', margin: '0 0 -16px', borderTop: '1px solid var(--line)' } : {}) }}>
        <button type="button" className="btn pri big" style={{ flex: phone ? 'none' : 2 }} disabled={saving} onClick={() => save(false)}>{saveLabel}</button>
        <button type="button" className="btn big" style={{ flex: phone ? 'none' : 1, height: phone ? 48 : undefined }} disabled={saving} onClick={() => save(true)}>Save &amp; add another</button>
      </div>
    </>
  );

  if (phone) {
    return (
      <div style={{ position: 'fixed', inset: 0, background: 'var(--card)', zIndex: 45, display: 'flex', flexDirection: 'column' }}>
        <header style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: 'calc(10px + env(safe-area-inset-top)) 12px 8px', borderBottom: '1px solid var(--line)' }}>
          <button type="button" className="ibtn" aria-label="Close" onClick={() => history.length > 1 ? history.back() : go('/')}><Icon n="x" /></button>
          <b style={{ fontSize: 17 }}>Add expense/income</b>
          <span style={{ width: 40 }} />
        </header>
        <div style={{ flex: 1, overflow: 'auto', padding: '16px 16px calc(16px + env(safe-area-inset-bottom))', display: 'flex', flexDirection: 'column', gap: 18 }}>{form}</div>
      </div>
    );
  }

  return (
    <>
      <header className="top">
        <div><h1>Add expense/income</h1><p>Writes one row to the Excel file</p></div>
      </header>
      <div className="scroll">
        <Card style={{ maxWidth: 720, gap: 20 }}>{form}</Card>
      </div>
    </>
  );
}
