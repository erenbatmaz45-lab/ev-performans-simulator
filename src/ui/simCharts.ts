/**
 * Simülasyon görünümündeki grafikler. Her grafiğin üstünde tek cümlelik bir "ne söylüyor" satırı,
 * grafiğin içinde de eşik çizgileri ve sınırlayıcı renk bantları vardır.
 */
import { LIMITER_LABELS, limiterGroup } from '../physics/powertrain';
import type { FullResult } from '../physics/simulate';
import { COLORS, lineChart, type Series } from './charts';
import { fmt, fmtSigned } from './format';
import type { SustainMode } from './state';
import { LIMITER_GROUP_COLORS, LIMITER_GROUP_LABELS, withAlpha } from './theme';

export function speedSeries(r: FullResult, label: string, color: string, dashed = false): Series {
  return { label, x: r.accel.trace.t, y: r.accel.trace.speedKph, color, dashed };
}

/** Hız-zaman grafiğinin x ekseni üst sınırı: en yavaş paketin 0-100 süresi + 3 s (en çok 20 s). */
export function speedXMax(results: FullResult[]): number {
  let worst = 0;
  for (const r of results) worst = Math.max(worst, r.accel.t0to100 ?? 20);
  return Math.min(20, Math.ceil(worst + 3));
}

function setHtml(id: string, html: string): void {
  const el = document.getElementById(id);
  if (el) el.innerHTML = html;
}

