/**
 * "Kendi Sürüşüm" sekmesi: kullanıcı bölüm bölüm hız, süre ve geçiş biçimi girer; stok araç ve
 * Simülasyon sekmesinde seçili paket aynı sürüşte simüle edilir; bütün parametreler gösterilir.
 */
import { buildDriveWarnings } from '../analysis/driveWarnings';
import {
  DRIVE_LIMITS,
  DRIVE_PRESETS,
  simulateDrive,
  TRANSITION_LABELS,
  validateProfile,
  type DriveResult,
  type DriveSegment,
  type Transition,
} from '../physics/drive';
import { LIMITER_LABELS } from '../physics/powertrain';
import type { VehicleConfig } from '../physics/types';
import { selectionKey } from '../vehicle/catalog';
import { STOCK_VEHICLE, vehicleFor } from '../vehicle/garage';
import { COLORS, lineChart, type Series } from './charts';
import { esc, fmt, fmtSigned } from './format';
import { activeSelection, notify, state } from './state';

interface Row {
  speedKph: number;
  minutes: number;
  transition: Transition;
}

interface DriveRun {
  key: string;
  pkgName: string;
  stock: DriveResult;
  pkg: DriveResult;
  stockVeh: VehicleConfig;
  pkgVeh: VehicleConfig;
  ms: number;
}

const STORE_KEY = 'evsim.driveProfile.v1';
let rows: Row[] = loadRows();
let run: DriveRun | null = null;
let error: string | null = null;
let container: HTMLElement | null = null;

/** 3D oynatma isteği (main.ts bağlar). */
let playHandler: (d: DriveResult, title: string) => void = () => undefined;
export function setDrivePlayHandler(fn: (d: DriveResult, title: string) => void): void {
  playHandler = fn;
}

function toRows(segs: DriveSegment[]): Row[] {
  return segs.map((s) => ({ speedKph: s.speedKph, minutes: s.durationS / 60, transition: s.transition }));
}

function loadRows(): Row[] {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Row[];
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {
    /* tarayıcı depolaması yoksa varsayılan profil */
  }
  return toRows(DRIVE_PRESETS[0].segments);
}

function saveRows(): void {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(rows));
  } catch {
    /* kaydedilemezse yalnız bu oturumda kalır */
  }
}

function segments(): DriveSegment[] {
  return rows.map((r) => ({ speedKph: r.speedKph, durationS: Math.round(r.minutes * 60 * 10) / 10, transition: r.transition }));
}

function currentKey(): string {
  return `${JSON.stringify(rows)}|${state.active}|${selectionKey(activeSelection())}|${state.conditions.ambientC}|${state.conditions.startSoc}`;
}

const mmss = (s: number): string => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;

// ------------------------------------------------------------------ düzenleyici

