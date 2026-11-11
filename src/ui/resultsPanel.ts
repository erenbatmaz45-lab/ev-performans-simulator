/** Sağ panel (sonuç kartları, uyarılar, güven notu) ve darboğaz paneli. */
import { confidenceNotes, overallConfidence, type ConfidenceLevel } from '../analysis/confidence';
import { buildWarnings } from '../analysis/warnings';
import { LIMITER_LABELS, limiterGroup } from '../physics/powertrain';
import type { FullResult } from '../physics/simulate';
import type { Limiter } from '../physics/types';
import type { Selection } from '../vehicle/catalog';
import { esc, fmt, fmtSigned } from './format';

interface MetricSpec {
  label: string;
  value: number | null;
  stock: number | null;
  unit: string;
  digits: number;
  /** true: küçük iyi; false: büyük iyi; null: yön yok. */
  lowerBetter: boolean | null;
  extra?: string;
  threshold?: number;
}

function metricHtml(m: MetricSpec): string {
  const v = m.value == null ? 'ulaşamıyor' : `${fmt(m.value, m.digits)} ${m.unit}`;
  let delta = '';
  if (m.value != null && m.stock != null) {
    const d = m.value - m.stock;
    const thr = m.threshold ?? 0.5 * Math.pow(10, -m.digits);
    if (Math.abs(d) < thr) {
      delta = '<span class="delta flat">= stok</span>';
    } else {
      const cls = m.lowerBetter == null ? 'flat' : (m.lowerBetter ? d < 0 : d > 0) ? 'good' : 'bad';
      const pct = m.stock !== 0 ? ` (${fmtSigned((d / Math.abs(m.stock)) * 100, 0)}%)` : '';
      delta = `<span class="delta ${cls}">${fmtSigned(d, m.digits)} ${m.unit}${pct}</span>`;
    }
  }
  const stockTxt = m.stock == null ? '' : `stok ${fmt(m.stock, m.digits)} ${m.unit}`;
  return `<div class="metric">
    <div><div class="label">${esc(m.label)}</div><div class="val">${v}</div>
    <div class="stock">${stockTxt}${m.extra ? `${stockTxt ? ' · ' : ''}${m.extra}` : ''}</div></div>
    ${delta}
  </div>`;
}

function group(title: string, metrics: MetricSpec[]): string {
  return `<div class="metric-group"><h3>${esc(title)}</h3>${metrics.map(metricHtml).join('')}</div>`;
}

const LEVEL_CLASS: Record<ConfidenceLevel, string> = { yüksek: 'hi', orta: 'mid', düşük: 'lo' };

