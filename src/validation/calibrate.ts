/**
 * Leaf e+ modelinin Argonne dinamometre verisinden kalibrasyonu.
 *
 * Her adım deterministiktir (doğrusal en küçük kareler ya da sabit başlangıçlı desen araması);
 * aynı veriyle her çalıştırmada aynı parametreler çıkar. Araç özellikleri (kütle, dişli, teker,
 * Cd·A, hücre sayısı) KALİBRE EDİLMEZ; Leaf'in yayımlanmış değerlerinden alınır.
 *
 * Adımlar ve veriden nasıl türedikleri:
 *  1. Yardımcı yük      : araç dururken (v < 0,1 km/h, |T| < 1 Nm) ortalama V·I.
 *  2. Kapasite          : SOC = a_döngü − (100/C)·Ah regresyonunun eğimi.
 *  3. Batarya           : V = a + b·SOC − R0·I − R1·I_f(τ); τ ızgarada taranır, en düşük RMSE seçilir.
 *                         (I_f: akımın τ zaman sabitli alçak geçiren süzülmüşü = RC kolu.)
 *  4. Motor kaybı       : V·I − T·ω − P_yardımcı − P_inverter(T) = kc·T²·f(T_sargı) + ki·ω + kp·|T|·ω
 *                         (negatif olmayan en küçük kareler; P_inverter literatürden.)
 *  5. Yol yükü          : tahrik örneklerinde T·G·η/r − ½ρCdA·v² = m_etkin·a + F0 + c1·v
 *                         → dönen kütle, Crr, c1. (Cd·A sabit; serbest uydurma yalnız karşılaştırma için.)
 *  6. Rejenerasyon      : frenleme örneklerinde −T = pay·|F_talep|·r·η/G; güç/tork tavanı = veride görülen en büyük.
 *                         Düşük hız sönüm hızı v_s (tork, v < v_s iken v/v_s ile çarpılır): 15 km/h altındaki
 *                         frenleme örneklerinde tork RMSE'sini en aza indiren ızgara değeri. (Önceden 2 m/s
 *                         varsayılıyordu; veri rejenerasyonun ~1 m/s altına kadar sürdüğünü gösterdi.)
 *                         Şarj sınırına dayanmış örnekler (isChargeLimitedSample) paya katılmaz; sınırın
 *                         belirgin görüldüğü en düşük SOC yalnız uyarı eşiği olarak kaydedilir.
 *  7. Isı               : ölçülen torkla sürülen ısıl ağın motor ve inverter sıcaklığı RMSE'sini
 *                         en aza indiren 8 parametre (desen araması).
 */
import { AIR_DENSITY, COPPER_TEMP_COEFF, G_ACCEL, KMH } from '../physics/constants';
import { copperCoeff } from '../physics/motor';
import { stepThermal } from '../physics/thermal';
import type { SimState } from '../physics/types';
import { leastSquares, nonNegLeastSquares, patternSearch } from '../physics/util';
import { buildDynoLeaf, LEAF_ASSUMPTIONS, LEAF_SPECS, type LeafCalibration } from '../vehicle/leaf';
import type { LeafCycle } from './data';

const G_OVER_R = LEAF_SPECS.gearRatio / LEAF_SPECS.wheelRadiusM;
const HALF_RHO_CDA = 0.5 * AIR_DENSITY * LEAF_SPECS.cd * LEAF_SPECS.frontalAreaM2;

/** Kalibrasyonda kullanılan (literatürden alınan) Si IGBT inverter kaybı. */
function inverterLossLit(torqueNm: number): number {
  const i = Math.abs(torqueNm) / LEAF_ASSUMPTIONS.ktNmPerA;
  return LEAF_ASSUMPTIONS.inverterLossLinWPerA * i + LEAF_ASSUMPTIONS.inverterLossQuadWPerA2 * i * i;
}

