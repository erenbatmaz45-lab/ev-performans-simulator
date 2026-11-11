/**
 * Tam gaz hızlanma, maksimum hız ve güç/tork eğrisi.
 *
 *   m_etkin·dv/dt = F_tahrik(v, durum) − F_yol(v)
 *
 * Sabit adımlı (dt = 10 ms) yarı-örtük Euler; rastgelelik yok → her çalıştırmada aynı sonuç.
 */
import { cRate } from './battery';
import { KMH } from './constants';
import { motorRadS, wheelForceFromTorque } from './drivetrain';
import { RAD_PER_RPM } from './motor';
import { advanceState, driveLimits, initialState } from './powertrain';
import { effectiveMassKg, roadLoadN } from './roadload';
import type { Conditions, LimitBreakdown, Limiter, SimState, VehicleConfig } from './types';
import { firstCrossing } from './util';

export interface AccelTrace {
  t: number[];
  speedKph: number[];
  distanceM: number[];
  accelMps2: number[];
  wheelPowerKw: number[];
  wheelTorqueNm: number[];
  motorTorqueNm: number[];
  motorRpm: number[];
  battCurrentA: number[];
  battVoltageV: number[];
  battPowerKw: number[];
  windingC: number[];
  junctionC: number[];
  batteryC: number[];
  coolantC: number[];
  limiter: Limiter[];
}

export interface LimiterBand {
  fromKph: number;
  toKph: number;
  limiter: Limiter;
}

export interface AccelResult {
  trace: AccelTrace;
  t0to100: number | null;
  t80to120: number | null;
  quarterMileS: number | null;
  quarterMileKph: number | null;
  peakWheelPowerKw: number;
  peakWheelTorqueNm: number;
  peakMotorPowerKw: number;
  peakBattCurrentA: number;
  peakBattPowerKw: number;
  minBattVoltageV: number;
  peakCRate: number;
  peakPhaseCurrentA: number;
  peakJunctionC: number;
  endWindingC: number;
  endBatteryC: number;
  bands: LimiterBand[];
  endState: SimState;
}

function emptyTrace(): AccelTrace {
  return {
    t: [],
    speedKph: [],
    distanceM: [],
    accelMps2: [],
    wheelPowerKw: [],
    wheelTorqueNm: [],
    motorTorqueNm: [],
    motorRpm: [],
    battCurrentA: [],
    battVoltageV: [],
    battPowerKw: [],
    windingC: [],
    junctionC: [],
    batteryC: [],
    coolantC: [],
    limiter: [],
  };
}

/** Art arda aynı sınırlayıcıya sahip hız aralıklarını birleştirir. */
export function limiterBands(speedKph: ArrayLike<number>, limiter: ArrayLike<Limiter>): LimiterBand[] {
  const bands: LimiterBand[] = [];
  for (let i = 0; i < speedKph.length; i++) {
    const last = bands[bands.length - 1];
    if (last && last.limiter === limiter[i]) last.toKph = speedKph[i];
    else bands.push({ fromKph: last ? last.toKph : speedKph[i], toKph: speedKph[i], limiter: limiter[i] });
  }
  // Gürültü niteliğindeki çok dar bantları (≤ 0,5 km/h) at.
  return bands.filter((b, i) => b.toKph - b.fromKph > 0.5 || i === bands.length - 1);
}

export const ACCEL_DT = 0.01;
const SAMPLE_EVERY = 5;

