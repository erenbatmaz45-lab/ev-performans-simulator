/**
 * Uygulama girişi: sekmeler, durum değişince yeniden çizim, 3D canlı oynatma ve
 * arka planda etki analizi. Bütün bölümler aynı FullResult nesnesini gösterir.
 */
import { computeEffects } from '../analysis/effects';
import { LIMITER_LABELS } from '../physics/powertrain';
import type { FullResult } from '../physics/simulate';
import { CATALOG, selectionKey, type Selection } from '../vehicle/catalog';
import { simulateSelection, STOCK_VEHICLE } from '../vehicle/garage';
import { renderCompare } from './compareView';
import { byId, esc, fmt } from './format';
import { accelSource, driveSource, labelTexts, toSceneLive, type LiveSample, type PlaybackSource } from './live';
import { renderDrive, setDrivePlayHandler } from './driveView';
import { renderMods, setEffects } from './modPanel';
import { partInfoHtml } from './partInfo';
import { renderChain, renderConfidence, renderKpis, renderResultsTable, renderWarnings } from './resultsPanel';
import { limiterPart, PART_LABELS, PART_ORDER, Scene3D, type BodyMode, type PartId } from './scene3d';
import { renderSimCharts } from './simCharts';
import { activeResult, activeSelection, notify, state, stockResult, subscribe, type SustainMode } from './state';
import { renderTests } from './testsView';

type TabId = 'sim' | 'drive' | 'compare' | 'tests';
let tab: TabId = 'sim';
let testsRendered = false;

const scene = new Scene3D(byId<HTMLCanvasElement>('scene'));
let current: FullResult = activeResult();
let playT = 0;
let playing = true;
let speedMul = 1;
let scrubbing = false;
let uiTimer = 0;
let source: PlaybackSource = accelSource(current);
let liveSample: LiveSample = source.sample(0);

const isPart = (p: string): p is PartId => (PART_ORDER as string[]).includes(p);

function selectPart(part: PartId | null): void {
  state.selectedPart = part;
  scene.setSelected(part);
  renderChips();
  renderPartInfo();
}

scene.onSelect = selectPart;

/** Panellerdeki "3D'de göster" bağlantıları. */
function showPart(part: string): void {
  if (!isPart(part)) return;
  selectPart(part);
  byId('viewer').scrollIntoView({ behavior: 'smooth', block: 'center' });
}

function renderChips(): void {
  const limiting = limiterPart(current.bottleneck.limiter);
  const el = byId('part-chips');
  el.innerHTML =
    '<span class="muted tiny">Parça seç:</span>' +
    PART_ORDER.map(
      (p) =>
        `<button class="part-chip ${state.selectedPart === p ? 'active' : ''} ${limiting === p ? 'limiting' : ''}" data-part="${p}">${PART_LABELS[p]}${limiting === p ? ' · tepe güçte darboğaz' : ''}</button>`,
    ).join('');
  el.querySelectorAll<HTMLButtonElement>('.part-chip').forEach((b) =>
    b.addEventListener('click', () => {
      const p = b.dataset.part ?? '';
      selectPart(state.selectedPart === p ? null : isPart(p) ? p : null);
    }),
  );
}

function renderPartInfo(): void {
  const el = byId('part-info');
  const part = state.selectedPart;
  if (!part || !isPart(part)) {
    el.innerHTML = `<h4>Parça seçin</h4>
      <p class="muted">Araçta bir parçaya, etiketine ya da alttaki düğmelere tıklayın. Değerleri, canlı simülasyon verisi ve sonuçları burada görünür.</p>
      <p class="muted tiny" style="margin-top:6px">Parça kızarır: sıcaklık güç düşürme eşiğine yaklaşıyor · kırmızı nabız: o an gücü sınırlayan parça · sürükle: döndür · sağ tık + sürükle: kaydır · Ctrl + tekerlek: yakınlaştır.</p>
      <div class="part-list">${PART_ORDER.map((p) => `<button class="mini" data-part="${p}">${PART_LABELS[p]}</button>`).join('')}</div>`;
    el.querySelectorAll<HTMLButtonElement>('[data-part]').forEach((b) => b.addEventListener('click', () => showPart(b.dataset.part ?? '')));
    return;
  }
  const cat = CATALOG.filter((c) => c.part === part)
    .map((c) => `${c.name}: ${c.tiers[activeSelection()[c.id]].short}`)
    .join(' · ');
  el.innerHTML =
    partInfoHtml(part, current, stockResult(), liveSample) +
    (cat ? `<div class="muted tiny" style="margin-top:6px">Seçili kademe — ${esc(cat)}</div>` : '') +
    '<button class="mini close" id="pi-close">Seçimi kaldır</button>';
  byId('pi-close').addEventListener('click', () => selectPart(null));
}