export function calibrateAux(cycles: LeafCycle[]): number {
  let s = 0;
  let n = 0;
  for (const c of cycles) {
    for (let i = 0; i < c.t.length; i++) {
      if (c.speedKph[i] < 0.1 && Math.abs(c.torqueNm[i]) < 1) {
        s += c.voltageV[i] * c.currentA[i];
        n++;
      }
    }
  }
  return s / n;
}

export function calibrateCapacity(cycles: LeafCycle[]): number {
  const X: number[][] = [];
  const y: number[] = [];
  cycles.forEach((c, ci) => {
    let ah = 0;
    for (let i = 0; i < c.t.length; i++) {
      if (i > 0) ah += (0.5 * (c.currentA[i] + c.currentA[i - 1]) * (c.t[i] - c.t[i - 1])) / 3600;
      const row = new Array<number>(cycles.length + 1).fill(0);
      row[ci] = 1;
      row[cycles.length] = ah;
      X.push(row);
      y.push(c.socPct[i]);
    }
  });
  const fit = leastSquares(X, y);
  return -100 / fit.coef[cycles.length];
}

const TAU_GRID = [0, 5, 10, 15, 20, 30, 40, 60, 80];

export function calibrateBattery(cycles: LeafCycle[]): LeafCalibration['battery'] {
  let best: { rmse: number; a: number; b: number; r0: number; r1: number; tau: number } | null = null;
  for (const tau of TAU_GRID) {
    const X: number[][] = [];
    const y: number[] = [];
    for (const c of cycles) {
      let iF = 0;
      for (let i = 0; i < c.t.length; i++) {
        if (tau > 0 && i > 0) {
          const al = Math.exp(-(c.t[i] - c.t[i - 1]) / tau);
          iF = c.currentA[i - 1] + (iF - c.currentA[i - 1]) * al;
        }
        X.push(tau > 0 ? [1, c.socPct[i], -c.currentA[i], -iF] : [1, c.socPct[i], -c.currentA[i]]);
        y.push(c.voltageV[i]);
      }
    }
    const fit = leastSquares(X, y);
    const r0 = fit.coef[2];
    const r1 = tau > 0 ? fit.coef[3] : 0;
    if (r0 <= 0 || r1 < 0) continue;
    if (!best || fit.rmse < best.rmse) best = { rmse: fit.rmse, a: fit.coef[0], b: fit.coef[1], r0, r1, tau };
  }
  if (!best) throw new Error('Batarya kalibrasyonu başarısız');
  let lo = Infinity;
  let hi = -Infinity;
  for (const c of cycles) {
    for (const s of c.socPct) {
      if (s < lo) lo = s;
      if (s > hi) hi = s;
    }
  }
  return {
    socLo: lo / 100,
    socHi: hi / 100,
    ocvPackAtLoV: best.a + best.b * lo,
    ocvPackAtHiV: best.a + best.b * hi,
    r0Ohm: best.r0,
    r1Ohm: best.r1,
    tau1S: best.tau,
    rmseV: best.rmse,
  };
}

export function calibrateMotorLoss(cycles: LeafCycle[], auxW: number): LeafCalibration['motor'] {
  let sT = 0;
  let nT = 0;
  for (const c of cycles) {
    for (const tm of c.motorTempC) {
      sT += tm;
      nT++;
    }
  }
  const tRef = sT / nT;
  const X: number[][] = [];
  const y: number[] = [];
  for (const c of cycles) {
    for (let i = 0; i < c.t.length; i++) {
      const w = c.speedKph[i] * KMH * G_OVER_R;
      const T = c.torqueNm[i];
      const loss = c.voltageV[i] * c.currentA[i] - T * w - auxW - inverterLossLit(T);
      X.push([T * T * (1 + COPPER_TEMP_COEFF * (c.motorTempC[i] - tRef)), w, Math.abs(T) * w]);
      y.push(loss);
    }
  }
  const fit = nonNegLeastSquares(X, y);
  return { kCopper: fit.coef[0], kIron: fit.coef[1], kLoad: fit.coef[2], copperRefTempC: tRef, rmseW: fit.rmse };
}