function editorHtml(): string {
  const total = rows.reduce((s, r) => s + r.minutes, 0);
  const trOpts = (sel: Transition): string =>
    (Object.keys(TRANSITION_LABELS) as Transition[]).map((t) => `<option value="${t}" ${t === sel ? 'selected' : ''}>${TRANSITION_LABELS[t]}</option>`).join('');
  const body = rows
    .map(
      (r, i) => `<tr>
        <td class="idx">${i + 1}</td>
        <td><input type="number" class="num" data-i="${i}" data-f="speedKph" min="0" max="${DRIVE_LIMITS.maxSpeedKph}" step="5" value="${r.speedKph}" aria-label="${i + 1}. bölüm hızı" /></td>
        <td><input type="number" class="num" data-i="${i}" data-f="minutes" min="0" max="${DRIVE_LIMITS.maxSegmentS / 60}" step="0.5" value="${r.minutes}" aria-label="${i + 1}. bölüm süresi" /></td>
        <td><select data-i="${i}" data-f="transition" aria-label="${i + 1}. bölüm geçişi">${trOpts(r.transition)}</select></td>
        <td class="ops">
          <button class="mini" data-op="up" data-i="${i}" title="Yukarı taşı" ${i === 0 ? 'disabled' : ''}>↑</button>
          <button class="mini" data-op="del" data-i="${i}" title="Sil" ${rows.length === 1 ? 'disabled' : ''}>✕</button>
        </td>
      </tr>`,
    )
    .join('');
  return `
    <h2>Sürüş profili</h2>
    <p class="muted tiny">Her bölüm: hedef hız, o hızda geçecek süre ve o hıza nasıl geçileceği. Hız 0 = dur. Geçiş süresi bölüm süresine eklenir.</p>
    <table class="seg-table">
      <thead><tr><th>#</th><th>Hız<br><span class="muted">km/h</span></th><th>Süre<br><span class="muted">dakika</span></th><th>Geçiş</th><th></th></tr></thead>
      <tbody>${body}</tbody>
    </table>
    <div class="row" style="margin-top:6px">
      <button class="btn" id="d-add" ${rows.length >= DRIVE_LIMITS.maxSegments ? 'disabled' : ''}>+ Bölüm ekle</button>
      <span class="muted tiny">Toplam ${fmt(total, 1)} dk + geçişler</span>
    </div>
    <details class="legend-tr"><summary>Geçiş biçimleri</summary>
      <p><b>Yumuşak:</b> ≈ 0,10 g hızlanma ve frenleme · <b>Normal:</b> ≈ 0,15 g (günlük sürüş) · <b>Tam gaz:</b> aracın verebildiği en yüksek ivme, yavaşlarken ≈ 0,6 g sert fren (lastik sınırıyla).</p>
    </details>
    <div class="side-label">Hazır profiller</div>
    <div class="presets">${DRIVE_PRESETS.map((p) => `<button class="btn" data-dpreset="${p.id}">${esc(p.name)}</button>`).join('')}</div>
    <div class="conditions">
      <label>Ortam sıcaklığı <b id="d-amb-val">${fmt(state.conditions.ambientC)} °C</b>
        <input type="range" id="d-amb" min="-10" max="45" step="5" value="${state.conditions.ambientC}" /></label>
      <label>Başlangıç şarjı <b id="d-soc-val">%${fmt(state.conditions.startSoc * 100)}</b>
        <input type="range" id="d-soc" min="10" max="100" step="5" value="${state.conditions.startSoc * 100}" /></label>
    </div>
    <p class="muted tiny" style="margin-top:8px">Hesaplanan araçlar: <b>Stok</b> ve <b>Paket ${state.active}</b> (Simülasyon sekmesinde seçili paket). Koşullar iki sekmede ortaktır.</p>
    <div class="row" style="margin-top:8px">
      <button class="btn primary" id="d-run">Hesapla</button>
      <button class="btn" id="d-3d" ${run ? '' : 'disabled'}>Paketin sürüşünü 3D'de oynat</button>
    </div>
    <div id="d-status" class="tiny" style="margin-top:6px"></div>`;
}

function bindEditor(el: HTMLElement): void {
  el.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-f]').forEach((inp) =>
    inp.addEventListener('change', () => {
      const i = Number(inp.dataset.i);
      const f = inp.dataset.f as keyof Row;
      if (f === 'transition') rows[i].transition = inp.value as Transition;
      else {
        const n = Number(inp.value);
        rows[i][f] = (Number.isFinite(n) ? n : 0) as never;
      }
      saveRows();
      updateStatus();
    }),
  );
  el.querySelectorAll<HTMLButtonElement>('[data-op]').forEach((b) =>
    b.addEventListener('click', () => {
      const i = Number(b.dataset.i);
      if (b.dataset.op === 'del') rows.splice(i, 1);
      else if (b.dataset.op === 'up' && i > 0) [rows[i - 1], rows[i]] = [rows[i], rows[i - 1]];
      saveRows();
      renderEditorOnly();
    }),
  );
  el.querySelector('#d-add')?.addEventListener('click', () => {
    const last = rows[rows.length - 1];
    rows.push({ speedKph: last ? last.speedKph : 50, minutes: 5, transition: 'normal' });
    saveRows();
    renderEditorOnly();
  });
  el.querySelectorAll<HTMLButtonElement>('[data-dpreset]').forEach((b) =>
    b.addEventListener('click', () => {
      const p = DRIVE_PRESETS.find((x) => x.id === b.dataset.dpreset);
      if (!p) return;
      rows = toRows(p.segments);
      saveRows();
      renderEditorOnly();
    }),
  );
  const amb = el.querySelector<HTMLInputElement>('#d-amb');
  const soc = el.querySelector<HTMLInputElement>('#d-soc');
  amb?.addEventListener('input', () => {
    const e = el.querySelector('#d-amb-val');
    if (e) e.textContent = `${fmt(Number(amb.value))} °C`;
  });
  amb?.addEventListener('change', () => {
    state.conditions = { ...state.conditions, ambientC: Number(amb.value) };
    notify();
  });
  soc?.addEventListener('input', () => {
    const e = el.querySelector('#d-soc-val');
    if (e) e.textContent = `%${fmt(Number(soc.value))}`;
  });
  soc?.addEventListener('change', () => {
    state.conditions = { ...state.conditions, startSoc: Number(soc.value) / 100 };
    notify();
  });
  el.querySelector('#d-run')?.addEventListener('click', compute);
  el.querySelector('#d-3d')?.addEventListener('click', () => {
    if (run) playHandler(run.pkg, `Kendi sürüşüm — ${run.pkgName}`);
  });
  updateStatus();
}

