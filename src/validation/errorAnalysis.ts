/**
 * Hata kaynağı analizi: klasik MAPE'yi hangi örneklerin şişirdiği ve gerçek model hataları.
 *
 * Buradaki her sayı `docs/HATA-ANALIZI.md` belgesine (`npm run analiz`) ve Araba Testleri
 * ekranındaki açıklamalara koddan girer. Fonksiyonlar saf ve deterministiktir.
 *
 *  1. Büyüklüğe göre katkı   : örnekler |ölçüm| / ölçüm aralığı oranına göre gruplanır; her grubun
 *                              MAPE toplamındaki payı ve kendi içindeki yüzde hatası.
 *  2. Evrelere göre katkı     : duruş, kalkış, duruşa yaklaşma, hızlanma, sabit hız, yavaşlama.
 *  3. Zaman hizalaması        : simülasyon ±3 s kaydırılınca hata; ivme için geri / merkezi / ileri fark.
 *  4. Model hataları          : düşük hız rejenerasyonu, rejenerasyon payı ve batarya şarj sınırı.
 *  5. Denenen ama alınmayanlar: kayıp modeline ω² (girdap akımı) terimi; SOC'ye bağlı şarj tavanı.
 *  6. Sıcaklık                : sensör çözünürlüğünün nRMSE'ye koyduğu taban.
 */
import { AIR_DENSITY, COPPER_TEMP_COEFF, G_ACCEL, KMH } from '../physics/constants';
import { errorMetrics, mapeShareBelow } from '../physics/metrics';
import { leastSquares, nonNegLeastSquares } from '../physics/util';
import { LEAF_ASSUMPTIONS, LEAF_SPECS, type LeafCalibration } from '../vehicle/leaf';
import {
  calibrate,
  calibrateAux,
  calibrateRegen,
  calibrateRoadLoad,
  isChargeLimitedSample,
  LEGACY_CALIBRATION_OPTIONS,
  type CalibrationOptions,
} from './calibrate';
import type { LeafCycle } from './data';
import { validateCycle, type CycleValidation } from './leafValidation';

const G_OVER_R = LEAF_SPECS.gearRatio / LEAF_SPECS.wheelRadiusM;
const HALF_RHO_CDA = 0.5 * AIR_DENSITY * LEAF_SPECS.cd * LEAF_SPECS.frontalAreaM2;

// ---------------------------------------------------------------------------
// 1. Büyüklüğe göre katkı
// ---------------------------------------------------------------------------

/** |ölçüm| / aralık grup sınırları (%). Son grup üstten açıktır. */
export const MAGNITUDE_EDGES_PCT = [0, 0.5, 1, 2, 5, 10, 20, Infinity];

export interface MagnitudeBin {
  loPct: number;
  hiPct: number;
  /** Gruptaki örnek sayısı (ölçümü tam sıfır olanlar MAPE'ye girmediği için sayılmaz). */
  n: number;
  /** MAPE'ye giren örneklerin yüzde kaçı bu grupta. */
  samplePct: number;
  /** Klasik MAPE toplamının yüzde kaçı bu gruptan. */
  mapeSharePct: number;
  /** Grubun kendi içindeki ortalama yüzde hata. */
  binMapePct: number | null;
  /** Grubun ortalama mutlak hatası (sinyal biriminde). */
  mae: number | null;
}

export interface MagnitudeAnalysis {
  range: number;
  mapePct: number | null;
  /** Ölçümü tam sıfır olduğu için MAPE dışı kalan örnek sayısı. */
  zeros: number;
  bins: MagnitudeBin[];
  /** En büyük yüzde hatalı %1 ve %5 örneğin MAPE toplamındaki payı (%). */
  top1SharePct: number;
  top5SharePct: number;
  /** Örnek başına yüzde hatanın ortancası (%). */
  medianApePct: number;
}

