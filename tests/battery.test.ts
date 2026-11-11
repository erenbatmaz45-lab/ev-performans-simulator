import { describe, expect, it } from 'vitest';
import {
  batteryHeatW,
  batteryThermalFactor,
  chargeLimitPowerW,
  cRate,
  currentForPower,
  dischargeLimit,
  emf,
  packEnergyKWh,
  packOcv,
  stepBattery,
  usableEnergyKWh,
} from '../src/physics/battery';
import { LEAF_CALIBRATION } from '../src/vehicle/garage';
import { state0, stock } from './helpers';

describe('battery', () => {
  const b = stock().battery;

  it('OCV, SOC ile monoton artar ve ölçülen pencerede kalibrasyonla aynıdır', () => {
    let prev = -Infinity;
    for (let s = 0; s <= 1.0001; s += 0.01) {
      const v = packOcv(b, s);
      expect(v).toBeGreaterThanOrEqual(prev);
      prev = v;
    }
    expect(packOcv(b, LEAF_CALIBRATION.battery.socHi)).toBeCloseTo(LEAF_CALIBRATION.battery.ocvPackAtHiV, 6);
    expect(packOcv(b, LEAF_CALIBRATION.battery.socLo)).toBeCloseTo(LEAF_CALIBRATION.battery.ocvPackAtLoV, 6);
  });

  it('paket enerjisi 62 kWh civarında; kullanılabilir oran 59/62', () => {
    expect(packEnergyKWh(b)).toBeGreaterThan(58);
    expect(packEnergyKWh(b)).toBeLessThan(66);
    expect(usableEnergyKWh(b)).toBeCloseTo(packEnergyKWh(b) * (59 / 62), 9);
  });

  it('currentForPower: P = V·I sağlanır; negatif güç şarj akımı verir', () => {
    const e = 390;
    const p = currentForPower(b, e, 100000);
    expect(p.feasible).toBe(true);
    expect(p.currentA * p.voltageV).toBeCloseTo(100000, 3);
    expect(p.voltageV).toBeLessThan(e);
    const c = currentForPower(b, e, -40000);
    expect(c.currentA).toBeLessThan(0);
    expect(c.voltageV).toBeGreaterThan(e);
    expect(c.currentA * c.voltageV).toBeCloseTo(-40000, 3);
    expect(currentForPower(b, e, 5e6).feasible).toBe(false);
  });

  it('dischargeLimit BMS oranına ve en düşük gerilime uyar', () => {
    const lim = dischargeLimit(b, 390, 0.85, 1);
    expect(lim.currentA).toBeCloseTo(b.peakDischargeA * 0.85, 9);
    expect(lim.limitedBy).toBe('current');
    const vMin = b.vMinCell * b.seriesCells;
    const low = dischargeLimit(b, vMin + 5, 1, 1);
    expect(low.limitedBy).toBe('voltage');
    expect(low.currentA).toBeCloseTo(5 / b.r0Ohm, 6);
    expect(dischargeLimit(b, 390, 0.85, 0.5).currentA).toBeCloseTo(lim.currentA * 0.5, 9);
  });

  it('stepBattery: coulomb sayımı ve polarizasyon', () => {
    const s = state0(stock(), { soc: 1, vPol: 0 });
    for (let i = 0; i < 3600; i++) stepBattery(b, s, b.capacityAh / 2, 1);
    expect(s.soc).toBeCloseTo(0.5, 6);
    expect(s.vPol).toBeCloseTo((b.capacityAh / 2) * b.r1Ohm, 3);
    expect(emf(b, s)).toBeCloseTo(packOcv(b, 0.5) - s.vPol, 9);
  });

  it('ısı = I²·R0 (+ polarizasyon), C-oranı, şarj sınırı', () => {
    expect(batteryHeatW(b, 300, 0)).toBeCloseTo(300 * 300 * b.r0Ohm, 6);
    expect(batteryHeatW(b, 300, 5)).toBeGreaterThan(batteryHeatW(b, 300, 0));
    expect(cRate(b, b.capacityAh * 2)).toBeCloseTo(2, 9);
    expect(chargeLimitPowerW(b, 380, 1)).toBeGreaterThan(0);
    expect(chargeLimitPowerW(b, 4.2 * b.seriesCells, 1)).toBe(0);
  });

  it('ısıl çarpan: eşik altında 1, tavanda 0,2, arada monoton; yazılım payı eşiği geciktirir', () => {
    expect(batteryThermalFactor(b, b.tempDerateStartC - 1, 0)).toBe(1);
    expect(batteryThermalFactor(b, b.tempMaxC + 1, 0)).toBeCloseTo(0.2);
    const mid = batteryThermalFactor(b, (b.tempDerateStartC + b.tempMaxC) / 2, 0);
    expect(mid).toBeGreaterThan(0.2);
    expect(mid).toBeLessThan(1);
    expect(batteryThermalFactor(b, b.tempDerateStartC + 3, 5)).toBe(1);
  });
});
