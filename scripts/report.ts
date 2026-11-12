/**
 * `npm run report` — README ve son rapordaki tabloları üretir.
 * Buradaki her sayı uygulamanın kullandığı kodun (physics/*, vehicle/*, validation/*) çıktısıdır.
 */
import { computeEffects } from '../src/analysis/effects';
import { buildWarnings } from '../src/analysis/warnings';
import type { ErrorMetrics } from '../src/physics/metrics';
import { keyMetrics, type FullResult } from '../src/physics/simulate';
import { CATALOG, PRESETS, presetSelection } from '../src/vehicle/catalog';
import { DEFAULT_CONDITIONS, LEAF_CALIBRATION, LOCO_ROWS, simulateSelection, simulateStock } from '../src/vehicle/garage';
import { loadLeafCycles } from '../src/validation/data';
import { MODE_LABELS, runLeafValidation } from '../src/validation/leafValidation';
import { leafParameterTable } from '../src/validation/parameters';

const f = (x: number | null | undefined, d = 2): string => (x == null || !Number.isFinite(x) ? '—' : x.toFixed(d));

function metricCells(m: ErrorMetrics): string {
  return `${f(m.mae)} | ${f(m.rmse)} | ${f(m.mapePct, 1)} | ${f(m.wmapePct, 1)} | ${f(m.nrmsePct, 1)}`;
}

console.log('## Leaf karşılaştırması (3 döngü × 2 mod)\n');
console.log('| Döngü | Mod | Sinyal | MAE | RMSE | MAPE % (klasik) | wMAPE % | nRMSE % (aralık) |');
console.log('|---|---|---|---|---|---|---|---|');
const validations = runLeafValidation(LEAF_CALIBRATION, loadLeafCycles());
for (const v of validations) {
  for (const e of v.errors) {
    console.log(`| ${v.cycleType} | ${MODE_LABELS[v.mode]} | ${e.label} (${e.unit}) | ${metricCells(e.metrics)} |`);
  }
}
console.log('\n| Döngü | Mod | Ölçülen enerji (Wh) | Simülasyon (Wh) | Fark % | Ölçülen Wh/km | Sim Wh/km | Son SOC ölçüm / sim (%) |');
console.log('|---|---|---|---|---|---|---|---|');
for (const v of validations) {
  console.log(
    `| ${v.cycleType} | ${MODE_LABELS[v.mode]} | ${f(v.energy.measuredWh, 0)} | ${f(v.energy.simWh, 0)} | ${f(v.energy.diffPct, 1)} | ${f(v.energy.measuredWhPerKm, 1)} | ${f(v.energy.simWhPerKm, 1)} | ${f(v.socEnd.measuredPct, 1)} / ${f(v.socEnd.simPct, 2)} |`,
  );
}

console.log('\n## Çapraz doğrulama (döngü kalibrasyon dışında bırakıldı)\n');
console.log('| Dışarıda bırakılan | Mod | Sinyal | MAE | nRMSE % | Enerji farkı % |');
console.log('|---|---|---|---|---|---|');
for (const r of LOCO_ROWS) {
  console.log(`| ${r.heldOut} | ${MODE_LABELS[r.mode]} | ${r.label} (${r.unit}) | ${f(r.mae)} | ${f(r.nrmsePct, 1)} | ${f(r.diffPct, 1)} |`);
}