export function apeByMagnitude(actual: ArrayLike<number>, predicted: ArrayLike<number>): MagnitudeAnalysis {
  const n = Math.min(actual.length, predicted.length);
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < n; i++) {
    lo = Math.min(lo, actual[i]);
    hi = Math.max(hi, actual[i]);
  }
  const range = hi - lo;
  const bins = MAGNITUDE_EDGES_PCT.slice(1).map((h, k) => ({ loPct: MAGNITUDE_EDGES_PCT[k], hiPct: h, n: 0, ape: 0, ae: 0 }));
  const apes: number[] = [];
  let total = 0;
  for (let i = 0; i < n; i++) {
    const a = actual[i];
    if (a === 0) continue;
    const ae = Math.abs(predicted[i] - a);
    const ape = ae / Math.abs(a);
    apes.push(ape);
    total += ape;
    const r = (Math.abs(a) / range) * 100;
    const b = bins.find((x) => r < x.hiPct)!;
    b.n++;
    b.ape += ape;
    b.ae += ae;
  }
  apes.sort((x, y) => y - x);
  const topShare = (p: number): number => {
    const k = Math.ceil(apes.length * p);
    let s = 0;
    for (let i = 0; i < k; i++) s += apes[i];
    return total > 0 ? (s / total) * 100 : 0;
  };
  const m = apes.length;
  const median = m === 0 ? NaN : m % 2 ? apes[(m - 1) / 2] : 0.5 * (apes[m / 2 - 1] + apes[m / 2]);
  return {
    range,
    mapePct: m > 0 ? (total / m) * 100 : null,
    zeros: n - m,
    bins: bins.map((b) => ({
      loPct: b.loPct,
      hiPct: b.hiPct,
      n: b.n,
      samplePct: m > 0 ? (b.n / m) * 100 : 0,
      mapeSharePct: total > 0 ? (b.ape / total) * 100 : 0,
      binMapePct: b.n > 0 ? (b.ape / b.n) * 100 : null,
      mae: b.n > 0 ? b.ae / b.n : null,
    })),
    top1SharePct: topShare(0.01),
    top5SharePct: topShare(0.05),
    medianApePct: median * 100,
  };
}

export { mapeShareBelow };

/** Eşik taraması: |ö| > e·aralık örneklerinde MAPE ve kalan örnek oranı. */
export const THRESHOLD_SWEEP = [0, 0.02, 0.05, 0.1, 0.2];

export function thresholdSweep(actual: ArrayLike<number>, predicted: ArrayLike<number>): Array<{ fraction: number; mapePct: number | null; keptPct: number }> {
  return THRESHOLD_SWEEP.map((e) => {
    const m = errorMetrics(actual, predicted, e);
    return { fraction: e, mapePct: m.mapeThrPct, keptPct: (m.mapeThrN / m.n) * 100 };
  });
}

// ---------------------------------------------------------------------------
// 2. Evrelere göre katkı
// ---------------------------------------------------------------------------

export const PHASES = ['duruş', 'kalkış (v < 10 km/h)', 'duruşa yaklaşma (v < 10 km/h)', 'hızlanma', 'sabit hız', 'yavaşlama'] as const;
export type Phase = (typeof PHASES)[number];

/** Merkezi fark ivmesi (m/s²), simülasyondakiyle aynı tanım. */
export function centralAccel(c: LeafCycle, i: number): number {
  const n = c.t.length;
  const i0 = Math.max(0, i - 1);
  const i1 = Math.min(n - 1, i + 1);
  return ((c.speedKph[i1] - c.speedKph[i0]) * KMH) / (c.t[i1] - c.t[i0]);
}

/**
 * Evre: duruş (v < 0,1 km/h); v < 10 km/h iken ivme ≥ 0 kalkış, < 0 duruşa yaklaşma;
 * üstünde ivme > 0,1 m/s² hızlanma, < −0,1 m/s² yavaşlama, arası sabit hız.
 */