export function simulateAcceleration(
  veh: VehicleConfig,
  cond: Conditions,
  opts: { maxTimeS?: number; startState?: SimState } = {},
): AccelResult {
  const maxTime = opts.maxTimeS ?? 20;
  const state: SimState = opts.startState ? { ...opts.startState } : initialState(veh, cond);
  const mEff = effectiveMassKg(veh);
  const tr = emptyTrace();
  let v = 0;
  let x = 0;
  let peakWheelPowerKw = 0;
  let peakWheelTorqueNm = 0;
  let peakMotorPowerKw = 0;
  let peakBattCurrentA = 0;
  let peakBattPowerKw = 0;
  let minBattVoltageV = Infinity;
  let peakPhaseCurrentA = 0;
  let peakJunctionC = -Infinity;
  const steps = Math.round(maxTime / ACCEL_DT);
  for (let i = 0; i <= steps; i++) {
    const lim = driveLimits(veh, state, v);
    const p = lim.point;
    const a = (p.wheelForceN - roadLoadN(veh, v)) / mEff;
    const wheelTorque = p.wheelForceN * veh.tires.radiusM;
    peakWheelPowerKw = Math.max(peakWheelPowerKw, p.wheelPowerW / 1000);
    peakWheelTorqueNm = Math.max(peakWheelTorqueNm, wheelTorque);
    peakMotorPowerKw = Math.max(peakMotorPowerKw, p.mechPowerW / 1000);
    peakBattCurrentA = Math.max(peakBattCurrentA, p.battCurrentA);
    peakBattPowerKw = Math.max(peakBattPowerKw, p.battPowerW / 1000);
    minBattVoltageV = Math.min(minBattVoltageV, p.battVoltageV);
    peakPhaseCurrentA = Math.max(peakPhaseCurrentA, p.phaseCurrentA);
    peakJunctionC = Math.max(peakJunctionC, p.junctionTempC);
    if (i % SAMPLE_EVERY === 0) {
      tr.t.push(i * ACCEL_DT);
      tr.speedKph.push(v / KMH);
      tr.distanceM.push(x);
      tr.accelMps2.push(a);
      tr.wheelPowerKw.push(p.wheelPowerW / 1000);
      tr.wheelTorqueNm.push(wheelTorque);
      tr.motorTorqueNm.push(p.motorTorqueNm);
      tr.motorRpm.push(p.motorRadS / RAD_PER_RPM);
      tr.battCurrentA.push(p.battCurrentA);
      tr.battVoltageV.push(p.battVoltageV);
      tr.battPowerKw.push(p.battPowerW / 1000);
      tr.windingC.push(state.tWindingC);
      tr.junctionC.push(p.junctionTempC);
      tr.batteryC.push(state.tBatteryC);
      tr.coolantC.push(state.tCoolantC);
      tr.limiter.push(lim.limiter);
    }
    advanceState(veh, state, p, v, cond.ambientC, ACCEL_DT);
    const vNew = Math.max(0, v + a * ACCEL_DT);
    x += 0.5 * (v + vNew) * ACCEL_DT;
    v = vNew;
  }
  const t100 = firstCrossing(tr.t, tr.speedKph, 100);
  const t80 = firstCrossing(tr.t, tr.speedKph, 80);
  const t120 = firstCrossing(tr.t, tr.speedKph, 120);
  const qm = firstCrossing(tr.t, tr.distanceM, 402.336);
  let qmKph: number | null = null;
  if (qm != null) {
    const idx = tr.t.findIndex((tt) => tt >= qm);
    qmKph = idx >= 0 ? tr.speedKph[idx] : null;
  }
  return {
    trace: tr,
    t0to100: t100,
    t80to120: t80 != null && t120 != null ? t120 - t80 : null,
    quarterMileS: qm,
    quarterMileKph: qmKph,
    peakWheelPowerKw,
    peakWheelTorqueNm,
    peakMotorPowerKw,
    peakBattCurrentA,
    peakBattPowerKw,
    minBattVoltageV,
    peakCRate: cRate(veh.battery, peakBattCurrentA),
    peakPhaseCurrentA,
    peakJunctionC,
    endWindingC: state.tWindingC,
    endBatteryC: state.tBatteryC,
    bands: limiterBands(tr.speedKph, tr.limiter),
    endState: state,
  };
}

export interface TopSpeedResult {
  kph: number;
  /** Maksimum hızı ne belirliyor. */
  limiter: Limiter | 'drag';
}