export function calibrateRoadLoad(cycles: LeafCycle[]): LeafCalibration['road'] {
  const eta = LEAF_ASSUMPTIONS.gearEfficiency;
  const X: number[][] = [];
  const y: number[] = [];
  const Xfree: number[][] = [];
  const yFree: number[] = [];
  for (const c of cycles) {
    for (let i = 1; i < c.t.length - 1; i++) {
      const v = c.speedKph[i] * KMH;
      const T = c.torqueNm[i];
      if (T <= 1 || v <= 1) continue;
      const a = ((c.speedKph[i + 1] - c.speedKph[i - 1]) * KMH) / (c.t[i + 1] - c.t[i - 1]);
      const fWheel = T * G_OVER_R * eta;
      X.push([a, 1, v]);
      y.push(fWheel - HALF_RHO_CDA * v * v);
      Xfree.push([a, 1, v, v * v]);
      yFree.push(fWheel);
    }
  }
  const fit = nonNegLeastSquares(X, y);
  const free = leastSquares(Xfree, yFree);
  const m = LEAF_SPECS.testWeightKg;
  return {
    rotatingMassKg: fit.coef[0] - m,
    crr: fit.coef[1] / (m * G_ACCEL),
    rollSpeedCoeffNPerMps: fit.coef[2],
    rmseN: fit.rmse,
    freeFitCdA: free.coef[3] / (0.5 * AIR_DENSITY),
  };
}

/**
 * Kalibrasyon seçenekleri. Varsayılan (boş) = güncel model. Seçenekler yalnız önce/sonra
 * karşılaştırması ve tek tek düzeltmelerin etkisini ölçmek içindir (scripts/report.ts):
 * hata analizi turundan önceki model `LEGACY_CALIBRATION_OPTIONS` ile aynı kodla yeniden üretilir.
 */
export interface CalibrationOptions {
  /** false → sönüm hızı veriden seçilmez, eski varsayım (2 m/s) kullanılır. */
  calibrateRegenFade?: boolean;
  /** false → şarj sınırına dayanmış frenleme örnekleri pay uydurmasından çıkarılmaz (eski hâl). */
  excludeChargeLimited?: boolean;
}

/** Hata analizi turundan önce kullanılan sabit sönüm hızı (m/s) — varsayımdı. */
export const LEGACY_REGEN_FADE_MPS = 2;

export const LEGACY_CALIBRATION_OPTIONS: Required<CalibrationOptions> = {
  calibrateRegenFade: false,
  excludeChargeLimited: false,
};

