import { describe, expect, it } from 'vitest';
import { limiterBands, powerCurve, simulateAcceleration, topSpeed } from '../src/physics/acceleration';
import { LEAF_SPECS } from '../src/vehicle/leaf';
import { COND, stock, withMods } from './helpers';

describe('acceleration', () => {
  const veh = stock();
  const acc = simulateAcceleration(veh, COND);

  it('stok 0-100 yayımlanan aralığa yakın (6,9–7,3 s; simülasyon en çok %8 sapar)', () => {
    expect(acc.t0to100).not.toBeNull();
    expect(acc.t0to100!).toBeGreaterThan(LEAF_SPECS.published0to100S[0] * 0.95);
    expect(acc.t0to100!).toBeLessThan(LEAF_SPECS.published0to100S[1] * 1.08);
  });

  it('her çalıştırmada aynı sonuç (deterministik)', () => {
    const again = simulateAcceleration(veh, COND);
    expect(again.t0to100).toBe(acc.t0to100);
    expect(again.trace.speedKph).toEqual(acc.trace.speedKph);
  });

  it('hız azalmaz; tepe mekanik güç yazılım tavanını (160 kW) aşmaz; akım BMS sınırını aşmaz', () => {
    const v = acc.trace.speedKph;
    // Hız sınırlayıcı dengesinde sayısal salınım olabilir (< 0,001 km/h).
    for (let i = 1; i < v.length; i++) expect(v[i]).toBeGreaterThanOrEqual(v[i - 1] - 1e-3);
    expect(acc.peakMotorPowerKw).toBeLessThanOrEqual(160.01);
    expect(acc.peakBattCurrentA).toBeLessThanOrEqual(veh.battery.peakDischargeA * veh.software.battCurrentFraction + 1e-6);
    expect(acc.minBattVoltageV).toBeLessThan(acc.trace.battVoltageV[0]);
  });

  it('sınırlayıcı sırası: önce çekiş, sonra yazılım gücü', () => {
    expect(acc.bands[0].limiter).toBe('traction');
    expect(acc.bands.some((b) => b.limiter === 'software_power')).toBe(true);
    expect(limiterBands([0, 10, 20, 30], ['traction', 'traction', 'motor_power', 'motor_power'])).toEqual([
      { fromKph: 0, toKph: 10, limiter: 'traction' },
      { fromKph: 10, toKph: 30, limiter: 'motor_power' },
    ]);
  });

  it('maksimum hız: stokta hız sınırlayıcı (157 km/h); yazılım açılınca devir sınırı', () => {
    const ts = topSpeed(veh, COND);
    expect(ts.limiter).toBe('speed_limiter');
    expect(ts.kph).toBeGreaterThan(156);
    expect(ts.kph).toBeLessThan(158);
    const free = topSpeed(withMods({ software: 2 }), COND);
    expect(free.limiter).toBe('motor_rpm');
    expect(free.kph).toBeGreaterThan(ts.kph);
  });

  it('güç eğrisi: tepe tekerlek gücü ≈ 160 kW × dişli verimi', () => {
    const pc = powerCurve(veh, COND, 170);
    expect(pc.wheelPowerKw[pc.peakIndex]).toBeCloseTo(160 * veh.gear.efficiency, 0);
    expect(pc.limiter[pc.peakIndex]).toBe('software_power');
    expect(pc.capsAtPeakKw.softwarePower).toBeLessThan(pc.capsAtPeakKw.batteryCurrent);
    expect(Math.max(...pc.wheelTorqueNm)).toBeCloseTo((340 * veh.gear.ratio * veh.gear.efficiency), 0);
  });

  it('hafif araç ve tutucu lastik hızlanmayı iyileştirir', () => {
    expect(simulateAcceleration(withMods({ weight: 3 }), COND).t0to100!).toBeLessThan(acc.t0to100!);
    expect(simulateAcceleration(withMods({ tires: 2 }), COND).t0to100!).toBeLessThan(acc.t0to100!);
  });
});