export function classifyPhase(c: LeafCycle, i: number): Phase {
  const v = c.speedKph[i];
  const a = centralAccel(c, i);
  if (v < 0.1) return 'duruş';
  if (v < 10) return a >= 0 ? 'kalkış (v < 10 km/h)' : 'duruşa yaklaşma (v < 10 km/h)';
  if (a > 0.1) return 'hızlanma';
  if (a < -0.1) return 'yavaşlama';
  return 'sabit hız';
}

export interface PhaseRow {
  phase: Phase;
  n: number;
  mapeSharePct: number;
  phaseMapePct: number | null;
  mae: number;
  meanMeasured: number;
  meanSim: number;
}

export function phaseBreakdown(c: LeafCycle, actual: ArrayLike<number>, predicted: ArrayLike<number>): PhaseRow[] {
  const acc = new Map<Phase, { n: number; ape: number; nApe: number; ae: number; sm: number; ss: number }>();
  let total = 0;
  for (let i = 0; i < c.t.length; i++) {
    const p = classifyPhase(c, i);
    const r = acc.get(p) ?? { n: 0, ape: 0, nApe: 0, ae: 0, sm: 0, ss: 0 };
    const a = actual[i];
    const s = predicted[i];
    r.n++;
    r.ae += Math.abs(s - a);
    r.sm += a;
    r.ss += s;
    if (a !== 0) {
      const ape = Math.abs(s - a) / Math.abs(a);
      r.ape += ape;
      r.nApe++;
      total += ape;
    }
    acc.set(p, r);
  }
  return PHASES.filter((p) => acc.has(p)).map((p) => {
    const r = acc.get(p)!;
    return {
      phase: p,
      n: r.n,
      mapeSharePct: total > 0 ? (r.ape / total) * 100 : 0,
      phaseMapePct: r.nApe > 0 ? (r.ape / r.nApe) * 100 : null,
      mae: r.ae / r.n,
      meanMeasured: r.sm / r.n,
      meanSim: r.ss / r.n,
    };
  });
}

/** Duruştaki (v < 0,1 km/h) ölçülen tork: tam sıfır, 0 < |T| ≤ 1 Nm (gürültü), |T| > 1 Nm (kalkış/duruş kenarı). */
export interface StopTorqueStats {
  cycleType: string;
  stops: number;
  exactZero: number;
  small: number;
  edge: number;
}

export function stopTorqueStats(c: LeafCycle): StopTorqueStats {
  const r = { cycleType: c.type, stops: 0, exactZero: 0, small: 0, edge: 0 };
  for (let i = 0; i < c.t.length; i++) {
    if (c.speedKph[i] >= 0.1) continue;
    r.stops++;
    const a = Math.abs(c.torqueNm[i]);
    if (a === 0) r.exactZero++;
    else if (a <= 1) r.small++;
    else r.edge++;
  }
  return r;
}

// ---------------------------------------------------------------------------
// 3. Zaman hizalaması
// ---------------------------------------------------------------------------

/** sim[i + L] ile ölçüm[i] arasındaki RMSE (L = −maxLag..maxLag s); uçlardaki maxLag örnek atılır. */
export function lagScan(actual: ArrayLike<number>, predicted: ArrayLike<number>, maxLag = 3): Array<{ lagS: number; rmse: number }> {
  const n = Math.min(actual.length, predicted.length);
  const out: Array<{ lagS: number; rmse: number }> = [];
  for (let L = -maxLag; L <= maxLag; L++) {
    let sq = 0;
    let k = 0;
    for (let i = maxLag; i < n - maxLag; i++) {
      const e = predicted[i + L] - actual[i];
      sq += e * e;
      k++;
    }
    out.push({ lagS: L, rmse: Math.sqrt(sq / k) });
  }
  return out;
}

/**
 * İvme tanımının zaman hizalaması: tahrik örneklerinde (T > 1 Nm, v > 1 m/s)
 * T·G·η/r − ½ρCdA·v² = m·a + F0 + c1·v regresyonu, a = (1−w)·geri fark + w·ileri fark ile.
 * w = 0,5 merkezi farktır (simülasyonun kullandığı).
 */