function renderHud(): void {
  const s = liveSample;
  const lim = s.limiter !== 'none' ? `<div class="lim">Sınırlayan: ${LIMITER_LABELS[s.limiter]}</div>` : '';
  byId('hud').innerHTML = `
    <div class="muted tiny">${s.context ? `${esc(s.context)} · ` : ''}${esc(s.phase)}</div>
    <div class="big">${fmt(s.speedKph)} <small>km/h</small></div>
    <div>Tekerlek <b>${fmt(s.wheelPowerKw)} kW</b> · Batarya ${fmt(s.battCurrentA)} A</div>
    ${lim}`;
}

const clock = (sec: number): string => (sec < 120 ? `${fmt(sec, 1)} s` : `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`);

function updatePlaybar(): void {
  const dur = source.duration;
  if (!scrubbing) byId<HTMLInputElement>('p-time').value = String(Math.round((playT / Math.max(dur, 1e-6)) * 1000));
  byId('p-label').textContent = `${source.title} · t = ${clock(playT)} / ${clock(dur)}`;
  byId('p-play').textContent = playing ? '⏸' : '▶';
  byId('p-source').hidden = source.kind !== 'drive';
}

function setSpeed(mul: number): void {
  speedMul = mul;
  byId('p-speed')
    .querySelectorAll<HTMLButtonElement>('.seg-btn')
    .forEach((x) => x.classList.toggle('active', Number(x.dataset.s) === mul));
}

function refreshLive(): void {
  liveSample = source.sample(playT);
  scene.setLive(toSceneLive(current.vehicle, liveSample, source.norms));
  scene.setLabels(labelTexts(current, liveSample));
  renderHud();
  renderPartInfo();
  updatePlaybar();
}

