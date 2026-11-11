import { describe, expect, it } from 'vitest';
import { errorMetrics, pctDiff } from '../src/physics/metrics';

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

  it('pctDiff', () => {
    expect(pctDiff(200, 210)).toBeCloseTo(5, 9);
  });
});
