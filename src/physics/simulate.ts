/**
 * Tek giriş noktası: bir `VehicleConfig` için BÜTÜN sonuçları üretir.
 *
 * Arayüzdeki her sayı (kartlar, grafikler, 3D panelleri, uyarılar, karşılaştırma tablosu)
 * buradan dönen tek `FullResult` nesnesinden okunur. Böylece bir modifiye bir yerde etkili
 * olup başka yerde unutulamaz.
 */
import { simulateAcceleration, powerCurve, topSpeed, type AccelResult, type PowerCurve, type TopSpeedResult } from './acceleration';
import { simulateStop, type StopResult } from './brakes';
import { rpmLimitedSpeed } from './drivetrain';
import { simulateRepeatedAccel, type EnduranceResult } from './endurance';
import { simulateLaps, type LapResult } from './lap';
import { KMH } from './constants';
import { LIMITER_LABELS } from './powertrain';
import { computeRange, type RangeResult, type SpeedTrace } from './range';
import { effectiveMassKg, vehicleMassKg } from './roadload';
import type { Conditions, LimitBreakdown, Limiter, VehicleConfig } from './types';

/** EPA etiketinin 2 döngülü sonuca uyguladığı varsayılan düzeltme çarpanı. */
export const EPA_ADJUSTMENT = 0.7;

export interface BottleneckEntry {
  limiter: Limiter;
  label: string;
  /** Bu sınırın tek başına izin verdiği tekerlek gücü (kW), tepe güç hızında. */
  wheelPowerKw: number;
  active: boolean;
}

export interface Bottleneck {
  /** Tepe tekerlek gücünün görüldüğü hız. */
  speedKph: number;
  limiter: Limiter;
  label: string;
  /** Sınırlar, izin verdikleri güce göre küçükten büyüğe (ilk eleman = darboğaz). */
  entries: BottleneckEntry[];
  /** Darboğaz kalksa sıradaki sınır ve aradaki güç payı (kW). */
  next: BottleneckEntry | null;
  headroomKw: number | null;
}

export type StressLevel = 'düşük' | 'orta' | 'yüksek' | 'sınır dışı';

export interface BatteryStress {
  peakCurrentA: number;
  peakCRate: number;
  /** Hücre tepe akım sınırı ve BMS'in izin verdiği akım (A). */
  cellPeakA: number;
  bmsLimitA: number;
  /** Tepe akım / hücre tepe sınırı. */
  peakFraction: number;
  /** Pist turunda RMS akım / sürekli akım sınırı. */
  trackRmsFraction: number;
  /** Tam gazda gerilim çöküşü (OCV'ye göre %). */
  sagPct: number;
  /** Tepe akımda batarya içinde açığa çıkan ısı (kW). */
  peakHeatKw: number;
  level: StressLevel;
}

export interface FullResult {
  vehicle: VehicleConfig;
  conditions: Conditions;
  massKg: number;
  effectiveMassKg: number;
  accel: AccelResult;
  top: TopSpeedResult;
  curve: PowerCurve;
  range: RangeResult;
  /** EPA etiketi benzeri menzil = 0,7 × karma döngü menzili (km). */
  epaLikeRangeKm: number;
  stop: StopResult;
  endurance: EnduranceResult;
  lap: LapResult;
  bottleneck: Bottleneck;
  batteryStress: BatteryStress;
}

const CAP_LIMITER: Record<keyof LimitBreakdown, Limiter> = {
  motorTorque: 'motor_torque',
  motorPower: 'motor_power',
  inverterCurrent: 'inverter_current',
  batteryCurrent: 'battery_current',
  softwareTorque: 'software_torque',
  softwarePower: 'software_power',
  thermalMotor: 'thermal_motor',
  thermalInverter: 'thermal_inverter',
  thermalBattery: 'thermal_battery',
};

export function buildBottleneck(curve: PowerCurve): Bottleneck {
  const active = curve.limiter[curve.peakIndex];
  const entries: BottleneckEntry[] = [];
  for (const key of Object.keys(curve.capsAtPeakKw) as Array<keyof LimitBreakdown>) {
    const kw = curve.capsAtPeakKw[key];
    if (!Number.isFinite(kw)) continue;
    let limiter = CAP_LIMITER[key];
    if (limiter === 'battery_current' && active === 'battery_voltage') limiter = 'battery_voltage';
    entries.push({ limiter, label: LIMITER_LABELS[limiter], wheelPowerKw: kw, active: limiter === active });
  }
  entries.sort((a, b) => a.wheelPowerKw - b.wheelPowerKw);
  if (!entries.some((e) => e.active) && entries.length > 0) entries[0].active = true;
  const idx = entries.findIndex((e) => e.active);
  const next = idx >= 0 && idx + 1 < entries.length ? entries[idx + 1] : null;
  return {
    speedKph: curve.speedKph[curve.peakIndex],
    limiter: active,
    label: LIMITER_LABELS[active],
    entries,
    next,
    headroomKw: next && idx >= 0 ? next.wheelPowerKw - entries[idx].wheelPowerKw : null,
  };
}

