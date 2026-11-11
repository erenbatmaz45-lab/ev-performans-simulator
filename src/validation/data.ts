/**
 * Argonne National Laboratory dinamometre verisi (2019 Nissan Leaf e+).
 * Kaynak dosya: kökteki `nissan-leaf-eplus-2019-cycles.json`.
 *
 * İşaret kuralı: dosyada batarya akımı deşarjda NEGATİF. Simülasyon içinde akım deşarjda
 * POZİTİF olduğundan burada bir kez çevrilir; başka hiçbir yerde işaret değiştirilmez.
 */
import raw from '../../nissan-leaf-eplus-2019-cycles.json';
import type { SpeedTrace } from '../physics/range';

export interface LeafCycle {
  key: string;
  label: string;
  type: string;
  ambientC: number;
  t: number[];
  speedKph: number[];
  socPct: number[];
  /** Batarya akımı (A; + deşarj). */
  currentA: number[];
  voltageV: number[];
  torqueNm: number[];
  rpm: number[];
  motorTempC: number[];
  inverterTempC: number[];
}

interface RawCycle {
  label: string;
  cycle_type: string;
  ambient_temp_c: number;
  timeseries: {
    t_s: number[];
    speed_kph: number[];
    soc_pct: number[];
    batt_current_a: number[];
    batt_voltage_v: number[];
    motor_torque_nm: number[];
    motor_rpm: number[];
    motor_temp_c: number[];
    inverter_temp_c: number[];
  };
}

/** Veri dosyasındaki araç özellikleri (dişli oranı, teker yarıçapı, test ağırlığı…). */
export const LEAF_DATA_SPECS = raw.vehicle_specs;

export const LEAF_CYCLE_KEYS = ['UDDS_1', 'HWY_1', 'US06_1'] as const;

let cache: LeafCycle[] | null = null;

export function loadLeafCycles(): LeafCycle[] {
  if (cache) return cache;
  const cycles = raw.cycles as unknown as Record<string, RawCycle>;
  cache = LEAF_CYCLE_KEYS.map((key) => {
    const c = cycles[key];
    const ts = c.timeseries;
    return {
      key,
      label: c.label,
      type: c.cycle_type,
      ambientC: c.ambient_temp_c,
      t: ts.t_s,
      speedKph: ts.speed_kph,
      socPct: ts.soc_pct,
      currentA: ts.batt_current_a.map((x) => -x),
      voltageV: ts.batt_voltage_v,
      torqueNm: ts.motor_torque_nm,
      rpm: ts.motor_rpm,
      motorTempC: ts.motor_temp_c,
      inverterTempC: ts.inverter_temp_c,
    };
  });
  return cache;
}

/** Menzil hesabında kullanılan standart döngü hız izleri (dinamometrede ölçülen UDDS ve HWY). */
export function standardCycles(): { city: SpeedTrace; highway: SpeedTrace } {
  const cycles = loadLeafCycles();
  const udds = cycles.find((c) => c.type === 'UDDS')!;
  const hwy = cycles.find((c) => c.type === 'HWY')!;
  return {
    city: { name: 'UDDS', timeS: udds.t, speedKph: udds.speedKph },
    highway: { name: 'HWY', timeS: hwy.t, speedKph: hwy.speedKph },
  };
}
