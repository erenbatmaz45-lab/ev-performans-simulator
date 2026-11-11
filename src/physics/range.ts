/**
 * Menzil.
 *
 *   Karma tüketim  = 0,55·C_şehir(UDDS) + 0,45·C_otoyol(HWY)        [Wh/km]
 *   Karma menzil   = kullanılabilir enerji / karma tüketim
 *   120 km/h menzil = kullanılabilir enerji / sabit 120 km/h tüketimi
 *
 * Döngü tüketimleri `simulateCycle` (tahmin modu) ile hesaplanır — Leaf doğrulamasında
 * kullanılan modelin aynısı. Bu, EPA etiket değeri DEĞİLDİR (etiket ayrıca ~0,7 düzeltme
 * çarpanı ve şarj kayıpları içerir).
 */
import { usableEnergyKWh } from './battery';
import { KMH } from './constants';
import { simulateCycle } from './cycle';
import { driveAtForce, initialState } from './powertrain';
import { roadLoadN } from './roadload';
import type { Conditions, VehicleConfig } from './types';

export interface SpeedTrace {
  name: string;
  timeS: ArrayLike<number>;
  speedKph: ArrayLike<number>;
}

export interface RangeResult {
  usableKWh: number;
  cityWhPerKm: number;
  hwyWhPerKm: number;
  combinedWhPerKm: number;
  combinedRangeKm: number;
  /** Sabit 120 km/h tüketimi; araç 120 km/h'e çıkamıyorsa null. */
  steady120WhPerKm: number | null;
  steady120RangeKm: number | null;
}

/** Menzil hesabında döngülerin başlatıldığı sabit SOC (sonuç başlangıç SOC ayarından etkilenmesin). */
export const RANGE_CYCLE_SOC = 0.8;
export const CITY_WEIGHT = 0.55;

export function steadyConsumptionWhPerKm(veh: VehicleConfig, cond: Conditions, kph: number): number | null {
  const state = initialState(veh, { ambientC: cond.ambientC, startSoc: RANGE_CYCLE_SOC });
  const v = kph * KMH;
  const res = driveAtForce(veh, state, v, roadLoadN(veh, v), Infinity);
  if (res.saturated) return null;
  return res.point.battPowerW / v / 3.6;
}

export function computeRange(
  veh: VehicleConfig,
  cond: Conditions,
  cycles: { city: SpeedTrace; highway: SpeedTrace },
): RangeResult {
  const run = (c: SpeedTrace) =>
    simulateCycle(veh, { timeS: c.timeS, speedKph: c.speedKph, ambientC: cond.ambientC, startSoc: RANGE_CYCLE_SOC }).whPerKm;
  const city = run(cycles.city);
  const hwy = run(cycles.highway);
  const combined = CITY_WEIGHT * city + (1 - CITY_WEIGHT) * hwy;
  const usable = usableEnergyKWh(veh.battery);
  const s120 = steadyConsumptionWhPerKm(veh, cond, 120);
  return {
    usableKWh: usable,
    cityWhPerKm: city,
    hwyWhPerKm: hwy,
    combinedWhPerKm: combined,
    combinedRangeKm: (usable * 1000) / combined,
    steady120WhPerKm: s120,
    steady120RangeKm: s120 != null ? (usable * 1000) / s120 : null,
  };
}
