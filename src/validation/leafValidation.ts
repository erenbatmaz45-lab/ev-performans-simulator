/**
 * Leaf e+ simülasyonunun dinamometre ölçümüyle karşılaştırılması.
 *
 * Tahmin modu:    girdi yalnız hız profili (+ ilk SOC ve ilk sıcaklıklar).
 * Doğrulama modu: ölçülen motor torku da girdi; tork tahmini devre dışı kalır.
 *
 * Simülasyon, modifiye hesaplarında kullanılan modelin (physics/*) aynısıdır; yalnız kütle
 * dinamometre test ağırlığıdır.
 */
import { simulateCycle, type CycleResult } from '../physics/cycle';
import { errorMetrics, pctDiff, type ErrorMetrics } from '../physics/metrics';
import { buildDynoLeaf, type LeafCalibration } from '../vehicle/leaf';
import type { LeafCycle } from './data';

export type ValidationMode = 'tahmin' | 'dogrulama';

export const MODE_LABELS: Record<ValidationMode, string> = {
  tahmin: 'Tahmin Modu',
  dogrulama: 'Doğrulama Modu',
};

export interface SignalError {
  key: 'torque' | 'current' | 'voltage' | 'soc' | 'motorTemp' | 'inverterTemp';
  label: string;
  unit: string;
  metrics: ErrorMetrics;
}

export interface CycleValidation {
  cycleKey: string;
  cycleLabel: string;
  cycleType: string;
  mode: ValidationMode;
  sim: CycleResult;
  measured: LeafCycle;
  errors: SignalError[];
  energy: {
    measuredWh: number;
    simWh: number;
    diffPct: number;
    measuredWhPerKm: number;
    simWhPerKm: number;
  };
  socEnd: { measuredPct: number; simPct: number };
}

function measuredEnergyWh(c: LeafCycle): { wh: number; km: number } {
  let wh = 0;
  let km = 0;
  for (let i = 1; i < c.t.length; i++) {
    const dt = c.t[i] - c.t[i - 1];
    wh += (0.5 * (c.voltageV[i] * c.currentA[i] + c.voltageV[i - 1] * c.currentA[i - 1]) * dt) / 3600;
    km += (0.5 * (c.speedKph[i] + c.speedKph[i - 1]) * dt) / 3600;
  }
  return { wh, km };
}

export function validateCycle(cal: LeafCalibration, cycle: LeafCycle, mode: ValidationMode): CycleValidation {
  const veh = buildDynoLeaf(cal);
  const sim = simulateCycle(veh, {
    timeS: cycle.t,
    speedKph: cycle.speedKph,
    measuredTorqueNm: mode === 'dogrulama' ? cycle.torqueNm : null,
    ambientC: cycle.ambientC,
    startSoc: cycle.socPct[0] / 100,
    initial: {
      tWindingC: cycle.motorTempC[0],
      tStatorC: cycle.motorTempC[0],
      tCoolantC: cycle.inverterTempC[0],
      tBatteryC: cycle.ambientC,
      tBrakeC: cycle.ambientC,
    },
  });
  const errors: SignalError[] = [];
  if (mode === 'tahmin') {
    errors.push({ key: 'torque', label: 'Motor torku', unit: 'Nm', metrics: errorMetrics(cycle.torqueNm, sim.motorTorqueNm) });
  }
  errors.push(
    { key: 'current', label: 'Batarya akımı', unit: 'A', metrics: errorMetrics(cycle.currentA, sim.battCurrentA) },
    { key: 'voltage', label: 'Batarya gerilimi', unit: 'V', metrics: errorMetrics(cycle.voltageV, sim.battVoltageV) },
    { key: 'soc', label: 'SOC', unit: '%', metrics: errorMetrics(cycle.socPct, sim.socPct) },
    { key: 'motorTemp', label: 'Motor sıcaklığı', unit: '°C', metrics: errorMetrics(cycle.motorTempC, sim.motorTempC) },
    {
      key: 'inverterTemp',
      label: 'Inverter sıcaklığı',
      unit: '°C',
      metrics: errorMetrics(cycle.inverterTempC, sim.inverterTempC),
    },
  );
  const me = measuredEnergyWh(cycle);
  return {
    cycleKey: cycle.key,
    cycleLabel: cycle.label,
    cycleType: cycle.type,
    mode,
    sim,
    measured: cycle,
    errors,
    energy: {
      measuredWh: me.wh,
      simWh: sim.energyWh,
      diffPct: pctDiff(me.wh, sim.energyWh),
      measuredWhPerKm: me.wh / me.km,
      simWhPerKm: sim.whPerKm,
    },
    socEnd: { measuredPct: cycle.socPct[cycle.socPct.length - 1], simPct: sim.socPct[sim.socPct.length - 1] },
  };
}

/** 3 döngü × 2 mod. */
export function runLeafValidation(cal: LeafCalibration, cycles: LeafCycle[]): CycleValidation[] {
  const out: CycleValidation[] = [];
  for (const c of cycles) {
    out.push(validateCycle(cal, c, 'tahmin'));
    out.push(validateCycle(cal, c, 'dogrulama'));
  }
  return out;
}

/** Çapraz doğrulama satırı: bir döngü kalibrasyondan çıkarılıp yalnız onda sınanır. */
export interface LocoRow {
  heldOut: string;
  mode: ValidationMode;
  signal: SignalError['key'] | 'energy';
  label: string;
  unit: string;
  mae: number | null;
  nrmsePct: number | null;
  /** Enerji satırı için yüzde fark. */
  diffPct: number | null;
}

export function summarizeForLoco(v: CycleValidation): LocoRow[] {
  const rows: LocoRow[] = v.errors.map((e) => ({
    heldOut: v.cycleType,
    mode: v.mode,
    signal: e.key,
    label: e.label,
    unit: e.unit,
    mae: e.metrics.mae,
    nrmsePct: e.metrics.nrmsePct,
    diffPct: null,
  }));
  rows.push({
    heldOut: v.cycleType,
    mode: v.mode,
    signal: 'energy',
    label: 'Döngü enerjisi',
    unit: 'Wh',
    mae: null,
    nrmsePct: null,
    diffPct: v.energy.diffPct,
  });
  return rows;
}
