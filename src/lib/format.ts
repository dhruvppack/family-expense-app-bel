// Belgian formats: € 1.234,56

const nf2 = new Intl.NumberFormat('nl-BE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const nf0 = new Intl.NumberFormat('nl-BE', { maximumFractionDigits: 0 });
const nf1 = new Intl.NumberFormat('nl-BE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

export function eur(n: number, opts: { dec?: boolean; sign?: boolean } = {}): string {
  const dec = opts.dec ?? true;
  const s = (dec ? nf2 : nf0).format(Math.abs(n));
  const sign = n < 0 ? '−' : opts.sign && n > 0 ? '+' : '';
  return `${sign}€ ${s}`;
}

/** € 6,2k on small screens */
export function eurK(n: number): string {
  if (Math.abs(n) < 1000) return eur(n, { dec: false });
  return `${n < 0 ? '−' : ''}€ ${nf1.format(Math.abs(n) / 1000)}k`;
}

export function pct(n: number, sign = false): string {
  if (!isFinite(n)) return '–';
  const s = nf0.format(Math.abs(n));
  return `${n < 0 ? '−' : sign && n > 0 ? '+' : ''}${s}%`;
}

/** parse "1.234,56", "12,5", "12.50" */
export function parseAmount(s: string): number {
  if (!s) return 0;
  s = s.replace(/[€\s]/g, '');
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  const n = parseFloat(s);
  return isFinite(n) ? Math.round(n * 100) / 100 : 0;
}

/** amount for an input field: 12,5 */
export function amountInput(n: number | null | undefined): string {
  if (!n) return '';
  return String(n).replace('.', ',');
}

export const round2 = (n: number) => Math.round(n * 100) / 100;
