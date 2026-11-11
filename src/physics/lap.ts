/**
 * Kalıcı performans — pist turu (yarı-statik nokta-kütle tur simülasyonu).
 *
 * 1) Her noktada viraj hız sınırı:      v_viraj = √(a_y,maks·R)
 * 2) Geriye doğru geçiş (frenleme):     v_k = min(v_viraj,k, √(v²_{k+1} + 2·a_fren·Δs))
 * 3) İleri doğru geçiş (hızlanma):      v_{k+1} = min(√(v²_k + 2·a_tahrik·Δs), v_fren,k+1)
 *    a_tahrik güç aktarma zincirinden (ısıl düşürmeler ve viraj çekişi dahil) gelir.
 *
 * Isıl durum, SOC ve fren diski sıcaklığı turlar boyunca taşınır. İlk tur (çıkış turu)
 * raporlanmaz. Sürücü modeli idealdir (her zaman sınırda); gerçek tur zamanı değil,
 * paketler arası FARK ve ısınma eğilimi anlamlıdır.
 */
import { brakeLimit, FRONT_BRAKE_SHARE } from './brakes';
import { KMH } from './constants';
import { motorRadS, torqueFromWheelForce } from './drivetrain';
import { advanceState, driveLimits, electricalPoint, initialState, regenPoint } from './powertrain';
import { effectiveMassKg, roadLoadN } from './roadload';
import { cornerSpeedMps, cornerTractionLimitN } from './tires';
import type { Conditions, Limiter, OperatingPoint, SimState, VehicleConfig } from './types';

export interface TrackSegment {
  lengthM: number;
  /** Viraj yarıçapı (m); Infinity = düzlük. */
  radiusM: number;
}

export interface Track {
  name: string;
  segments: TrackSegment[];
}

/** Sentetik örnek pist (~2,26 km): uzun düzlük, firkete, hızlı ve orta hızlı virajlar. */
export const SAMPLE_TRACK: Track = {
  name: 'Örnek Pist (2,26 km, sentetik)',
  segments: [
    { lengthM: 520, radiusM: Infinity },
    { lengthM: 100, radiusM: 55 },
    { lengthM: 160, radiusM: Infinity },
    { lengthM: 60, radiusM: 30 },
    { lengthM: 110, radiusM: Infinity },
    { lengthM: 70, radiusM: 22 },
    { lengthM: 300, radiusM: Infinity },
    { lengthM: 110, radiusM: 90 },
    { lengthM: 140, radiusM: Infinity },
    { lengthM: 75, radiusM: 40 },
    { lengthM: 210, radiusM: Infinity },
    { lengthM: 55, radiusM: 28 },
    { lengthM: 90, radiusM: Infinity },
    { lengthM: 110, radiusM: 65 },
    { lengthM: 150, radiusM: Infinity },
  ],
};

export function trackLengthM(track: Track): number {
  return track.segments.reduce((s, seg) => s + seg.lengthM, 0);
}

export interface LapTrace {
  t: number[];
  speedKph: number[];
  windingC: number[];
  junctionC: number[];
  batteryC: number[];
  coolantC: number[];
  brakeC: number[];
}

export interface LapResult {
  trackName: string;
  lapTimesS: number[];
  trace: LapTrace;
  /** Isıl güç düşürmenin ilk görüldüğü tur (1 tabanlı) ve sınırlayıcı. */
  firstDerateLap: number | null;
  derateLimiter: Limiter | null;
  /** Fren fade'inin ilk görüldüğü tur. */
  firstFadeLap: number | null;
  peakWindingC: number;
  peakJunctionC: number;
  peakBatteryC: number;
  peakCoolantC: number;
  peakBrakeC: number;
  rmsCurrentA: number;
  socUsedPct: number;
  energyPerLapKWh: number;
  topSpeedKph: number;
  /** Son turun ilk tura göre yavaşlaması (s). */
  slowdownS: number;
  /** İlk raporlanan turun konum-hız profili (grafik için). */
  profile: { sM: number[]; speedKph: number[] };
}

const DS = 4;
/** Varsayılan tur sayısı (~15 dakikalık pist seansı). */
export const DEFAULT_LAPS = 12;
const V_CAP = 120; // m/s

