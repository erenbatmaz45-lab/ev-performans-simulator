/** Sol panel: paket seçimi, hazır paketler, koşullar ve 11 kategorinin kademeleri. */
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

function effectHtml(cat: CategoryId): string {
  const sel = activeSelection();
  if (!sel[cat]) return '';
  if (!effects) return '<div class="effect small">Bu seçimin etkisi hesaplanıyor…</div>';
  const e = effects.get(cat);
  if (!e) return '';
  if (e.noEffect) {
    return `<div class="effect none"><b>Bu seçim şu an sonuçları değiştirmiyor.</b><div class="note">${esc(e.note ?? '')}</div></div>`;
  }
  const chips = e.lines
    .slice(0, 8)
    .map((l) => `<span class="chip ${l.good == null ? '' : l.good ? 'good' : 'bad'}">${esc(l.label)} ${esc(l.text)}</span>`)
    .join('');
  const more = e.lines.length > 8 ? `<span class="chip">+${e.lines.length - 8} ölçü</span>` : '';
  return `<div class="effect"><div class="small" style="margin-bottom:3px">Bu seçim olmasaydı farkı:</div><div class="chips">${chips}${more}</div>${e.note ? `<div class="note">${esc(e.note)}</div>` : ''}</div>`;
}

export function renderMods(container: HTMLElement): void {
  const sel = activeSelection();
  const pkgBtn = (id: PackageId): string =>
    `<button class="seg-btn ${state.active === id ? 'active' : ''} ${id === 'B' ? 'pkg-b' : ''}" data-pkg="${id}">Paket ${id}</button>`;
  const cats = CATALOG.map((cat) => {
    const idx = sel[cat.id];
    const tier = cat.tiers[idx];
    const buttons = cat.tiers
      .map(
        (t, i) =>
          `<button class="seg-btn ${i === idx ? 'active' : ''}" data-cat="${cat.id}" data-tier="${i}" title="${esc(t.name)}">${esc(t.short)}</button>`,
      )
      .join('');
    return `<div class="cat" data-cat-row="${cat.id}">
      <div class="cat-head"><span class="cat-name">${esc(cat.name)}</span><span class="cat-tier">${esc(tier.name)}</span></div>
      <div class="seg">${buttons}</div>
      <div class="cat-desc">${esc(tier.description)}</div>
      <div class="cat-src">Kaynak: ${esc(tier.source)}</div>
      <div class="effect-slot" data-cat="${cat.id}">${effectHtml(cat.id)}</div>
    </div>`;
  }).join('');

  container.innerHTML = `
    <div class="pkg-bar">
      <div class="seg">${pkgBtn('A')}${pkgBtn('B')}</div>
      <div class="row">
        <button class="btn" id="copy-pkg" title="Etkin paketi diğerine kopyala">${state.active === 'A' ? 'A → B kopyala' : 'B → A kopyala'}</button>
        <button class="btn" id="reset-pkg">Stoka sıfırla</button>
      </div>
    </div>
    <h2>Hazır paketler</h2>
    <div class="presets">${PRESETS.map((p) => `<button class="btn" data-preset="${p.id}">${esc(p.name)}</button>`).join('')}</div>
    <div class="conditions">
      <label>Ortam sıcaklığı: <b id="amb-val">${fmt(state.conditions.ambientC)} °C</b>
        <input type="range" id="amb" min="-10" max="45" step="5" value="${state.conditions.ambientC}" /></label>
      <label>Başlangıç SOC: <b id="soc-val">%${fmt(state.conditions.startSoc * 100)}</b>
        <input type="range" id="soc" min="20" max="100" step="5" value="${state.conditions.startSoc * 100}" /></label>
    </div>
    <h2>Modifiyeler <span class="small">(Paket ${state.active})</span></h2>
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