function updateStatus(): void {
  const el = document.getElementById('d-status');
  if (!el) return;
  const err = validateProfile(segments());
  if (err) {
    el.innerHTML = `<span class="bad-text">${esc(err)}</span>`;
    return;
  }
  if (error) {
    el.innerHTML = `<span class="bad-text">${esc(error)}</span>`;
    return;
  }
  if (!run) el.innerHTML = '<span class="muted">Profili girip Hesapla\'ya basın.</span>';
  else if (run.key !== currentKey()) el.innerHTML = '<span class="warn-text">Profil, paket ya da koşullar değişti: sonuçlar eski, yeniden hesaplayın.</span>';
  else el.innerHTML = `<span class="muted">Hesaplandı (${fmt(run.ms / 1000, 2)} s).</span>`;
}

function renderEditorOnly(): void {
  const ed = document.getElementById('d-editor');
  if (!ed) return;
  ed.innerHTML = editorHtml();
  bindEditor(ed);
}

function compute(): void {
  const segs = segments();
  const err = validateProfile(segs);
  if (err) {
    updateStatus();
    return;
  }
  const st = document.getElementById('d-status');
  if (st) st.innerHTML = '<span class="muted">Hesaplanıyor…</span>';
  window.setTimeout(() => {
    try {
      const t0 = performance.now();
      const pkgVeh = vehicleFor(activeSelection());
      const stock = simulateDrive(STOCK_VEHICLE, state.conditions, segs);
      const pkg = simulateDrive(pkgVeh, state.conditions, segs);
      run = { key: currentKey(), pkgName: `Paket ${state.active}`, stock, pkg, stockVeh: STOCK_VEHICLE, pkgVeh, ms: performance.now() - t0 };
      error = null;
    } catch (e) {
      error = (e as Error).message;
    }
    renderDrive(container ?? document.getElementById('view-drive')!);
  }, 20);
}

// ------------------------------------------------------------------ sonuçlar

function delta(a: number | null, b: number | null, digits: number, lowerBetter: boolean | null): { text: string; cls: string } {
  if (a == null || b == null) return { text: '', cls: 'flat' };
  const d = a - b;
  if (Math.abs(d) < 0.5 * Math.pow(10, -digits)) return { text: '= stok', cls: 'flat' };
  const cls = lowerBetter == null ? 'flat' : (lowerBetter ? d < 0 : d > 0) ? 'good' : 'bad';
  return { text: fmtSigned(d, digits), cls };
}

