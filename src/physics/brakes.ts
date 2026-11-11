/**
 * Frenler.
 *
 *   Yavaşlama = min(lastik tutuşu, fren sistemi kuvveti × fade çarpanı)/m + yol yükü/m
 *   Lastik tutuşu: a = μ·(g + F_bastırma/m), virajda sürtünme çemberiyle azalır.
 *   Disk ısısı: sürtünme gücünün FRONT_BRAKE_SHARE kadarı ön disk çiftine gider.
 *   Fade: disk sıcaklığı eşiği geçince fren kuvveti doğrusal olarak düşer.
 */
import { G_ACCEL, KMH } from './constants';
import { downforceN, roadLoadN, vehicleMassKg } from './roadload';
import type { BrakeParams, Conditions, VehicleConfig } from './types';

/** Sürtünme fren enerjisinin ön disklere giden payı (önden ağır binek araç için tipik ~%70). */
export const FRONT_BRAKE_SHARE = 0.7;

export function brakeFadeFactor(b: BrakeParams, discC: number): number {
  if (discC <= b.fadeStartC) return 1;
  if (discC >= b.fadeEndC) return b.fadeMinFactor;
  return 1 - ((1 - b.fadeMinFactor) * (discC - b.fadeStartC)) / (b.fadeEndC - b.fadeStartC);
}

export interface BrakeLimit {
  /** Toplam yavaşlama (m/s², pozitif). */
  decel: number;
  /** Fren (lastik + sistem) kuvveti (N), yol yükü hariç. */
  brakeForceN: number;
  limitedBy: 'tire' | 'brake';
}

export function brakeLimit(veh: VehicleConfig, speedMps: number, discC: number, latAccel = 0): BrakeLimit {
  const m = vehicleMassKg(veh);
  const df = downforceN(veh, speedMps);
  const aGrip = veh.tires.muPeak * (G_ACCEL + (df.front + df.rear) / m);
  const aLatMax = veh.tires.muLateral * (G_ACCEL + (df.front + df.rear) / m);
  const usage = Math.min(1, Math.abs(latAccel) / aLatMax);
  const fTire = m * aGrip * Math.sqrt(Math.max(0, 1 - usage * usage));
  const fSys = veh.brakes.maxForceN * brakeFadeFactor(veh.brakes, discC);
  const f = Math.min(fTire, fSys);
  return { decel: (f + roadLoadN(veh, speedMps)) / m, brakeForceN: f, limitedBy: fSys < fTire ? 'brake' : 'tire' };
}

export interface StopResult {
  distanceM: number;
  timeS: number;
  peakDiscC: number;
  limitedBy: 'tire' | 'brake';
  avgDecelG: number;
}

/** Tam frenleme (ör. 100→0 km/h): mesafe ve disk sıcaklığı. Deterministik, sabit adımlı. */
export function simulateStop(veh: VehicleConfig, cond: Conditions, fromKph = 100): StopResult {
  const dt = 0.005;
  let v = fromKph * KMH;
  const v0 = v;
  let x = 0;
  let t = 0;
  let disc = cond.ambientC + 25;
  let peak = disc;
  let brakeLimitedTime = 0;
  const b = veh.brakes;
  while (v > 0.05 && t < 30) {
    const lim = brakeLimit(veh, v, disc);
    if (lim.limitedBy === 'brake') brakeLimitedTime += dt;
    const heat = lim.brakeForceN * v * FRONT_BRAKE_SHARE;
    const cool = (disc - cond.ambientC) * (b.coolingH0WPerK + b.coolingH1WPerKPerMps * v);
    disc += ((heat - cool) / b.discHeatCapJPerK) * dt;
    if (disc > peak) peak = disc;
    const vNew = Math.max(0, v - lim.decel * dt);
    x += 0.5 * (v + vNew) * dt;
    v = vNew;
    t += dt;
  }
  return {
    distanceM: x,
    timeS: t,
    peakDiscC: peak,
    limitedBy: brakeLimitedTime > t / 2 ? 'brake' : 'tire',
    avgDecelG: (v0 * v0) / (2 * x) / G_ACCEL,
  };
}
