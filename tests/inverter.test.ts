import { describe, expect, it } from 'vitest';
import {
  inverterLossW,
  inverterTemps,
  inverterThermalCurrentA,
  inverterTorqueCap,
  PF_TIMES_EFF,
} from '../src/physics/inverter';
import { stock, withMods } from './helpers';

describe('inverter', () => {
  const veh = stock();
  const inv = veh.inverter;

  it('kayıp = a1·I + a2·I²', () => {
    expect(inverterLossW(inv, 0)).toBe(0);
    expect(inverterLossW(inv, 200)).toBeCloseTo(inv.lossLinWPerA * 200 + inv.lossQuadWPerA2 * 40000, 9);
    expect(inverterLossW(inv, -200)).toBeCloseTo(inverterLossW(inv, 200), 9);
  });

  it('SiC ve GaN kısmi yükte Si IGBT kaybının yarısından azını verir', () => {
    const sic = withMods({ inverter: 1 }).inverter;
    const gan = withMods({ inverter: 3 }).inverter;
    expect(inverterLossW(sic, 60)).toBeLessThan(inverterLossW(inv, 60) * 0.5);
    expect(inverterLossW(gan, 60)).toBeLessThan(inverterLossW(sic, 60));
  });

  it('tork sınırı kt·I; yüksek devirde görünür güç sınırı V_dc ile orantılı', () => {
    expect(inverterTorqueCap(veh.motor, 10, 360, 500)).toBeCloseTo(veh.motor.ktNmPerA * 500, 9);
    const w = 900;
    const cap = inverterTorqueCap(veh.motor, w, 360, 500);
    expect(cap * w).toBeCloseTo(Math.sqrt(1.5) * 360 * 500 * PF_TIMES_EFF, 3);
    expect(inverterTorqueCap(veh.motor, w, 300, 500)).toBeCloseTo((cap * 300) / 360, 6);
  });

  it('ısıl akım sınırı su ısındıkça düşer ve jonksiyonu tavanda tutar', () => {
    const cool = inverterThermalCurrentA(inv, 40);
    const hot = inverterThermalCurrentA(inv, 110);
    expect(hot).toBeLessThan(cool);
    expect(inverterThermalCurrentA(inv, inv.junctionMaxC)).toBe(0);
    const t = inverterTemps(inv, 110, inverterLossW(inv, hot));
    expect(t.junctionC).toBeCloseTo(inv.junctionMaxC, 6);
    expect(t.sensorC).toBeLessThanOrEqual(t.junctionC);
  });
});
