import { describe, expect, it } from 'vitest';
import { mapeShareBelow } from '../src/physics/metrics';
import { calibrate, LEGACY_CALIBRATION_OPTIONS, LEGACY_REGEN_FADE_MPS } from '../src/validation/calibrate';
import { loadLeafCycles, type LeafCycle } from '../src/validation/data';
import {
  accelAlignmentScan,
  apeByMagnitude,
  classifyPhase,
  lagScan,
  lossModelLoo,
  quantizationFloor,
  stopTorqueStats,
} from '../src/validation/errorAnalysis';
import { runLeafValidation, validateCycle } from '../src/validation/leafValidation';
import { LEAF_CALIBRATION } from '../src/vehicle/garage';

const cycles = loadLeafCycles();

function synthCycle(speedKph: number[], torqueNm: number[] = speedKph.map(() => 0)): LeafCycle {
  const n = speedKph.length;
  const z = new Array<number>(n).fill(0);
  return { key: 'X', label: 'X', type: 'X', ambientC: 20, t: speedKph.map((_, i) => i), speedKph, socPct: z, currentA: z, voltageV: z, torqueNm, rpm: z, motorTempC: z, inverterTempC: z };
}

describe('hata analizi: yardımcı fonksiyonlar', () => {
  it('apeByMagnitude: grup payları toplamı %100; küçük ölçümlü grup MAPE\'yi şişirir', () => {
    const actual = [0.1, 50, -100, 100];
    const predicted = [1.1, 55, -110, 100];
    const a = apeByMagnitude(actual, predicted);
    expect(a.range).toBe(200);
    expect(a.bins.reduce((s, b) => s + b.mapeSharePct, 0)).toBeCloseTo(100, 9);
    expect(a.bins.reduce((s, b) => s + b.n, 0)).toBe(4);
    const tiny = a.bins.find((b) => b.loPct === 0)!; // 0,1/200 = %0,05 → ilk grup
    expect(tiny.n).toBe(1);
    expect(tiny.binMapePct).toBeCloseTo(1000, 6);
    expect(tiny.mapeSharePct).toBeGreaterThan(95);
  });

  it('lagScan: kaydırılmış seride en küçük hata kaydırma kadar gecikmede', () => {
    const x = Array.from({ length: 60 }, (_, i) => Math.sin(i / 3) * 10);
    const shifted = x.map((_, i) => x[Math.max(0, i - 2)]); // sim, ölçümden 2 s geride
    const scan = lagScan(x, shifted, 3);
    const best = scan.reduce((b, r) => (r.rmse < b.rmse ? r : b));
    expect(best.lagS).toBe(2);
    expect(best.rmse).toBeCloseTo(0, 9);
  });

  it('quantizationFloor: tam sayıya yuvarlanmış seride çözünürlük 1, taban 1/√12', () => {
    const q = quantizationFloor([20, 20, 21, 21, 22, 23, 23, 24]);
    expect(q.resolution).toBe(1);
    expect(q.onGridPct).toBe(100);
    expect(q.range).toBe(4);
    expect(q.floorRmse).toBeCloseTo(1 / Math.sqrt(12), 12);
    expect(q.floorNrmsePct).toBeCloseTo((100 / Math.sqrt(12)) / 4, 9);
  });

  it('classifyPhase ve duruş torku sayımı', () => {
    const c = synthCycle([0, 0, 5, 20, 40, 40, 40, 20, 5, 0], [0, 0.5, 80, 60, 30, 10, 10, -40, -30, -2]);
    expect(classifyPhase(c, 0)).toBe('duruş');
    expect(classifyPhase(c, 2)).toBe('kalkış (v < 10 km/h)');
    expect(classifyPhase(c, 3)).toBe('hızlanma');
    expect(classifyPhase(c, 5)).toBe('sabit hız');
    expect(classifyPhase(c, 7)).toBe('yavaşlama');
    expect(classifyPhase(c, 8)).toBe('duruşa yaklaşma (v < 10 km/h)');
    expect(stopTorqueStats(c)).toEqual({ cycleType: 'X', stops: 3, exactZero: 1, small: 1, edge: 1 });
  });
});