function kpisHtml(r: DriveRun): string {
  const p = r.pkg;
  const s = r.stock;
  const tiles: Array<{ label: string; v: number | null; sv: number | null; unit: string; d: number; lb: boolean | null; foot: string; tone?: string }> = [
    { label: 'Mesafe', v: p.distanceKm, sv: s.distanceKm, unit: 'km', d: 1, lb: false, foot: `süre ${mmss(p.durationS)} · ort. ${fmt(p.avgKph)} km/h` },
    { label: 'Tüketim', v: p.whPerKm, sv: s.whPerKm, unit: 'Wh/km', d: 0, lb: true, foot: `net ${fmt(p.energyKWh, 2)} kWh · geri kazanım ${fmt(p.regenKWh, 2)} kWh` },
    { label: 'Şarj sonu', v: p.socEndPct, sv: s.socEndPct, unit: '%', d: 1, lb: false, foot: `başlangıç %${fmt(p.socStartPct)}`, tone: p.socEndPct < 10 ? 'bad' : undefined },
    { label: 'Bu sürüşle kalan menzil', v: p.remainingRangeKm, sv: s.remainingRangeKm, unit: 'km', d: 0, lb: false, foot: `kalan ${fmt(p.remainingKWh, 1)} kWh` },
    {
      label: 'Tepe sargı sıcaklığı',
      v: p.peakWindingC,
      sv: s.peakWindingC,
      unit: '°C',
      d: 0,
      lb: true,
      foot: p.firstDerate ? `güç düşürme ${mmss(p.firstDerate.tS)}'de` : `eşik ${fmt(r.pkgVeh.motor.windingDerateStartC)} °C · düşürme yok`,
      tone: p.firstDerate ? 'warn' : 'ok',
    },
    {
      label: 'Hız tutulamayan süre',
      v: p.shortfallS,
      sv: s.shortfallS,
      unit: 's',
      d: 0,
      lb: true,
      foot: p.shortfallS > 0 ? 'hedefin 2 km/h\'ten fazla altında' : 'hedef hız hep tutuldu',
      tone: p.shortfallS > 0 ? 'warn' : 'ok',
    },
  ];
  return `<div class="kpi-head"><h2>Kendi sürüşüm — ${esc(r.pkgName)} <span class="muted">ve stok</span></h2><span class="muted tiny">ortam ${fmt(state.conditions.ambientC)} °C · başlangıç şarjı %${fmt(state.conditions.startSoc * 100)}</span></div>
    <div class="kpis">${tiles
      .map((t) => {
        const dd = delta(t.v, t.sv, t.d, t.lb);
        return `<div class="kpi ${t.tone ?? ''}"><div class="kpi-label">${esc(t.label)}</div><div class="kpi-val">${t.v == null ? '—' : fmt(t.v, t.d)}<small>${t.unit}</small></div>
          <div class="kpi-cmp"><span class="d ${dd.cls}">${dd.text}</span>${dd.cls === 'flat' ? '' : `<span class="muted">stok ${fmt(t.sv, t.d)}</span>`}</div><div class="kpi-foot">${esc(t.foot)}</div></div>`;
      })
      .join('')}</div>`;
}

function warningsHtml(r: DriveRun): string {
  const block = (title: string, d: DriveResult, veh: VehicleConfig): string => {
    const ws = buildDriveWarnings(d, veh);
    return `<div><h4>${esc(title)}</h4>${
      ws.length === 0
        ? '<p class="muted">Uyarı yok: sürüş sorunsuz tamamlanıyor.</p>'
        : ws.map((w) => `<details class="warn ${w.severity}" ${w.severity !== 'bilgi' ? 'open' : ''}><summary><span class="dot"></span><span class="wt">${esc(w.title)}</span></summary><p>${esc(w.detail)}</p></details>`).join('')
    }</div>`;
  };
  return `<div class="sec-head"><h3>Uyarılar</h3></div><div class="two-col">${block(r.pkgName, r.pkg, r.pkgVeh)}${block('Stok', r.stock, r.stockVeh)}</div>`;
}

interface TRow {
  label: string;
  unit: string;
  digits: number;
  lb: boolean | null;
  get: (d: DriveResult) => number | null;
  text?: (d: DriveResult) => string;
}

