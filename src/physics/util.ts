export function clamp(x: number, lo: number, hi: number): number {
  return x < lo ? lo : x > hi ? hi : x;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Sıralı (x artan) tablo üzerinde doğrusal enterpolasyon; uçlarda sabit tutar. */
export function interp1(table: ReadonlyArray<readonly [number, number]>, x: number): number {
  const n = table.length;
  if (n === 0) return NaN;
  if (x <= table[0][0]) return table[0][1];
  if (x >= table[n - 1][0]) return table[n - 1][1];
  let lo = 0;
  let hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (table[mid][0] <= x) lo = mid;
    else hi = mid;
  }
  const [x0, y0] = table[lo];
  const [x1, y1] = table[hi];
  return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
}

/** Bir zaman serisinde `ys` değerinin `target`'ı ilk geçtiği anı doğrusal enterpolasyonla bulur. */
export function firstCrossing(ts: ArrayLike<number>, ys: ArrayLike<number>, target: number): number | null {
  for (let i = 1; i < ts.length; i++) {
    if (ys[i - 1] < target && ys[i] >= target) {
      const f = (target - ys[i - 1]) / (ys[i] - ys[i - 1]);
      return ts[i - 1] + f * (ts[i] - ts[i - 1]);
    }
  }
  return null;
}

/** Doğrusal en küçük kareler (normal denklemler + kısmi pivotlu Gauss). Deterministik. */
export function leastSquares(X: number[][], y: number[]): { coef: number[]; rmse: number; r2: number } {
  const n = X[0].length;
  const A: number[][] = Array.from({ length: n }, () => new Array<number>(n).fill(0));
  const b = new Array<number>(n).fill(0);
  for (let i = 0; i < X.length; i++) {
    const row = X[i];
    for (let j = 0; j < n; j++) {
      b[j] += row[j] * y[i];
      for (let k = 0; k < n; k++) A[j][k] += row[j] * row[k];
    }
  }
  for (let i = 0; i < n; i++) {
    let p = i;
    for (let r = i + 1; r < n; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r;
    [A[i], A[p]] = [A[p], A[i]];
    [b[i], b[p]] = [b[p], b[i]];
    for (let r = i + 1; r < n; r++) {
      const f = A[r][i] / A[i][i];
      for (let k = i; k < n; k++) A[r][k] -= f * A[i][k];
      b[r] -= f * b[i];
    }
  }
  const coef = new Array<number>(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    let s = b[i];
    for (let k = i + 1; k < n; k++) s -= A[i][k] * coef[k];
    coef[i] = s / A[i][i];
  }
  let sse = 0;
  let sst = 0;
  const my = y.reduce((a, v) => a + v, 0) / y.length;
  for (let i = 0; i < X.length; i++) {
    let p = 0;
    for (let j = 0; j < n; j++) p += X[i][j] * coef[j];
    sse += (y[i] - p) ** 2;
    sst += (y[i] - my) ** 2;
  }
  return { coef, rmse: Math.sqrt(sse / X.length), r2: sst > 0 ? 1 - sse / sst : 1 };
}

/**
 * Negatif olmayan en küçük kareler: negatif çıkan katsayıyı sıfıra sabitleyip yeniden çözer.
 * (Küçük problemler için yeterli, deterministik aktif-küme yaklaşımı.)
 */
export function nonNegLeastSquares(X: number[][], y: number[]): { coef: number[]; rmse: number; r2: number } {
  const n = X[0].length;
  const active = new Array<boolean>(n).fill(true);
  for (let iter = 0; iter < n; iter++) {
    const idx = active.map((a, i) => (a ? i : -1)).filter((i) => i >= 0);
    if (idx.length === 0) break;
    const fit = leastSquares(X.map((r) => idx.map((i) => r[i])), y);
    let worst = -1;
    let worstVal = 0;
    fit.coef.forEach((c, k) => {
      if (c < worstVal) {
        worstVal = c;
        worst = idx[k];
      }
    });
    if (worst < 0) {
      const coef = new Array<number>(n).fill(0);
      idx.forEach((i, k) => (coef[i] = fit.coef[k]));
      return { coef, rmse: fit.rmse, r2: fit.r2 };
    }
    active[worst] = false;
  }
  return { coef: new Array<number>(n).fill(0), rmse: NaN, r2: NaN };
}

/**
 * Deterministik koordinat-desen araması (çarpımsal adımlar). Rastgelelik içermez;
 * aynı girdiyle her zaman aynı sonucu verir.
 */
export function patternSearch(
  cost: (x: number[]) => number,
  x0: number[],
  opts: { step?: number; minStep?: number; maxIter?: number; lower?: number[]; upper?: number[] } = {},
): { x: number[]; cost: number; iterations: number } {
  const step0 = opts.step ?? 0.3;
  const minStep = opts.minStep ?? 2e-3;
  const maxIter = opts.maxIter ?? 600;
  let x = x0.slice();
  let fx = cost(x);
  let st = step0;
  let it = 0;
  for (; it < maxIter; it++) {
    let improved = false;
    for (let j = 0; j < x.length; j++) {
      for (const sgn of [1, -1]) {
        const xn = x.slice();
        xn[j] *= 1 + sgn * st;
        if (opts.lower && xn[j] < opts.lower[j]) xn[j] = opts.lower[j];
        if (opts.upper && xn[j] > opts.upper[j]) xn[j] = opts.upper[j];
        if (xn[j] === x[j]) continue;
        const fn = cost(xn);
        if (fn < fx) {
          x = xn;
          fx = fn;
          improved = true;
        }
      }
    }
    if (!improved) {
      st /= 2;
      if (st < minStep) break;
    }
  }
  return { x, cost: fx, iterations: it };
}
