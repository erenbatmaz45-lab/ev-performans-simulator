import { describe, expect, it } from 'vitest';
import { calibrate } from '../src/validation/calibrate';
import { LEAF_DATA_SPECS, loadLeafCycles } from '../src/validation/data';
import { runLeafValidation, validateCycle } from '../src/validation/leafValidation';
import { LEAF_CALIBRATION, LOCO_ROWS } from '../src/vehicle/garage';
import { buildDynoLeaf, LEAF_SPECS } from '../src/vehicle/leaf';

const cycles = loadLeafCycles();

function expectClose(a: unknown, b: unknown, path = ''): void {
  if (typeof a === 'number' && typeof b === 'number') {
    const tol = 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));
    expect(Math.abs(a - b), path).toBeLessThanOrEqual(tol);
  } else if (Array.isArray(a) && Array.isArray(b)) {
    expect(a.length, path).toBe(b.length);
    a.forEach((x, i) => expectClose(x, b[i], `${path}[${i}]`));
  } else if (a && b && typeof a === 'object' && typeof b === 'object') {
    for (const k of Object.keys(a)) expectClose((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k], `${path}.${k}`);
  } else {
    expect(a, path).toEqual(b);
  }
}

describe('Leaf verisi', () => {
  it('üç döngü yüklenir; deşarj akımı pozitife çevrilmiştir', () => {
    expect(cycles.map((c) => c.type)).toEqual(['UDDS', 'HWY', 'US06']);
    for (const c of cycles) {
      const mean = c.currentA.reduce((s, x) => s + x, 0) / c.currentA.length;
      expect(mean).toBeGreaterThan(5);
      expect(c.t.length).toBe(c.speedKph.length);
    }
  });

  it('araç değerleri veri dosyasındaki Leaf özellikleriyle aynı', () => {
    expect(LEAF_SPECS.gearRatio).toBe(LEAF_DATA_SPECS.final_gear_ratio);
    expect(LEAF_SPECS.wheelRadiusM).toBe(LEAF_DATA_SPECS.wheel_radius_m);
    expect(LEAF_SPECS.testWeightKg).toBe(LEAF_DATA_SPECS.test_weight_kg);
    expect(LEAF_SPECS.motorPowerKw).toBe(LEAF_DATA_SPECS.motor_peak_power_kw);
    expect(LEAF_SPECS.motorTorqueNm).toBe(LEAF_DATA_SPECS.motor_peak_torque_nm);
    const dyno = buildDynoLeaf(LEAF_CALIBRATION);
    expect(dyno.chassis.baseMassKg).toBe(1928);
    expect(dyno.aero.cd).toBe(0.28);
    expect(dyno.battery.seriesCells).toBe(96);
  });
});

describe('kalibrasyon', () => {
  const fresh = calibrate(cycles);

  it('kayıtlı kalibrasyon dosyası, veriden yeniden üretilenle aynı (her çalıştırmada aynı sonuç)', () => {
    expectClose(fresh, LEAF_CALIBRATION);
    expectClose(calibrate(cycles), fresh);
  });

  it('kalibre edilen değerler fiziksel olarak makul ve Leaf özellikleriyle tutarlı', () => {
    expect(fresh.auxPowerW).toBeGreaterThan(150);
    expect(fresh.auxPowerW).toBeLessThan(250);
    expect(Math.abs(fresh.capacityAh - LEAF_SPECS.nominalCapacityAh) / LEAF_SPECS.nominalCapacityAh).toBeLessThan(0.03);
    expect(fresh.battery.r0Ohm + fresh.battery.r1Ohm).toBeGreaterThan(0.03);
    expect(fresh.battery.r0Ohm + fresh.battery.r1Ohm).toBeLessThan(0.15);
    const cdaSpec = LEAF_SPECS.cd * LEAF_SPECS.frontalAreaM2;
    expect(Math.abs(fresh.road.freeFitCdA - cdaSpec) / cdaSpec).toBeLessThan(0.05);
    expect(fresh.road.crr).toBeGreaterThan(0.006);
    expect(fresh.road.crr).toBeLessThan(0.012);
    expect(fresh.road.rotatingMassKg).toBeGreaterThan(20);
    expect(fresh.road.rotatingMassKg).toBeLessThan(120);
    expect(fresh.motor.kCopper).toBeGreaterThan(0);
    expect(fresh.motor.kIron).toBeGreaterThan(0);
    expect(fresh.regen.share).toBeGreaterThan(0.5);
    expect(fresh.regen.share).toBeLessThanOrEqual(1);
  });

  it('çapraz doğrulama satırları üretilmiş: 3 döngü × (6+1 tahmin, 5+1 doğrulama)', () => {
    expect(LOCO_ROWS.length).toBe(3 * (7 + 6));
    expect(new Set(LOCO_ROWS.map((r) => r.heldOut))).toEqual(new Set(['UDDS', 'HWY', 'US06']));
  });
});

