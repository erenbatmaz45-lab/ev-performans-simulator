/**
 * Ölçüm–simülasyon hata ölçüleri.
 *
 *   MAE    = ort(|s − ö|)
 *   RMSE   = √ort((s − ö)²)
 *   MAPE   = ort(|s − ö| / |ö|)·100          ← klasik yüzde hata; ö ≈ 0 iken şişer
 *   MAPE_e = aynı ortalama, yalnız |ö| > e·(maks(ö) − min(ö)) olan örneklerde (e = %5)
 *   wMAPE  = Σ|s − ö| / Σ|ö| · 100           ← büyüklükle ağırlıklı; ö ≈ 0 örnekleri şişirmez
 *   nRMSE  = RMSE / (maks(ö) − min(ö)) · 100 ← ölçüm aralığına göre normalize; sıfıra duyarsız
 *
 * MAPE yalnız ö tam sıfır olan örnekleri dışlar (bölme tanımsız); sıfıra YAKIN örnekler
 * bilerek dahil edilir ki klasik ölçünün neden yanıltıcı olabildiği görülsün. Klasik MAPE
 * gizlenmez; eşikli MAPE onun yanında raporlanır.
 *
 * Eşik neden aralığın %5'i? Leaf verisinde örnekler |ö|/aralık oranına göre gruplanınca
 * (bkz. validation/errorAnalysis.ts, `docs/HATA-ANALIZI.md`) örnek başına yüzde hata %5'in
 * altında 1/|ö| gibi patlar (mutlak hata birkaç Nm / A iken ölçüm de o mertebededir), %5'in
 * üstünde ise ölçüm büyüdükçe aşağı yukarı sabit kalır. %10 seçilseydi otoyol (HWY) torkunda
 * örneklerin yarısından fazlası (tork çoğunlukla aralığın %5–10'unda) dışarıda kalırdı.
 * Gerilim, SOC ve sıcaklıklarda ölçüm sıfırdan uzak olduğundan eşikli MAPE klasik MAPE'ye eşittir.
 */
export const MAPE_THRESHOLD_FRACTION = 0.05;

export interface ErrorMetrics {
  n: number;
  mae: number;
  rmse: number;
  /** Ortalama (sim − ölçüm). */
  bias: number;
  mapePct: number | null;
  /** MAPE hesabında ölçüm tam sıfır olduğu için dışlanan örnek sayısı. */
  mapeExcluded: number;
  /** Eşikli MAPE: yalnız |ö| > eşik olan örnekler (null: hiç örnek kalmadı). */
  mapeThrPct: number | null;
  /** Eşikli MAPE'ye giren örnek sayısı. */
  mapeThrN: number;
  /** Mutlak eşik (sinyal biriminde) = MAPE_THRESHOLD_FRACTION × aralık. */
  mapeThrLimit: number;
  wmapePct: number | null;
  nrmsePct: number | null;
  maxAbs: number;
  /** Ölçümün aralığı (maks − min). */
  range: number;
}

export function errorMetrics(
  actual: ArrayLike<number>,
  predicted: ArrayLike<number>,
  thresholdFraction = MAPE_THRESHOLD_FRACTION,
): ErrorMetrics {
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
  // Eşikli MAPE: aralık bilindikten sonra ikinci geçiş.
  const limit = thresholdFraction * range;
  let sThr = 0;
  let nThr = 0;
  for (let i = 0; i < n; i++) {
    const a = actual[i];
    if (Math.abs(a) > limit && a !== 0) {
      sThr += Math.abs(predicted[i] - a) / Math.abs(a);
      nThr++;
    }
  }
  return {
    n,
    mae: sAbs / n,
    rmse,
    bias: sErr / n,
    mapePct: nPct > 0 ? (sPct / nPct) * 100 : null,
    mapeExcluded: n - nPct,
    mapeThrPct: nThr > 0 ? (sThr / nThr) * 100 : null,
    mapeThrN: nThr,
    mapeThrLimit: limit,
    wmapePct: sAct > 0 ? (sAbs / sAct) * 100 : null,
    nrmsePct: range > 0 ? (rmse / range) * 100 : null,
    maxAbs,
    range,
  };
}

/**
 * Klasik MAPE toplamının, |ölçüm| ≤ e·aralık olan örneklerden gelen payı (%) ve bu örneklerin
 * MAPE'ye giren örnekler içindeki oranı (%). Büyük bir klasik MAPE'nin kaynağını göstermek için.
 */
export function mapeShareBelow(
  actual: ArrayLike<number>,
  predicted: ArrayLike<number>,
  fraction = MAPE_THRESHOLD_FRACTION,
): { sharePct: number; samplePct: number } {
  const m = errorMetrics(actual, predicted);
  const lim = fraction * m.range;
  let all = 0;
  let below = 0;
  let nAll = 0;
  let nBelow = 0;
  for (let i = 0; i < m.n; i++) {
    const a = actual[i];
    if (a === 0) continue;
    const ape = Math.abs(predicted[i] - a) / Math.abs(a);
    all += ape;
    nAll++;
    if (Math.abs(a) <= lim) {
      below += ape;
      nBelow++;
    }
  }
  return { sharePct: all > 0 ? (below / all) * 100 : 0, samplePct: nAll > 0 ? (nBelow / nAll) * 100 : 0 };
}

/** Tek sayılı karşılaştırma için yüzde fark. */
export function pctDiff(actual: number, predicted: number): number {
  return ((predicted - actual) / actual) * 100;
}
