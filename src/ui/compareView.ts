/** İki modifiye paketini (A ve B) stokla birlikte yan yana karşılaştırır. */
import { overallConfidence } from '../analysis/confidence';
import { buildWarnings } from '../analysis/warnings';
import type { FullResult } from '../physics/simulate';
import { CATALOG } from '../vehicle/catalog';
import { COLORS, lineChart } from './charts';
import { esc, fmt, fmtSigned } from './format';
import { speedSeries, speedXMax } from './simCharts';
import { resultFor, state, stockResult } from './state';

interface Row {
  label: string;
  unit: string;
  digits: number;
  lowerBetter: boolean | null;
  get: (r: FullResult) => number | null;
  sep?: boolean;
}

const ROWS: Row[] = [
  { label: '0-100 km/h', unit: 's', digits: 2, lowerBetter: true, get: (r) => r.accel.t0to100 },
  { label: '80-120 km/h', unit: 's', digits: 2, lowerBetter: true, get: (r) => r.accel.t80to120 },
  { label: 'Maksimum hız', unit: 'km/h', digits: 0, lowerBetter: false, get: (r) => r.top.kph },
  { label: 'Tekere giden tepe güç', unit: 'kW', digits: 0, lowerBetter: false, get: (r) => r.curve.wheelPowerKw[r.curve.peakIndex] },
  { label: 'Tekere giden tepe tork', unit: 'Nm', digits: 0, lowerBetter: false, get: (r) => Math.max(...r.curve.wheelTorqueNm) },
  { label: '100-0 fren mesafesi', unit: 'm', digits: 1, lowerBetter: true, get: (r) => r.stop.distanceM },
  { label: 'Kütle', unit: 'kg', digits: 0, lowerBetter: true, get: (r) => r.massKg },
  { label: 'Menzil (EPA etiketi benzeri)', unit: 'km', digits: 0, lowerBetter: false, get: (r) => r.epaLikeRangeKm, sep: true },
  { label: 'Menzil (sabit 120 km/h)', unit: 'km', digits: 0, lowerBetter: false, get: (r) => r.range.steady120RangeKm },
  { label: 'Döngü tüketimi (karma)', unit: 'Wh/km', digits: 0, lowerBetter: true, get: (r) => r.range.combinedWhPerKm },
  { label: 'Tepe batarya akımı', unit: 'A', digits: 0, lowerBetter: null, get: (r) => r.batteryStress.peakCurrentA },
  { label: 'Tepe C-oranı', unit: 'C', digits: 1, lowerBetter: null, get: (r) => r.batteryStress.peakCRate },
  { label: 'Akım / hücre tepe sınırı', unit: '%', digits: 0, lowerBetter: true, get: (r) => r.batteryStress.peakFraction * 100 },
  { label: 'Gerilim çöküşü', unit: '%', digits: 1, lowerBetter: true, get: (r) => r.batteryStress.sagPct },
  { label: '0-100: 1. tekrar', unit: 's', digits: 2, lowerBetter: true, get: (r) => r.endurance.reps[0].time0to100S, sep: true },
  { label: '0-100: 20. tekrar', unit: 's', digits: 2, lowerBetter: true, get: (r) => r.endurance.reps[r.endurance.reps.length - 1].time0to100S },
  { label: 'Isıl güç düşürme (tekrar no)', unit: '', digits: 0, lowerBetter: null, get: (r) => r.endurance.firstDerateRep },
  { label: 'Tepe sargı (20 hızlanma)', unit: '°C', digits: 0, lowerBetter: true, get: (r) => r.endurance.peakWindingC },
  { label: 'Tepe inverter jonksiyonu (20 hızlanma)', unit: '°C', digits: 0, lowerBetter: true, get: (r) => r.endurance.peakJunctionC },
  { label: 'Tur zamanı: 1. tur', unit: 's', digits: 2, lowerBetter: true, get: (r) => r.lap.lapTimesS[0], sep: true },
  { label: 'Tur zamanı: 12. tur', unit: 's', digits: 2, lowerBetter: true, get: (r) => r.lap.lapTimesS[r.lap.lapTimesS.length - 1] },
  { label: 'Isıl güç düşürme (tur no)', unit: '', digits: 0, lowerBetter: null, get: (r) => r.lap.firstDerateLap },
  { label: 'Tepe sargı (pist)', unit: '°C', digits: 0, lowerBetter: true, get: (r) => r.lap.peakWindingC },
  { label: 'Tepe batarya (pist)', unit: '°C', digits: 1, lowerBetter: true, get: (r) => r.lap.peakBatteryC },
  { label: 'Tepe soğutma suyu (pist)', unit: '°C', digits: 0, lowerBetter: true, get: (r) => r.lap.peakCoolantC },
  { label: 'Tepe fren diski (pist)', unit: '°C', digits: 0, lowerBetter: true, get: (r) => r.lap.peakBrakeC },
];