const TABLE: Array<{ title: string; rows: TRow[] }> = [
  {
    title: 'Süre ve hız',
    rows: [
      { label: 'Toplam süre (geçişler dahil)', unit: 'dk:sn', digits: 0, lb: null, get: (d) => d.durationS, text: (d) => mmss(d.durationS) },
      { label: 'Mesafe', unit: 'km', digits: 2, lb: false, get: (d) => d.distanceKm },
      { label: 'Ortalama hız', unit: 'km/h', digits: 1, lb: false, get: (d) => d.avgKph },
      { label: 'Ulaşılan en yüksek hız', unit: 'km/h', digits: 1, lb: false, get: (d) => d.maxKph },
      { label: 'Hedefin altında kalınan süre', unit: 's', digits: 0, lb: true, get: (d) => d.shortfallS },
    ],
  },
  {
    title: 'Enerji ve menzil',
    rows: [
      { label: 'Bataryadan çekilen net enerji', unit: 'kWh', digits: 2, lb: true, get: (d) => d.energyKWh },
      { label: 'Bataryadan çekilen (çıkış)', unit: 'kWh', digits: 2, lb: true, get: (d) => d.dischargeKWh },
      { label: 'Rejenerasyonla geri kazanılan', unit: 'kWh', digits: 2, lb: false, get: (d) => d.regenKWh },
      { label: 'Tüketim', unit: 'Wh/km', digits: 0, lb: true, get: (d) => d.whPerKm },
      { label: 'Şarj: başlangıç → son', unit: '%', digits: 1, lb: false, get: (d) => d.socEndPct, text: (d) => `${fmt(d.socStartPct, 1)} → ${fmt(d.socEndPct, 1)}` },
      { label: 'Kalan kullanılabilir enerji', unit: 'kWh', digits: 1, lb: false, get: (d) => d.remainingKWh },
      { label: 'Aynı sürüşle kalan menzil', unit: 'km', digits: 0, lb: false, get: (d) => d.remainingRangeKm },
      { label: 'Batarya bitti', unit: 'dk:sn', digits: 0, lb: null, get: (d) => d.batteryEmptyAtS, text: (d) => (d.batteryEmptyAtS == null ? 'hayır' : mmss(d.batteryEmptyAtS)) },
    ],
  },
  {
    title: 'Batarya',
    rows: [
      { label: 'Tepe akım', unit: 'A', digits: 0, lb: null, get: (d) => d.peakCurrentA },
      { label: 'RMS akım (sürüş ortalaması)', unit: 'A', digits: 0, lb: null, get: (d) => d.rmsCurrentA },
      { label: 'Tepe C-oranı', unit: 'C', digits: 2, lb: null, get: (d) => d.peakCRate },
      { label: 'Sürekli akım sınırının üstünde', unit: 's', digits: 0, lb: true, get: (d) => d.overContinuousS },
      { label: 'Tepe batarya gücü', unit: 'kW', digits: 0, lb: null, get: (d) => d.peakBattPowerKw },
      { label: 'En düşük batarya gerilimi', unit: 'V', digits: 0, lb: false, get: (d) => d.minVoltageV },
    ],
  },
  {
    title: 'Sıcaklıklar (tepe)',
    rows: [
      { label: 'Motor sargısı', unit: '°C', digits: 0, lb: true, get: (d) => d.peakWindingC },
      { label: 'Inverter jonksiyonu', unit: '°C', digits: 0, lb: true, get: (d) => d.peakJunctionC },
      { label: 'Batarya', unit: '°C', digits: 1, lb: true, get: (d) => d.peakBatteryC },
      { label: 'Soğutma suyu', unit: '°C', digits: 0, lb: true, get: (d) => d.peakCoolantC },
      { label: 'Fren diski', unit: '°C', digits: 0, lb: true, get: (d) => d.peakBrakeC },
      { label: 'Fren fade süresi', unit: 's', digits: 0, lb: true, get: (d) => d.brakeFadeS },
      {
        label: 'İlk ısıl güç düşürme',
        unit: 'dk:sn',
        digits: 0,
        lb: null,
        get: (d) => d.firstDerate?.tS ?? null,
        text: (d) => (d.firstDerate ? `${mmss(d.firstDerate.tS)} · ${LIMITER_LABELS[d.firstDerate.limiter]}` : 'yok'),
      },
    ],
  },
  {
    title: 'Motor ve kayıplar',
    rows: [
      { label: 'Tepe motor torku', unit: 'Nm', digits: 0, lb: null, get: (d) => d.peakMotorTorqueNm },
      { label: 'Tepe motor devri', unit: 'rpm', digits: 0, lb: null, get: (d) => d.peakMotorRpm },
      { label: 'Tepe tekerlek gücü', unit: 'kW', digits: 0, lb: null, get: (d) => d.peakWheelPowerKw },
      { label: 'Toplam motor kaybı', unit: 'kWh', digits: 2, lb: true, get: (d) => d.motorLossKWh },
      { label: 'Toplam inverter kaybı', unit: 'kWh', digits: 2, lb: true, get: (d) => d.inverterLossKWh },
    ],
  },
];

