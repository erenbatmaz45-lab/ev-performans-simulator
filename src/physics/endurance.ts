/**
 * Kalıcı performans — tekrarlı hızlanma testi.
 *
 * Her tekrar: tam gaz 0→100 km/h, ardından sabit yavaşlamayla (rejeneratif + sürtünme) 0'a,
 * sonra kısa bekleme. Isıl durum ve SOC tekrarlar arasında taşınır; böylece ısınmanın
 * 0-100 süresini nasıl uzattığı görülür.
 */
import { FRONT_BRAKE_SHARE } from './brakes';
import { KMH } from './constants';
import { RAD_PER_RPM } from './motor';
import { advanceState, driveLimits, electricalPoint, initialState, regenPoint } from './powertrain';
import { effectiveMassKg, roadLoadN } from './roadload';
import type { Conditions, Limiter, OperatingPoint, SimState, VehicleConfig } from './types';

export interface EnduranceRep {
  index: number;
  time0to100S: number | null;
  peakWheelPowerKw: number;
  peakWindingC: number;
  peakJunctionC: number;
  endBatteryC: number;
  endCoolantC: number;
  /** Bu tekrarda devreye giren ilk ısıl sınırlayıcı (yoksa null). */
  thermalLimiter: Limiter | null;
}

export interface EnduranceTrace {
  t: number[];
  speedKph: number[];
  windingC: number[];
  junctionC: number[];
  batteryC: number[];
  coolantC: number[];
  brakeC: number[];
  wheelPowerKw: number[];
  battCurrentA: number[];
  battVoltageV: number[];
  battPowerKw: number[];
  motorTorqueNm: number[];
  motorRpm: number[];
  lossMotorKw: number[];
  lossInverterKw: number[];
  socPct: number[];
  limiter: Limiter[];
}

export interface EnduranceResult {
  reps: EnduranceRep[];
  trace: EnduranceTrace;
  /** Isıl güç düşürmenin ilk görüldüğü tekrar (1 tabanlı); hiç yoksa null. */
  firstDerateRep: number | null;
  /** Son tekrarın ilk tekrara göre yavaşlaması (s). */
  slowdownS: number | null;
  peakWindingC: number;
  peakJunctionC: number;
  peakBatteryC: number;
  peakCoolantC: number;
  peakBrakeC: number;
  socUsedPct: number;
  rmsCurrentA: number;
  durationS: number;
  /** İlk tekrarın (hızlanma + frenleme + bekleme) bittiği an — 3D canlı oynatma bu aralığı kullanır. */
  firstRepEndS: number;
}

export interface EnduranceOptions {
  reps?: number;
  targetKph?: number;
  restS?: number;
  brakeDecelMps2?: number;
}

/** Varsayılan tekrar sayısı: stok araçta ısınmanın güç düşürmeye vardığı noktayı görecek kadar uzun. */
export const DEFAULT_REPS = 20;
const DT = 0.02;
const SAMPLE_EVERY = 5;
const ACCEL_TIMEOUT_S = 40;

function isThermal(l: Limiter): boolean {
  return l === 'thermal_motor' || l === 'thermal_inverter' || l === 'thermal_battery';
}

