import { useState } from 'react';
import { Icon, Sheet } from './ui';

/** sheet with a searchable tick list; empty selection = no filter */
export function PickMany({ title, options, value, color, onDone, onClose }: { title: string; options: string[]; value: string[]; color?: (n: string) => string; onDone: (v: string[]) => void; onClose: () => void }) {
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

/** a select-looking button that opens PickMany */
export function PickManyButton({ label, title, allText, value, options, color, onChange }: {
  label: string; title: string; allText: string; value: string[]; options: string[]; color?: (n: string) => string; onChange: (v: string[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const text = value.length === 0 ? allText : value.length === 1 ? value[0] : `${value[0]} +${value.length - 1}`;
  return (
    <div className="field">
      <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--muted)' }}>{label}</span>
      <button type="button" className="sel" style={{ textAlign: 'left', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} onClick={() => setOpen(true)}>{text}</button>
      {open && <PickMany title={title} options={options} value={value} color={color} onDone={(v) => { onChange(v); setOpen(false); }} onClose={() => setOpen(false)} />}
    </div>
  );
}

/** Everyone / Dhruv / Riddhi / Kids */
export function PersonChips({ people, value, onChange }: { people: { name: string; color: string }[]; value: string; onChange: (v: string) => void }) {
  return (
    <div className="chips" role="group" aria-label="Show">
      <span className="muted" style={{ fontSize: 13, alignSelf: 'center', marginRight: 4 }}>Show</span>
      {[{ name: '', color: '' }, ...people].map((p) => (
        <button key={p.name || 'all'} type="button" className={'chip sm' + (value === p.name ? ' on' : '')} onClick={() => onChange(p.name)}>
          {p.name && <span className="pdot" style={{ background: p.color }} />}{p.name || 'Everyone'}
        </button>
      ))}
    </div>
  );
}
