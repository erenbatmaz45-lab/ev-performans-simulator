/**
 * Motor modeli: tork-devir zarfı + kayıplar.
 *
 * Zarf:   T ≤ T_tepe;  T·ω ≤ P_tepe·(V_dc / V_nominal)·fw(rpm);  rpm ≤ rpm_maks
 *         fw(rpm) = 1 (rpm ≤ rpm_köşe), (rpm_köşe/rpm)^k (üstünde — alan zayıflatma)
 * Kayıp:  P_bakır = kCopper·[1 + α_Cu·(T_sargı − T_ref)]·T²
 *         P_demir = kIron·ω + kLoad·|T|·ω
 *
 * Tepe güç DC bara gerilimiyle orantılı ölçeklenir: PMSM'de sabit güç bölgesindeki güç
 * inverterin verebildiği faz gerilimiyle (∝ V_dc) sınırlıdır.
 */
import { COPPER_TEMP_COEFF } from './constants';
import type { MotorParams } from './types';

export const RAD_PER_RPM = (2 * Math.PI) / 60;

export interface MotorEnvelope {
  torqueCapNm: number;
  powerCapNm: number;
  overspeed: boolean;
}

/** Donanım zarfı: tork sınırı ve güç sınırının izin verdiği tork (Nm). */
export function motorEnvelope(m: MotorParams, radS: number, vdc: number): MotorEnvelope {
  const rpm = radS / RAD_PER_RPM;
  if (rpm > m.maxRpm) return { torqueCapNm: 0, powerCapNm: 0, overspeed: true };
  let p = m.peakPowerKw * 1000 * (vdc / m.nominalVdc);
  if (rpm > m.fwCornerRpm) p *= Math.pow(m.fwCornerRpm / rpm, m.fwExponent);
  return { torqueCapNm: m.peakTorqueNm, powerCapNm: p / Math.max(radS, 1e-3), overspeed: false };
}

export interface MotorLoss {
  copperW: number;
  ironW: number;
}

export function copperCoeff(m: MotorParams, windingTempC: number): number {
  return m.kCopper * Math.max(0.5, 1 + COPPER_TEMP_COEFF * (windingTempC - m.copperRefTempC));
}

export function motorLosses(m: MotorParams, torqueNm: number, radS: number, windingTempC: number): MotorLoss {
  const w = Math.abs(radS);
  return {
    copperW: copperCoeff(m, windingTempC) * torqueNm * torqueNm,
    ironW: m.kIron * w + m.kLoad * Math.abs(torqueNm) * w,
  };
}

/**
 * Sargı sıcaklığına bağlı güç düşürme çarpanı: eşik altında 1; eşikten tavana doğrusal 0,3'e iner.
 * `marginC` (yazılım) eşiği geciktirir, tavanı değiştirmez.
 */
export function motorThermalFactor(m: MotorParams, windingTempC: number, marginC: number): number {
  const start = Math.min(m.windingDerateStartC + marginC, m.windingMaxC - 5);
  if (windingTempC <= start) return 1;
  if (windingTempC >= m.windingMaxC) return 0.3;
  return 1 - (0.7 * (windingTempC - start)) / (m.windingMaxC - start);
}

/** Faz akımı (A rms): tork sabitiyle doğrusal model. */
export function phaseCurrentA(m: MotorParams, torqueNm: number): number {
  return Math.abs(torqueNm) / m.ktNmPerA;
}
