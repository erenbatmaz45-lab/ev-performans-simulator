/**
 * Toplu parametreli ısıl ağ.
 *
 *   Sargı:        C_w·dT_w/dt = P_bakır − (T_w − T_s)/R_ws
 *   Stator:       C_s·dT_s/dt = P_demir + (T_w − T_s)/R_ws − (T_s − T_su)·G_sc
 *   Soğutma suyu: C_c·dT_su/dt = (T_s − T_su)·G_sc + P_inverter − (T_su − T_ortam)·(g0 + g1·v)
 *   Batarya:      C_b·dT_b/dt = P_batarya − Q_soğutma
 *   Fren diski:   C_d·dT_d/dt = P_sürtünme − (T_d − T_ortam)·(h0 + h1·v)
 *
 * Inverter sensör ve jonksiyon sıcaklıkları su sıcaklığına göre yarı-statik hesaplanır
 * (bkz. inverter.ts). Stok motor/inverter/su parametreleri Leaf verisinden kalibre edilir;
 * batarya ve fren için ölçüm yoktur (literatür değerleri).
 */
import type { SimState, VehicleConfig } from './types';

export interface HeatInput {
  copperW: number;
  ironW: number;
  inverterW: number;
  batteryW: number;
  brakeW: number;
}

/** Batarya soğutmasının çektiği ısı (W; + bataryadan dışarı). */
export function batteryCoolingW(veh: VehicleConfig, tBatteryC: number, ambientC: number): number {
  const c = veh.cooling;
  if (c.battSink === 'chiller') {
    const q = c.battConductanceWPerK * (tBatteryC - c.chillerSetpointC);
    return Math.min(Math.max(q, 0), c.chillerMaxW);
  }
  return c.battConductanceWPerK * (tBatteryC - ambientC);
}

/** Isıl durumu `dt` saniye ilerletir (kararlılık için iç alt adımlarla açık Euler). */
export function stepThermal(
  veh: VehicleConfig,
  state: SimState,
  heat: HeatInput,
  speedMps: number,
  ambientC: number,
  dt: number,
): void {
  const m = veh.motor;
  const c = veh.cooling;
  const gSc = c.motorJacketFactor / m.rStatorCoolantKPerW;
  const gRad = c.radiatorG0WPerK + c.radiatorG1WPerKPerMps * Math.abs(speedMps);
  const gBrake = veh.brakes.coolingH0WPerK + veh.brakes.coolingH1WPerKPerMps * Math.abs(speedMps);
  // En hızlı zaman sabitinin beşte birinden büyük adım atma.
  const tauMin = Math.min(
    m.cWindingJPerK * m.rWindingStatorKPerW,
    m.cStatorJPerK / (gSc + 1 / m.rWindingStatorKPerW),
    c.coolantHeatCapJPerK / (gSc + gRad),
    veh.brakes.discHeatCapJPerK / gBrake,
  );
  const n = Math.max(1, Math.ceil(dt / (0.2 * tauMin)));
  const h = dt / n;
  for (let k = 0; k < n; k++) {
    const qWs = (state.tWindingC - state.tStatorC) / m.rWindingStatorKPerW;
    const qSc = (state.tStatorC - state.tCoolantC) * gSc;
    const qRad = (state.tCoolantC - ambientC) * gRad;
    const qBatt = batteryCoolingW(veh, state.tBatteryC, ambientC);
    const qBrake = (state.tBrakeC - ambientC) * gBrake;
    state.tWindingC += ((heat.copperW - qWs) / m.cWindingJPerK) * h;
    state.tStatorC += ((heat.ironW + qWs - qSc) / m.cStatorJPerK) * h;
    state.tCoolantC += ((qSc + heat.inverterW - qRad) / c.coolantHeatCapJPerK) * h;
    state.tBatteryC += ((heat.batteryW - qBatt) / veh.battery.heatCapacityJPerK) * h;
    state.tBrakeC += ((heat.brakeW - qBrake) / veh.brakes.discHeatCapJPerK) * h;
  }
}

/** Sabit ısı girdisi altında ulaşılacak denge sıcaklıkları (°C). */
export function steadyStateTemps(
  veh: VehicleConfig,
  heat: Pick<HeatInput, 'copperW' | 'ironW' | 'inverterW'>,
  speedMps: number,
  ambientC: number,
): { windingC: number; statorC: number; coolantC: number } {
  const m = veh.motor;
  const c = veh.cooling;
  const gSc = c.motorJacketFactor / m.rStatorCoolantKPerW;
  const gRad = c.radiatorG0WPerK + c.radiatorG1WPerKPerMps * Math.abs(speedMps);
  const coolantC = ambientC + (heat.copperW + heat.ironW + heat.inverterW) / gRad;
  const statorC = coolantC + (heat.copperW + heat.ironW) / gSc;
  const windingC = statorC + heat.copperW * m.rWindingStatorKPerW;
  return { windingC, statorC, coolantC };
}