describe('hata analizi: Leaf verisindeki bulgular (gerileme koruması)', () => {
  const all = runLeafValidation(LEAF_CALIBRATION, cycles);

  it('büyük klasik MAPE\'nin çoğu |ölçüm| ≤ %5·aralık örneklerinden gelir; eşikli MAPE küçüktür', () => {
    for (const type of ['UDDS', 'US06']) {
      const v = all.find((x) => x.cycleType === type && x.mode === 'tahmin')!;
      const t = v.errors.find((e) => e.key === 'torque')!.metrics;
      expect(t.mapePct!, type).toBeGreaterThan(40);
      expect(mapeShareBelow(v.measured.torqueNm, v.sim.motorTorqueNm).sharePct, type).toBeGreaterThan(75);
      expect(t.mapeThrPct!, type).toBeLessThan(20);
    }
  });

  it('zaman hizalaması: en küçük hata gecikme 0\'da; ivme için merkezi fark en iyisi', () => {
    for (const v of all) {
      const scan = lagScan(v.measured.currentA, v.sim.battCurrentA);
      expect(scan.reduce((b, r) => (r.rmse < b.rmse ? r : b)).lagS, `${v.cycleType}/${v.mode}`).toBe(0);
    }
    const acc = accelAlignmentScan(cycles);
    expect(acc.reduce((b, r) => (r.rmseN < b.rmseN ? r : b)).forwardWeight).toBe(0.5);
  });

  it('sıcaklık sensörü 1 °C çözünürlüklü; HWY inverter sıcaklığında taban nRMSE %10\'u geçer', () => {
    const hwy = cycles.find((c) => c.type === 'HWY')!;
    const q = quantizationFloor(hwy.inverterTempC);
    expect(q.resolution).toBe(1);
    expect(q.floorNrmsePct).toBeGreaterThan(10);
  });

  it('reddedilen ω² kayıp terimi: US06 dışarıdayken öğrenilemiyor, toplam dışarıdaki hata azalmıyor', () => {
    const rows = lossModelLoo(cycles);
    const eddy = rows.filter((r) => r.withEddy);
    const us06 = eddy.find((r) => r.heldOut === 'US06')!;
    const others = eddy.filter((r) => r.heldOut !== 'US06');
    for (const o of others) expect(us06.kEddy).toBeLessThan(0.1 * o.kEddy);
    const sumAbs = (w: boolean) => rows.filter((r) => r.withEddy === w).reduce((s, r) => s + Math.abs(r.predictedWh - r.measuredWh), 0);
    expect(sumAbs(true)).toBeGreaterThanOrEqual(sumAbs(false) * 0.98);
  });
});

describe('önceki model ve kabul ölçütü', () => {
  it('LEGACY seçenekleri önceki kalibrasyonu (sabit 2 m/s sönüm, şarj sınırı örnekleri dahil) yeniden üretir', () => {
    const legacy = calibrate(cycles, LEGACY_CALIBRATION_OPTIONS);
    expect(legacy.regen.fadeSpeedMps).toBe(LEGACY_REGEN_FADE_MPS);
    expect(legacy.regen.chargeLimitedExcluded).toBe(0);
    // Önceki kalibrasyon dosyasındaki pay (hata analizi turundan önce): 0,8733053119041556
    expect(legacy.regen.share).toBeCloseTo(0.8733053119041556, 12);
    // Rejenerasyon dışındaki adımlar değişmedi.
    expect(legacy.motor).toEqual(LEAF_CALIBRATION.motor);
    expect(legacy.thermal).toEqual(LEAF_CALIBRATION.thermal);
  });

  it('güncel model, dışarıda bırakılan HWY ve US06\'da tork ve akım RMSE\'sini düşürür (tahmin modu)', () => {
    for (const type of ['HWY', 'US06']) {
      const held = cycles.find((c) => c.type === type)!;
      const rest = cycles.filter((c) => c.key !== held.key);
      const oldV = validateCycle(calibrate(rest, LEGACY_CALIBRATION_OPTIONS), held, 'tahmin');
      const newV = validateCycle(calibrate(rest), held, 'tahmin');
      const get = (v: typeof oldV, k: string) => v.errors.find((e) => e.key === k)!.metrics.rmse;
      expect(get(newV, 'torque'), type).toBeLessThan(get(oldV, 'torque'));
      expect(get(newV, 'current'), type).toBeLessThan(get(oldV, 'current'));
    }
  });
});
