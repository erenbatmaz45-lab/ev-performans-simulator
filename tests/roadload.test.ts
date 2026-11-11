import { describe, expect, it } from 'vitest';
import { AIR_DENSITY, G_ACCEL } from '../src/physics/constants';
import {
  aeroDragN,
  downforceN,
  effectiveMassKg,
  massBreakdown,
  roadLoadN,
  rollingResistanceN,
  rotatingMassKg,
  vehicleMassKg,
} from '../src/physics/roadload';
import { LEAF_CALIBRATION } from '../src/vehicle/garage';
import { stock, withMods } from './helpers';

describe('roadload', () => {
  const veh = stock();

  it('kütle: stok 1731 + 75 kg; döküm toplamı aynı sayıyı verir', () => {
    expect(vehicleMassKg(veh)).toBe(1806);
    const mod = withMods({ battery: 2, motor: 3, weight: 3, tires: 3, brakes: 3 });
    const sum = massBreakdown(mod).reduce((s, x) => s + x.kg, 0);
    expect(sum).toBeCloseTo(vehicleMassKg(mod), 9);
    expect(vehicleMassKg(mod)).toBe(1806 + 70 + 25 - 180 - 16 - 10);
  });

  it('dönen kütle kalibrasyondaki değere eşit (stok)', () => {
    expect(rotatingMassKg(veh)).toBeCloseTo(LEAF_CALIBRATION.road.rotatingMassKg, 6);
    expect(effectiveMassKg(veh)).toBeCloseTo(1806 + LEAF_CALIBRATION.road.rotatingMassKg, 6);
  });

  it('yol yükü = Crr·m·g + c1·v + ½ρCdA·v²', () => {
    const v = 27.78;
    const expected =
      veh.tires.crr * 1806 * G_ACCEL +
      veh.tires.rollSpeedCoeffNPerMps * v +
      0.5 * AIR_DENSITY * veh.aero.cd * veh.aero.frontalAreaM2 * v * v;
    expect(roadLoadN(veh, v)).toBeCloseTo(expected, 6);
    expect(aeroDragN(veh, 2 * v)).toBeCloseTo(4 * aeroDragN(veh, v), 6);
    expect(rollingResistanceN(veh, 0)).toBe(0);
  });

  it('bastırma kuvveti: negatif kaldırma katsayısı aşağı doğru kuvvet üretir', () => {
    const st = downforceN(veh, 40);
    expect(st.front + st.rear).toBeLessThan(0);
    const wing = downforceN(withMods({ aero: 3 }), 40);
    expect(wing.front).toBeGreaterThan(0);
    expect(wing.rear).toBeGreaterThan(wing.front);
  });
});