export const ACCEL_WEIGHTS = [0, 0.25, 0.5, 0.75, 1];

export function accelAlignmentScan(cycles: LeafCycle[]): Array<{ forwardWeight: number; rmseN: number; massKg: number }> {
  const eta = LEAF_ASSUMPTIONS.gearEfficiency;
  return ACCEL_WEIGHTS.map((w) => {
    const X: number[][] = [];
    const y: number[] = [];
    for (const c of cycles) {
      for (let i = 1; i < c.t.length - 1; i++) {
        const v = c.speedKph[i] * KMH;
        const T = c.torqueNm[i];
        if (T <= 1 || v <= 1) continue;
        const back = ((c.speedKph[i] - c.speedKph[i - 1]) * KMH) / (c.t[i] - c.t[i - 1]);
        const fwd = ((c.speedKph[i + 1] - c.speedKph[i]) * KMH) / (c.t[i + 1] - c.t[i]);
        X.push([(1 - w) * back + w * fwd, 1, v]);
        y.push(T * G_OVER_R * eta - HALF_RHO_CDA * v * v);
      }
    }
    const fit = leastSquares(X, y);
    return { forwardWeight: w, rmseN: fit.rmse, massKg: fit.coef[0] };
  });
}

// ---------------------------------------------------------------------------
// 4. Model hataları: rejenerasyon
// ---------------------------------------------------------------------------

export const REGEN_SPEED_BANDS_KPH = [0, 2, 4, 6, 10, 15, 20, 30, 50, 80, 200];

export interface RegenBand {
  loKph: number;
  hiKph: number;
  n: number;
  /** Ortalama ölçülen tork (Nm, negatif). */
  measuredNm: number;
  /** Ortalama "tam rejenerasyon" talebi: gereken fren kuvvetinin tamamı motorla (Nm, negatif). */
  demandNm: number;
  /** ölçülen / talep. */
  ratio: number;
}

/** Frenleme (gereken kuvvet < 0) örneklerinde ölçülen tork / tam talep, hız bandına göre. */
export function regenRatioBySpeed(c: LeafCycle, road: LeafCalibration['road']): RegenBand[] {
  const eta = LEAF_ASSUMPTIONS.gearEfficiency;
  const m = LEAF_SPECS.testWeightKg;
  const mEff = m + road.rotatingMassKg;
  const out: RegenBand[] = [];
  for (let b = 0; b < REGEN_SPEED_BANDS_KPH.length - 1; b++) {
    const lo = REGEN_SPEED_BANDS_KPH[b];
    const hi = REGEN_SPEED_BANDS_KPH[b + 1];
    let n = 0;
    let sT = 0;
    let sD = 0;
    for (let i = 1; i < c.t.length - 1; i++) {
      const kph = c.speedKph[i];
      if (kph < Math.max(lo, 0.1) || kph >= hi) continue;
      const v = kph * KMH;
      const f = mEff * centralAccel(c, i) + road.crr * m * G_ACCEL + road.rollSpeedCoeffNPerMps * v + HALF_RHO_CDA * v * v;
      if (f >= 0) continue;
      n++;
      sT += c.torqueNm[i];
      sD += (f * eta) / G_OVER_R;
    }
    if (n > 0) out.push({ loKph: lo, hiKph: hi, n, measuredNm: sT / n, demandNm: sD / n, ratio: sT / sD });
  }
  return out;
}

export interface ChargeLimitEvidence {
  cycleType: string;
  socStartPct: number;
  socEndPct: number;
  /** Şarj sınırına dayanmış örneklerin görüldüğü en düşük SOC (%); örnek yoksa null. */
  limitedMinSocPct: number | null;
  /** Döngüde görülen en büyük şarj akımı (A, pozitif sayı). */
  maxChargeA: number;
  /** Şarj sınırına dayanmış örnek sayısı (bkz. isChargeLimitedSample). */
  limitedSamples: number;
  /** Bu örneklerdeki ortalama ölçülen şarj akımı (A). */
  limitedMeanA: number | null;
  /** Tahmin modunda bu örneklerin akım hata karelerinin toplamındaki payı (%). */
  sseSharePct: number;
  /** Rejenerasyon payı: bu döngü tek başına, şarj sınırı örnekleri dahil / hariç. */
  shareWith: number;
  shareWithout: number;
}