/** Tahrik kuvvetinin yol yüküne eşitlendiği hız (çekiş sınırı uygulanmaz). */
export function topSpeed(veh: VehicleConfig, cond: Conditions): TopSpeedResult {
  const state = initialState(veh, cond);
  const net = (kph: number) => {
    const lim = driveLimits(veh, state, kph * KMH, Infinity);
    return { net: lim.point.wheelForceN - roadLoadN(veh, kph * KMH), limiter: lim.limiter };
  };
  let lo = 10;
  for (let kph = 11; kph <= 450; kph += 1) {
    const r = net(kph);
    if (r.net <= 0) {
      let hi = kph;
      for (let k = 0; k < 30; k++) {
        const mid = 0.5 * (lo + hi);
        if (net(mid).net > 0) lo = mid;
        else hi = mid;
      }
      const lim = r.limiter;
      const hard = lim === 'speed_limiter' || lim === 'motor_rpm';
      return { kph: 0.5 * (lo + hi), limiter: hard ? lim : 'drag' };
    }
    lo = kph;
  }
  return { kph: 450, limiter: 'drag' };
}

export interface PowerCurve {
  speedKph: number[];
  motorRpm: number[];
  wheelPowerKw: number[];
  wheelTorqueNm: number[];
  motorTorqueNm: number[];
  motorPowerKw: number[];
  battCurrentA: number[];
  limiter: Limiter[];
  /** Tepe tekerlek gücünün olduğu örneğin indisi. */
  peakIndex: number;
  /** Tepe güç noktasında her sınırın izin verdiği tekerlek gücü (kW). */
  capsAtPeakKw: Record<keyof LimitBreakdown, number>;
  bands: LimiterBand[];
}

/** Güç aktarmanın hıza göre tam gaz kapasitesi (çekiş sınırı hariç), başlangıç durumunda. */
export function powerCurve(veh: VehicleConfig, cond: Conditions, maxKph: number, stepKph = 2): PowerCurve {
  const state = initialState(veh, cond);
  const out: PowerCurve = {
    speedKph: [],
    motorRpm: [],
    wheelPowerKw: [],
    wheelTorqueNm: [],
    motorTorqueNm: [],
    motorPowerKw: [],
    battCurrentA: [],
    limiter: [],
    peakIndex: 0,
    capsAtPeakKw: {
      motorTorque: 0,
      motorPower: 0,
      inverterCurrent: 0,
      batteryCurrent: 0,
      softwareTorque: 0,
      softwarePower: 0,
      thermalMotor: 0,
      thermalInverter: 0,
      thermalBattery: 0,
    },
    bands: [],
  };
  let peak = -1;
  let peakCaps: LimitBreakdown | null = null;
  for (let kph = 0; kph <= maxKph + 1e-9; kph += stepKph) {
    const v = kph * KMH;
    const lim = driveLimits(veh, state, v, Infinity);
    const p = lim.point;
    out.speedKph.push(kph);
    out.motorRpm.push(motorRadS(veh, v) / RAD_PER_RPM);
    out.wheelPowerKw.push(p.wheelPowerW / 1000);
    out.wheelTorqueNm.push(p.wheelForceN * veh.tires.radiusM);
    out.motorTorqueNm.push(p.motorTorqueNm);
    out.motorPowerKw.push(p.mechPowerW / 1000);
    out.battCurrentA.push(p.battCurrentA);
    out.limiter.push(lim.limiter);
    if (p.wheelPowerW > peak) {
      peak = p.wheelPowerW;
      out.peakIndex = out.speedKph.length - 1;
      peakCaps = lim.caps;
    }
  }
  if (peakCaps) {
    const v = out.speedKph[out.peakIndex] * KMH;
    for (const key of Object.keys(peakCaps) as Array<keyof LimitBreakdown>) {
      const t = peakCaps[key];
      out.capsAtPeakKw[key] = Number.isFinite(t) ? (wheelForceFromTorque(veh, t) * v) / 1000 : Infinity;
    }
  }
  out.bands = limiterBands(out.speedKph, out.limiter);
  return out;
}