export function calibrateRegen(
  cycles: LeafCycle[],
  road: LeafCalibration['road'],
  opts: CalibrationOptions = {},
): LeafCalibration['regen'] {
  const useFade = opts.calibrateRegenFade ?? true;
  const useExclusion = opts.excludeChargeLimited ?? true;
  const eta = LEAF_ASSUMPTIONS.gearEfficiency;
  const m = LEAF_SPECS.testWeightKg;
  const mEff = m + road.rotatingMassKg;
  let pCap = 0;
  let tCap = 0;
  for (const c of cycles) {
    for (let i = 0; i < c.t.length; i++) {
      const w = c.speedKph[i] * KMH * G_OVER_R;
      const T = c.torqueNm[i];
      if (T < 0) {
        pCap = Math.max(pCap, -T * w);
        tCap = Math.max(tCap, -T);
      }
    }
  }
  let sxy = 0;
  let sxx = 0;
  let excluded = 0;
  for (const c of cycles) {
    for (let i = 1; i < c.t.length - 1; i++) {
      const v = c.speedKph[i] * KMH;
      if (v <= 3) continue;
      const a = ((c.speedKph[i + 1] - c.speedKph[i - 1]) * KMH) / (c.t[i + 1] - c.t[i - 1]);
      const force = mEff * a + road.crr * m * G_ACCEL + road.rollSpeedCoeffNPerMps * v + HALF_RHO_CDA * v * v;
      if (force >= -100) continue;
      const w = v * G_OVER_R;
      const x = (-force * eta) / G_OVER_R;
      const yv = -c.torqueNm[i];
      if (yv * w > 0.85 * pCap || yv > 0.85 * tCap) continue;
      if (useExclusion && isChargeLimitedSample(c, i)) {
        excluded++;
        continue;
      }
      sxy += x * yv;
      sxx += x * x;
    }
  }
  const share = Math.min(1, Math.max(0, sxy / sxx));
  const fade = calibrateRegenFade(cycles, road, share, pCap, tCap);
  if (!useFade) fade.fadeSpeedMps = LEGACY_REGEN_FADE_MPS;
  return {
    share,
    powerCapKw: pCap / 1000,
    torqueCapNm: tCap,
    chargeLimitedExcluded: excluded,
    chargeLimitOnsetSocPct: chargeLimitOnsetSocPct(cycles),
    ...fade,
  };
}

/** Bir döngüde şarj sınırının "belirgin" sayılması için işaretli örneklerin şarj örneklerine en az oranı. */
export const CHARGE_LIMIT_MIN_SHARE = 0.05;

/**
 * Batarya şarj sınırının veride belirgin görüldüğü en düşük SOC (%). Yalnız işaretli örneklerin
 * (isChargeLimitedSample) şarj örneklerinin (I ≤ −5 A) en az %5'i olduğu döngüler sayılır; böylece
 * başka döngülerdeki tekil işaretli örnekler eşiği aşağı çekmez. Model bu sınırı içermez; bu SOC'nin
 * üstünde başlayan simülasyonlarda frenleme kazancı iyimser olabilir (uyarı olarak gösterilir).
 * Hiçbir döngüde belirgin değilse null.
 */
export function chargeLimitOnsetSocPct(cycles: LeafCycle[]): number | null {
  let onset = Infinity;
  for (const c of cycles) {
    let charge = 0;
    let flagged = 0;
    let minSoc = Infinity;
    for (let i = 0; i < c.t.length; i++) {
      if (c.currentA[i] <= -5) charge++;
      if (isChargeLimitedSample(c, i)) {
        flagged++;
        minSoc = Math.min(minSoc, c.socPct[i]);
      }
    }
    if (charge > 0 && flagged / charge >= CHARGE_LIMIT_MIN_SHARE) onset = Math.min(onset, minSoc);
  }
  return Number.isFinite(onset) ? onset : null;
}

/**
 * Bataryanın şarj sınırına dayandığı frenleme örneği: şarj akımı (≥ 5 A) iki komşusuyla 1 A
 * içinde sabitken motor torku aynı 2 s içinde %10'dan fazla değişiyor. Böyle bir anda rejeneratif
 * torku sürücünün fren talebi değil BMS'in akım sınırı belirler (UDDS'de SOC %95'in üstünde
 * görülür); bu örnekler fren payı ve sönüm uydurmasına alınmaz. 1 A eşiği, akım ölçümünün
 * 0,5 A çözünürlüğünün iki katıdır.
 */
export function isChargeLimitedSample(c: LeafCycle, i: number): boolean {
  if (i < 1 || i >= c.t.length - 1) return false;
  const I = c.currentA[i];
  if (I > -5) return false;
  if (Math.abs(I - c.currentA[i - 1]) > 1 || Math.abs(I - c.currentA[i + 1]) > 1) return false;
  return Math.abs(c.torqueNm[i + 1] - c.torqueNm[i - 1]) > 0.1 * Math.abs(c.torqueNm[i]);
}