export function chargeLimitEvidence(c: LeafCycle, tahmin: CycleValidation, road: LeafCalibration['road']): ChargeLimitEvidence {
  let maxCharge = 0;
  let limited = 0;
  let sumI = 0;
  let sse = 0;
  let sseLim = 0;
  let minSoc = Infinity;
  for (let i = 0; i < c.t.length; i++) {
    maxCharge = Math.max(maxCharge, -c.currentA[i]);
    const e = tahmin.sim.battCurrentA[i] - c.currentA[i];
    sse += e * e;
    if (isChargeLimitedSample(c, i)) {
      limited++;
      sumI += -c.currentA[i];
      sseLim += e * e;
      minSoc = Math.min(minSoc, c.socPct[i]);
    }
  }
  return {
    cycleType: c.type,
    socStartPct: c.socPct[0],
    socEndPct: c.socPct[c.socPct.length - 1],
    limitedMinSocPct: Number.isFinite(minSoc) ? minSoc : null,
    maxChargeA: maxCharge,
    limitedSamples: limited,
    limitedMeanA: limited > 0 ? sumI / limited : null,
    sseSharePct: sse > 0 ? (sseLim / sse) * 100 : 0,
    shareWith: calibrateRegen([c], road, { excludeChargeLimited: false }).share,
    shareWithout: calibrateRegen([c], road, { excludeChargeLimited: true }).share,
  };
}

// ---------------------------------------------------------------------------
// 4b. Düzeltmelerin tek tek etkisi (kalibrasyon içi ve dışarıda bırakılan döngü)
// ---------------------------------------------------------------------------

export interface AblationVariant {
  key: string;
  label: string;
  opts: CalibrationOptions;
}

export const ABLATION_VARIANTS: AblationVariant[] = [
  { key: 'legacy', label: 'Önceki model', opts: LEGACY_CALIBRATION_OPTIONS },
  { key: 'fade', label: '+ sönüm hızı veriden', opts: { calibrateRegenFade: true, excludeChargeLimited: false } },
  { key: 'share', label: '+ şarj sınırı örnekleri paydan çıkarıldı', opts: { calibrateRegenFade: false, excludeChargeLimited: true } },
  { key: 'both', label: 'İkisi birlikte (güncel model)', opts: {} },
];

export interface AblationRow {
  variant: string;
  cycleType: string;
  /** 'ic' = kalibrasyon içi (üç döngüyle kalibre), 'loo' = bu döngü kalibrasyon dışında. */
  setting: 'ic' | 'loo';
  torqueMae: number;
  torqueRmse: number;
  torqueMapePct: number | null;
  torqueMapeThrPct: number | null;
  currentMae: number;
  currentRmse: number;
  currentMapePct: number | null;
  currentMapeThrPct: number | null;
  energyDiffPct: number;
  share: number;
  fadeSpeedMps: number;
}

/** Yalnız tahmin modu: rejenerasyon değişiklikleri doğrulama modunu etkilemez (tork ölçümden gelir). */
export function ablation(cycles: LeafCycle[]): AblationRow[] {
  const rows: AblationRow[] = [];
  for (const variant of ABLATION_VARIANTS) {
    const full = calibrate(cycles, variant.opts);
    for (const held of cycles) {
      const loo = calibrate(cycles.filter((c) => c.key !== held.key), variant.opts);
      for (const [setting, cal] of [['ic', full], ['loo', loo]] as const) {
        const v = validateCycle(cal, held, 'tahmin');
        const T = v.errors.find((e) => e.key === 'torque')!.metrics;
        const I = v.errors.find((e) => e.key === 'current')!.metrics;
        rows.push({
          variant: variant.key,
          cycleType: held.type,
          setting,
          torqueMae: T.mae,
          torqueRmse: T.rmse,
          torqueMapePct: T.mapePct,
          torqueMapeThrPct: T.mapeThrPct,
          currentMae: I.mae,
          currentRmse: I.rmse,
          currentMapePct: I.mapePct,
          currentMapeThrPct: I.mapeThrPct,
          energyDiffPct: v.energy.diffPct,
          share: cal.regen.share,
          fadeSpeedMps: cal.regen.fadeSpeedMps,
        });
      }
    }
  }
  return rows;
}

