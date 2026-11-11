/**
 * Lastik tutuşu, aks yükleri ve diferansiyelin çekişe etkisi.
 *
 * Düz hat (boyuna yük transferi dahil, önden çekiş için):
 *   N_ön = W_ön − m·a·h/L,   a = (F − F_yol)/m_etkin,   F ≤ μ·u·N_ön
 *   ⇒ F_maks = μu·[W_ön + (m·h/L)·F_yol/m_etkin] / [1 + μu·m·h/(L·m_etkin)]
 *   (arkadan itişte işaretler tersine döner; u = diferansiyelin düz hat kullanım oranı)
 *
 * Viraj (basitleştirilmiş nokta-kütle + yanal yük transferi):
 *   a_y,maks = μ_y·(g + F_bastırma/m);  v_viraj = √(a_y,maks·R)·k_dif
 *   Sürtünme çemberi: boyuna pay = √(1 − (a_y/a_y,maks)²)
 *   İç teker yükü N_iç = N_aks/2 − m·a_y·h/t·k_ön;  açık dif: F ≤ 2·μ·N_iç
 *   LSD (TBR): F ≤ min(μ·N_iç·(1+TBR), μ·(N_iç+N_dış))
 */
import { G_ACCEL } from './constants';
import { downforceN, effectiveMassKg, roadLoadN, vehicleMassKg } from './roadload';
import type { VehicleConfig } from './types';

/** Yanal yük transferinin tahrik aksına düşen payı (ön süspansiyon yalpa sertliği oranı, tipik). */
const DRIVEN_AXLE_ROLL_SHARE = 0.55;

/** Statik + aerodinamik aks yükleri (N), boyuna ivme transferi hariç. */
export function staticAxleLoadsN(veh: VehicleConfig, speedMps: number): { front: number; rear: number } {
  const w = vehicleMassKg(veh) * G_ACCEL;
  const df = downforceN(veh, speedMps);
  return {
    front: Math.max(0, w * veh.chassis.frontWeightFraction + df.front),
    rear: Math.max(0, w * (1 - veh.chassis.frontWeightFraction) + df.rear),
  };
}

/** Düz hatta lastiğin yere aktarabildiği en büyük tahrik kuvveti (N). */
export function tractionLimitN(veh: VehicleConfig, speedMps: number): number {
  const m = vehicleMassKg(veh);
  const mEff = effectiveMassKg(veh);
  const loads = staticAxleLoadsN(veh, speedMps);
  const mu = veh.tires.muPeak * veh.diff.straightUtilization;
  const k = (m * veh.chassis.cgHeightM) / (veh.chassis.wheelbaseM * mEff);
  const fRoad = roadLoadN(veh, speedMps);
  if (veh.chassis.drivenAxle === 'front') {
    return Math.max(0, (mu * (loads.front + k * fRoad)) / (1 + mu * k));
  }
  const denom = 1 - mu * k;
  if (denom <= 0.05) return mu * (loads.front + loads.rear);
  return Math.max(0, (mu * (loads.rear - k * fRoad)) / denom);
}

/** En büyük yanal ivme (m/s²). */
export function maxLateralAccel(veh: VehicleConfig, speedMps: number): number {
  const df = downforceN(veh, speedMps);
  return veh.tires.muLateral * (G_ACCEL + (df.front + df.rear) / vehicleMassKg(veh));
}

/** Verilen yarıçaplı virajda en yüksek hız (m/s). Bastırma kuvveti hıza bağlı olduğundan kapalı çözüm. */
export function cornerSpeedMps(veh: VehicleConfig, radiusM: number): number {
  const m = vehicleMassKg(veh);
  // m·v²/R = μ·(m·g + kdf·v²)  ⇒  v² = μ·m·g / (m/R − μ·kdf)
  const df1 = downforceN(veh, 1);
  const kdf = df1.front + df1.rear;
  const denom = m / radiusM - veh.tires.muLateral * kdf;
  const vMax = 120; // m/s üst sınır
  if (denom <= 0) return vMax;
  const v = Math.sqrt((veh.tires.muLateral * m * G_ACCEL) / denom) * veh.diff.cornerSpeedFactor;
  return Math.min(v, vMax);
}

/** Virajda (yanal ivme altında) tahrik aksının aktarabildiği en büyük boyuna kuvvet (N). */
export function cornerTractionLimitN(veh: VehicleConfig, speedMps: number, latAccel: number): number {
  const straight = tractionLimitN(veh, speedMps);
  const ayMax = maxLateralAccel(veh, speedMps);
  const usage = Math.min(1, Math.abs(latAccel) / ayMax);
  const circle = Math.sqrt(Math.max(0, 1 - usage * usage));
  if (Math.abs(latAccel) < 0.05) return straight;
  const loads = staticAxleLoadsN(veh, speedMps);
  const axle = veh.chassis.drivenAxle === 'front' ? loads.front : loads.rear;
  const transfer =
    ((vehicleMassKg(veh) * Math.abs(latAccel) * veh.chassis.cgHeightM) / veh.chassis.trackWidthM) *
    DRIVEN_AXLE_ROLL_SHARE;
  const nIn = Math.max(0, axle / 2 - transfer);
  const nOut = axle - nIn;
  const mu = veh.tires.muPeak;
  const byDiff = Math.min(mu * nIn * (1 + veh.diff.torqueBiasRatio), mu * (nIn + nOut));
  return Math.min(straight, byDiff) * circle;
}