describe('Leaf karşılaştırması (3 döngü × 2 mod)', () => {
  const all = runLeafValidation(LEAF_CALIBRATION, cycles);

  it('altı karşılaştırma üretilir; tahmin modunda 6, doğrulama modunda 5 sinyal', () => {
    expect(all.length).toBe(6);
    expect(all.filter((v) => v.mode === 'tahmin').every((v) => v.errors.length === 6)).toBe(true);
    expect(all.filter((v) => v.mode === 'dogrulama').every((v) => v.errors.length === 5)).toBe(true);
    for (const v of all) {
      for (const e of v.errors) {
        expect(Number.isFinite(e.metrics.mae)).toBe(true);
        expect(Number.isFinite(e.metrics.nrmsePct!)).toBe(true);
      }
    }
  });

  it('döngü enerjisi her döngü ve modda ±%5 içinde', () => {
    for (const v of all) expect(Math.abs(v.energy.diffPct), `${v.cycleType}/${v.mode}`).toBeLessThan(5);
  });

  it('gerilim, SOC ve sıcaklık hataları (gerileme koruması)', () => {
    for (const v of all) {
      const get = (k: string) => v.errors.find((e) => e.key === k)!.metrics;
      const tag = `${v.cycleType}/${v.mode}`;
      expect(get('voltage').rmse, tag).toBeLessThan(1.0);
      expect(get('soc').mae, tag).toBeLessThan(0.2);
      expect(get('motorTemp').rmse, tag).toBeLessThan(2.0);
      expect(get('inverterTemp').rmse, tag).toBeLessThan(1.5);
      expect(get('current').nrmsePct!, tag).toBeLessThan(5);
      expect(Math.abs(v.socEnd.simPct - v.socEnd.measuredPct), tag).toBeLessThan(0.3);
    }
  });

  it('doğrulama modunda (ölçülen tork girdi) akım hatası tahmin modundan küçük', () => {
    for (const c of cycles) {
      const t = validateCycle(LEAF_CALIBRATION, c, 'tahmin').errors.find((e) => e.key === 'current')!.metrics.rmse;
      const d = validateCycle(LEAF_CALIBRATION, c, 'dogrulama').errors.find((e) => e.key === 'current')!.metrics.rmse;
      expect(d).toBeLessThan(t);
    }
  });

  it('sıfıra yakın değerlerde klasik MAPE şişer, nRMSE şişmez (akım ve tork)', () => {
    const udds = all.find((v) => v.cycleType === 'UDDS' && v.mode === 'tahmin')!;
    const torque = udds.errors.find((e) => e.key === 'torque')!.metrics;
    expect(torque.mapePct!).toBeGreaterThan(30);
    expect(torque.nrmsePct!).toBeLessThan(10);
  });

  it('karşılaştırma deterministik', () => {
    const again = runLeafValidation(LEAF_CALIBRATION, cycles);
    expect(again.map((v) => v.energy.simWh)).toEqual(all.map((v) => v.energy.simWh));
  });
});
