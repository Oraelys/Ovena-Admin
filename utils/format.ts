/**
 * utils/format.ts
 *
 * Number / naira formatting shared by the home dashboard panels.
 * (The Finance screen has its own full-precision formatNgn — these are the
 * compact variants for tight layouts.)
 */

const withCommas = (digits: string) => digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');

/** Backend sends money as decimal strings ("485000.00"); never trust it to be a clean number. */
export function parseAmount(value: string | number | null | undefined): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

/** 1250 → "1,250". Returns "—" for missing / NaN. */
export function fmtInt(n: number | null | undefined): string {
  if (n === null || n === undefined || Number.isNaN(n)) return '—';
  return withCommas(String(Math.round(n)));
}

/** Compact naira for small spaces: ₦485K, ₦1.2M, ₦950. */
export function formatNgnCompact(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === '') return '—';
  const n = Number(value);
  if (Number.isNaN(n)) return '—';
  const trim = (x: number) => x.toFixed(1).replace(/\.0$/, '');
  const abs = Math.abs(n);
  if (abs >= 1_000_000_000) return `₦${trim(n / 1_000_000_000)}B`;
  if (abs >= 1_000_000) return `₦${trim(n / 1_000_000)}M`;
  if (abs >= 1_000) return `₦${trim(n / 1_000)}K`;
  return `₦${Math.round(n)}`;
}

/** Splits naira into a big whole part and a small fraction: { whole: "₦485,000", fraction: ".00" }. */
export function splitNgn(value: string | number | null | undefined): { whole: string; fraction: string } {
  const n = parseAmount(value);
  const [whole, dec] = Math.abs(n).toFixed(2).split('.');
  return { whole: `${n < 0 ? '-' : ''}₦${withCommas(whole)}`, fraction: `.${dec}` };
}

/** Appends a hex alpha to a #RRGGBB colour; returns the colour untouched if it isn't one. */
export function withAlpha(color: string, alphaHex: string): string {
  return /^#[0-9a-fA-F]{6}$/.test(color) ? color + alphaHex : color;
}