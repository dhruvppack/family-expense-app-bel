// Lightweight SVG/CSS charts – no chart library, so the app stays small and fast.
import { eur, eurK, pct } from '../lib/format';
import { LIGHT_SWATCHES } from '../lib/defaults';
import { usePhone } from './ui';

const MONEY = '#7CC7A0';
const FIXED = '#3F6FA8';
const VAR = '#E08A1E';
const LEFT = '#1E7B34';
const OVER = '#D64545';

const short = (s: string) => s.replace('Debit Card', 'Debit').replace('Cash & Card', 'Cash+Card').replace('ECO Cheques', 'ECO');

// ---------- waterfall: money → one step per payment method → left ----------

export function Waterfall({ money, byVia, unit }: { money: number; byVia: [string, number][]; unit: string }) {
  const phone = usePhone();
  const steps = byVia.filter(([, v]) => Math.abs(v) >= 0.5).sort((a, b) => b[1] - a[1]);
  const spent = steps.reduce((s, [, v]) => s + v, 0);
  const left = money - spent;
  const max = Math.max(money, spent, 1);
  const H = 196;
  type B = { l: string; bot: number; h: number; c: string; v: string; full: string };
  const bars: B[] = [];
  bars.push({ l: phone ? 'Money' : `Money for the ${unit}`, bot: 0, h: money, c: MONEY, v: phone ? eurK(money) : eur(money, { dec: false }), full: `Money for the ${unit}: ${eur(money)}` });
  let level = money;
  for (const [via, v] of steps) {
    const top = level;
    level -= v;
    bars.push({ l: phone ? short(via) : via, bot: Math.min(level, top), h: Math.abs(v), c: via === 'Bank Acc' ? FIXED : VAR, v: '−' + (phone ? eurK(v).replace('−', '') : eur(v, { dec: false })), full: `${via}: ${eur(v)}` });
  }
  bars.push({ l: left < 0 ? 'Overspent' : 'Left', bot: Math.min(0, left), h: Math.abs(left), c: left < 0 ? OVER : LEFT, v: phone ? eurK(left) : eur(left, { dec: false }), full: `Left: ${eur(left)}` });
  const minV = Math.min(0, left);
  const span = max - minV;
  const y = (v: number) => ((v - minV) / span) * (H - 22);
  const gap = phone ? 4 : 10;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div className="legend">
        <span><span className="sw" style={{ background: MONEY }} />Money for the {unit}</span>
        <span><span className="sw" style={{ background: FIXED }} />Fixed · Bank Acc</span>
        <span><span className="sw" style={{ background: VAR }} />Variable · other methods</span>
        <span><span className="sw" style={{ background: LEFT }} />Left</span>
      </div>
      <div style={{ display: 'flex', gap, alignItems: 'stretch', height: H, borderBottom: '1px solid var(--line)', paddingTop: 8 }} role="img" aria-label={bars.map((b) => b.full).join(', ')}>
        {bars.map((b, i) => (
          <div key={i} style={{ flex: 1, position: 'relative', minWidth: 0 }} title={b.full}>
            <div style={{ position: 'absolute', left: 0, right: 0, bottom: y(b.bot), height: Math.max(2, y(b.bot + b.h) - y(b.bot)), background: b.c, borderRadius: 4 }} />
            <span className="num" style={{ position: 'absolute', left: -12, right: -12, bottom: y(b.bot + b.h) + 4, textAlign: 'center', fontSize: phone ? 10 : 12, fontWeight: 600, color: 'var(--ink2)' }}>{b.v}</span>
          </div>
        ))}
      </div>
      <div style={{ display: 'flex', gap }}>
        {bars.map((b, i) => (
          <span key={i} style={{ flex: 1, minWidth: 0, textAlign: 'center', fontSize: phone ? 10 : 12, color: 'var(--muted)', lineHeight: 1.25, overflowWrap: 'anywhere' }}>{b.l}</span>
        ))}
      </div>
    </div>
  );
}

// ---------- saved vs spent gauge ----------