// ---------------------------------------------------------------------------
// 5. Denenen ama alınmayan: kayıp modeline ω² terimi
// ---------------------------------------------------------------------------

function inverterLossLit(torqueNm: number): number {
  const i = Math.abs(torqueNm) / LEAF_ASSUMPTIONS.ktNmPerA;
  return LEAF_ASSUMPTIONS.inverterLossLinWPerA * i + LEAF_ASSUMPTIONS.inverterLossQuadWPerA2 * i * i;
}

export interface LossLooRow {
  withEddy: boolean;
  heldOut: string;
  /** Dışarıda bırakılan döngüde ölçülen ve kalan iki döngüden kalibre edilen kayıp modelinin verdiği kayıp enerjisi (Wh). */
  measuredWh: number;
  predictedWh: number;
  rmseW: number;
  kIron: number;
  kEddy: number;
}

/**
 * Kalibrasyon adım 4'ün (kayıp regresyonu) bir döngüyü dışarıda bırakan sınaması; model
 * yapısına ω² (girdap akımı) terimi eklenince ve eklenmeyince. Tam simülasyon gerekmez:
 * hedef, doğrulama modundaki kayıp = V·I − T·ω − yardımcı − inverter kaybıdır.
 */
export function lossModelLoo(cycles: LeafCycle[]): LossLooRow[] {
  const out: LossLooRow[] = [];
  for (const withEddy of [false, true]) {
    for (const held of cycles) {
      const train = cycles.filter((c) => c.key !== held.key);
      const aux = calibrateAux(train);
      let sT = 0;
      let nT = 0;
      for (const c of train) {
        for (const x of c.motorTempC) {
          sT += x;
          nT++;
        }
      }
      const tRef = sT / nT;
      const build = (cs: LeafCycle[]) => {
        const X: number[][] = [];
        const y: number[] = [];
        for (const c of cs) {
          for (let i = 0; i < c.t.length; i++) {
            const w = c.speedKph[i] * KMH * G_OVER_R;
            const T = c.torqueNm[i];
            const row = [T * T * (1 + COPPER_TEMP_COEFF * (c.motorTempC[i] - tRef)), w, Math.abs(T) * w];
            if (withEddy) row.push(w * w);
            X.push(row);
            y.push(c.voltageV[i] * c.currentA[i] - T * w - aux - inverterLossLit(T));
          }
        }
        return { X, y };
      };
      const tr = build(train);
      const fit = nonNegLeastSquares(tr.X, tr.y);
      const te = build([held]);
      let pm = 0;
      let pp = 0;
      let sq = 0;
      te.X.forEach((r, i) => {
        let p = 0;
        for (let k = 0; k < r.length; k++) p += r[k] * fit.coef[k];
        pm += te.y[i];
        pp += p;
        sq += (p - te.y[i]) ** 2;
      });
      out.push({
        withEddy,
        heldOut: held.type,
        measuredWh: pm / 3600,
        predictedWh: pp / 3600,
        rmseW: Math.sqrt(sq / te.y.length),
        kIron: fit.coef[1],
        kEddy: withEddy ? fit.coef[3] : 0,
      });
    }
  }
  return out;
}

/** Motor devri bantları (rpm) — doğrulama modundaki güç sapmasının devirle değişimi için. */
export const RPM_BANDS = [0, 50, 2000, 4000, 6000, 7500, Infinity];