export function buildBatteryStress(veh: VehicleConfig, accel: AccelResult, lap: LapResult): BatteryStress {
  const b = veh.battery;
  const peakFraction = accel.peakBattCurrentA / b.peakDischargeA;
  const trackRmsFraction = lap.rmsCurrentA / b.contDischargeA;
  const ocv0 = accel.trace.battVoltageV[0];
  const level: StressLevel =
    peakFraction > 1.001 ? 'sınır dışı' : peakFraction > 0.9 ? 'yüksek' : peakFraction > 0.6 ? 'orta' : 'düşük';
  return {
    peakCurrentA: accel.peakBattCurrentA,
    peakCRate: accel.peakCRate,
    cellPeakA: b.peakDischargeA,
    bmsLimitA: b.peakDischargeA * veh.software.battCurrentFraction,
    peakFraction,
    trackRmsFraction,
    sagPct: ((ocv0 - accel.minBattVoltageV) / ocv0) * 100,
    peakHeatKw: (accel.peakBattCurrentA * accel.peakBattCurrentA * b.r0Ohm) / 1000,
    level,
  };
}

export function simulateVehicle(
  veh: VehicleConfig,
  cond: Conditions,
  cycles: { city: SpeedTrace; highway: SpeedTrace },
): FullResult {
  const accel = simulateAcceleration(veh, cond);
  const top = topSpeed(veh, cond);
  const curveMax = Math.min(Math.ceil((rpmLimitedSpeed(veh) / KMH) * 1.02), 340);
  const curve = powerCurve(veh, cond, curveMax);
  const range = computeRange(veh, cond, cycles);
  const stop = simulateStop(veh, cond, 100);
  const endurance = simulateRepeatedAccel(veh, cond);
  const lap = simulateLaps(veh, cond);
  return {
    vehicle: veh,
    conditions: cond,
    massKg: vehicleMassKg(veh),
    effectiveMassKg: effectiveMassKg(veh),
    accel,
    top,
    curve,
    range,
    epaLikeRangeKm: range.combinedRangeKm * EPA_ADJUSTMENT,
    stop,
    endurance,
    lap,
    bottleneck: buildBottleneck(curve),
    batteryStress: buildBatteryStress(veh, accel, lap),
  };
}

/** Karşılaştırma tabloları ve etki analizi için başlıca ölçüler. */
export interface KeyMetrics {
  t0to100S: number | null;
  t80to120S: number | null;
  topSpeedKph: number;
  /** Güç aktarmanın tekere verebildiği tepe güç ve tork (çekiş sınırı hariç). */
  peakWheelPowerKw: number;
  peakWheelTorqueNm: number;
  /** Kalkışta lastiğin gerçekten yere aktardığı tepe tork (çekiş sınırı dahil). */
  launchWheelTorqueNm: number;
  epaLikeRangeKm: number;
  range120Km: number | null;
  combinedWhPerKm: number;
  peakCurrentA: number;
  peakCRate: number;
  stopDistanceM: number;
  enduranceFirstS: number | null;
  enduranceLastS: number | null;
  endurancePeakWindingC: number;
  endurancePeakJunctionC: number;
  endurancePeakBatteryC: number;
  lapFirstS: number;
  lapLastS: number;
  lapPeakWindingC: number;
  lapPeakJunctionC: number;
  lapPeakBatteryC: number;
  lapPeakCoolantC: number;
  lapPeakBrakeC: number;
  massKg: number;
}

export function keyMetrics(r: FullResult): KeyMetrics {
  const reps = r.endurance.reps;
  return {
    t0to100S: r.accel.t0to100,
    t80to120S: r.accel.t80to120,
    topSpeedKph: r.top.kph,
    peakWheelPowerKw: r.curve.wheelPowerKw[r.curve.peakIndex],
    peakWheelTorqueNm: Math.max(...r.curve.wheelTorqueNm),
    launchWheelTorqueNm: r.accel.peakWheelTorqueNm,
    epaLikeRangeKm: r.epaLikeRangeKm,
    range120Km: r.range.steady120RangeKm,
    combinedWhPerKm: r.range.combinedWhPerKm,
    peakCurrentA: r.accel.peakBattCurrentA,
    peakCRate: r.accel.peakCRate,
    stopDistanceM: r.stop.distanceM,
    enduranceFirstS: reps[0]?.time0to100S ?? null,
    enduranceLastS: reps[reps.length - 1]?.time0to100S ?? null,
    endurancePeakWindingC: r.endurance.peakWindingC,
    endurancePeakJunctionC: r.endurance.peakJunctionC,
    endurancePeakBatteryC: r.endurance.peakBatteryC,
    lapFirstS: r.lap.lapTimesS[0],
    lapLastS: r.lap.lapTimesS[r.lap.lapTimesS.length - 1],
    lapPeakWindingC: r.lap.peakWindingC,
    lapPeakJunctionC: r.lap.peakJunctionC,
    lapPeakBatteryC: r.lap.peakBatteryC,
    lapPeakCoolantC: r.lap.peakCoolantC,
    lapPeakBrakeC: r.lap.peakBrakeC,
    massKg: r.massKg,
  };
}
