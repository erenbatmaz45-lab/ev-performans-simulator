/**
 * Ölçüm–simülasyon hata ölçüleri.
 *
 *   MAE    = ort(|s − ö|)
 *   RMSE   = √ort((s − ö)²)
 *   MAPE   = ort(|s − ö| / |ö|)·100          ← klasik yüzde hata; ö ≈ 0 iken şişer
 *   wMAPE  = Σ|s − ö| / Σ|ö| · 100           ← büyüklükle ağırlıklı; ö ≈ 0 örnekleri şişirmez
 *   nRMSE  = RMSE / (maks(ö) − min(ö)) · 100 ← ölçüm aralığına göre normalize; sıfıra duyarsız
 *
 * MAPE yalnız ö tam sıfır olan örnekleri dışlar (bölme tanımsız); sıfıra YAKIN örnekler
 * bilerek dahil edilir ki klasik ölçünün neden yanıltıcı olabildiği görülsün.
 */
export interface ErrorMetrics {
  n: number;
  mae: number;
  rmse: number;
  /** Ortalama (sim − ölçüm). */
  bias: number;
  mapePct: number | null;
  /** MAPE hesabında ölçüm tam sıfır olduğu için dışlanan örnek sayısı. */
  mapeExcluded: number;
  wmapePct: number | null;
  nrmsePct: number | null;
  maxAbs: number;
  /** Ölçümün aralığı (maks − min). */
  range: number;
}

export function errorMetrics(actual: ArrayLike<number>, predicted: ArrayLike<number>): ErrorMetrics {
  const n = Math.min(actual.length, predicted.length);
  let sAbs = 0;
  let sSq = 0;
  let sErr = 0;
  let sPct = 0;
  let nPct = 0;
  let sAct = 0;
  let maxAbs = 0;
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < n; i++) {
    const a = actual[i];
    const e = predicted[i] - a;
    const ae = Math.abs(e);
    sAbs += ae;
    sSq += e * e;
    sErr += e;
    sAct += Math.abs(a);
    if (ae > maxAbs) maxAbs = ae;
    if (a < lo) lo = a;
    if (a > hi) hi = a;
    if (a !== 0) {
      sPct += ae / Math.abs(a);
      nPct++;
    }
  }
  const rmse = Math.sqrt(sSq / n);
  const range = hi - lo;
  return {
    n,
    mae: sAbs / n,
    rmse,
    bias: sErr / n,
    mapePct: nPct > 0 ? (sPct / nPct) * 100 : null,
    mapeExcluded: n - nPct,
    wmapePct: sAct > 0 ? (sAbs / sAct) * 100 : null,
    nrmsePct: range > 0 ? (rmse / range) * 100 : null,
    maxAbs,
    range,
  };
}

/** Tek sayılı karşılaştırma için yüzde fark. */
export function pctDiff(actual: number, predicted: number): number {
  return ((predicted - actual) / actual) * 100;
}
