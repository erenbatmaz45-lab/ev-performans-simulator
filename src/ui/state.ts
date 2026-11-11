/**
 * Arayüz durumu. Hesap sonucu TUTULMAZ: her bölüm sonucu `garage.simulateSelection` ile
 * (önbellekten) alır; böylece bütün paneller aynı `FullResult` nesnesini gösterir.
 */
import type { FullResult } from '../physics/simulate';
import type { Conditions } from '../physics/types';
import { stockSelection, type Selection } from '../vehicle/catalog';
import { DEFAULT_CONDITIONS, simulateSelection, simulateStock } from '../vehicle/garage';

export type PackageId = 'A' | 'B';
export type SustainMode = 'accel' | 'lap';

export interface AppState {
  packages: Record<PackageId, Selection>;
  active: PackageId;
  conditions: Conditions;
  selectedPart: string | null;
  sustainMode: SustainMode;
}

export const state: AppState = {
  packages: { A: stockSelection(), B: stockSelection() },
  active: 'A',
  conditions: { ...DEFAULT_CONDITIONS },
  selectedPart: 'battery',
  sustainMode: 'accel',
};

type Listener = () => void;
const listeners: Listener[] = [];

export function subscribe(fn: Listener): void {
  listeners.push(fn);
}

export function notify(): void {
  for (const fn of listeners) fn();
}

export function activeSelection(): Selection {
  return state.packages[state.active];
}

export function resultFor(pkg: PackageId): FullResult {
  return simulateSelection(state.packages[pkg], state.conditions);
}

export function activeResult(): FullResult {
  return resultFor(state.active);
}

export function stockResult(): FullResult {
  return simulateStock(state.conditions);
}