export interface LossBiasRow {
  cycleType: string;
  loRpm: number;
  hiRpm: number;
  n: number;
  /** Ortalama (sim − ölçüm) batarya gücü (W); doğrulama modunda tork ölçümden geldiği için kayıp modelinin sapmasıdır. */
  meanBiasW: number;
}

export function lossBiasByRpm(validations: CycleValidation[]): LossBiasRow[] {
  const out: LossBiasRow[] = [];
  for (const v of validations.filter((x) => x.mode === 'dogrulama')) {
    for (let b = 0; b < RPM_BANDS.length - 1; b++) {
      let n = 0;
      let s = 0;
      for (let i = 0; i < v.measured.t.length; i++) {
        const rpm = v.sim.motorRpm[i];
        if (rpm < RPM_BANDS[b] || rpm >= RPM_BANDS[b + 1]) continue;
        n++;
        s += v.sim.battCurrentA[i] * v.sim.battVoltageV[i] - v.measured.currentA[i] * v.measured.voltageV[i];
      }
      if (n > 0) out.push({ cycleType: v.cycleType, loRpm: RPM_BANDS[b], hiRpm: RPM_BANDS[b + 1], n, meanBiasW: s / n });
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// 6. Sıcaklık: sensör çözünürlüğünün tabanı
// ---------------------------------------------------------------------------

export interface QuantizationFloor {
  /** Ardışık örnekler arasındaki en sık sıfır olmayan adım (sinyal biriminde) = çözünürlük tahmini. */
  resolution: number;
  /** Değerlerin yüzde kaçı çözünürlüğün tam katı. */
  onGridPct: number;
  range: number;
  /** Yalnız yuvarlamanın getirdiği RMSE: çözünürlük / √12. */
  floorRmse: number;
  /** Bu RMSE'nin aralığa oranı (%): mükemmel bir model bile bunun altına inemez. */
  floorNrmsePct: number;
}

export function quantizationFloor(series: ArrayLike<number>): QuantizationFloor {
  const steps = new Map<number, number>();
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < series.length; i++) {
    lo = Math.min(lo, series[i]);
    hi = Math.max(hi, series[i]);
    if (i > 0) {
      const d = Math.round(Math.abs(series[i] - series[i - 1]) * 1000) / 1000;
      if (d > 0) steps.set(d, (steps.get(d) ?? 0) + 1);
    }
  }
  let res = 0;
  let best = -1;
  for (const [d, k] of [...steps.entries()].sort((a, b) => a[0] - b[0])) {
    if (k > best) {
      best = k;
      res = d;
    }
  }
  let on = 0;
  for (let i = 0; i < series.length; i++) {
    const q = series[i] / res;
    if (Math.abs(q - Math.round(q)) < 1e-6) on++;
  }
  const range = hi - lo;
  const floorRmse = res / Math.sqrt(12);
  return {
    resolution: res,
    onGridPct: (on / series.length) * 100,
    range,
    floorRmse,
    floorNrmsePct: range > 0 ? (floorRmse / range) * 100 : NaN,
  };
}

// ---------------------------------------------------------------------------
// Toplu analiz
// ---------------------------------------------------------------------------

export interface SignalMagnitude {
  cycleType: string;
  mode: 'tahmin' | 'dogrulama';
  signal: 'torque' | 'current';
  label: string;
  analysis: MagnitudeAnalysis;
  sweep: ReturnType<typeof thresholdSweep>;
  phases: PhaseRow[];
  lag: Array<{ lagS: number; rmse: number }>;
}

export interface ErrorAnalysis {
  signals: SignalMagnitude[];
  accel: ReturnType<typeof accelAlignmentScan>;
  regenBands: Array<{ cycleType: string; bands: RegenBand[] }>;
  fadeScan: LeafCalibration['regen']['fadeScan'];
  fadeSpeedMps: number;
  fadeSamples: number;
  chargeLimit: ChargeLimitEvidence[];
  ablation: AblationRow[];
  lossLoo: LossLooRow[];
  lossBias: LossBiasRow[];
  stops: StopTorqueStats[];
  /** Tahmin modunda önceki ve güncel modelin evre tabloları (rejenerasyon düzeltmelerinin nereye dokunduğu). */
  phaseCompare: Array<{ cycleType: string; signal: 'torque' | 'current'; label: string; before: PhaseRow[]; after: PhaseRow[] }>;
  temps: Array<{ cycleType: string; signal: 'motorTemp' | 'inverterTemp'; label: string; floor: QuantizationFloor; nrmsePct: number | null; mae: number }>;
  share: number;
  chargeLimitedExcluded: number;
}

export function buildErrorAnalysis(cal: LeafCalibration, cycles: LeafCycle[], validations: CycleValidation[]): ErrorAnalysis {
  const signals: SignalMagnitude[] = [];
  for (const v of validations) {
    const c = v.measured;
    const pairs: Array<['torque' | 'current', string, number[], number[]]> = [];
    if (v.mode === 'tahmin') pairs.push(['torque', 'Motor torku', c.torqueNm, v.sim.motorTorqueNm]);
    pairs.push(['current', 'Batarya akımı', c.currentA, v.sim.battCurrentA]);
    for (const [signal, label, meas, sim] of pairs) {
      signals.push({
        cycleType: v.cycleType,
        mode: v.mode,
        signal,
        label,
        analysis: apeByMagnitude(meas, sim),
        sweep: thresholdSweep(meas, sim),
        phases: phaseBreakdown(c, meas, sim),
        lag: lagScan(meas, sim),
      });
    }
  }
  const road = calibrateRoadLoad(cycles);
  const legacy = calibrate(cycles, LEGACY_CALIBRATION_OPTIONS);
  const phaseCompare: ErrorAnalysis['phaseCompare'] = [];
  for (const c of cycles) {
    const before = validateCycle(legacy, c, 'tahmin');
    const after = validations.find((v) => v.cycleKey === c.key && v.mode === 'tahmin')!;
    phaseCompare.push(
      { cycleType: c.type, signal: 'torque', label: 'Motor torku', before: phaseBreakdown(c, c.torqueNm, before.sim.motorTorqueNm), after: phaseBreakdown(c, c.torqueNm, after.sim.motorTorqueNm) },
      { cycleType: c.type, signal: 'current', label: 'Batarya akımı', before: phaseBreakdown(c, c.currentA, before.sim.battCurrentA), after: phaseBreakdown(c, c.currentA, after.sim.battCurrentA) },
    );
  }
  const temps: ErrorAnalysis['temps'] = [];
  for (const v of validations.filter((x) => x.mode === 'dogrulama')) {
    for (const key of ['motorTemp', 'inverterTemp'] as const) {
      const e = v.errors.find((x) => x.key === key)!;
      const series = key === 'motorTemp' ? v.measured.motorTempC : v.measured.inverterTempC;
      temps.push({ cycleType: v.cycleType, signal: key, label: e.label, floor: quantizationFloor(series), nrmsePct: e.metrics.nrmsePct, mae: e.metrics.mae });
    }
  }
  return {
    signals,
    accel: accelAlignmentScan(cycles),
    regenBands: cycles.map((c) => ({ cycleType: c.type, bands: regenRatioBySpeed(c, road) })),
    fadeScan: cal.regen.fadeScan,
    fadeSpeedMps: cal.regen.fadeSpeedMps,
    fadeSamples: cal.regen.fadeSamples,
    chargeLimit: cycles.map((c) => chargeLimitEvidence(c, validations.find((v) => v.cycleKey === c.key && v.mode === 'tahmin')!, road)),
    ablation: ablation(cycles),
    lossLoo: lossModelLoo(cycles),
    lossBias: lossBiasByRpm(validations),
    stops: cycles.map(stopTorqueStats),
    phaseCompare,
    temps,
    share: cal.regen.share,
    chargeLimitedExcluded: cal.regen.chargeLimitedExcluded,
  };
}
