/**
 * Inverter modeli.
 *
 * Kayıp:  P_inv = a1·I + a2·I²   (I: faz akımı A rms)
 *   - Si IGBT: a1 büyük (diz gerilimi + anahtarlama), a2 küçük
 *   - SiC/GaN: a1 küçük (diz gerilimi yok, anahtarlama kaybı düşük), a2 = 3·R_ds,on
 * Sınırlar:
 *   - Tork:  T ≤ kt·I_maks
 *   - Güç:   P_mek ≤ √(3/2)·V_dc·I_maks·(cosφ·η)   (uzay vektör PWM'de V_faz-faz,rms ≤ V_dc/√2)
 *   - Isı:   T_j = T_su + (R_sensör + R_jonksiyon)·P_inv ≤ T_j,maks  →  ısıl akım sınırı
 */
import type { InverterParams, MotorParams } from './types';

/** Güç faktörü × motor verimi (tepe güç bölgesi için literatür varsayımı, IPM makineler ~0,85–0,9). */
export const PF_TIMES_EFF = 0.85;

export function inverterLossW(inv: InverterParams, phaseA: number): number {
  const i = Math.abs(phaseA);
  return inv.lossLinWPerA * i + inv.lossQuadWPerA2 * i * i;
}

/** Verilen faz akımı sınırının izin verdiği motor torku (Nm): tork ve görünür güç sınırlarının küçüğü. */
export function inverterTorqueCap(m: MotorParams, radS: number, vdc: number, phaseLimitA: number): number {
  const byTorque = m.ktNmPerA * phaseLimitA;
  const byPower = (Math.sqrt(1.5) * vdc * phaseLimitA * PF_TIMES_EFF) / Math.max(radS, 1e-3);
  return Math.min(byTorque, byPower);
}

/** Jonksiyon sıcaklığını sınırda tutan en yüksek faz akımı (A rms). */
export function inverterThermalCurrentA(inv: InverterParams, coolantC: number): number {
  const rTot = inv.rSensorCoolantKPerW + inv.rJunctionKPerW;
  const pAllow = (inv.junctionMaxC - coolantC) / rTot;
  if (pAllow <= 0) return 0;
  const a = inv.lossQuadWPerA2;
  const b = inv.lossLinWPerA;
  if (a <= 0) return pAllow / b;
  return (-b + Math.sqrt(b * b + 4 * a * pAllow)) / (2 * a);
}

export function inverterTemps(
  inv: InverterParams,
  coolantC: number,
  lossW: number,
): { sensorC: number; junctionC: number } {
  const sensorC = coolantC + inv.rSensorCoolantKPerW * lossW;
  return { sensorC, junctionC: sensorC + inv.rJunctionKPerW * lossW };
}