scene.onFrame = (dt: number): void => {
  const dur = source.duration;
  if (playing && !scrubbing) {
    playT += dt * speedMul;
    if (playT > dur) playT = 0;
  }
  liveSample = source.sample(playT);
  scene.setLive(toSceneLive(current.vehicle, liveSample, source.norms));
  uiTimer += dt;
  if (uiTimer > 0.12) {
    uiTimer = 0;
    scene.setLabels(labelTexts(current, liveSample));
    renderHud();
    renderPartInfo();
    updatePlaybar();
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
  renderKpis(byId('kpi-panel'), current, stock, sel, pkgName);
  renderChain(byId('chain-panel'), current, stock, showPart);
  renderWarnings(byId('warn-panel'), current, stock, showPart);
  renderResultsTable(byId('table-panel'), current, stock, pkgName);
  renderConfidence(byId('conf-panel'), sel);
  renderSimCharts(current, stock, pkgName, state.sustainMode);
  scene.setVehicle(current.vehicle, STOCK_VEHICLE);
  // Paket ya da koşul değişince eski sürüş oynatması geçersizdir: hızlanma testine dön.
  if (changed || source.kind === 'accel') {
    if (changed && source.kind === 'drive') setSpeed(1);
    source = accelSource(current);
  }
  if (changed) playT = 0;
  renderChips();
  refreshLive();
  if (changed) scheduleEffects(sel);
  if (tab === 'compare') renderCompare(byId('view-compare'));
  if (tab === 'drive') renderDrive(byId('view-drive'));
}

/** Adres çubuğundaki sekme adları: bir sekmeye doğrudan link verilebilsin (ör. …/#araba-testleri). */
const TAB_HASH: Record<TabId, string> = { sim: 'simulasyon', drive: 'kendi-surusum', compare: 'paket-karsilastirma', tests: 'araba-testleri' };

function tabFromHash(): TabId | null {
  const h = decodeURIComponent(location.hash.replace(/^#/, ''));
  return (Object.keys(TAB_HASH) as TabId[]).find((k) => TAB_HASH[k] === h) ?? null;
}

function showTab(next: TabId): void {
  tab = next;
  const hash = next === 'sim' ? '' : `#${TAB_HASH[next]}`;
  if (location.hash !== hash) history.replaceState(null, '', hash || location.pathname + location.search);
  document.querySelectorAll<HTMLButtonElement>('.tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === next));
  for (const id of ['sim', 'drive', 'compare', 'tests'] as const) byId(`view-${id}`).classList.toggle('active', id === next);
  scene.setActive(next === 'sim');
  if (next === 'compare') renderCompare(byId('view-compare'));
  if (next === 'drive') renderDrive(byId('view-drive'));
  if (next === 'tests' && !testsRendered) {
    renderTests(byId('view-tests'));
    testsRendered = true;
  }
  if (next === 'sim') window.dispatchEvent(new Event('resize'));
}

document.querySelectorAll<HTMLButtonElement>('.tab').forEach((b) => b.addEventListener('click', () => showTab(b.dataset.tab as TabId)));
window.addEventListener('hashchange', () => {
  const t = tabFromHash();
  if (t && t !== tab) showTab(t);
});

// --- Kalıcı performans: tekrarlı hızlanma / pist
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

// --- 3D araç çubuğu
byId('v-body')
  .querySelectorAll<HTMLButtonElement>('.seg-btn')
  .forEach((b) =>
    b.addEventListener('click', () => {
      scene.setBodyMode(b.dataset.mode as BodyMode);
      byId('v-body')
        .querySelectorAll('.seg-btn')
        .forEach((x) => x.classList.toggle('active', x === b));
    }),
  );

function toggle(id: string, apply: (on: boolean) => void): void {
  const b = byId<HTMLButtonElement>(id);
  b.addEventListener('click', () => {
    const on = !b.classList.contains('on');
    b.classList.toggle('on', on);
    apply(on);
  });
}

toggle('v-labels', (on) => scene.setLabelsVisible(on));
toggle('v-focus', (on) => scene.setFocusMode(on));
toggle('v-explode', (on) => scene.setExploded(on));
byId('v-reset').addEventListener('click', () => {
  scene.resetView();
  selectPart(null);
});

// --- Oynatma çubuğu
byId('p-play').addEventListener('click', () => {
  playing = !playing;
  updatePlaybar();
});
const slider = byId<HTMLInputElement>('p-time');
slider.addEventListener('pointerdown', () => {
  scrubbing = true;
});
slider.addEventListener('input', () => {
  playT = (Number(slider.value) / 1000) * source.duration;
  refreshLive();
});
const endScrub = (): void => {
  scrubbing = false;
};
slider.addEventListener('pointerup', endScrub);
slider.addEventListener('change', endScrub);
byId('p-speed')
  .querySelectorAll<HTMLButtonElement>('.seg-btn')
  .forEach((b) => b.addEventListener('click', () => setSpeed(Number(b.dataset.s ?? '1'))));
byId('p-source').addEventListener('click', () => {
  source = accelSource(current);
  playT = 0;
  setSpeed(1);
  refreshLive();
});

// --- Kendi sürüşümü 3D'de oynat
setDrivePlayHandler((d, title) => {
  source = driveSource(d, title);
  playT = 0;
  playing = true;
  setSpeed(d.durationS > 300 ? 60 : 10);
  showTab('sim');
  refreshLive();
  window.setTimeout(() => byId('viewer').scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
});

subscribe(render);
render();
selectPart(isPart(state.selectedPart ?? '') ? (state.selectedPart as PartId) : null);
{
  const initial = tabFromHash();
  if (initial && initial !== 'sim') showTab(initial);
}

// Tarayıcı konsolundan inceleme ve otomatik denemeler için (yalnız okuma amaçlı).
declare global {
  interface Window {
    __evsim: { state: typeof state; scene: Scene3D; result: () => FullResult; stock: () => FullResult; notify: () => void };
  }
}
window.__evsim = { state, scene, result: activeResult, stock: stockResult, notify };