function cell(v: number | null, digits: number, cls = ''): string {
  return `<td class="${cls}">${v == null ? 'yok' : fmt(v, digits)}</td>`;
}

export function renderCompare(container: HTMLElement): void {
  const a = resultFor('A');
  const b = resultFor('B');
  const s = stockResult();
  const selA = state.packages.A;
  const selB = state.packages.B;

  const tierRows = CATALOG.map((c) => {
    const ta = c.tiers[selA[c.id]];
    const tb = c.tiers[selB[c.id]];
    const diff = selA[c.id] !== selB[c.id];
    return `<tr><td>${esc(c.name)}</td><td class="l ${diff ? 'hot' : ''}">${esc(ta.name)}</td><td class="l ${diff ? 'hot' : ''}">${esc(tb.name)}</td></tr>`;
  }).join('');

  const rows = ROWS.map((r) => {
    const vs = r.get(s);
    const va = r.get(a);
    const vb = r.get(b);
    let ca = '';
    let cb = '';
    if (r.lowerBetter != null && va != null && vb != null && Math.abs(va - vb) > 0.5 * Math.pow(10, -r.digits)) {
      const aBetter = r.lowerBetter ? va < vb : va > vb;
      ca = aBetter ? 'good' : 'bad';
      cb = aBetter ? 'bad' : 'good';
    }
    const d = va != null && vb != null ? fmtSigned(vb - va, r.digits) : '—';
    return `<tr class="${r.sep ? 'sep' : ''}"><td>${esc(r.label)}${r.unit ? ` <span class="small">(${esc(r.unit)})</span>` : ''}</td>${cell(vs, r.digits)}${cell(va, r.digits, ca)}${cell(vb, r.digits, cb)}<td>${d}</td></tr>`;
  }).join('');

  const warnList = (r: FullResult): string => {
    const w = buildWarnings(r, s);
    if (w.length === 0) return '<div class="small">Uyarı yok.</div>';
    return w
      .map((x) => `<div class="warn-item ${x.severity}"><div class="t"><span class="sev ${x.severity}">${x.severity}</span>${esc(x.title)}</div><div class="d">${esc(x.detail)}</div></div>`)
      .join('');
  };

  container.innerHTML = `
    <div class="stack">
      <div class="panel">
        <h2>Paket Karşılaştırma: <span class="pkg-a">Paket A</span> ve <span class="pkg-b-text">Paket B</span></h2>
        <p class="lead">Paketleri Simülasyon sekmesinde düzenleyin (üstteki Paket A / Paket B düğmeleri). Burada ikisi de aynı koşullarda
        (ortam ${fmt(state.conditions.ambientC)} °C, başlangıç SOC %${fmt(state.conditions.startSoc * 100)}) ve stok araçla birlikte gösterilir.
        Yeşil: iki paketten iyi olan.</p>
      </div>
      <div class="two-col">
        <div class="panel">
          <h3>Seçilen kademeler</h3>
          <div class="table-wrap"><table class="data"><thead><tr><th>Kategori</th><th class="l pkg-a">Paket A</th><th class="l pkg-b-text">Paket B</th></tr></thead><tbody>${tierRows}</tbody></table></div>
          <p class="small" style="margin-top:8px">Darboğaz — A: <b>${esc(a.bottleneck.label)}</b> · B: <b>${esc(b.bottleneck.label)}</b> · Stok: ${esc(s.bottleneck.label)}</p>
          <p class="small">Güven — A: ${overallConfidence(selA).level} · B: ${overallConfidence(selB).level}</p>
        </div>
        <div class="panel">
          <h3>Sonuçlar</h3>
          <div class="table-wrap"><table class="data"><thead><tr><th>Ölçü</th><th>Stok</th><th class="pkg-a">Paket A</th><th class="pkg-b-text">Paket B</th><th>B − A</th></tr></thead><tbody>${rows}</tbody></table></div>
        </div>
      </div>
      <div class="four-col">
        <div class="panel chart-card"><h3>Hız – zaman (tam gaz)</h3><div class="chart-box"><canvas id="cmp-speed"></canvas></div></div>
        <div class="panel chart-card"><h3>Tekerlek gücü (hıza göre)</h3><div class="chart-box"><canvas id="cmp-power"></canvas></div></div>
        <div class="panel chart-card"><h3>0-100 süresi — arka arkaya 20 hızlanma</h3><div class="chart-box"><canvas id="cmp-reps"></canvas></div></div>
        <div class="panel chart-card"><h3>Motor sargısı sıcaklığı — 20 hızlanma</h3><div class="chart-box"><canvas id="cmp-winding"></canvas></div></div>
        <div class="panel chart-card"><h3>Tur zamanı — 12 tur</h3><div class="chart-box"><canvas id="cmp-laps"></canvas></div></div>
        <div class="panel chart-card"><h3>Batarya sıcaklığı — pist</h3><div class="chart-box"><canvas id="cmp-batt"></canvas></div></div>
      </div>
      <div class="two-col">
        <div class="panel"><h3 class="pkg-a">Paket A uyarıları</h3>${warnList(a)}</div>
        <div class="panel"><h3 class="pkg-b-text">Paket B uyarıları</h3>${warnList(b)}</div>
      </div>
    </div>
  `;

  lineChart(
    'cmp-speed',
    [speedSeries(s, 'Stok', COLORS.stock, true), speedSeries(a, 'Paket A', COLORS.pkg), speedSeries(b, 'Paket B', COLORS.pkgB)],
    { xLabel: 'Zaman (s)', yLabel: 'Hız (km/h)', xMin: 0, xMax: speedXMax([a, b, s]), yMin: 0 },
  );
  lineChart(
    'cmp-power',
    [
      { label: 'Stok', x: s.curve.speedKph, y: s.curve.wheelPowerKw, color: COLORS.stock, dashed: true },
      { label: 'Paket A', x: a.curve.speedKph, y: a.curve.wheelPowerKw, color: COLORS.pkg },
      { label: 'Paket B', x: b.curve.speedKph, y: b.curve.wheelPowerKw, color: COLORS.pkgB },
    ],
    { xLabel: 'Hız (km/h)', yLabel: 'Tekerlek gücü (kW)', xMin: 0, yMin: 0 },
  );
  const repX = (r: FullResult): number[] => r.endurance.reps.map((p) => p.index);
  const repY = (r: FullResult): number[] => r.endurance.reps.map((p) => p.time0to100S ?? NaN);
  lineChart(
    'cmp-reps',
    [
      { label: 'Stok', x: repX(s), y: repY(s), color: COLORS.stock, dashed: true, points: true },
      { label: 'Paket A', x: repX(a), y: repY(a), color: COLORS.pkg, points: true },
      { label: 'Paket B', x: repX(b), y: repY(b), color: COLORS.pkgB, points: true },
    ],
    { xLabel: 'Tekrar no', yLabel: '0-100 süresi (s)', xMin: 1 },
  );
  lineChart(
    'cmp-winding',
    [
      { label: 'Stok', x: s.endurance.trace.t, y: s.endurance.trace.windingC, color: COLORS.stock, dashed: true },
      { label: 'Paket A', x: a.endurance.trace.t, y: a.endurance.trace.windingC, color: COLORS.pkg },
      { label: 'Paket B', x: b.endurance.trace.t, y: b.endurance.trace.windingC, color: COLORS.pkgB },
    ],
    { xLabel: 'Zaman (s)', yLabel: 'Sargı sıcaklığı (°C)', xMin: 0 },
  );
  const lapX = (r: FullResult): number[] => r.lap.lapTimesS.map((_, i) => i + 1);
  lineChart(
    'cmp-laps',
    [
      { label: 'Stok', x: lapX(s), y: s.lap.lapTimesS, color: COLORS.stock, dashed: true, points: true },
      { label: 'Paket A', x: lapX(a), y: a.lap.lapTimesS, color: COLORS.pkg, points: true },
      { label: 'Paket B', x: lapX(b), y: b.lap.lapTimesS, color: COLORS.pkgB, points: true },
    ],
    { xLabel: 'Tur no', yLabel: 'Tur zamanı (s)', xMin: 1 },
  );
  lineChart(
    'cmp-batt',
    [
      { label: 'Stok', x: s.lap.trace.t, y: s.lap.trace.batteryC, color: COLORS.stock, dashed: true },
      { label: 'Paket A', x: a.lap.trace.t, y: a.lap.trace.batteryC, color: COLORS.pkg },
      { label: 'Paket B', x: b.lap.trace.t, y: b.lap.trace.batteryC, color: COLORS.pkgB },
    ],
    { xLabel: 'Zaman (s)', yLabel: 'Batarya sıcaklığı (°C)', xMin: 0 },
  );
}
