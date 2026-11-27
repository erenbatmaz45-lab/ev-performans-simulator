/**
 * Sol panel: paket seçimi, hazır paketler, koşullar ve 11 kategorinin kademeleri.
 * Kaynak metinleri ve etkinin ayrıntısı açılır kutularda durur; ekranda yalnız özet görünür.
 */
import type { ModEffect } from '../analysis/effects';
import { CATALOG, PRESETS, presetSelection, stockSelection, type CategoryId } from '../vehicle/catalog';
import { esc, fmt } from './format';
import { activeSelection, notify, state, type PackageId } from './state';

/** Etki analizi sonuçları (arka planda hesaplanır; hazır olunca panel güncellenir). */
let effects: Map<CategoryId, ModEffect> | null = null;

export function setEffects(list: ModEffect[] | null): void {
  effects = list ? new Map(list.map((e) => [e.category, e])) : null;
  for (const cat of CATALOG) {
    const slot = document.querySelector<HTMLElement>(`.effect-slot[data-cat="${cat.id}"]`);
    if (slot) slot.innerHTML = effectHtml(cat.id);
  }
}

const chip = (label: string, text: string, good: boolean | null): string =>
  `<span class="chip ${good == null ? '' : good ? 'good' : 'bad'}">${esc(label)} ${esc(text)}</span>`;

function effectHtml(cat: CategoryId): string {
  const sel = activeSelection();
  if (!sel[cat]) return '';
  if (!effects) return '<div class="effect muted">Bu seçimin etkisi hesaplanıyor…</div>';
  const e = effects.get(cat);
  if (!e) return '';
  if (e.noEffect) {
    return `<div class="effect none"><b>Etkisiz:</b> ${esc(e.note ?? '')}</div>`;
  }
  const first = e.lines.slice(0, 4).map((l) => chip(l.label, l.text, l.good)).join('');
  const rest = e.lines.slice(4);
  const more = rest.length
    ? `<details class="more"><summary>+${rest.length} ölçü daha</summary><div class="chips">${rest.map((l) => chip(l.label, l.text, l.good)).join('')}</div></details>`
    : '';
  return `<div class="effect"><div class="muted tiny">Bu seçim olmasaydı fark:</div><div class="chips">${first}</div>${more}${e.note ? `<div class="note">${esc(e.note)}</div>` : ''}</div>`;
}

export function renderMods(container: HTMLElement): void {
  const sel = activeSelection();
  const changed = CATALOG.filter((c) => sel[c.id] > 0).length;
  const pkgBtn = (id: PackageId): string =>
    `<button class="seg-btn ${state.active === id ? 'active' : ''} ${id === 'B' ? 'pkg-b' : ''}" data-pkg="${id}">Paket ${id}</button>`;
  const cats = CATALOG.map((cat) => {
    const idx = sel[cat.id];
    const tier = cat.tiers[idx];
    const buttons = cat.tiers
      .map((t, i) => `<button class="seg-btn ${i === idx ? 'active' : ''}" data-cat="${cat.id}" data-tier="${i}" title="${esc(t.name)}">${esc(t.short)}</button>`)
      .join('');
    return `<div class="cat ${idx > 0 ? 'modded' : ''}" data-cat-row="${cat.id}">
      <div class="cat-head"><span class="cat-name">${esc(cat.name)}</span><span class="cat-tier">${esc(tier.name)}</span></div>
      <div class="seg">${buttons}</div>
      <div class="cat-desc">${esc(tier.description)}</div>
      <div class="effect-slot" data-cat="${cat.id}">${effectHtml(cat.id)}</div>
      <details class="src"><summary>Değerlerin kaynağı</summary><p>${esc(tier.source)}</p></details>
    </div>`;
  }).join('');

  container.innerHTML = `
    <div class="pkg-bar">
      <div class="seg">${pkgBtn('A')}${pkgBtn('B')}</div>
      <div class="row">
        <button class="btn" id="copy-pkg" title="Etkin paketi diğerine kopyala">${state.active === 'A' ? 'A → B' : 'B → A'}</button>
        <button class="btn" id="reset-pkg">Stoka sıfırla</button>
      </div>
    </div>
    <div class="side-label">Hazır paketler</div>
    <div class="presets">${PRESETS.map((p) => `<button class="btn" data-preset="${p.id}">${esc(p.name)}</button>`).join('')}</div>
    <div class="conditions">
      <label>Ortam sıcaklığı <b id="amb-val">${fmt(state.conditions.ambientC)} °C</b>
        <input type="range" id="amb" min="-10" max="45" step="5" value="${state.conditions.ambientC}" /></label>
      <label>Başlangıç şarjı <b id="soc-val">%${fmt(state.conditions.startSoc * 100)}</b>
        <input type="range" id="soc" min="20" max="100" step="5" value="${state.conditions.startSoc * 100}" /></label>
    </div>
    <div class="side-label">Modifiyeler — Paket ${state.active} <span class="muted">(${changed} kategori değişti)</span></div>
    ${cats}
  `;

  container.querySelectorAll<HTMLButtonElement>('[data-pkg]').forEach((b) =>
    b.addEventListener('click', () => {
      state.active = b.dataset.pkg as PackageId;
      notify();
    }),
  );
  container.querySelectorAll<HTMLButtonElement>('[data-tier]').forEach((b) =>
    b.addEventListener('click', () => {
      const cat = b.dataset.cat as CategoryId;
      state.packages[state.active] = { ...activeSelection(), [cat]: Number(b.dataset.tier) };
      notify();
    }),
  );
  container.querySelectorAll<HTMLButtonElement>('[data-preset]').forEach((b) =>
    b.addEventListener('click', () => {
      state.packages[state.active] = presetSelection(b.dataset.preset ?? 'stock');
      notify();
    }),
  );
  container.querySelector('#reset-pkg')?.addEventListener('click', () => {
    state.packages[state.active] = stockSelection();
    notify();
  });
  container.querySelector('#copy-pkg')?.addEventListener('click', () => {
    const other: PackageId = state.active === 'A' ? 'B' : 'A';
    state.packages[other] = { ...activeSelection() };
    notify();
  });
  const amb = container.querySelector<HTMLInputElement>('#amb');
  const soc = container.querySelector<HTMLInputElement>('#soc');
  amb?.addEventListener('input', () => {
    const e = container.querySelector('#amb-val');
    if (e) e.textContent = `${fmt(Number(amb.value))} °C`;
  });
  amb?.addEventListener('change', () => {
    state.conditions = { ...state.conditions, ambientC: Number(amb.value) };
    notify();
  });
  soc?.addEventListener('input', () => {
    const e = container.querySelector('#soc-val');
    if (e) e.textContent = `%${fmt(Number(soc.value))}`;
  });
  soc?.addEventListener('change', () => {
    state.conditions = { ...state.conditions, startSoc: Number(soc.value) / 100 };
    notify();
  });
}
