import { initialState } from '../src/physics/powertrain';
import type { Conditions, SimState, VehicleConfig } from '../src/physics/types';
import { applySelection, stockSelection, type Selection } from '../src/vehicle/catalog';
import { STOCK_VEHICLE } from '../src/vehicle/garage';

export const COND: Conditions = { ambientC: 25, startSoc: 0.9 };

export function stock(): VehicleConfig {
  return structuredClone(STOCK_VEHICLE);
}

export function withMods(sel: Partial<Selection>): VehicleConfig {
  return applySelection(STOCK_VEHICLE, { ...stockSelection(), ...sel });
}

export function state0(veh: VehicleConfig, patch: Partial<SimState> = {}): SimState {
  return { ...initialState(veh, COND), ...patch };
}
