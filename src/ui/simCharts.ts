/** Simülasyon görünümündeki grafikler: hız-zaman, güç/tork eğrisi, sıcaklık-zaman, kalıcı performans. */
import { LIMITER_LABELS } from '../physics/powertrain';
import type { FullResult } from '../physics/simulate';
import { COLORS, lineChart, type Series } from './charts';
import { fmt } from './format';
import type { SustainMode } from './state';

export function speedSeries(r: FullResult, label: string, color: string, dashed = false): Series {
  return { label, x: r.accel.trace.t, y: r.accel.trace.speedKph, color, dashed };
}

/** Hız-zaman grafiğinin x ekseni üst sınırı: en yavaş paketin 0-100 süresi + 3 s (en çok 20 s). */
export function speedXMax(results: FullResult[]): number {
  let worst = 0;
  for (const r of results) worst = Math.max(worst, r.accel.t0to100 ?? 20);
  return Math.min(20, Math.ceil(worst + 3));
}

export function renderSimCharts(r: FullResult, s: FullResult, pkgLabel: string, mode: SustainMode): void {
  lineChart('chart-speed', [speedSeries(s, 'Stok', COLORS.stock, true), speedSeries(r, pkgLabel, COLORS.pkg)], {
    xLabel: 'Zaman (s)',
    yLabel: 'Hız (km/h)',
    xMin: 0,
    xMax: speedXMax([r, s]),
    yMin: 0,
  });

  lineChart(
    'chart-power',
    [
      { label: `${pkgLabel} güç (kW)`, x: r.curve.speedKph, y: r.curve.wheelPowerKw, color: COLORS.pkg },
      { label: 'Stok güç (kW)', x: s.curve.speedKph, y: s.curve.wheelPowerKw, color: COLORS.stock, dashed: true },
      { label: `${pkgLabel} tork (Nm)`, x: r.curve.speedKph, y: r.curve.wheelTorqueNm, color: COLORS.torque, axis: 'y2' },
      { label: 'Stok tork (Nm)', x: s.curve.speedKph, y: s.curve.wheelTorqueNm, color: '#a9772a', dashed: true, axis: 'y2' },
    ],
    { xLabel: 'Hız (km/h)', yLabel: 'Tekerlek gücü (kW)', y2Label: 'Tekerlek torku (Nm)', xMin: 0, yMin: 0 },
  );

  const title = document.getElementById('sustain-title');
  const note = document.getElementById('sustain-note');
  if (mode === 'accel') {
    const tr = r.endurance.trace;
    const st = s.endurance.trace;
    lineChart(
      'chart-temp',
      [
        { label: 'Motor sargısı', x: tr.t, y: tr.windingC, color: COLORS.winding },
        { label: 'Inverter jonksiyonu', x: tr.t, y: tr.junctionC, color: COLORS.junction, width: 1.1 },
        { label: 'Batarya', x: tr.t, y: tr.batteryC, color: COLORS.battery },
        { label: 'Soğutma suyu', x: tr.t, y: tr.coolantC, color: COLORS.coolant },
        { label: 'Stok: sargı', x: st.t, y: st.windingC, color: COLORS.winding, dashed: true, width: 1.1 },
        { label: 'Stok: batarya', x: st.t, y: st.batteryC, color: COLORS.battery, dashed: true, width: 1.1 },
      ],
      { xLabel: 'Zaman (s)', yLabel: 'Sıcaklık (°C)', xMin: 0 },
    );
    const idx = (x: FullResult): number[] => x.endurance.reps.map((p) => p.index);
    const times = (x: FullResult): number[] => x.endurance.reps.map((p) => p.time0to100S ?? NaN);
    lineChart(
      'chart-sustain',
      [
        { label: 'Stok', x: idx(s), y: times(s), color: COLORS.stock, dashed: true, points: true },
        { label: pkgLabel, x: idx(r), y: times(r), color: COLORS.pkg, points: true },
      ],
      { xLabel: 'Tekrar no', yLabel: '0-100 süresi (s)', xMin: 1 },
    );
    if (title) title.textContent = `Kalıcı performans — ${r.endurance.reps.length} kez arka arkaya 0-100 km/h`;
    if (note) {
      const d = r.endurance.firstDerateRep;
      const rep = d ? r.endurance.reps[d - 1] : null;
      note.textContent = d
        ? `${d}. hızlanmada "${LIMITER_LABELS[rep?.thermalLimiter ?? 'none']}" devreye giriyor ve güç düşüyor. Tepe sargı ${fmt(r.endurance.peakWindingC)} °C (sınır ${fmt(r.vehicle.motor.windingDerateStartC)} °C). Her tekrar: tam gaz 0→100, 0,5 g frenleme, 5 s bekleme.`
        : `${r.endurance.reps.length} tekrarda ısıl güç düşürme yok. Tepe sargı ${fmt(r.endurance.peakWindingC)} °C (sınır ${fmt(r.vehicle.motor.windingDerateStartC)} °C). Her tekrar: tam gaz 0→100, 0,5 g frenleme, 5 s bekleme.`;
    }
  } else {
    const tr = r.lap.trace;
    const st = s.lap.trace;
    lineChart(
      'chart-temp',
      [
        { label: 'Motor sargısı', x: tr.t, y: tr.windingC, color: COLORS.winding },
        { label: 'Inverter jonksiyonu', x: tr.t, y: tr.junctionC, color: COLORS.junction, width: 1.1 },
        { label: 'Batarya', x: tr.t, y: tr.batteryC, color: COLORS.battery },
        { label: 'Soğutma suyu', x: tr.t, y: tr.coolantC, color: COLORS.coolant },
        { label: 'Stok: sargı', x: st.t, y: st.windingC, color: COLORS.winding, dashed: true, width: 1.1 },
        { label: 'Stok: batarya', x: st.t, y: st.batteryC, color: COLORS.battery, dashed: true, width: 1.1 },
      ],
      { xLabel: 'Zaman (s)', yLabel: 'Sıcaklık (°C)', xMin: 0 },
    );
    const laps = (x: FullResult): number[] => x.lap.lapTimesS.map((_, i) => i + 1);
    lineChart(
      'chart-sustain',
      [
        { label: 'Stok', x: laps(s), y: s.lap.lapTimesS, color: COLORS.stock, dashed: true, points: true },
        { label: pkgLabel, x: laps(r), y: r.lap.lapTimesS, color: COLORS.pkg, points: true },
      ],
      { xLabel: 'Tur no', yLabel: 'Tur zamanı (s)', xMin: 1 },
    );
    if (title) title.textContent = `Kalıcı performans — ${r.lap.trackName}, ${r.lap.lapTimesS.length} tur`;
    if (note) {
      const d = r.lap.firstDerateLap;
      note.textContent =
        (d
          ? `${d}. turda "${LIMITER_LABELS[r.lap.derateLimiter ?? 'none']}" devreye giriyor; tur zamanı ${fmt(r.lap.lapTimesS[0], 2)} → ${fmt(r.lap.lapTimesS[r.lap.lapTimesS.length - 1], 2)} s.`
          : `${r.lap.lapTimesS.length} turda ısıl güç düşürme yok.`) +
        ` Tepe: sargı ${fmt(r.lap.peakWindingC)} °C, batarya ${fmt(r.lap.peakBatteryC, 1)} °C, fren diski ${fmt(r.lap.peakBrakeC)} °C${r.lap.firstFadeLap ? ` (fren fade ${r.lap.firstFadeLap}. turdan itibaren)` : ''}. Sürücü modeli idealdir; mutlak tur zamanı değil, fark anlamlıdır.`;
    }
  }
}
