/**
 * Batarya modeli: Thevenin eşdeğer devresi (OCV + R0 + bir RC kolu).
 *
 *   V_terminal = OCV(SOC) − V_pol − R0·I            (I > 0: deşarj)
 *   dV_pol/dt  = (I·R1 − V_pol) / τ1
 *   dSOC/dt    = −I / (3600 · C_Ah)
 *   P_ısı      = I²·R0 + V_pol²/R1
 *
 * Stok Leaf e+ için R0, R1, τ1, kapasite ve 86–97,5 % SOC aralığındaki OCV, Argonne
 * dinamometre verisinden kalibre edilir (bkz. src/validation/calibrate.ts).
 */
import type { BatteryParams, SimState } from './types';
import { clamp, interp1 } from './util';

/** Paket açık devre gerilimi (V). */
export function packOcv(b: BatteryParams, soc: number): number {
  return b.seriesCells * interp1(b.ocvTable, clamp(soc, 0, 1));
}

/** OCV eğrisinin altında kalan toplam enerji (kWh) — nominal paket enerjisi. */
export function packEnergyKWh(b: BatteryParams): number {
  const n = 200;
  let sum = 0;
  for (let i = 0; i < n; i++) sum += packOcv(b, (i + 0.5) / n);
  return ((sum / n) * b.capacityAh) / 1000;
}

export function usableEnergyKWh(b: BatteryParams): number {
  return packEnergyKWh(b) * b.usableFraction;
}

/** Yük altındaki iç EMK: OCV − polarizasyon gerilimi. */
export function emf(b: BatteryParams, state: Pick<SimState, 'soc' | 'vPol'>): number {
  return packOcv(b, state.soc) - state.vPol;
}

export interface BatteryPoint {
  currentA: number;
  voltageV: number;
  /** İstenen güç fiziksel olarak verilebildi mi (ayırt edici ≥ 0)? */
  feasible: boolean;
}

/**
 * İstenen terminal gücü için akım ve gerilimi çözer: P = (E − R0·I)·I.
 * P < 0 şarj (rejeneratif) demektir.
 */
export function currentForPower(b: BatteryParams, emfV: number, powerW: number): BatteryPoint {
  const disc = emfV * emfV - 4 * b.r0Ohm * powerW;
  if (disc < 0) {
    const i = emfV / (2 * b.r0Ohm);
    return { currentA: i, voltageV: emfV - b.r0Ohm * i, feasible: false };
  }
  const i = (emfV - Math.sqrt(disc)) / (2 * b.r0Ohm);
  return { currentA: i, voltageV: emfV - b.r0Ohm * i, feasible: true };
}

export interface DischargeLimit {
  currentA: number;
  powerW: number;
  /** Akımı hangi sınır belirledi: BMS/hücre akımı mı, en düşük gerilim mi. */
  limitedBy: 'current' | 'voltage';
}

/**
 * Bataryanın o an verebildiği en yüksek akım ve güç.
 * @param bmsFraction  yazılımın izin verdiği oran (× hücre tepe akımı)
 * @param thermalFactor batarya sıcaklığına bağlı düşürme çarpanı (0..1)
 */
export function dischargeLimit(
  b: BatteryParams,
  emfV: number,
  bmsFraction: number,
  thermalFactor: number,
): DischargeLimit {
  const iBms = b.peakDischargeA * bmsFraction * thermalFactor;
  const vMin = b.vMinCell * b.seriesCells;
  const iVolt = Math.max(0, (emfV - vMin) / b.r0Ohm);
  const limitedBy = iVolt < iBms ? 'voltage' : 'current';
  const i = Math.min(iBms, iVolt);
  return { currentA: i, powerW: (emfV - b.r0Ohm * i) * i, limitedBy };
}

/** Rejeneratif frenlemede bataryanın kabul edebildiği en yüksek güç (W, pozitif sayı). */
export function chargeLimitPowerW(b: BatteryParams, emfV: number, thermalFactor: number): number {
  const vMax = 4.2 * b.seriesCells;
  const iVolt = Math.max(0, (vMax - emfV) / b.r0Ohm);
  const i = Math.min(b.peakChargeA * thermalFactor, iVolt);
  return (emfV + b.r0Ohm * i) * i;
}

/**
 * Batarya sıcaklığına bağlı akım düşürme çarpanı: eşik altında 1, eşikten `tempMaxC`'ye
 * doğrusal olarak 0,2'ye iner. `marginC` (yazılım) eşiği geciktirir ama tavanı değiştirmez.
 */
export function batteryThermalFactor(b: BatteryParams, tempC: number, marginC: number): number {
  const start = Math.min(b.tempDerateStartC + marginC, b.tempMaxC - 2);
  if (tempC <= start) return 1;
  if (tempC >= b.tempMaxC) return 0.2;
  return 1 - (0.8 * (tempC - start)) / (b.tempMaxC - start);
}

/** SOC ve polarizasyon durumunu `dt` kadar ilerletir (sabit akım için kesin çözüm). */
export function stepBattery(b: BatteryParams, state: SimState, currentA: number, dt: number): void {
  state.soc = clamp(state.soc - (currentA * dt) / (3600 * b.capacityAh), 0, 1);
  if (b.r1Ohm > 0 && b.tau1S > 0) {
    const target = currentA * b.r1Ohm;
    state.vPol = target + (state.vPol - target) * Math.exp(-dt / b.tau1S);
  } else {
    state.vPol = 0;
  }
}

/** Bataryada açığa çıkan ısı (W). */
export function batteryHeatW(b: BatteryParams, currentA: number, vPol: number): number {
  const pol = b.r1Ohm > 0 ? (vPol * vPol) / b.r1Ohm : 0;
  return currentA * currentA * b.r0Ohm + pol;
}

/** C-oranı: akım / kapasite. */
export function cRate(b: BatteryParams, currentA: number): number {
  return Math.abs(currentA) / b.capacityAh;
}