export function gaugeView({ money, spent, target }: { money: number; spent: number; target: number }) {
  const over = spent > money;
  const savedPct = money > 0 ? Math.max(0, Math.min(100, ((money - spent) / money) * 100)) : 0;
  const spentPct = money > 0 ? Math.min(100, (spent / money) * 100) : 100;
  const L = Math.PI * 80;
  const ang = Math.PI * (1 - target / 100);
  const tx = (r: number) => 100 + r * Math.cos(ang);
  const ty = (r: number) => 100 - r * Math.sin(ang);
  const chip = over ? ['Overspent', 'bad'] : savedPct >= target ? ['On target', 'good'] : [`${Math.round(target - savedPct)} pts below target`, 'warnc'];
  return { chip, svg: (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ display: 'flex', justifyContent: 'center' }}>
        <svg viewBox="0 -16 200 138" width="100%" style={{ maxWidth: 280 }} role="img" aria-label={`Saved ${pct(savedPct)} of the money, target ${target}%`}>
          <path d="M 20 100 A 80 80 0 0 1 180 100" fill="none" stroke={VAR} strokeOpacity="0.28" strokeWidth="18" strokeLinecap="round" />
          {savedPct > 0 && <path d="M 20 100 A 80 80 0 0 1 180 100" fill="none" stroke={LEFT} strokeWidth="18" strokeLinecap="round" strokeDasharray={`${(savedPct / 100) * L} ${L}`} />}
          <line x1={tx(66)} y1={ty(66)} x2={tx(94)} y2={ty(94)} stroke="var(--ink)" strokeWidth="3" strokeLinecap="round" />
          <text x={tx(104)} y={ty(104) - 2} fontSize="9" fontWeight="700" fill="var(--ink)" textAnchor="middle">Target {target}%</text>
          <text x="100" y="88" fontSize="26" fontWeight="700" fill="var(--ink)" textAnchor="middle">{pct(savedPct)}</text>
          <text x="100" y="104" fontSize="10" fill="var(--muted)" textAnchor="middle">saved</text>
          <text x="20" y="118" fontSize="8" fill="var(--muted)" textAnchor="middle">0%</text>
          <text x="180" y="118" fontSize="8" fill="var(--muted)" textAnchor="middle">100%</text>
        </svg>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, fontSize: 13 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          <span style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--ink2)' }}><span className="sw" style={{ background: LEFT }} />Saved {pct(savedPct)}</span>
          <b className="num">{eur(Math.max(0, money - spent))}</b>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2, alignItems: 'flex-end' }}>
          <span style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--ink2)' }}><span className="sw" style={{ background: '#F3C68F' }} />Spent {pct(spentPct)}</span>
          <b className="num">{eur(spent)}</b>
        </div>
      </div>
    </div>
  ) };
}

// ---------- treemap: fixed vs variable, one tile per category ----------

interface Tile { name: string; v: number; color: string }