export function renderResults(
  container: HTMLElement,
  r: FullResult,
  s: FullResult,
  sel: Selection,
  pkgName: string,
  onWarningClick: (part: string) => void,
): void {
  const peak = (x: FullResult): number => x.curve.wheelPowerKw[x.curve.peakIndex];
  const peakTorque = (x: FullResult): number => Math.max(...x.curve.wheelTorqueNm);
  const reps = r.endurance.reps;
  const sReps = s.endurance.reps;
  const topNote = r.top.limiter === 'drag' ? 'güç = hava direnci dengesi' : LIMITER_LABELS[r.top.limiter];
  const perf = group('Performans', [
    { label: '0-100 km/h', value: r.accel.t0to100, stock: s.accel.t0to100, unit: 's', digits: 2, lowerBetter: true },
    { label: '80-120 km/h', value: r.accel.t80to120, stock: s.accel.t80to120, unit: 's', digits: 2, lowerBetter: true },
    { label: 'Maksimum hız', value: r.top.kph, stock: s.top.kph, unit: 'km/h', digits: 0, lowerBetter: false, extra: `belirleyen: ${esc(topNote)}` },
    { label: 'Tekere giden tepe güç', value: peak(r), stock: peak(s), unit: 'kW', digits: 0, lowerBetter: false, extra: `${fmt(peak(r) * 1.3596)} PS` },
    {
      label: 'Tekere giden tepe tork',
      value: peakTorque(r),
      stock: peakTorque(s),
      unit: 'Nm',
      digits: 0,
      lowerBetter: false,
      extra: `kalkışta lastiğin aktardığı: ${fmt(r.accel.peakWheelTorqueNm)} Nm`,
    },
    { label: '100-0 km/h fren mesafesi', value: r.stop.distanceM, stock: s.stop.distanceM, unit: 'm', digits: 1, lowerBetter: true },
    { label: 'Kütle (sürücü dahil)', value: r.massKg, stock: s.massKg, unit: 'kg', digits: 0, lowerBetter: true },
  ]);
  const bs = r.batteryStress;
  const energy = group('Menzil ve batarya', [
    {
      label: 'Menzil (EPA etiketi benzeri)',
      value: r.epaLikeRangeKm,
      stock: s.epaLikeRangeKm,
      unit: 'km',
      digits: 0,
      lowerBetter: false,
      extra: `döngü tüketimi ${fmt(r.range.combinedWhPerKm)} Wh/km`,
    },
    { label: 'Menzil (sabit 120 km/h)', value: r.range.steady120RangeKm, stock: s.range.steady120RangeKm, unit: 'km', digits: 0, lowerBetter: false },
    { label: 'Kullanılabilir enerji', value: r.range.usableKWh, stock: s.range.usableKWh, unit: 'kWh', digits: 1, lowerBetter: false },
    {
      label: 'Tepe batarya akımı',
      value: bs.peakCurrentA,
      stock: s.batteryStress.peakCurrentA,
      unit: 'A',
      digits: 0,
      lowerBetter: null,
      extra: `${fmt(bs.peakCRate, 1)}C · BMS sınırı ${fmt(bs.bmsLimitA)} A`,
    },
    {
      label: `Batarya zorlanması: ${bs.level}`,
      value: bs.peakFraction * 100,
      stock: s.batteryStress.peakFraction * 100,
      unit: '% hücre tepe sınırı',
      digits: 0,
      lowerBetter: true,
      extra: `pistte RMS akım / sürekli sınır: %${fmt(bs.trackRmsFraction * 100)}`,
    },
    { label: 'Gerilim çöküşü (tam gaz)', value: bs.sagPct, stock: s.batteryStress.sagPct, unit: '%', digits: 1, lowerBetter: true, extra: `en düşük ${fmt(r.accel.minBattVoltageV)} V` },
  ]);
  const temps = group('Sıcaklıklar (tepe)', [
    {
      label: 'Motor sargısı — 20 hızlanma / pist',
      value: r.endurance.peakWindingC,
      stock: s.endurance.peakWindingC,
      unit: '°C',
      digits: 0,
      lowerBetter: true,
      extra: `pist ${fmt(r.lap.peakWindingC)} °C · sınır ${fmt(r.vehicle.motor.windingDerateStartC)} °C`,
    },
    {
      label: 'Inverter jonksiyonu — 20 hızlanma / pist',
      value: r.endurance.peakJunctionC,
      stock: s.endurance.peakJunctionC,
      unit: '°C',
      digits: 0,
      lowerBetter: true,
      extra: `pist ${fmt(r.lap.peakJunctionC)} °C · sınır ${fmt(r.vehicle.inverter.junctionMaxC)} °C`,
    },
    {
      label: 'Batarya — pist (12 tur)',
      value: r.lap.peakBatteryC,
      stock: s.lap.peakBatteryC,
      unit: '°C',
      digits: 1,
      lowerBetter: true,
      extra: `20 hızlanma ${fmt(r.endurance.peakBatteryC, 1)} °C · sınır ${fmt(r.vehicle.battery.tempDerateStartC)} °C`,
    },
    { label: 'Soğutma suyu — pist', value: r.lap.peakCoolantC, stock: s.lap.peakCoolantC, unit: '°C', digits: 0, lowerBetter: true },
  ]);
  const last = reps[reps.length - 1].time0to100S;
  const sLast = sReps[sReps.length - 1].time0to100S;
  const sustain = group('Kalıcı performans', [
    {
      label: `0-100: ${reps.length}. tekrar`,
      value: last,
      stock: sLast,
      unit: 's',
      digits: 2,
      lowerBetter: true,
      extra: `1. tekrar ${fmt(reps[0].time0to100S, 2)} s · güç düşürme: ${r.endurance.firstDerateRep ? `${r.endurance.firstDerateRep}. tekrarda` : 'yok'}`,
    },
    {
      label: `Pist: ${r.lap.lapTimesS.length}. tur`,
      value: r.lap.lapTimesS[r.lap.lapTimesS.length - 1],
      stock: s.lap.lapTimesS[s.lap.lapTimesS.length - 1],
      unit: 's',
      digits: 2,
      lowerBetter: true,
      extra: `1. tur ${fmt(r.lap.lapTimesS[0], 2)} s · güç düşürme: ${r.lap.firstDerateLap ? `${r.lap.firstDerateLap}. turda` : 'yok'}`,
    },
  ]);

  const warnings = buildWarnings(r, s);
  const warnHtml =
    warnings.length === 0
      ? '<div class="small">Bu paket için uyarı yok.</div>'
      : warnings
          .map(
            (w) =>
              `<div class="warn-item ${w.severity}" data-part="${w.part ?? ''}"><div class="t"><span class="sev ${w.severity}">${w.severity}</span>${esc(w.title)}</div><div class="d">${esc(w.detail)}</div></div>`,
          )
          .join('');

  const oc = overallConfidence(sel);
  const notes = confidenceNotes(sel)
    .map((n) => `<div class="conf-row"><b>${esc(n.group)}</b> <span class="badge ${LEVEL_CLASS[n.level]}">${n.level}</span><br>${esc(n.basis)}</div>`)
    .join('');

  container.innerHTML = `
    <h2>Sonuçlar — ${esc(pkgName)} <span class="small">(stoka göre)</span></h2>
    ${perf}${energy}${temps}${sustain}
    <h2 style="margin-top:12px">Uyarılar (${warnings.length})</h2>
    <div id="warnings">${warnHtml}</div>
    <details class="conf" open>
      <summary>Bu sonuçlara ne kadar güvenilir? <span class="badge ${LEVEL_CLASS[oc.level]}">${oc.level}</span></summary>
      <div class="conf-row">${esc(oc.text)}</div>
      ${notes}
    </details>
  `;
  container.querySelectorAll<HTMLElement>('.warn-item').forEach((el) =>
    el.addEventListener('click', () => {
      if (el.dataset.part) onWarningClick(el.dataset.part);
    }),
  );
}