/** Sönüm hızı adayları (m/s). En küçüğü 0,25 m/s: 1 s örneklemeyle bunun altı ayırt edilemez. */
export const REGEN_FADE_GRID = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 2.5, 3];
/** Sönüm hızı uydurmasına giren örneklerin üst hız sınırı (m/s) = 15 km/h. */
export const REGEN_FADE_FIT_MAX_MPS = 15 * KMH;

/**
 * Düşük hız rejenerasyon sönüm hızı: 0,05 m/s < v < 15 km/h ve gereken kuvvet negatif olan
 * örneklerde, simülasyondaki rejenerasyon torku ifadesinin (pay, tavanlar, sönüm) ölçülen torka
 * en yakın olduğu ızgara değeri. Eşitlikte küçük olan seçilir (deterministik).
 */
export function calibrateRegenFade(
  cycles: LeafCycle[],
  road: LeafCalibration['road'],
  share: number,
  pCapW: number,
  tCapNm: number,
): Pick<LeafCalibration['regen'], 'fadeSpeedMps' | 'fadeScan' | 'fadeSamples'> {
  const eta = LEAF_ASSUMPTIONS.gearEfficiency;
  const m = LEAF_SPECS.testWeightKg;
  const mEff = m + road.rotatingMassKg;
  const samples: Array<{ v: number; want: number; T: number }> = [];
  for (const c of cycles) {
    for (let i = 1; i < c.t.length - 1; i++) {
      const v = c.speedKph[i] * KMH;
      if (v <= 0.05 || v >= REGEN_FADE_FIT_MAX_MPS) continue;
      const a = ((c.speedKph[i + 1] - c.speedKph[i - 1]) * KMH) / (c.t[i + 1] - c.t[i - 1]);
      const force = mEff * a + road.crr * m * G_ACCEL + road.rollSpeedCoeffNPerMps * v + HALF_RHO_CDA * v * v;
      if (force >= 0 || isChargeLimitedSample(c, i)) continue;
      const w = v * G_OVER_R;
      const want = Math.min((share * -force * eta) / G_OVER_R, tCapNm, pCapW / Math.max(w, 1));
      samples.push({ v, want, T: c.torqueNm[i] });
    }
  }
  const fadeScan = REGEN_FADE_GRID.map((vs) => {
    let sse = 0;
    for (const s of samples) {
      const model = -s.want * Math.min(1, s.v / vs);
      sse += (s.T - model) ** 2;
    }
    return { speedMps: vs, rmseNm: Math.sqrt(sse / Math.max(1, samples.length)) };
  });
  let best = fadeScan[0];
  for (const r of fadeScan) if (r.rmseNm < best.rmseNm) best = r;
  return { fadeSpeedMps: best.speedMps, fadeScan, fadeSamples: samples.length };
}

/** Isıl parametrelerin sırası (desen araması vektörü). */
const THERMAL_KEYS = [
  'cWindingJPerK',
  'rWindingStatorKPerW',
  'cStatorJPerK',
  'rStatorCoolantKPerW',
  'coolantHeatCapJPerK',
  'radiatorG0WPerK',
  'radiatorG1WPerKPerMps',
  'rSensorCoolantKPerW',
] as const;

/** Sabit başlangıç noktası ve fiziksel sınırlar (her çalıştırmada aynı). */
const THERMAL_START = [2000, 0.15, 6000, 0.014, 30000, 180, 2.5, 0.001];
const THERMAL_LOWER = [500, 0.01, 1000, 0.003, 8000, 50, 0.05, 1e-4];
const THERMAL_UPPER = [20000, 0.5, 60000, 0.1, 120000, 800, 30, 0.02];

function thermalFromVector(x: number[], rmseC: number): LeafCalibration['thermal'] {
  return {
    cWindingJPerK: x[0],
    rWindingStatorKPerW: x[1],
    cStatorJPerK: x[2],
    rStatorCoolantKPerW: x[3],
    coolantHeatCapJPerK: x[4],
    radiatorG0WPerK: x[5],
    radiatorG1WPerKPerMps: x[6],
    rSensorCoolantKPerW: x[7],
    rmseC,
  };
}

