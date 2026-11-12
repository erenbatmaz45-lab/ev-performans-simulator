/** Türkçe sayı biçimlendirme ve küçük DOM yardımcıları. */

export function fmt(x: number | null | undefined, digits = 0): string {
  if (x == null || !Number.isFinite(x)) return '—';
  // Yuvarlanınca sıfır olan küçük negatifleri "-0" yerine "0" göster.
  const v = Math.abs(x) < 0.5 * Math.pow(10, -digits) ? 0 : x;
  return v.toLocaleString('tr-TR', { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

export function fmtSigned(x: number | null | undefined, digits = 0): string {
  if (x == null || !Number.isFinite(x)) return '—';
  const s = fmt(Math.abs(x), digits);
  return `${x > 0 ? '+' : x < 0 ? '−' : '±'}${s}`;
}

export function esc(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function byId<T extends HTMLElement = HTMLElement>(id: string): T {
  const e = document.getElementById(id);
  if (!e) throw new Error(`#${id} bulunamadı`);
  return e as T;
}

/** Anahtar-değer satırı (parça paneli). */
export function kv(label: string, value: string): string {
  return `<div class="kv"><span>${esc(label)}</span><span>${value}</span></div>`;
}