export function renderSimCharts(r: FullResult, s: FullResult, pkgLabel: string, mode: SustainMode): void {
  // 1) Hız – zaman
  const t = r.accel.t0to100;
  const ts = s.accel.t0to100;
  const traction = r.accel.bands[0]?.limiter === 'traction' ? r.accel.bands[0].toKph : null;
  lineChart('chart-speed', [speedSeries(s, 'Stok', COLORS.stock, true), speedSeries(r, pkgLabel, COLORS.pkg)], {
    xLabel: 'Zaman (s)',
    yLabel: 'Hız (km/h)',
    xMin: 0,
    xMax: speedXMax([r, s]),
    yMin: 0,
    annotations: {
      hLines: [{ y: 100, color: 'rgba(230,237,243,0.55)', label: '100 km/h' }],
      vLines: [
        ...(ts != null ? [{ x: ts, color: COLORS.stock, label: `stok ${fmt(ts, 2)} s` }] : []),
        ...(t != null ? [{ x: t, color: COLORS.pkg, label: `${fmt(t, 2)} s` }] : []),
      ],
    },
  });
  setHtml(
    'speed-take',
    `0-100: <b>${fmt(t, 2)} s</b> (stok ${fmt(ts, 2)} s${t != null && ts != null ? (Math.abs(t - ts) < 0.005 ? ', stokla aynı' : `, ${fmtSigned(t - ts, 2)} s`) : ''}).` +
      (traction != null ? ` 0–${fmt(traction)} km/h arası güç yere aktarılamıyor (lastik çekişi).` : ''),
  );

  // 2) Güç ve tork — arka plan: o hızda gücü sınırlayan parça
  const groups = new Set<string>();
  const bands: Array<{ from: number; to: number; color: string; label: string; g: string }> = [];
  for (const b of r.curve.bands) {
    const g = limiterGroup(b.limiter);
    groups.add(g);
    const last = bands[bands.length - 1];
    // Aynı parçaya ait art arda bantları (ör. yazılım torku ve yazılım gücü) birleştir.
    if (last && last.g === g) last.to = b.toKph;
    else bands.push({ from: b.fromKph, to: b.toKph, color: withAlpha(LIMITER_GROUP_COLORS[g], 0.14), label: LIMITER_GROUP_LABELS[g], g });
  }
  lineChart(
    'chart-power',
    [
      { label: `${pkgLabel} güç`, x: r.curve.speedKph, y: r.curve.wheelPowerKw, color: COLORS.pkg, width: 2.2 },
      { label: 'Stok güç', x: s.curve.speedKph, y: s.curve.wheelPowerKw, color: COLORS.stock, dashed: true },
      { label: `${pkgLabel} tork`, x: r.curve.speedKph, y: r.curve.wheelTorqueNm, color: COLORS.torque, axis: 'y2' },
      { label: 'Stok tork', x: s.curve.speedKph, y: s.curve.wheelTorqueNm, color: '#a9772a', dashed: true, axis: 'y2' },
    ],
    { xLabel: 'Hız (km/h)', yLabel: 'Tekerlek gücü (kW)', y2Label: 'Tekerlek torku (Nm)', xMin: 0, yMin: 0, annotations: { xBands: bands } },
  );
  const pk = r.curve.wheelPowerKw[r.curve.peakIndex];
  const spk = s.curve.wheelPowerKw[s.curve.peakIndex];
  setHtml(
    'power-take',
    `Tepe tekerlek gücü <b>${fmt(pk)} kW</b> (stok ${fmt(spk)} kW), ${fmt(r.curve.speedKph[r.curve.peakIndex])} km/h'te. ` +
      `Arka plan rengi: o hızda ${pkgLabel}'in gücünü sınırlayan parça.`,
  );
  setHtml(
    'power-legend',
    Array.from(groups)
      .map((g) => `<span><i style="background:${LIMITER_GROUP_COLORS[g as keyof typeof LIMITER_GROUP_COLORS]}"></i>${LIMITER_GROUP_LABELS[g as keyof typeof LIMITER_GROUP_LABELS]}</span>`)
      .join(''),
  );

  // 3–4) Kalıcı performans
  const v = r.vehicle;
  const thresholds = [
    { y: v.motor.windingDerateStartC, color: COLORS.winding, label: `sargı güç düşürme ${fmt(v.motor.windingDerateStartC)} °C` },
    { y: v.battery.tempDerateStartC, color: COLORS.battery, label: `batarya güç düşürme ${fmt(v.battery.tempDerateStartC)} °C` },
  ];
  if (mode === 'accel') {
    const tr = r.endurance.trace;
    const st = s.endurance.trace;
    lineChart(
      'chart-temp',
      [
        { label: 'Motor sargısı', x: tr.t, y: tr.windingC, color: COLORS.winding, width: 2 },
        { label: 'Inverter jonksiyonu', x: tr.t, y: tr.junctionC, color: COLORS.junction, width: 1 },
        { label: 'Batarya', x: tr.t, y: tr.batteryC, color: COLORS.battery, width: 2 },
        { label: 'Soğutma suyu', x: tr.t, y: tr.coolantC, color: COLORS.coolant },
        { label: 'Stok sargı', x: st.t, y: st.windingC, color: COLORS.winding, dashed: true, width: 1 },
      ],
      { xLabel: 'Zaman (s)', yLabel: 'Sıcaklık (°C)', xMin: 0, annotations: { hLines: thresholds } },
    );
    const idx = (x: FullResult): number[] => x.endurance.reps.map((p) => p.index);
    const times = (x: FullResult): number[] => x.endurance.reps.map((p) => p.time0to100S ?? NaN);
    const d = r.endurance.firstDerateRep;
    lineChart(
      'chart-sustain',
      [
        { label: 'Stok', x: idx(s), y: times(s), color: COLORS.stock, dashed: true, points: true },
        { label: pkgLabel, x: idx(r), y: times(r), color: COLORS.pkg, points: true, width: 2 },
      ],
      {
        xLabel: 'Tekrar no',
        yLabel: '0-100 süresi (s)',
        xMin: 1,
        annotations: { vLines: d ? [{ x: d, color: COLORS.winding, label: 'güç düşürme başlar' }] : [] },
      },
    );
    const reps = r.endurance.reps;
    const first = reps[0]?.time0to100S ?? null;
    const last = reps[reps.length - 1]?.time0to100S ?? null;
    const rep = d ? reps[d - 1] : null;
    setHtml(
      'temp-take',
      d
        ? `Sargı tepe <b>${fmt(r.endurance.peakWindingC)} °C</b> (eşik ${fmt(v.motor.windingDerateStartC)} °C): <b>${d}. tekrarda</b> "${LIMITER_LABELS[rep?.thermalLimiter ?? 'none']}" devreye giriyor.`
        : `Sargı tepe <b>${fmt(r.endurance.peakWindingC)} °C</b>, eşiğin ${fmt(v.motor.windingDerateStartC - r.endurance.peakWindingC)} °C altında: ${reps.length} tekrarda ısıl güç düşürme yok.`,
    );
    setHtml(
      'sustain-take',
      `0-100: 1. tekrar <b>${fmt(first, 2)} s</b> → ${reps.length}. tekrar <b>${fmt(last, 2)} s</b>${first != null && last != null ? ` (${fmtSigned(last - first, 2)} s)` : ''}. Her tekrar: tam gaz 0→100, 0,5 g frenleme, 5 s bekleme.`,
    );
    setHtml('temp-title', `Sıcaklıklar — ${reps.length} kez arka arkaya 0-100 km/h`);
    setHtml('sustain-title', `0-100 süresi, tekrar tekrar`);
  } else {
    const tr = r.lap.trace;
    const st = s.lap.trace;
    lineChart(
      'chart-temp',
      [
        { label: 'Motor sargısı', x: tr.t, y: tr.windingC, color: COLORS.winding, width: 2 },
        { label: 'Inverter jonksiyonu', x: tr.t, y: tr.junctionC, color: COLORS.junction, width: 1 },
        { label: 'Batarya', x: tr.t, y: tr.batteryC, color: COLORS.battery, width: 2 },
        { label: 'Soğutma suyu', x: tr.t, y: tr.coolantC, color: COLORS.coolant },
        { label: 'Stok sargı', x: st.t, y: st.windingC, color: COLORS.winding, dashed: true, width: 1 },
      ],
      { xLabel: 'Zaman (s)', yLabel: 'Sıcaklık (°C)', xMin: 0, annotations: { hLines: thresholds } },
    );
    const laps = (x: FullResult): number[] => x.lap.lapTimesS.map((_, i) => i + 1);
    const d = r.lap.firstDerateLap;
    lineChart(
      'chart-sustain',
      [
        { label: 'Stok', x: laps(s), y: s.lap.lapTimesS, color: COLORS.stock, dashed: true, points: true },
        { label: pkgLabel, x: laps(r), y: r.lap.lapTimesS, color: COLORS.pkg, points: true, width: 2 },
      ],
      {
        xLabel: 'Tur no',
        yLabel: 'Tur zamanı (s)',
        xMin: 1,
        annotations: { vLines: d ? [{ x: d, color: COLORS.winding, label: 'güç düşürme başlar' }] : [] },
      },
    );
    const lt = r.lap.lapTimesS;
    setHtml(
      'temp-take',
      d
        ? `<b>${d}. turda</b> "${LIMITER_LABELS[r.lap.derateLimiter ?? 'none']}" devreye giriyor. Tepe: sargı ${fmt(r.lap.peakWindingC)} °C, batarya ${fmt(r.lap.peakBatteryC, 1)} °C, fren diski ${fmt(r.lap.peakBrakeC)} °C.`
        : `${lt.length} turda ısıl güç düşürme yok. Tepe: sargı ${fmt(r.lap.peakWindingC)} °C, batarya ${fmt(r.lap.peakBatteryC, 1)} °C, fren diski ${fmt(r.lap.peakBrakeC)} °C.`,
    );
    setHtml(
      'sustain-take',
      `Tur: 1. <b>${fmt(lt[0], 2)} s</b> → ${lt.length}. <b>${fmt(lt[lt.length - 1], 2)} s</b> (${fmtSigned(lt[lt.length - 1] - lt[0], 2)} s)${r.lap.firstFadeLap ? ` · fren fade ${r.lap.firstFadeLap}. turdan itibaren` : ''}. İdeal sürücü: tur zamanının kendisi değil, fark anlamlı.`,
    );
    setHtml('temp-title', `Sıcaklıklar — ${r.lap.trackName}, ${lt.length} tur`);
    setHtml('sustain-title', 'Tur zamanı, tur tur');
  }
}
