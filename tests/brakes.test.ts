import { describe, expect, it } from 'vitest';
import { brakeFadeFactor, brakeLimit, simulateStop } from '../src/physics/brakes';
import { G_ACCEL } from '../src/physics/constants';
import { COND, stock, withMods } from './helpers';

describe('brakes', () => {
  const veh = stock();

  it('fade çarpanı: eşik altında 1, üstünde doğrusal düşer, tabanda sabit', () => {
    const b = veh.brakes;
    expect(brakeFadeFactor(b, b.fadeStartC - 10)).toBe(1);
    expect(brakeFadeFactor(b, b.fadeEndC + 10)).toBe(b.fadeMinFactor);
    const mid = brakeFadeFactor(b, (b.fadeStartC + b.fadeEndC) / 2);
    expect(mid).toBeCloseTo((1 + b.fadeMinFactor) / 2, 9);
  });

  it('100-0 mesafesi ≈ v²/(2·μ·g) (lastik sınırlı) ve diskler ısınır', () => {
    const r = simulateStop(veh, COND, 100);
    const ideal = (27.78 * 27.78) / (2 * veh.tires.muPeak * G_ACCEL);
    expect(r.limitedBy).toBe('tire');
    expect(r.distanceM).toBeGreaterThan(ideal * 0.93);
    expect(r.distanceM).toBeLessThan(ideal * 1.02);
    expect(r.peakDiscC).toBeGreaterThan(COND.ambientC + 60);
  });

  it('tutucu lastik mesafeyi kısaltır; yalnız fren kiti tek frenlemeyi kısaltmaz', () => {
    const base = simulateStop(veh, COND, 100).distanceM;
    expect(simulateStop(withMods({ tires: 4 }), COND, 100).distanceM).toBeLessThan(base * 0.8);
    expect(simulateStop(withMods({ brakes: 2 }), COND, 100).distanceM).toBeCloseTo(base, 0);
  });

  it('kızgın diskte fren sistemi sınırlayıcı olur', () => {
    const cold = brakeLimit(veh, 30, 100);
    const hot = brakeLimit(veh, 30, 640);
    expect(cold.limitedBy).toBe('tire');
    expect(hot.limitedBy).toBe('brake');
    expect(hot.decel).toBeLessThan(cold.decel);
  });
});
