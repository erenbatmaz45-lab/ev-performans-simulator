/**
 * Aktarma organları: tek kademeli redüksiyon dişlisi + diferansiyel.
 *
 *   ω_motor = v·G/r
 *   Tahrik:      F_teker = T·G·η/r
 *   Rejenerasyon: F_teker = T·G/(η·r)   (kayıp yön değiştirir: teker motoru çevirir)
 */
import type { VehicleConfig } from './types';

export function motorRadS(veh: VehicleConfig, speedMps: number): number {
  return (speedMps * veh.gear.ratio) / veh.tires.radiusM;
}

export function speedFromMotorRadS(veh: VehicleConfig, radS: number): number {
  return (radS * veh.tires.radiusM) / veh.gear.ratio;
}

export function wheelForceFromTorque(veh: VehicleConfig, torqueNm: number): number {
  const k = veh.gear.ratio / veh.tires.radiusM;
  return torqueNm >= 0 ? torqueNm * k * veh.gear.efficiency : (torqueNm * k) / veh.gear.efficiency;
}

export function torqueFromWheelForce(veh: VehicleConfig, forceN: number): number {
  const k = veh.tires.radiusM / veh.gear.ratio;
  return forceN >= 0 ? (forceN * k) / veh.gear.efficiency : forceN * k * veh.gear.efficiency;
}

/** Motor devir sınırının izin verdiği en yüksek araç hızı (m/s). */
export function rpmLimitedSpeed(veh: VehicleConfig): number {
  return speedFromMotorRadS(veh, (veh.motor.maxRpm * 2 * Math.PI) / 60);
}