function tableHtml(r: DriveRun): string {
  const body = TABLE.map(
    (g) =>
      `<tr class="grp"><td colspan="4">${esc(g.title)}</td></tr>` +
      g.rows
        .map((row) => {
          const vp = row.get(r.pkg);
          const vs = row.get(r.stock);
          const tp = row.text ? row.text(r.pkg) : vp == null ? 'yok' : fmt(vp, row.digits);
          const ts = row.text ? row.text(r.stock) : vs == null ? 'yok' : fmt(vs, row.digits);
          const dd = row.text ? { text: '', cls: 'flat' } : delta(vp, vs, row.digits, row.lb);
          return `<tr><td>${esc(row.label)} <span class="muted">(${esc(row.unit)})</span></td><td>${ts}</td><td><b>${tp}</b></td><td class="${dd.cls}">${dd.text}</td></tr>`;
        })
        .join(''),
  ).join('');
  return `<div class="sec-head"><h3>Bütün parametreler</h3><span class="muted tiny">aynı sürüş, aynı koşullar</span></div>
    <div class="table-wrap"><table class="data compact"><thead><tr><th>Ölçü</th><th>Stok</th><th>${esc(r.pkgName)}</th><th>Fark</th></tr></thead><tbody>${body}</tbody></table></div>`;
}

function segmentsHtml(r: DriveRun): string {
  const two = (a: string, b: string): string => `${a} <span class="muted">/ ${b}</span>`;
  const n = (x: number | null, d = 0): string => (x == null ? '—' : fmt(x, d));
  const body = r.pkg.segments
    .map((p, i) => {
      const s = r.stock.segments[i];
      const reach = (x: typeof p): string => (x.unreachable ? `<span class="bad-text">${fmt(x.maxKph)}</span>` : fmt(x.maxKph));
      return `<tr>
        <td>${p.index}</td><td>${fmt(p.targetKph)} km/h · ${fmt(p.holdS / 60, 1)} dk</td><td class="l">${TRANSITION_LABELS[p.transition]}</td>
        <td>${two(n(p.transitionS, 1), n(s.transitionS, 1))}</td>
        <td>${two(reach(p), reach(s))}</td>
        <td>${two(n(p.holdAvgKph, 1), n(s.holdAvgKph, 1))}</td>
        <td>${two(n(p.energyKWh, 2), n(s.energyKWh, 2))}</td>
        <td>${two(n(p.whPerKm), n(s.whPerKm))}</td>
        <td>${two(n(p.rangeAtHoldKm), n(s.rangeAtHoldKm))}</td>
        <td>${two(n(p.peakWindingC), n(s.peakWindingC))}</td>
        <td>${two(n(p.peakBatteryC, 1), n(s.peakBatteryC, 1))}</td>
        <td>${two(n(p.peakCurrentA), n(s.peakCurrentA))}</td>
        <td class="${p.shortfallS > 0 ? 'hot' : ''}">${two(n(p.shortfallS), n(s.shortfallS))}</td>
      </tr>`;
    })
    .join('');
  return `<div class="sec-head"><h3>Bölüm bölüm</h3><span class="muted tiny">her hücre: <b>${esc(r.pkgName)}</b> / stok · enerji negatifse rejenerasyonla geri kazanılmıştır</span></div>
    <div class="table-wrap"><table class="data compact"><thead><tr>
      <th>#</th><th>Hedef</th><th class="l">Geçiş</th><th>Geçiş süresi (s)</th><th>En yüksek hız (km/h)</th><th>Ort. hız, sabit kısım (km/h)</th>
      <th>Enerji (kWh)</th><th>Tüketim (Wh/km)</th><th>Bu hızda tam şarj menzili (km)</th><th>Tepe sargı (°C)</th><th>Tepe batarya (°C)</th><th>Tepe akım (A)</th><th>Hedefin altında (s)</th>
    </tr></thead><tbody>${body}</tbody></table></div>`;
}

const CHARTS: Array<[string, string]> = [
  ['dc-speed', 'Hız: hedef ve gerçekleşen'],
  ['dc-power', 'Batarya gücü (+ çekiş, − rejenerasyon)'],
  ['dc-current', 'Batarya akımı'],
  ['dc-voltage', 'Batarya gerilimi'],
  ['dc-soc', 'Şarj durumu (SOC)'],
  ['dc-motor', 'Motor sargısı ve inverter sıcaklığı'],
  ['dc-battery', 'Batarya ve soğutma suyu sıcaklığı'],
  ['dc-brake', 'Fren diski sıcaklığı'],
  ['dc-torque', 'Motor torku ve devri'],
  ['dc-loss', 'Kayıplar: motor ve inverter'],
];

