/**
 * Uygulama girişi: sekmeler, durum değişince yeniden çizim, 3D canlı oynatma ve
 * arka planda etki analizi.
 */
import { computeEffects } from '../analysis/effects';
import { LIMITER_LABELS } from '../physics/powertrain';
import type { FullResult } from '../physics/simulate';
import { CATALOG, selectionKey, type Selection } from '../vehicle/catalog';
import { simulateSelection, STOCK_VEHICLE } from '../vehicle/garage';
import { renderCompare } from './compareView';
import { byId, fmt } from './format';
import { playbackDuration, sampleAt, toSceneLive, type LiveSample } from './live';
import { renderMods, setEffects } from './modPanel';
import { partInfoHtml } from './partInfo';
import { renderBottleneck, renderResults } from './resultsPanel';
import { limiterPart, PART_LABELS, PART_ORDER, Scene3D, type PartId } from './scene3d';
import { renderSimCharts } from './simCharts';
import { activeResult, activeSelection, notify, state, stockResult, subscribe, type SustainMode } from './state';
import { renderTests } from './testsView';

type TabId = 'sim' | 'compare' | 'tests';
let tab: TabId = 'sim';
let testsRendered = false;

const scene = new Scene3D(byId<HTMLCanvasElement>('scene'));
let current: FullResult = activeResult();
let playT = 0;
let hudTimer = 0;
let liveSample: LiveSample = sampleAt(current, 0);

function selectPart(part: PartId): void {
  state.selectedPart = part;
  scene.setSelected(part);
  renderChips();
  renderPartInfo();
}

scene.onSelect = selectPart;

function renderChips(): void {
  const limiting = limiterPart(current.bottleneck.limiter);
  byId('part-chips').innerHTML = PART_ORDER.map(
    (p) =>
      `<button class="part-chip ${state.selectedPart === p ? 'active' : ''} ${limiting === p ? 'limiting' : ''}" data-part="${p}">${PART_LABELS[p]}${limiting === p ? ' · darboğaz' : ''}</button>`,
  ).join('');
  byId('part-chips')
    .querySelectorAll<HTMLButtonElement>('.part-chip')
    .forEach((b) => b.addEventListener('click', () => selectPart(b.dataset.part as PartId)));
}

function renderPartInfo(): void {
  const el = byId('part-info');
  const part = state.selectedPart as PartId | null;
  if (!part) {
    el.innerHTML = '<div class="small">Bir parçaya tıklayın: değerleri ve canlı simülasyon verisi burada görünür.</div>';
    return;
  }
  const cat = CATALOG.filter((c) => c.part === part)
    .map((c) => `${c.name}: ${c.tiers[activeSelection()[c.id]].short}`)
    .join(' · ');
  el.innerHTML = partInfoHtml(part, current, stockResult(), liveSample) + (cat ? `<div class="small" style="margin-top:6px">Seçili kademe — ${cat}</div>` : '');
}

function renderHud(): void {
  const s = liveSample;
  const lim = s.phase === 'Tam gaz hızlanma' ? `<div class="lim">Sınırlayan: ${LIMITER_LABELS[s.limiter]}</div>` : '';
  byId('hud').innerHTML = `
    <div class="small">Canlı oynatma · ${s.phase} · t = ${fmt(s.t, 1)} s</div>
    <div class="big">${fmt(s.speedKph)} km/h</div>
    <div>Tekerlek gücü: <b>${fmt(s.wheelPowerKw)} kW</b> · Batarya: ${fmt(s.battCurrentA)} A</div>
    ${lim}
    <div class="small">Sarı/turuncu: elektrik · yeşil: mekanik · mavi: rejenerasyon · kırmızı: ısı</div>`;
}

scene.onFrame = (dt: number): void => {
  const dur = playbackDuration(current);
  playT += dt;
  if (playT > dur) playT = 0;
  liveSample = sampleAt(current, playT);
  scene.setLive(toSceneLive(current, liveSample));
  hudTimer += dt;
  if (hudTimer > 0.1) {
    hudTimer = 0;
    renderHud();
    renderPartInfo();
  }
};

/** Etki analizi: her seçili kategori için "o olmasaydı" paketi arka planda simüle edilir. */
let effectToken = 0;

function scheduleEffects(sel: Selection): void {
  const token = ++effectToken;
  const cond = state.conditions;
  const sim = (s: Selection): FullResult => simulateSelection(s, cond);
  const pending = CATALOG.filter((c) => sel[c.id] > 0).map((c) => ({ ...sel, [c.id]: 0 }));
  if (pending.length === 0) {
    setEffects([]);
    return;
  }
  setEffects(null);
  const step = (i: number): void => {
    if (token !== effectToken) return;
    if (i < pending.length) {
      sim(pending[i]);
      window.setTimeout(() => step(i + 1), 0);
      return;
    }
    setEffects(computeEffects(sel, sim));
  };
  window.setTimeout(() => step(0), 30);
}

let lastKey = '';

function render(): void {
  const sel = activeSelection();
  current = activeResult();
  const stock = stockResult();
  const pkgName = `Paket ${state.active}`;
  const key = `${state.active}|${selectionKey(sel)}|${state.conditions.ambientC}|${state.conditions.startSoc}`;
  const changed = key !== lastKey;
  lastKey = key;

  renderMods(byId('mods-panel'));
  renderResults(byId('results-panel'), current, stock, sel, pkgName, (part) => selectPart(part as PartId));
  renderBottleneck(byId('bottleneck-panel'), current, stock);
  renderSimCharts(current, stock, pkgName, state.sustainMode);
  scene.setVehicle(current.vehicle, STOCK_VEHICLE);
  if (changed) playT = 0;
  liveSample = sampleAt(current, playT);
  renderChips();
  renderPartInfo();
  renderHud();
  if (changed) scheduleEffects(sel);
  if (tab === 'compare') renderCompare(byId('view-compare'));
}

function showTab(next: TabId): void {
  tab = next;
  document.querySelectorAll<HTMLButtonElement>('.tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === next));
  for (const id of ['sim', 'compare', 'tests'] as const) byId(`view-${id}`).classList.toggle('active', id === next);
  scene.setActive(next === 'sim');
  if (next === 'compare') renderCompare(byId('view-compare'));
  if (next === 'tests' && !testsRendered) {
    renderTests(byId('view-tests'));
    testsRendered = true;
  }
  if (next === 'sim') window.dispatchEvent(new Event('resize'));
}

document.querySelectorAll<HTMLButtonElement>('.tab').forEach((b) => b.addEventListener('click', () => showTab(b.dataset.tab as TabId)));

byId('sustain-toggle')
  .querySelectorAll<HTMLButtonElement>('.seg-btn')
  .forEach((b) =>
    b.addEventListener('click', () => {
      state.sustainMode = b.dataset.mode as SustainMode;
      byId('sustain-toggle')
        .querySelectorAll('.seg-btn')
        .forEach((x) => x.classList.toggle('active', x === b));
      renderSimCharts(current, stockResult(), `Paket ${state.active}`, state.sustainMode);
    }),
  );

subscribe(render);
render();
scene.setSelected(state.selectedPart as PartId | null);

// Tarayıcı konsolundan inceleme ve otomatik denemeler için (yalnız okuma amaçlı).
declare global {
  interface Window {
    __evsim: { state: typeof state; scene: Scene3D; result: () => FullResult; stock: () => FullResult; notify: () => void };
  }
}
window.__evsim = { state, scene, result: activeResult, stock: stockResult, notify };
