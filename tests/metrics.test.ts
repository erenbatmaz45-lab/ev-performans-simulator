import { describe, expect, it } from 'vitest';
import { errorMetrics, mapeShareBelow, pctDiff } from '../src/physics/metrics';

describe('metrics', () => {
  it('MAE, RMSE, sapma ve aralık', () => {
    const m = errorMetrics([10, 20, 30, 40], [12, 18, 33, 40]);
    expect(m.n).toBe(4);
    expect(m.mae).toBeCloseTo((2 + 2 + 3 + 0) / 4, 9);
    expect(m.rmse).toBeCloseTo(Math.sqrt((4 + 4 + 9 + 0) / 4), 9);
    expect(m.bias).toBeCloseTo((2 - 2 + 3 + 0) / 4, 9);
    expect(m.range).toBe(30);
    expect(m.maxAbs).toBe(3);
    expect(m.nrmsePct).toBeCloseTo((m.rmse / 30) * 100, 9);
    expect(m.wmapePct).toBeCloseTo((7 / 100) * 100, 9);
    expect(m.mapePct).toBeCloseTo(((0.2 + 0.1 + 0.1 + 0) / 4) * 100, 9);
  });

  it('gerçek değer sıfıra yakınken klasik yüzde hata şişer; wMAPE ve nRMSE şişmez', () => {
    const actual = [0.01, 100, -100, 50];
    const predicted = [1.01, 101, -99, 51];
    const m = errorMetrics(actual, predicted);
    expect(m.mapePct!).toBeGreaterThan(2000);
    expect(m.wmapePct!).toBeLessThan(2);
    expect(m.nrmsePct!).toBeLessThan(1);
  });

  it('tam sıfır ölçümler MAPE hesabından dışlanır ve sayılır', () => {
    const m = errorMetrics([0, 0, 10], [1, -1, 11]);
    expect(m.mapeExcluded).toBe(2);
    expect(m.mapePct).toBeCloseTo(10, 9);
    const allZero = errorMetrics([0, 0], [1, 1]);
    expect(allZero.mapePct).toBeNull();
    expect(allZero.wmapePct).toBeNull();
    expect(allZero.nrmsePct).toBeNull();
  });

  it('eşikli MAPE yalnız |ölçüm| > %5·aralık olan örnekleri kullanır', () => {
    // aralık = 100 − (−100) = 200 → eşik 10; |0,01| ve |5| dışarıda kalır.
    const actual = [0.01, 5, 100, -100, 50];
    const predicted = [1.01, 7, 110, -95, 50];
    const m = errorMetrics(actual, predicted);
    expect(m.range).toBe(200);
    expect(m.mapeThrLimit).toBeCloseTo(10, 12);
    expect(m.mapeThrN).toBe(3);
    expect(m.mapeThrPct).toBeCloseTo(((0.1 + 0.05 + 0) / 3) * 100, 9);
    // Klasik MAPE değişmeden kalır ve şişer.
    expect(m.mapePct).toBeCloseTo(((100 + 0.4 + 0.1 + 0.05 + 0) / 5) * 100, 6);
    expect(m.mapePct!).toBeGreaterThan(m.mapeThrPct! * 100);
    // Eşik parametre olarak verilebilir; 0 → klasik MAPE ile aynı.
    expect(errorMetrics(actual, predicted, 0).mapeThrPct).toBeCloseTo(m.mapePct!, 9);
    // Ölçüm sıfırdan uzaksa (ör. gerilim) iki ölçü aynıdır.
    const v = errorMetrics([390, 395, 400], [391, 394, 402]);
    expect(v.mapeThrPct).toBeCloseTo(v.mapePct!, 12);
    expect(errorMetrics([0, 0], [1, 1]).mapeThrPct).toBeNull();
  });

  it('mapeShareBelow: klasik MAPE toplamının küçük ölçümlerden gelen payı', () => {
    // aralık 200, eşik %5 → 10. APE: 100 (0,01), 0,4 (5), 0,1, 0,05, 0 → toplam 100,55
    const s = mapeShareBelow([0.01, 5, 100, -100, 50], [1.01, 7, 110, -95, 50]);
    expect(s.sharePct).toBeCloseTo((100.4 / 100.55) * 100, 9);
    expect(s.samplePct).toBeCloseTo(40, 9);
    expect(mapeShareBelow([0, 0], [1, 1]).sharePct).toBe(0);
  });

  it('pctDiff', () => {
    expect(pctDiff(200, 210)).toBeCloseTo(5, 9);
  });
});
