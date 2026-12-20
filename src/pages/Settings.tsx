import { useState } from 'react';
import { resetDemo, signOut, sync, toast, updateSettings, useStore } from '../lib/store';
import { fileInfo } from '../lib/graph';
import { config, demoMode } from '../config';
import { colorFor } from '../lib/defaults';
import { INCOME_CATS } from '../lib/rules';
import { Card, Icon, Seg } from '../components/ui';

export default function Settings() {
  const s = useStore((x) => x.settings);
  const sy = useStore((x) => x.sync);
  const count = useStore((x) => x.entries.length);
  const user = useStore((x) => x.user);
  const outbox = useStore((x) => x.outbox.length);
  const info = demoMode ? null : fileInfo();
  const last = sy.last ? new Date(sy.last) : null;

  const [newCat, setNewCat] = useState('');
  const [newVia, setNewVia] = useState('');
  const [newPerson, setNewPerson] = useState('');
  const [catQ, setCatQ] = useState('');
  const [showAllCats, setShowAllCats] = useState(false);

  const usedColors = new Set(s.categories.map((c) => c.color));
  const addCat = () => {
    const name = newCat.trim();
    if (!name) return;
    if (s.categories.some((c) => c.name.toLowerCase() === name.toLowerCase())) return toast('That category already exists', 'error');
    updateSettings({ categories: [...s.categories, { name, color: colorFor(name, usedColors) }] });
    setNewCat('');
  };
  const addVia = () => {
    const v = newVia.trim();
    if (!v || s.vias.includes(v)) return;
    updateSettings({ vias: [...s.vias, v] });
    setNewVia('');
  };
  const addPerson = () => {
    const p = newPerson.trim();
    if (!p || s.people.some((x) => x.name === p)) return;
    updateSettings({ people: [...s.people, { name: p, color: '#6E7F99' }] });
    setNewPerson('');
  };
  const setCat = (name: string, patch: Partial<{ color: string; fav: boolean }>) =>
    updateSettings({ categories: s.categories.map((c) => (c.name === name ? { ...c, ...patch } : c)) });

  const cats = s.categories.filter((c) => c.name.toLowerCase().includes(catQ.toLowerCase()));
  const catsShown = showAllCats || catQ ? cats : cats.slice(0, 12);
  const incomeNames = INCOME_CATS.map((x) => x.cat);

  return (
    <>
      <header className="top"><div><h1>Settings</h1><p>Lists, data source and preferences</p></div></header>
      <div className="scroll">
        <div className="g g2" style={{ alignItems: 'start' }}>
          <div className="col">
            <Card>
              <div className="hd"><h2>Data source</h2><span className={'delta ' + (demoMode ? 'warnc' : sy.state === 'error' ? 'bad' : 'good')}>{demoMode ? 'Demo mode' : sy.state === 'error' ? 'Not synced' : 'Connected'}</span></div>
              {demoMode ? (
                <p className="note" style={{ margin: 0 }}>Sample data only – nothing is saved to Excel. Open the app link without ?demo to use the real Excel file.</p>
              ) : null}
              <div className="rows" style={{ fontSize: 14 }}>
                {[
                  ['File', info?.name || config.workbookName],
                  ['Path', info?.path || `Family › Documents › ${config.folderPath}`],
                  ['Table', config.table],
                  ['Last sync', last ? `${last.toLocaleDateString('en-GB')} ${last.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}` : '–'],
                  ['Rows', String(count)],
                  ['Signed in as', user?.email || '–'],
                ].map(([k, v]) => (
                  <div key={k} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '9px 0', borderBottom: '1px solid var(--line)' }}>
                    <span className="muted">{k}</span><span style={{ textAlign: 'right', overflowWrap: 'anywhere' }}>{v}</span>
                  </div>
                ))}
              </div>
              {sy.state === 'error' && <div className="delta bad" style={{ whiteSpace: 'normal' }}>{sy.error}</div>}
              {outbox > 0 && <div className="delta warnc">{outbox} change(s) waiting to be written</div>}
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button className="btn" onClick={() => sync().then(() => toast(demoMode ? 'Demo data is local' : 'Synced'))}><Icon n="sync" size={18} />Sync now</button>
                {info?.webUrl && <a className="btn" href={info.webUrl} target="_blank" rel="noreferrer"><Icon n="ext" size={18} />Open in Excel</a>}
                {demoMode && <button className="btn" onClick={() => { resetDemo(); toast('Sample data reset'); }}>Reset sample data</button>}
                <button className="btn danger" onClick={() => signOut()}>Sign out</button>
              </div>
            </Card>

            <Card>
              <div className="hd"><h2>Preferences</h2></div>
              <Row label="Currency"><span className="num">EUR · € 1.234,56</span></Row>
              <Row label="Date format"><span>DD/MM/YYYY</span></Row>
              <Row label="Theme"><Seg small value={s.theme} options={[['light', 'Light'], ['dark', 'Dark'], ['system', 'System']]} onChange={(t) => updateSettings({ theme: t })} /></Row>
              <Row label="Savings target" sub="Used by the Saved vs spent gauge">
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <button className="ibtn" aria-label="Lower target" onClick={() => updateSettings({ savingsTarget: Math.max(0, s.savingsTarget - 5) })}>−</button>
                  <b className="num" style={{ width: 48, textAlign: 'center' }}>{s.savingsTarget}%</b>
                  <button className="ibtn" aria-label="Raise target" onClick={() => updateSettings({ savingsTarget: Math.min(100, s.savingsTarget + 5) })}>+</button>
                </div>
              </Row>
              <Row label="Salary and meal cheques count for the next month" sub="Salary or Sodexo/Monizze of 27/11 pays for December">
                <button className={'switch' + (s.salaryNextMonth ? ' on' : '')} role="switch" aria-checked={s.salaryNextMonth} aria-label="Salary and meal cheques count for the next month" onClick={() => updateSettings({ salaryNextMonth: !s.salaryNextMonth })} />
              </Row>
            </Card>

            <Card>
              <div className="hd"><h2>Payment methods</h2></div>
              <div className="rows">
                {s.vias.map((v) => (
                  <div key={v} className="row" style={{ minHeight: 48, cursor: 'default' }}>
                    <span className="mid">{v}</span>
                    <span className={'tag ' + (v === 'Bank Acc' ? 'fixed' : 'variable')}>{v === 'Bank Acc' ? 'Fixed' : 'Variable'}</span>
                  </div>
                ))}
              </div>
              <p className="note" style={{ margin: 0 }}>Rule: everything paid via Bank Acc is a fixed cost; every other method is variable. Income rows are neither.</p>
              <AddRow value={newVia} onChange={setNewVia} onAdd={addVia} placeholder="New payment method" />
              <p className="note" style={{ margin: 0 }}>Also editable in the <b>PaymentMethods</b> sheet.</p>
            </Card>

            <Card>
              <div className="hd"><h2>People</h2></div>
              <div className="rows">
                {s.people.map((p) => (
                  <div key={p.name} className="row" style={{ minHeight: 48, cursor: 'default' }}>
                    <input type="color" aria-label={`Colour for ${p.name}`} value={p.color} onChange={(e) => updateSettings({ people: s.people.map((x) => (x.name === p.name ? { ...x, color: e.target.value } : x)) })} style={{ width: 32, height: 32, border: 0, background: 'none', padding: 0 }} />
                    <span className="mid">{p.name}</span>
                  </div>
                ))}
              </div>
              <AddRow value={newPerson} onChange={setNewPerson} onAdd={addPerson} placeholder="New person" />
              <p className="note" style={{ margin: 0 }}>Also editable in the <b>People</b> sheet.</p>
            </Card>
          </div>

          <Card>
            <div className="hd"><h2>Categories</h2><span className="muted" style={{ fontSize: 13 }}>{s.categories.length} categories</span></div>
            <div className="search"><Icon n="search" size={18} /><input placeholder="Search categories" value={catQ} onChange={(e) => setCatQ(e.target.value)} /></div>
            <div className="rows">
              {catsShown.map((c) => (
                <div key={c.name} className="row" style={{ minHeight: 52, cursor: 'default' }}>
                  <input type="color" aria-label={`Colour for ${c.name}`} value={c.color} onChange={(e) => setCat(c.name, { color: e.target.value })} style={{ width: 32, height: 32, border: 0, background: 'none', padding: 0, cursor: 'pointer' }} />
                  <span className="mid"><b style={{ fontWeight: 500 }}>{c.name}</b>{incomeNames.includes(c.name) && <small>Income category</small>}</span>
                  {!incomeNames.includes(c.name) && (
                    <button className="ibtn" aria-label={c.fav ? `Remove ${c.name} from favourites` : `Add ${c.name} to favourites`} aria-pressed={!!c.fav} onClick={() => setCat(c.name, { fav: !c.fav })} style={{ color: c.fav ? '#D99A0B' : 'var(--muted)' }}>
                      <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z" fill={c.fav ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" /></svg>
                    </button>
                  )}
                </div>
              ))}
            </div>
            {!showAllCats && !catQ && cats.length > 12 && <button className="btn" onClick={() => setShowAllCats(true)}>Show all {cats.length} categories</button>}
            <AddRow value={newCat} onChange={setNewCat} onAdd={addCat} placeholder="New category" />
            <p className="note" style={{ margin: 0 }}>This list is the <b>Categories</b> sheet in the Excel file. Add many at once there (Category, Colour like #2E9E5B, Favourite Yes/No) – the app picks them up at the next sync.</p>
          </Card>
        </div>
      </div>
    </>
  );
}

function Row({ label, sub, children }: { label: string; sub?: string; children: React.ReactNode }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, padding: '6px 0', flexWrap: 'wrap' }}>
      <div style={{ display: 'flex', flexDirection: 'column' }}><span style={{ fontWeight: 500 }}>{label}</span>{sub && <span className="note" style={{ fontSize: 12 }}>{sub}</span>}</div>
      {children}
    </div>
  );
}

function AddRow({ value, onChange, onAdd, placeholder }: { value: string; onChange: (v: string) => void; onAdd: () => void; placeholder: string }) {
  return (
    <form style={{ display: 'flex', gap: 8 }} onSubmit={(e) => { e.preventDefault(); onAdd(); }}>
      <input className="inp" style={{ height: 44 }} placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value)} />
      <button className="btn" type="submit"><Icon n="plus" size={18} />Add</button>
    </form>
  );
}