export function calibrateThermal(
  cycles: LeafCycle[],
  partial: Omit<LeafCalibration, 'thermal'>,
): LeafCalibration['thermal'] {
  const veh = buildDynoLeaf({ ...partial, thermal: thermalFromVector(THERMAL_START, 0) });
  // Örnek başına ısı girdilerinin sıcaklıktan bağımsız kısımlarını önceden hesapla.
  const pre = cycles.map((c) => {
    const n = c.t.length;
    const v = new Float64Array(n);
    const t2 = new Float64Array(n);
    const iron = new Float64Array(n);
    const inv = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      v[i] = c.speedKph[i] * KMH;
      const w = v[i] * G_OVER_R;
      const T = c.torqueNm[i];
      t2[i] = T * T;
      iron[i] = veh.motor.kIron * w + veh.motor.kLoad * Math.abs(T) * w;
      inv[i] = inverterLossLit(T);
    }
    return { c, v, t2, iron, inv };
  });
  const cost = (x: number[]): number => {
    veh.motor.cWindingJPerK = x[0];
    veh.motor.rWindingStatorKPerW = x[1];
    veh.motor.cStatorJPerK = x[2];
    veh.motor.rStatorCoolantKPerW = x[3];
    veh.cooling.coolantHeatCapJPerK = x[4];
    veh.cooling.radiatorG0WPerK = x[5];
    veh.cooling.radiatorG1WPerKPerMps = x[6];
    const rSens = x[7];
    let s = 0;
    let n = 0;
    for (const p of pre) {
      const c = p.c;
      const state: SimState = {
        soc: 0.9,
        vPol: 0,
        tWindingC: c.motorTempC[0],
        tStatorC: c.motorTempC[0],
        tCoolantC: c.inverterTempC[0],
        tBatteryC: c.ambientC,
        tBrakeC: c.ambientC,
      };
      for (let i = 0; i < c.t.length; i++) {
        const em = state.tWindingC - c.motorTempC[i];
        const ei = state.tCoolantC + rSens * p.inv[i] - c.inverterTempC[i];
        s += em * em + ei * ei;
        n += 2;
        if (i < c.t.length - 1) {
          stepThermal(
            veh,
            state,
            {
              copperW: copperCoeff(veh.motor, state.tWindingC) * p.t2[i],
              ironW: p.iron[i],
              inverterW: p.inv[i],
              batteryW: 0,
              brakeW: 0,
            },
            p.v[i],
            c.ambientC,
            c.t[i + 1] - c.t[i],
          );
        }
      }
    }
    return Math.sqrt(s / n);
  };
  const res = patternSearch(cost, THERMAL_START, {
    step: 0.3,
    minStep: 0.004,
    maxIter: 400,
    lower: THERMAL_LOWER,
    upper: THERMAL_UPPER,
  });
  return thermalFromVector(res.x, res.cost);
}

export { THERMAL_KEYS };

/** Bütün adımları sırayla çalıştırır. `opts` yalnız önce/sonra karşılaştırması içindir. */
export function calibrate(cycles: LeafCycle[], opts: CalibrationOptions = {}): LeafCalibration {
  const auxPowerW = calibrateAux(cycles);
  const capacityAh = calibrateCapacity(cycles);
  const battery = calibrateBattery(cycles);
  const motor = calibrateMotorLoss(cycles, auxPowerW);
  const road = calibrateRoadLoad(cycles);
  const regen = calibrateRegen(cycles, road, opts);
  const partial = { cycleKeys: cycles.map((c) => c.key), auxPowerW, capacityAh, battery, motor, road, regen };
  const thermal = calibrateThermal(cycles, partial);
  return { ...partial, thermal };
}