/** Uzun sürüşlerde grafik başına en çok ~3000 nokta. */
function down(xs: number[], step: number): number[] {
  if (step <= 1) return xs;
  const out: number[] = [];
  for (let i = 0; i < xs.length; i += step) out.push(xs[i]);
  return out;
}

function drawCharts(r: DriveRun): void {
  const p = r.pkg.trace;
  const s = r.stock.trace;
  const sp = Math.ceil(p.t.length / 3000);
  const ss = Math.ceil(s.t.length / 3000);
  const tp = down(p.t, sp).map((x) => x / 60);
  const ts = down(s.t, ss).map((x) => x / 60);
  const P = (ys: number[]): number[] => down(ys, sp);
  const S = (ys: number[]): number[] => down(ys, ss);
  const name = r.pkgName;
  const segBands = r.pkg.segments.map((g, i) => ({
    from: g.startS / 60,
    to: g.endS / 60,
    color: i % 2 === 0 ? 'rgba(255,255,255,0.025)' : 'rgba(255,255,255,0.06)',
    label: `${g.index}`,
  }));
  const base = { xLabel: 'Zaman (dk)', xMin: 0 };
  const pkgS = (label: string, ys: number[], color = COLORS.pkg, extra: Partial<Series> = {}): Series => ({ label: `${name} ${label}`.trim(), x: tp, y: P(ys), color, ...extra });
  const stS = (label: string, ys: number[], color = COLORS.stock, extra: Partial<Series> = {}): Series => ({ label: `Stok ${label}`.trim(), x: ts, y: S(ys), color, dashed: true, width: 1.2, ...extra });

  lineChart('dc-speed', [{ label: 'Hedef', x: tp, y: P(p.targetKph), color: 'rgba(230,237,243,0.6)', dashed: true, stepped: true, width: 1 }, stS('', s.speedKph), pkgS('', p.speedKph)], {
    ...base,
    yLabel: 'Hız (km/h)',
    yMin: 0,
    annotations: { xBands: segBands },
  });
  lineChart('dc-power', [stS('', s.battPowerKw), pkgS('', p.battPowerKw)], { ...base, yLabel: 'Güç (kW)', annotations: { xBands: segBands } });
  lineChart('dc-current', [stS('', s.battCurrentA), pkgS('', p.battCurrentA)], {
    ...base,
    yLabel: 'Akım (A, + deşarj)',
    annotations: {
      xBands: segBands,
      hLines: [
        { y: r.pkgVeh.battery.contDischargeA, color: COLORS.pkg, label: `${name} sürekli sınır ${fmt(r.pkgVeh.battery.contDischargeA)} A` },
        ...(r.stockVeh.battery.contDischargeA !== r.pkgVeh.battery.contDischargeA
          ? [{ y: r.stockVeh.battery.contDischargeA, color: COLORS.stock, label: `Stok sürekli sınır ${fmt(r.stockVeh.battery.contDischargeA)} A` }]
          : []),
      ],
    },
  });
  lineChart('dc-voltage', [stS('', s.battVoltageV), pkgS('', p.battVoltageV)], { ...base, yLabel: 'Gerilim (V)', annotations: { xBands: segBands } });
  lineChart('dc-soc', [stS('', s.socPct), pkgS('', p.socPct)], { ...base, yLabel: 'SOC (%)', annotations: { xBands: segBands } });
  lineChart(
    'dc-motor',
    [pkgS('sargı', p.windingC, COLORS.winding, { width: 2 }), stS('sargı', s.windingC, COLORS.winding), pkgS('inverter T_j', p.junctionC, COLORS.junction, { width: 1.2 }), stS('inverter T_j', s.junctionC, COLORS.junction)],
    { ...base, yLabel: 'Sıcaklık (°C)', annotations: { xBands: segBands, hLines: [{ y: r.pkgVeh.motor.windingDerateStartC, color: COLORS.winding, label: `sargı güç düşürme ${fmt(r.pkgVeh.motor.windingDerateStartC)} °C` }] } },
  );
  lineChart(
    'dc-battery',
    [pkgS('batarya', p.batteryC, COLORS.battery, { width: 2 }), stS('batarya', s.batteryC, COLORS.battery), pkgS('su', p.coolantC, COLORS.coolant), stS('su', s.coolantC, COLORS.coolant)],
    { ...base, yLabel: 'Sıcaklık (°C)', annotations: { xBands: segBands, hLines: [{ y: r.pkgVeh.battery.tempDerateStartC, color: COLORS.battery, label: `batarya güç düşürme ${fmt(r.pkgVeh.battery.tempDerateStartC)} °C` }] } },
  );
  lineChart('dc-brake', [stS('', s.brakeC, COLORS.brake), pkgS('', p.brakeC, COLORS.brake, { width: 2 })], {
    ...base,
    yLabel: 'Disk (°C)',
    annotations: { xBands: segBands, hLines: [{ y: r.pkgVeh.brakes.fadeStartC, color: COLORS.brake, label: `fade başlangıcı ${fmt(r.pkgVeh.brakes.fadeStartC)} °C` }] },
  });
  lineChart('dc-torque', [pkgS('tork (Nm)', p.motorTorqueNm, COLORS.torque, { width: 1.6 }), pkgS('devir (rpm)', p.motorRpm, COLORS.pkg, { axis: 'y2', width: 1.2 }), stS('tork (Nm)', s.motorTorqueNm, '#a9772a')], {
    ...base,
    yLabel: 'Tork (Nm)',
    y2Label: 'Devir (rpm)',
    annotations: { xBands: segBands },
  });
  lineChart('dc-loss', [pkgS('motor kaybı', p.lossMotorKw, COLORS.winding), stS('motor kaybı', s.lossMotorKw, COLORS.winding), pkgS('inverter kaybı', p.lossInverterKw, COLORS.junction), stS('inverter kaybı', s.lossInverterKw, COLORS.junction)], {
    ...base,
    yLabel: 'Kayıp (kW)',
    yMin: 0,
    annotations: { xBands: segBands },
  });
}