function Block({ tiles, h }: { tiles: Tile[]; h: number }) {
  const total = tiles.reduce((s, t) => s + t.v, 0) || 1;
  const [top, ...rest] = tiles;
  const restSum = rest.reduce((a, t) => a + t.v, 0) || 1;
  if (!top) return <div style={{ flex: 1 }} />;
  const topH = rest.length ? Math.max(0.42, Math.min(0.8, top.v / total)) : 1;
  const tc = (c: string) => (LIGHT_SWATCHES.has(c) ? '#15202B' : '#fff');
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0, height: h }}>
      <div title={`${top.name} · ${eur(top.v)}`} style={{ height: `${topH * 100}%`, background: top.color, color: tc(top.color), borderRadius: 8, padding: 10, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', overflow: 'hidden', minHeight: 0 }}>
        <b style={{ fontSize: 13, lineHeight: 1.2 }}>{top.name}</b>
        <span className="num" style={{ fontSize: 14, fontWeight: 700 }}>{eur(top.v, { dec: false })}</span>
      </div>
      {rest.length > 0 && (
        <div style={{ flex: 1, display: 'flex', gap: 4, minHeight: 0 }}>
          {rest.map((t) => {
            const show = t.v / restSum > 0.2 && t.v / total > 0.06;
            return (
              <div key={t.name} title={`${t.name} · ${eur(t.v)}`} style={{ flex: `${t.v} 1 0`, minWidth: 0, background: t.color, color: tc(t.color), borderRadius: 8, padding: 8, overflow: 'hidden', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                {show && <><b style={{ fontSize: 12, lineHeight: 1.2, overflow: 'hidden', textOverflow: 'ellipsis' }}>{t.name}</b><span className="num" style={{ fontSize: 12, fontWeight: 700 }}>{eur(t.v, { dec: false })}</span></>}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function group(m: Map<string, number>, color: (n: string) => string, maxTiles: number): Tile[] {
  const all = [...m].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).map(([name, v]) => ({ name, v, color: color(name) }));
  if (all.length <= maxTiles) return all;
  const keep = all.slice(0, maxTiles - 1);
  const others = all.slice(maxTiles - 1);
  keep.push({ name: `${others.length} other categories`, v: others.reduce((s, t) => s + t.v, 0), color: '#A9B2BC' });
  return keep;
}

export function Treemap({ fixed, variable, catFixed, catVariable, color, onPick }: { fixed: number; variable: number; catFixed: Map<string, number>; catVariable: Map<string, number>; color: (n: string) => string; onPick?: (cat: string) => void }) {
  const phone = usePhone();
  const total = Math.max(fixed + variable, 0.01);
  const fx = Math.max(fixed, 0);
  const vr = Math.max(variable, 0);
  const fTiles = group(catFixed, color, phone ? 3 : 5);
  const vTiles = group(catVariable, color, phone ? 4 : 6);
  const legend = [
    ...[...catFixed].map(([n, v]) => ({ n, v, t: 'Fixed' })),
    ...[...catVariable].map(([n, v]) => ({ n, v, t: 'Variable' })),
  ].filter((x) => Math.abs(x.v) >= 0.5).sort((a, b) => b.v - a.v);
  const fw = Math.max(0.18, Math.min(0.82, fx / (fx + vr || 1)));
  const H = phone ? 220 : 260;
  return (
    <>
      <div style={{ display: 'flex', height: 10, borderRadius: 999, overflow: 'hidden', background: 'var(--soft)' }}>
        <div style={{ width: `${(fx / total) * 100}%`, background: FIXED }} />
        <div style={{ width: `${(vr / total) * 100}%`, background: VAR }} />
      </div>
      <div style={{ display: 'flex', gap: 12, justifyContent: 'space-between', flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          <span className="lab" style={{ color: FIXED }}>Fixed costs · {pct((fx / total) * 100)}</span>
          <b className="num" style={{ fontSize: 20 }}>{eur(fixed)}</b>
          <span className="note" style={{ fontSize: 12 }}>Everything paid via Bank Acc</span>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2, alignItems: 'flex-end', textAlign: 'right' }}>
          <span className="lab" style={{ color: '#B26A12' }}>Variable costs · {pct((vr / total) * 100)}</span>
          <b className="num" style={{ fontSize: 20 }}>{eur(variable)}</b>
          <span className="note" style={{ fontSize: 12 }}>Everything paid by any other method</span>
        </div>
      </div>
      {fTiles.length + vTiles.length === 0 ? (
        <div className="empty">No spending in this period yet.</div>
      ) : (
        <div style={{ display: 'flex', gap: 4 }}>
          {fTiles.length > 0 && <div style={{ width: vTiles.length ? `${fw * 100}%` : '100%', minWidth: 0 }}><Block tiles={fTiles} h={H} /></div>}
          {vTiles.length > 0 && <div style={{ flex: 1, minWidth: 0 }}><Block tiles={vTiles} h={H} /></div>}
        </div>
      )}
      <div className="g g2" style={{ gap: '6px 24px' }}>
        {legend.map((c) => (
          <button key={c.t + c.n} type="button" onClick={() => onPick?.(c.n)} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, background: 'none', border: 0, padding: '2px 0', cursor: onPick ? 'pointer' : 'default', textAlign: 'left', minWidth: 0 }}>
            <span className="sw" style={{ background: color(c.n) }} />
            <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.n}</span>
            <span className={'tag ' + c.t.toLowerCase()} style={{ height: 20, fontSize: 11 }}>{c.t}</span>
            <span className="num" style={{ width: 92, textAlign: 'right', fontWeight: 600 }}>{eur(c.v)}</span>
          </button>
        ))}
      </div>
    </>
  );
}

// ---------- paired bars: spent vs money ----------

export function PairBars({ items, unit }: { items: { label: string; spent: number; money: number; sub: string; current?: boolean }[]; unit: string }) {
  const max = Math.max(1, ...items.flatMap((x) => [x.spent, x.money]));
  return (
    <>
      <div className="legend">
        <span><span className="sw" style={{ background: 'var(--ink)' }} />Spent</span>
        <span><span className="sw" style={{ background: MONEY }} />Money for the {unit}</span>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: `repeat(${items.length}, minmax(0,1fr))`, gap: 16, alignItems: 'end', height: 150, borderBottom: '1px solid var(--line)' }}>
        {items.map((x) => (
          <div key={x.label} style={{ display: 'flex', gap: 6, alignItems: 'flex-end', justifyContent: 'center', height: '100%' }} title={`${x.label}: spent ${eur(x.spent)}, money ${eur(x.money)}`}>
            <div style={{ width: 28, height: `${(Math.max(0, x.spent) / max) * 100}%`, background: x.current ? 'var(--pri)' : 'var(--ink)', opacity: x.current ? 1 : 0.75, borderRadius: '6px 6px 0 0' }} />
            <div style={{ width: 28, height: `${(Math.max(0, x.money) / max) * 100}%`, background: MONEY, borderRadius: '6px 6px 0 0' }} />
          </div>
        ))}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: `repeat(${items.length}, minmax(0,1fr))`, gap: 16, textAlign: 'center', fontSize: 13 }}>
        {items.map((x) => (
          <div key={x.label}><b style={{ color: x.current ? 'var(--pri)' : undefined }}>{x.label}</b><br /><span className="num muted">{x.sub}</span></div>
        ))}
      </div>
    </>
  );
}

// ---------- by person ----------

export function PersonSplit({ rows, total }: { rows: { name: string; v: number; color: string }[]; total: number }) {
  const t = Math.max(total, 0.01);
  return (
    <>
      <div style={{ display: 'flex', height: 14, borderRadius: 999, overflow: 'hidden', background: 'var(--soft)' }}>
        {rows.map((p) => <div key={p.name} style={{ width: `${(Math.max(0, p.v) / t) * 100}%`, background: p.color }} />)}
      </div>
      <div className="rows">
        {rows.map((p) => (
          <div key={p.name} className="row" style={{ minHeight: 52, cursor: 'default' }}>
            <span className="pdot" style={{ background: p.color }} />
            <div className="mid"><b>{p.name}</b><small>{pct((p.v / t) * 100)} of spend</small></div>
            <span className="amt num">{eur(p.v)}</span>
          </div>
        ))}
      </div>
    </>
  );
}

