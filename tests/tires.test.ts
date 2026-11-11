import { describe, expect, it } from 'vitest';
import { G_ACCEL } from '../src/physics/constants';
import { vehicleMassKg } from '../src/physics/roadload';
import {
  cornerSpeedMps,
  cornerTractionLimitN,
  maxLateralAccel,
  staticAxleLoadsN,
  tractionLimitN,
} from '../src/physics/tires';
import { stock, withMods } from './helpers';

describe('tires', () => {
  const veh = stock();

  it('aks yükleri toplamı ağırlığa eşit (düşük hızda)', () => {
    const l = staticAxleLoadsN(veh, 0);
    expect(l.front + l.rear).toBeCloseTo(vehicleMassKg(veh) * G_ACCEL, 6);
    expect(l.front).toBeGreaterThan(l.rear);
  });

  it('önden çekişte hızlanma ön aksı hafifletir: çekiş sınırı μ·W_ön değerinin altında', () => {
    const l = staticAxleLoadsN(veh, 0);
    const lim = tractionLimitN(veh, 0);
    expect(lim).toBeLessThan(veh.tires.muPeak * l.front);
    expect(lim).toBeGreaterThan(0.7 * veh.tires.muPeak * l.front);
  });

  it('daha tutucu lastik ve LSD çekişi artırır', () => {
    expect(tractionLimitN(withMods({ tires: 4 }), 5)).toBeGreaterThan(tractionLimitN(veh, 5));
    expect(tractionLimitN(withMods({ diff: 1 }), 5)).toBeGreaterThan(tractionLimitN(veh, 5));
  });

  it('viraj hızı yarıçapla ve tutuşla artar; bastırma kuvveti yüksek hızda kazandırır', () => {
    expect(cornerSpeedMps(veh, 100)).toBeGreaterThan(cornerSpeedMps(veh, 30));
    expect(cornerSpeedMps(veh, 50)).toBeCloseTo(Math.sqrt(maxLateralAccel(veh, cornerSpeedMps(veh, 50)) * 50), 6);
    const wing = withMods({ aero: 3 });
    const gainFast = cornerSpeedMps(wing, 200) / cornerSpeedMps(veh, 200);
    const gainSlow = cornerSpeedMps(wing, 20) / cornerSpeedMps(veh, 20);
    expect(gainFast).toBeGreaterThan(gainSlow);
    expect(gainFast).toBeGreaterThan(1);
  });

  it('virajda çekiş: yanal ivme arttıkça azalır; açık ≤ LSD ≤ kilitli', () => {
    const v = 20;
    const ay = 6;
    const open = cornerTractionLimitN(veh, v, ay);
    const lsd = cornerTractionLimitN(withMods({ diff: 1 }), v, ay);
    const locked = cornerTractionLimitN(withMods({ diff: 2 }), v, ay);
    expect(open).toBeLessThan(cornerTractionLimitN(veh, v, 2));
    expect(lsd).toBeGreaterThan(open);
    expect(locked).toBeGreaterThanOrEqual(lsd);
    expect(cornerTractionLimitN(veh, v, 0)).toBeCloseTo(tractionLimitN(veh, v), 9);
  });
});