export function renderDrive(el: HTMLElement): void {
  container = el;
  const stale = run != null && run.key !== currentKey();
  el.innerHTML = `
    <div class="drive-grid">
      <aside class="panel drive-editor" id="d-editor"></aside>
      <div class="main-col">
        ${
          run
            ? `${stale ? '<div class="panel callout">Profil, paket ya da koşullar değişti: aşağıdaki sonuçlar eski. Yeniden hesaplamak için <b>Hesapla</b>\'ya basın.</div>' : ''}
               <section class="panel">${kpisHtml(run)}</section>
               <section class="panel">${warningsHtml(run)}</section>
               <section class="panel">${segmentsHtml(run)}</section>
               <div class="chart-grid">${CHARTS.map(([id, title]) => `<section class="panel chart-card"><h3>${esc(title)}</h3><div class="chart-box"><canvas id="${id}"></canvas></div></section>`).join('')}</div>
               <section class="panel">${tableHtml(run)}</section>
               <section class="panel callout tiny">Bu sürüşün sonuçları, Leaf ölçümüyle doğrulanmış modelin aynısıyla hesaplanır. Geçiş biçimlerinin ivmeleri sürüş tarzı varsayımıdır; yokuş, rüzgâr, klima/ısıtma ve trafik yoktur. Modifiyeli paketin sonuçları ölçümle doğrulanmamıştır.</section>`
            : `<section class="panel empty-state"><h2>Kendi sürüşünüzü tanımlayın</h2>
               <p class="muted">Soldan bölümleri girin (hız, süre, geçiş biçimi) ve <b>Hesapla</b>'ya basın. Stok araç ve seçili paket aynı sürüşte simüle edilir; enerji, menzil, batarya akımı, sıcaklıklar, güç düşürme ve hızın tutulup tutulamadığı saniye saniye gösterilir.</p></section>`
        }
      </div>
    </div>`;
  renderEditorOnly();
  if (run) drawCharts(run);
}

/** Sonuç var ve hâlâ geçerli mi (paket/koşul/profil değişmedi mi)? */
export function driveRunIsCurrent(): boolean {
  return run != null && run.key === currentKey();
}
