import { describe, expect, it } from 'vitest';
import { clamp, firstCrossing, interp1, leastSquares, nonNegLeastSquares, patternSearch } from '../src/physics/util';

describe('util', () => {
  it('interp1 doğrusal enterpolasyon yapar ve uçlarda sabit kalır', () => {
    const t = [
      [0, 0],
      [1, 10],
      [3, 30],
    ] as const;
    expect(interp1(t, 0.5)).toBeCloseTo(5);
    expect(interp1(t, 2)).toBeCloseTo(20);
    expect(interp1(t, -1)).toBe(0);
    expect(interp1(t, 9)).toBe(30);
  });

  it('clamp ve firstCrossing', () => {
    expect(clamp(5, 0, 3)).toBe(3);
    expect(firstCrossing([0, 1, 2], [0, 50, 150], 100)).toBeCloseTo(1.5);
    expect(firstCrossing([0, 1], [0, 50], 100)).toBeNull();
  });

  it('leastSquares bilinen katsayıları geri bulur', () => {
    const X: number[][] = [];
    const y: number[] = [];
    for (let i = 0; i < 50; i++) {
      X.push([1, i, i * i]);
      y.push(3 + 2 * i - 0.5 * i * i);
    }
    const f = leastSquares(X, y);
    expect(f.coef[0]).toBeCloseTo(3, 6);
    expect(f.coef[1]).toBeCloseTo(2, 6);
    expect(f.coef[2]).toBeCloseTo(-0.5, 6);
    expect(f.rmse).toBeLessThan(1e-6);
  });

  it('nonNegLeastSquares negatif katsayıyı sıfıra sabitler', () => {
    const X: number[][] = [];
    const y: number[] = [];
    for (let i = 1; i < 40; i++) {
      X.push([i, Math.sin(i)]);
      y.push(2 * i - 3 * Math.sin(i));
    }
    const f = nonNegLeastSquares(X, y);
    expect(f.coef[1]).toBe(0);
    expect(f.coef[0]).toBeGreaterThan(1.8);
  });

  it('patternSearch deterministik olarak en küçüğü bulur', () => {
    const cost = (x: number[]) => (x[0] - 3) ** 2 + (x[1] - 0.5) ** 2;
    const a = patternSearch(cost, [1, 1], { minStep: 1e-5, maxIter: 2000 });
    const b = patternSearch(cost, [1, 1], { minStep: 1e-5, maxIter: 2000 });
    expect(a.x[0]).toBeCloseTo(3, 2);
    expect(a.x[1]).toBeCloseTo(0.5, 2);
    expect(a.x).toEqual(b.x);
  });
});