export function simulateLaps(
  veh: VehicleConfig,
  cond: Conditions,
  opts: { laps?: number; track?: Track } = {},
): LapResult {
  const laps = opts.laps ?? DEFAULT_LAPS;
  const track = opts.track ?? SAMPLE_TRACK;
  // Pist ayrıklaştırma: her düğümün eğriliği.
  const kappa: number[] = [];
  for (const seg of track.segments) {
    const n = Math.max(1, Math.round(seg.lengthM / DS));
    for (let i = 0; i < n; i++) kappa.push(Number.isFinite(seg.radiusM) ? 1 / seg.radiusM : 0);
  }
  const N = kappa.length;
  const vCorner = kappa.map((k) => (k > 0 ? cornerSpeedMps(veh, 1 / k) : V_CAP));
  const mEff = effectiveMassKg(veh);
  const state: SimState = initialState(veh, cond);
  const soc0 = state.soc;

  const trace: LapTrace = { t: [], speedKph: [], windingC: [], junctionC: [], batteryC: [], coolantC: [], brakeC: [] };
  const lapTimes: number[] = [];
  const profile = { sM: [] as number[], speedKph: [] as number[] };
  let t = 0;
  let nextSample = 0;
  let i2 = 0;
  let firstDerateLap: number | null = null;
  let derateLimiter: Limiter | null = null;
  let firstFadeLap: number | null = null;
  let peakW = -Infinity;
  let peakJ = -Infinity;
  let peakB = -Infinity;
  let peakC = -Infinity;
  let peakBr = -Infinity;
  let topV = 0;
  let energyJ = 0;
  let timedT = 0;

  let v = Math.min(vCorner[0], 20);
  // Her düğümde bir önceki turda görülen fren diski sıcaklığı (frenleme sınırı bununla hesaplanır).
  const discAt = new Array<number>(N).fill(state.tBrakeC);
  for (let lap = 0; lap <= laps; lap++) {
    const vB = vCorner.slice();
    for (let sweep = 0; sweep < 2; sweep++) {
      for (let k = N - 1; k >= 0; k--) {
        const kn = (k + 1) % N;
        const vn = vB[kn];
        const lim = brakeLimit(veh, vn, discAt[kn], vn * vn * kappa[kn]);
        if (lim.limitedBy === 'brake' && lap >= 1 && firstFadeLap == null && discAt[kn] > veh.brakes.fadeStartC) {
          firstFadeLap = lap;
        }
        vB[k] = Math.min(vCorner[k], Math.sqrt(vn * vn + 2 * lim.decel * DS));
      }
    }
    let lapT = 0;
    for (let k = 0; k < N; k++) {
      const latAcc = v * v * kappa[k];
      const trac = cornerTractionLimitN(veh, v, latAcc);
      const lim = driveLimits(veh, state, v, trac);
      const fRoad = roadLoadN(veh, v);
      const aMax = (lim.point.wheelForceN - fRoad) / mEff;
      const vFree = Math.sqrt(Math.max(v * v + 2 * aMax * DS, 0.25));
      const vTarget = vB[(k + 1) % N];
      let point: OperatingPoint;
      let vNext: number;
      let brakeHeat = 0;
      if (vFree <= vTarget) {
        point = lim.point;
        vNext = vFree;
        if (lap >= 1 && firstDerateLap == null && lim.limiter.startsWith('thermal')) {
          firstDerateLap = lap;
          derateLimiter = lim.limiter;
        }
      } else {
        vNext = vTarget;
        const fReq = (mEff * (vNext * vNext - v * v)) / (2 * DS) + fRoad;
        if (fReq >= 0) {
          point = electricalPoint(veh, state, torqueFromWheelForce(veh, fReq), motorRadS(veh, v));
        } else {
          const rg = regenPoint(veh, state, v, -fReq);
          point = rg.point;
          brakeHeat = Math.max(0, -fReq - rg.regenWheelForceN) * v * FRONT_BRAKE_SHARE;
        }
      }
      const dt = DS / Math.max(0.5 * (v + vNext), 0.5);
      advanceState(veh, state, point, v, cond.ambientC, dt, brakeHeat);
      discAt[k] = state.tBrakeC;
      t += dt;
      lapT += dt;
      if (lap >= 1) {
        i2 += point.battCurrentA * point.battCurrentA * dt;
        energyJ += point.battPowerW * dt;
        timedT += dt;
        peakW = Math.max(peakW, state.tWindingC);
        peakJ = Math.max(peakJ, point.junctionTempC);
        peakB = Math.max(peakB, state.tBatteryC);
        peakC = Math.max(peakC, state.tCoolantC);
        peakBr = Math.max(peakBr, state.tBrakeC);
        topV = Math.max(topV, v);
        if (lap === 1) {
          profile.sM.push(k * DS);
          profile.speedKph.push(v / KMH);
        }
      }
      if (t >= nextSample) {
        trace.t.push(t);
        trace.speedKph.push(v / KMH);
        trace.windingC.push(state.tWindingC);
        trace.junctionC.push(point.junctionTempC);
        trace.batteryC.push(state.tBatteryC);
        trace.coolantC.push(state.tCoolantC);
        trace.brakeC.push(state.tBrakeC);
        nextSample += 2;
      }
      v = vNext;
    }
    if (lap >= 1) lapTimes.push(lapT);
  }
  return {
    trackName: track.name,
    lapTimesS: lapTimes,
    trace,
    firstDerateLap,
    derateLimiter,
    firstFadeLap,
    peakWindingC: peakW,
    peakJunctionC: peakJ,
    peakBatteryC: peakB,
    peakCoolantC: peakC,
    peakBrakeC: peakBr,
    rmsCurrentA: Math.sqrt(i2 / Math.max(timedT, 1e-6)),
    socUsedPct: (soc0 - state.soc) * 100,
    energyPerLapKWh: energyJ / 3.6e6 / Math.max(1, lapTimes.length),
    topSpeedKph: topV / KMH,
    slowdownS: lapTimes.length > 1 ? lapTimes[lapTimes.length - 1] - lapTimes[0] : 0,
    profile,
  };
}