export function simulateRepeatedAccel(veh: VehicleConfig, cond: Conditions, opts: EnduranceOptions = {}): EnduranceResult {
  const reps = opts.reps ?? DEFAULT_REPS;
  const target = (opts.targetKph ?? 100) * KMH;
  const restS = opts.restS ?? 5;
  const decel = opts.brakeDecelMps2 ?? 5;
  const state: SimState = initialState(veh, cond);
  const soc0 = state.soc;
  const mEff = effectiveMassKg(veh);
  const tr: EnduranceTrace = {
    t: [],
    speedKph: [],
    windingC: [],
    junctionC: [],
    batteryC: [],
    coolantC: [],
    brakeC: [],
    wheelPowerKw: [],
    battCurrentA: [],
    battVoltageV: [],
    battPowerKw: [],
    motorTorqueNm: [],
    motorRpm: [],
    lossMotorKw: [],
    lossInverterKw: [],
    socPct: [],
    limiter: [],
  };
  const out: EnduranceRep[] = [];
  let t = 0;
  let step = 0;
  let i2 = 0;
  let peakW = -Infinity;
  let peakJ = -Infinity;
  let peakB = -Infinity;
  let peakC = -Infinity;
  let peakBr = -Infinity;
  let firstRepEndS = 0;

  const record = (v: number, p: OperatingPoint, lim: Limiter) => {
    i2 += p.battCurrentA * p.battCurrentA * DT;
    peakW = Math.max(peakW, state.tWindingC);
    peakJ = Math.max(peakJ, p.junctionTempC);
    peakB = Math.max(peakB, state.tBatteryC);
    peakC = Math.max(peakC, state.tCoolantC);
    peakBr = Math.max(peakBr, state.tBrakeC);
    if (step % SAMPLE_EVERY === 0) {
      tr.t.push(t);
      tr.speedKph.push(v / KMH);
      tr.windingC.push(state.tWindingC);
      tr.junctionC.push(p.junctionTempC);
      tr.batteryC.push(state.tBatteryC);
      tr.coolantC.push(state.tCoolantC);
      tr.brakeC.push(state.tBrakeC);
      tr.wheelPowerKw.push(p.wheelPowerW / 1000);
      tr.battCurrentA.push(p.battCurrentA);
      tr.battVoltageV.push(p.battVoltageV);
      tr.battPowerKw.push(p.battPowerW / 1000);
      tr.motorTorqueNm.push(p.motorTorqueNm);
      tr.motorRpm.push(p.motorRadS / RAD_PER_RPM);
      tr.lossMotorKw.push((p.lossCopperW + p.lossIronW) / 1000);
      tr.lossInverterKw.push(p.lossInverterW / 1000);
      tr.socPct.push(state.soc * 100);
      tr.limiter.push(lim);
    }
    step++;
    t += DT;
  };

  for (let r = 0; r < reps; r++) {
    let v = 0;
    let tRep = 0;
    let time100: number | null = null;
    let peakP = 0;
    let repPeakW = -Infinity;
    let repPeakJ = -Infinity;
    let thermal: Limiter | null = null;
    // 1) Tam gaz hızlanma
    while (tRep < ACCEL_TIMEOUT_S) {
      const lim = driveLimits(veh, state, v);
      const p = lim.point;
      if (isThermal(lim.limiter) && thermal == null) thermal = lim.limiter;
      peakP = Math.max(peakP, p.wheelPowerW / 1000);
      repPeakJ = Math.max(repPeakJ, p.junctionTempC);
      record(v, p, lim.limiter);
      advanceState(veh, state, p, v, cond.ambientC, DT);
      repPeakW = Math.max(repPeakW, state.tWindingC);
      const a = (p.wheelForceN - roadLoadN(veh, v)) / mEff;
      const vNew = Math.max(0, v + a * DT);
      tRep += DT;
      if (v < target && vNew >= target) {
        time100 = tRep - DT + ((target - v) / (vNew - v)) * DT;
        v = vNew;
        break;
      }
      v = vNew;
    }
    // 2) Frenleme (rejeneratif + sürtünme)
    while (v > 0.05) {
      const demand = Math.max(0, mEff * decel - roadLoadN(veh, v));
      const rg = regenPoint(veh, state, v, demand);
      const friction = Math.max(0, demand - rg.regenWheelForceN);
      record(v, rg.point, 'none');
      advanceState(veh, state, rg.point, v, cond.ambientC, DT, friction * v * FRONT_BRAKE_SHARE);
      v = Math.max(0, v - decel * DT);
    }
    // 3) Bekleme
    const idle = electricalPoint(veh, state, 0, 0);
    for (let k = 0; k < Math.round(restS / DT); k++) {
      record(0, idle, 'none');
      advanceState(veh, state, idle, 0, cond.ambientC, DT);
    }
    if (r === 0) firstRepEndS = t;
    out.push({
      index: r + 1,
      time0to100S: time100,
      peakWheelPowerKw: peakP,
      peakWindingC: repPeakW,
      peakJunctionC: repPeakJ,
      endBatteryC: state.tBatteryC,
      endCoolantC: state.tCoolantC,
      thermalLimiter: thermal,
    });
  }
  const first = out[0]?.time0to100S ?? null;
  const last = out[out.length - 1]?.time0to100S ?? null;
  const derate = out.find((r) => r.thermalLimiter != null);
  return {
    reps: out,
    trace: tr,
    firstDerateRep: derate ? derate.index : null,
    slowdownS: first != null && last != null ? last - first : null,
    peakWindingC: peakW,
    peakJunctionC: peakJ,
    peakBatteryC: peakB,
    peakCoolantC: peakC,
    peakBrakeC: peakBr,
    socUsedPct: (soc0 - state.soc) * 100,
    rmsCurrentA: Math.sqrt(i2 / Math.max(t, DT)),
    durationS: t,
    firstRepEndS,
  };
}