export const LIMITER_COLORS: Record<string, string> = {
  traction: '#9aa7b8',
  motor: '#ff7a59',
  inverter: '#7aa7ff',
  battery: '#3fd68c',
  software: '#f5a524',
  thermal: '#ff4d4d',
  none: '#3a4656',
};

const GROUP_LABELS: Record<string, string> = {
  traction: 'Lastik çekişi',
  motor: 'Motor',
  inverter: 'Inverter',
  battery: 'Batarya',
  software: 'Yazılım',
  thermal: 'Isı',
};

export function limiterColor(l: Limiter): string {
  return LIMITER_COLORS[limiterGroup(l)];
}

export function renderBottleneck(container: HTMLElement, r: FullResult, s: FullResult): void {
  const bn = r.bottleneck;
  const maxKw = Math.max(...bn.entries.map((e) => e.wheelPowerKw));
  const rows = bn.entries
    .map(
      (e) =>
        `<div class="bn-row ${e.active ? 'active' : ''}"><span>${e.active ? '▶ ' : ''}${esc(e.label)}</span><div class="bn-bar"><i style="width:${((e.wheelPowerKw / maxKw) * 100).toFixed(1)}%"></i></div><span>${fmt(e.wheelPowerKw)} kW</span></div>`,
    )
    .join('');
  const peak = r.curve.wheelPowerKw[r.curve.peakIndex];
  const sPeak = s.curve.wheelPowerKw[s.curve.peakIndex];
  const next = bn.next
    ? `Bu sınır kaldırılırsa sıradaki halka <b>${esc(bn.next.label)}</b> olur; arada yalnız <b>${fmt(bn.headroomKw ?? 0)} kW</b> pay var.`
    : 'Zincirde bundan sonra gelen başka sınır yok.';
  const bands = r.accel.bands;
  const span = Math.max(1, bands[bands.length - 1].toKph - bands[0].fromKph);
  const strip = bands
    .map((b) => {
      const w = ((b.toKph - b.fromKph) / span) * 100;
      const txt = w > 9 ? `${fmt(b.fromKph)}–${fmt(b.toKph)}` : '';
      return `<div class="band" style="width:${w.toFixed(2)}%;background:${limiterColor(b.limiter)}" title="${fmt(b.fromKph)}–${fmt(b.toKph)} km/h: ${esc(LIMITER_LABELS[b.limiter])}">${txt}</div>`;
    })
    .join('');
  const used = Array.from(new Set(bands.map((b) => limiterGroup(b.limiter))));
  const legend = used
    .map((g) => `<span><i style="background:${LIMITER_COLORS[g]}"></i>${GROUP_LABELS[g] ?? g}</span>`)
    .join('');
  const detail = bands
    .map((b) => `${fmt(b.fromKph)}–${fmt(b.toKph)} km/h: ${LIMITER_LABELS[b.limiter]}`)
    .join(' · ');
  container.innerHTML = `
    <div class="bn-head">
      <h3>Darboğaz: tekere giden gücü ne sınırlıyor?</h3>
      <span class="small">tepe güç noktası: ${fmt(bn.speedKph)} km/h</span>
    </div>
    <div class="bn-main">Şu an sınırlayan: <b>${esc(bn.label)}</b> — tekerlekte ${fmt(peak)} kW <span class="small">(stok ${fmt(sPeak)} kW)</span></div>
    <p class="small" style="margin:4px 0 8px">Her satır, o parçanın tek başına izin verdiği tekerlek gücüdür; en küçüğü zincirin zayıf halkasıdır. ${next}</p>
    ${rows}
    <p class="small" style="margin-top:10px">Tam gaz hızlanmada hıza göre sınırlayan (lastik çekişi dahil):</p>
    <div class="bands">${strip}</div>
    <div class="band-legend">${legend}</div>
    <p class="small" style="margin-top:4px">${esc(detail)}</p>
  `;
}