console.log('\n## Senaryolar\n');
const stock = simulateStock();
function row(name: string, r: FullResult): string {
  const k = keyMetrics(r);
  return `| ${name} | ${f(k.t0to100S)} | ${f(k.topSpeedKph, 0)} | ${f(k.peakWheelPowerKw, 0)} | ${f(k.peakWheelTorqueNm, 0)} | ${f(k.epaLikeRangeKm, 0)} | ${f(k.range120Km, 0)} | ${f(k.peakCurrentA, 0)} (${f(k.peakCRate, 1)}C) | ${r.bottleneck.label} | ${f(k.enduranceFirstS)} → ${f(k.enduranceLastS)} | ${f(k.endurancePeakWindingC, 0)} / ${f(k.endurancePeakJunctionC, 0)} / ${f(k.endurancePeakBatteryC, 1)} | ${f(k.lapFirstS)} → ${f(k.lapLastS)} | ${f(k.massKg, 0)} |`;
}
console.log('| Paket | 0-100 (s) | Maks. hız (km/h) | Tekerlek gücü (kW) | Tekerlek torku (Nm) | Menzil EPA-benzeri (km) | 120 km/h menzil (km) | Tepe akım | Darboğaz | 0-100: 1. → 20. tekrar (s) | Tekrarlı test tepe sargı / inverter T_j / batarya (°C) | Tur: 1. → 12. (s) | Kütle (kg) |');
console.log('|---|---|---|---|---|---|---|---|---|---|---|---|---|');
for (const p of PRESETS) {
  const r = simulateSelection(presetSelection(p.id), DEFAULT_CONDITIONS);
  console.log(row(p.name, r));
}
for (const p of PRESETS) {
  const sel = presetSelection(p.id);
  const r = simulateSelection(sel, DEFAULT_CONDITIONS);
  console.log(`\n### ${p.name}`);
  console.log(`Darboğaz zinciri @ ${r.bottleneck.speedKph} km/h: ${r.bottleneck.entries.map((e) => `${e.label} ${f(e.wheelPowerKw, 0)} kW${e.active ? ' ◀' : ''}`).join(' · ')}`);
  console.log(`Hıza göre sınırlayıcı: ${r.accel.bands.map((b) => `${f(b.fromKph, 0)}–${f(b.toKph, 0)} ${b.limiter}`).join(' | ')}`);
  console.log(`Maks. hızı belirleyen: ${r.top.limiter}; 100-0: ${f(r.stop.distanceM, 1)} m (${r.stop.limitedBy}); batarya zorlanması: ${r.batteryStress.level} (tepe %${f(r.batteryStress.peakFraction * 100, 0)}, pist RMS %${f(r.batteryStress.trackRmsFraction * 100, 0)}), çöküş %${f(r.batteryStress.sagPct, 1)}`);
  console.log(`Tekrarlı: ${r.endurance.reps.map((x) => f(x.time0to100S)).join(' ')} | ilk düşürme: ${r.endurance.firstDerateRep ?? 'yok'}`);
  console.log(`Pist: ${r.lap.lapTimesS.map((x) => f(x)).join(' ')} | ilk düşürme: ${r.lap.firstDerateLap ?? 'yok'} ${r.lap.derateLimiter ?? ''} | fade: ${r.lap.firstFadeLap ?? 'yok'} | tepe sargı ${f(r.lap.peakWindingC, 0)} su ${f(r.lap.peakCoolantC, 0)} batarya ${f(r.lap.peakBatteryC, 1)} fren ${f(r.lap.peakBrakeC, 0)} °C`);
  for (const w of buildWarnings(r, stock)) console.log(`  [${w.severity}] ${w.title} — ${w.detail}`);
  for (const e of computeEffects(sel, (s) => simulateSelection(s, DEFAULT_CONDITIONS))) {
    console.log(`  ⟶ ${e.categoryName}: ${e.noEffect ? 'ETKİSİZ' : e.lines.map((l) => `${l.label} ${l.text}`).join(', ')}${e.note ? ` — ${e.note}` : ''}`);
  }
}

console.log('');
console.log('## Modifiye kademeleri ve kaynakları');
console.log('');
console.log('| Kategori | Kademe | Ne değişiyor | Değerlerin kaynağı |');
console.log('|---|---|---|---|');
for (const c of CATALOG) {
  for (const t of c.tiers) console.log(`| ${c.name} | ${t.name} | ${t.description} | ${t.source} |`);
}

console.log('');
console.log('## Model değerlerinin kaynağı');
console.log('');
console.log('| Değer | Sayı | Sınıf | Nasıl elde edildi |');
console.log('|---|---|---|---|');
for (const p of leafParameterTable(LEAF_CALIBRATION)) console.log(`| ${p.name} | ${p.value} | ${p.kind} | ${p.note} |`);
