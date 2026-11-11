/**
 * Uygulamanın tek veri kaynağı: kalibre edilmiş stok araç + paket simülasyonu (önbellekli).
 *
 * Arayüzün bütün bölümleri sonuçları buradan alır; aynı paket ve koşullar için her zaman
 * aynı `FullResult` nesnesi döner.
 */
import { simulateVehicle, type FullResult } from '../physics/simulate';
import type { Conditions, VehicleConfig } from '../physics/types';
import { standardCycles } from '../validation/data';
import calFile from '../validation/leaf-calibration.json';
import type { LocoRow } from '../validation/leafValidation';
import { applySelection, selectionKey, stockSelection, type Selection } from './catalog';
import { buildStockLeaf, type LeafCalibration } from './leaf';

/** `npm run calibrate` çıktısı (Argonne verisinden). */
export const LEAF_CALIBRATION = calFile.calibration as LeafCalibration;
export const LOCO_ROWS = calFile.loco as LocoRow[];

export const STOCK_VEHICLE: VehicleConfig = buildStockLeaf(LEAF_CALIBRATION);

export const DEFAULT_CONDITIONS: Conditions = { ambientC: 25, startSoc: 0.9 };

const cache = new Map<string, FullResult>();

function condKey(c: Conditions): string {
  return `${c.ambientC.toFixed(1)}|${c.startSoc.toFixed(3)}`;
}

export function vehicleFor(sel: Selection, name?: string): VehicleConfig {
  return applySelection(STOCK_VEHICLE, sel, name);
}

/** Bir paketi verilen koşullarda simüle eder (aynı girdiler için önbellekten döner). */
export function simulateSelection(sel: Selection, cond: Conditions = DEFAULT_CONDITIONS): FullResult {
  const key = `${selectionKey(sel)}@${condKey(cond)}`;
  let r = cache.get(key);
  if (!r) {
    r = simulateVehicle(vehicleFor(sel), cond, standardCycles());
    cache.set(key, r);
  }
  return r;
}

export function simulateStock(cond: Conditions = DEFAULT_CONDITIONS): FullResult {
  return simulateSelection(stockSelection(), cond);
}

export function clearSimulationCache(): void {
  cache.clear();
}
