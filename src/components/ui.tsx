import { useEffect, useState, type ReactNode } from 'react';
import type { Entry } from '../lib/types';
import { LIGHT_SWATCHES } from '../lib/defaults';
import { costTag, incomeTag, isIncome, net } from '../lib/rules';
import { eur } from '../lib/format';
import { useStore, closeToast } from '../lib/store';

// ---------- routing (hash based, no reloads) ----------

export function useRoute(): { path: string; params: URLSearchParams } {
  const read = () => {
    const h = window.location.hash.replace(/^#/, '') || '/';
    const [path, q] = h.split('?');
    return { path, params: new URLSearchParams(q || '') };
  };
  const [r, setR] = useState(read);
  useEffect(() => {
    const f = () => setR(read());
    window.addEventListener('hashchange', f);
    return () => window.removeEventListener('hashchange', f);
  }, []);
  return r;
}
export const go = (path: string) => {
  window.location.hash = path;
};

// ---------- media ----------

export function useMedia(q: string): boolean {
  const [m, setM] = useState(() => window.matchMedia(q).matches);
  useEffect(() => {
    const mq = window.matchMedia(q);
    const f = () => setM(mq.matches);
    mq.addEventListener('change', f);
    return () => mq.removeEventListener('change', f);
  }, [q]);
  return m;
}
export const usePhone = () => useMedia('(max-width: 699px)');

// ---------- icons ----------

const P: Record<string, string> = {
  home: 'M4 4h7v9H4zM13 4h7v5h-7zM13 11h7v9h-7zM4 15h7v5H4z',
  plus: 'M12 5v14M5 12h14',
  list: 'M4 6h16M4 12h16M4 18h10',
  chart: 'M5 20v-9M12 20V5M19 20v-6',
  settings: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4',
  left: 'M15 6l-6 6 6 6',
  right: 'M9 6l6 6-6 6',
  x: 'M6 6l12 12M18 6L6 18',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4',
  sync: 'M20 11a8 8 0 0 0-14.9-3M4 4v4h4M4 13a8 8 0 0 0 14.9 3M20 20v-4h-4',
  shield: 'M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6zM9 12l2 2 4-4',
  star: 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z',
  trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
  edit: 'M4 20h4L19 9l-4-4L4 16zM13 7l4 4',
  down: 'M12 4v12M6 10l6 6 6-6M5 20h14',
  ext: 'M14 4h6v6M20 4l-9 9M18 14v6H4V6h6',
  check: 'M5 12l5 5 9-10',
  back: 'M20 12H4M10 6l-6 6 6 6',
};
export function Icon({ n, size, style }: { n: keyof typeof P | string; size?: number; style?: React.CSSProperties }) {
  return (
    <svg className="ico" viewBox="0 0 24 24" aria-hidden="true" style={{ ...(size ? { width: size, height: size } : {}), ...style }}>
      <path d={P[n] ?? n} />
    </svg>
  );
}

// ---------- small bits ----------

export function Delta({ text, tone }: { text: string; tone: 'good' | 'bad' | 'flat' | 'warnc' }) {
  return <span className={'delta ' + tone}>{text}</span>;
}

export function Seg<T extends string>({ value, options, onChange, small, full, label }: { value: T; options: [T, string][]; onChange: (v: T) => void; small?: boolean; full?: boolean; label?: string }) {
  return (
    <div className={'seg' + (small ? ' sm' : '') + (full ? ' full' : '')} role="group" aria-label={label}>
      {options.map(([v, l]) => (
        <button key={v} type="button" className={v === value ? 'on' : ''} aria-pressed={v === value} onClick={() => onChange(v)}>
          {l}
        </button>
      ))}
    </div>
  );
}

export function Select({ value, onChange, options, label, bold, style, large }: { value: string; onChange: (v: string) => void; options: [string, string][]; label: string; bold?: boolean; style?: React.CSSProperties; large?: boolean }) {
  return (
    <select className={'sel' + (bold ? ' b' : '') + (large ? ' lg' : '')} aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} style={style}>
      {options.map(([v, l]) => (
        <option key={v} value={v}>{l}</option>
      ))}
    </select>
  );
}

export function useCatColor() {
  const cats = useStore((s) => s.settings.categories);
  return (name: string) => cats.find((c) => c.name === name)?.color || '#8A94A0';
}
export function usePersonColor() {
  const people = useStore((s) => s.settings.people);
  return (name: string) => people.find((p) => p.name === name)?.color || '#6E7F99';
}

export function CatIcon({ name, color }: { name: string; color: string }) {
  const initials = name.split(/[\s&]+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
  return (
    <span className={'cic' + (LIGHT_SWATCHES.has(color) ? ' dk' : '')} style={{ background: color }} aria-hidden="true">
      {initials}
    </span>
  );
}

export function CostTag({ e }: { e: Entry }) {
  const t = costTag(e);
  const label = t === 'Received' ? incomeTag(e) : t;
  return <span className={'tag ' + t.toLowerCase()}>{label}</span>;
}

/** amount cell: net with "€ 100,00 − € 80,00 back" underneath */
export function Amount({ e }: { e: Entry }) {
  if (isIncome(e)) return <span className="num rec">+{eur(e.received || 0)}</span>;
  const n = net(e);
  return (
    <span className="num" style={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'flex-end' }}>
      <span>{eur(n)}</span>
      {e.received ? (
        <small className="muted" style={{ fontSize: 12, fontWeight: 500 }}>
          {eur(e.spent || 0)} − {eur(e.received)} back
        </small>
      ) : null}
    </span>
  );
}

export function Card({ children, className = '', style }: { children: ReactNode; className?: string; style?: React.CSSProperties }) {
  return <section className={'card ' + className} style={style}>{children}</section>;
}

export function Toast() {
  const t = useStore((s) => s.toast);
  if (!t) return null;
  return (
    <div className={'toast ' + (t.kind === 'error' ? 'error' : '')} role="status">
      <span>{t.msg}</span>
      {t.undo && (
        <button type="button" onClick={() => { t.undo!(); closeToast(); }}>Undo</button>
      )}
      <button type="button" aria-label="Close" onClick={closeToast} style={{ color: '#fff', opacity: 0.7 }}>✕</button>
    </div>
  );
}

export function Confirm({ title, text, ok, onOk, onCancel }: { title: string; text: string; ok: string; onOk: () => void; onCancel: () => void }) {
  return (
    <div className="backdrop modal" onClick={onCancel}>
      <div className="dialog" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <h2 style={{ margin: 0, fontSize: 18 }}>{title}</h2>
        <p style={{ margin: 0 }} className="muted">{text}</p>
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          <button className="btn" onClick={onCancel}>Cancel</button>
          <button className="btn pri" style={{ background: '#B42318', borderColor: '#B42318' }} onClick={onOk}>{ok}</button>
        </div>
      </div>
    </div>
  );
}

export function Sheet({ children, onClose }: { children: ReactNode; onClose: () => void }) {
  useEffect(() => {
    const f = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', f);
    return () => window.removeEventListener('keydown', f);
  }, [onClose]);
  return (
    <div className="backdrop sheetwrap" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <div className="grab" />
        {children}
      </div>
    </div>
  );
}

export function FilterSelect({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: [string, string][] }) {
  return (
    <label className="field">
      <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--muted)' }}>{label}</span>
      <Select label={label} value={value} onChange={onChange} options={options} />
    </label>
  );
}
