/**
 * Stok araç: 2019 Nissan Leaf e+ (62 kWh).
 *
 * Her değer üç sınıftan birine aittir ve kaynağı burada yazılıdır:
 *   [ÖZELLİK]   Üreticinin / veri dosyasının yayımladığı araç özelliği.
 *   [VERİ]      Argonne dinamometre verisinden kalibre edildi (bkz. validation/calibrate.ts).
 *   [VARSAYIM]  Ölçüm yok; literatürdeki tipik değer ya da mühendislik varsayımı. Doğrulanmadı.
 */
import type { VehicleConfig } from '../physics/types';

/** [ÖZELLİK] Yayımlanmış araç değerleri. */
export const LEAF_SPECS = {
  /** Veri dosyası `vehicle_specs` — Argonne test ağırlığı (EPA ETW 4250 lb sınıfı). */
  testWeightKg: 1928,
  /** Veri dosyası `vehicle_specs`. */
  gearRatio: 8.139,
  wheelRadiusM: 0.3165,
  /** Boş ağırlık 1731 kg (arenaev.com / ev-database.org, Leaf e+ 62 kWh). */
  curbMassKg: 1731,
  /** Nissan ZE1 Leaf için yayımlanan sürtünme katsayısı ve yaygın alıntılanan ön alan. */
  cd: 0.28,
  frontalAreaM2: 2.276,
  /** 288 hücre, 96s3p, nominal 350 V (ev-database.org); Nissan'ın bildirdiği 176 Ah. */
  seriesCells: 96,
  nominalCapacityAh: 176,
  /** Kullanılabilir 59 kWh / nominal 62 kWh (ev-database.org). */
  usableFraction: 59 / 62,
  /** Motor: 160 kW, 340 Nm; hız sınırlayıcı 157 km/h (Nissan). */
  motorPowerKw: 160,
  motorTorqueNm: 340,
  speedLimiterKph: 157,
  wheelbaseM: 2.7,
  trackWidthM: 1.54,
  /** Yayımlanmış 0-100 km/h: 6,9 s (ev-database) ile 7,3 s (arenaev) arasında — çapraz kontrol için. */
  published0to100S: [6.9, 7.3] as const,
  /**
   * EPA etiket menzili, fueleconomy.gov "Total Range": 2019 Leaf SV/SL 62 kWh (araç no 41277) 215 mi ≈ 346 km,
   * 2019 Leaf 62 kWh / S Plus (araç no 41276) 226 mi ≈ 364 km. 2026-11-30'da kaynağından teyit edildi.
   * Yalnız çapraz kontrol için; kalibrasyonda kullanılmaz.
   */
  publishedEpaRangeKm: [346, 364] as const,
} as const;

/** [VARSAYIM] Ölçülmeyen, literatürden alınan stok değerler. */
export const LEAF_ASSUMPTIONS = {
  driverKg: 75,
  /** Tek kademeli iki aşamalı helisel redüktör + diferansiyel: tipik %96–98. */
  gearEfficiency: 0.97,
  /** Tork sabiti: 340 Nm ≈ 530 A rms (ORNL 2012 Leaf testi: 280 Nm ≈ 442 A rms → 0,63). */
  ktNmPerA: 0.64,
  /**
   * Si IGBT inverter kaybı (650–750 V sınıfı otomotiv modülü, 5 kHz, ~360 V bara):
   *   iletim ≈ 6·V0·Î/π + 1,5·r·Î²  (V0 ≈ 0,85 V, r ≈ 1,2 mΩ) → 2,30·I + 0,0036·I²
   *   anahtarlama ≈ 6·f·E_sw·(Î/π)/I_ref·(V/V_ref) (E_sw ≈ 57 mJ @ 450 A, 400 V) → 1,54·I
   */
  inverterLossLinWPerA: 3.84,
  inverterLossQuadWPerA2: 0.0036,
  inverterMaxPhaseA: 560,
  /** Jonksiyon–soğutucu toplam eşdeğer ısıl direnç (modül başına ~0,115 K/W, 6 anahtar). */
  inverterRJunctionKPerW: 0.018,
  inverterJunctionMaxC: 150,
  /** Motor donanım zarfı (fabrika yazılım sınırının bir miktar üstü; ölçüm yok). */
  motorHwTorqueNm: 360,
  motorHwPowerKw: 180,
  motorNominalVdc: 350,
  /** Nissan: 160 kW 4600–5800 rpm arasında; üstünde güç düşer. */
  motorFwCornerRpm: 5800,
  motorFwExponent: 0.75,
  /** 157 km/h ≈ 10 710 rpm gerektirir; devir sınırı bunun biraz üstü varsayıldı. */
  motorMaxRpm: 11000,
  motorRotorInertiaKgM2: 0.03,
  /** H sınıfı yalıtım (180 °C); güç düşürme 150 °C'de başlar varsayımı. */
  motorWindingDerateStartC: 150,
  motorWindingMaxC: 180,
  /** Hücre ~10 s tepe akımı ≈ 3,3C, sürekli ≈ 1,5C (enerji tipi NMC kese hücre sınıfı). */
  battPeakDischargeA: 580,
  battContDischargeA: 264,
  battPeakChargeA: 200,
  battVMinCell: 2.8,
  /** ~410 kg paket × ~900 J/kg·K etkin özgül ısı. */
  battHeatCapacityJPerK: 3.7e5,
  /** Pasif (fansız) paket: ortama ~12 W/K → zaman sabiti ≈ 8,5 saat. */
  battPassiveConductanceWPerK: 12,
  battTempDerateStartC: 48,
  battTempMaxC: 60,
  /** Fabrika BMS'i hücre tepe akımının ~%85'ine izin verir varsayımı. */
  bmsCurrentFraction: 0.85,
  /** Eko yaz lastiği, kuru asfalt. */
  tireMuPeak: 0.9,
  tireMuLateral: 0.88,
  cgHeightM: 0.52,
  frontWeightFraction: 0.58,
  /** Hafif kaldırma (hatchback gövde, tipik). */
  liftCoeffFront: 0.05,
  liftCoeffRear: 0.08,
  /** Açık diferansiyel: iki teker arasındaki ~%5 tutuş farkı kadar çekiş kaybı. */
  openDiffUtilization: 0.95,
  /** Ön diskler 283×28 mm havalandırmalı ≈ 7,5 kg × 2 × 480 J/kg·K. */
  brakeDiscHeatCapJPerK: 7200,
  brakeCoolingH0: 15,
  brakeCoolingH1: 2.5,
  brakeFadeStartC: 400,
  brakeFadeEndC: 650,
  brakeFadeMinFactor: 0.5,
  /** Fren sistemi ~1,15 g'ye kadar kuvvet üretebilir (ABS'ye ulaşmaya yeter). */
  brakeMaxDecelG: 1.15,
  gearMaxInputTorqueNm: 400,
} as const;

/** Genel NMC/grafit hücre OCV eğrisi [SOC, V] — [VARSAYIM] literatürdeki tipik eğri. */
export const GENERIC_NMC_OCV: ReadonlyArray<readonly [number, number]> = [
  [0.0, 3.0],
  [0.02, 3.3],
  [0.05, 3.43],
  [0.1, 3.5],
  [0.2, 3.59],
  [0.3, 3.64],
  [0.4, 3.68],
  [0.5, 3.73],
  [0.6, 3.8],
  [0.7, 3.89],
  [0.8, 3.98],
  [0.86, 4.04],
  [0.9, 4.08],
  [1.0, 4.19],
];

/** [VERİ] Dinamometre verisinden kalibre edilen değerler (calibrate.ts üretir). */
export interface LeafCalibration {
  cycleKeys: string[];
  /** Araç dururken ölçülen ortalama batarya gücü (W). */
  auxPowerW: number;
  /** SOC–Ah regresyonundan paket kapasitesi (Ah). */
  capacityAh: number;
  battery: {
    /** Ölçülen SOC penceresinin uçlarında paket OCV (V). */
    socLo: number;
    socHi: number;
    ocvPackAtLoV: number;
    ocvPackAtHiV: number;
    r0Ohm: number;
    r1Ohm: number;
    tau1S: number;
    rmseV: number;
  };
  motor: {
    kCopper: number;
    kIron: number;
    kLoad: number;
    copperRefTempC: number;
    rmseW: number;
  };
  road: {
    rotatingMassKg: number;
    crr: number;
    rollSpeedCoeffNPerMps: number;
    rmseN: number;
    /** Serbest bırakıldığında veriden çıkan Cd·A (m²) — yayımlanan değerle karşılaştırma için. */
    freeFitCdA: number;
  };
  regen: {
    share: number;
    powerCapKw: number;
    torqueCapNm: number;
    /** Şarj sınırına dayandığı için (akım sabit, tork değişiyor) pay uydurmasından çıkarılan örnek sayısı. */
    chargeLimitedExcluded: number;
    /** Şarj sınırının veride belirgin görüldüğü en düşük SOC (%); model bu sınırı içermez. Yoksa null. */
    chargeLimitOnsetSocPct: number | null;
    /** Düşük hız sönüm hızı (m/s): ızgara taramasında frenleme torku hatasını en aza indiren değer. */
    fadeSpeedMps: number;
    /** Izgaradaki her aday için düşük hız frenleme örneklerinde tork RMSE'si (Nm) — belgelemek için. */
    fadeScan: Array<{ speedMps: number; rmseNm: number }>;
    /** Taramaya giren örnek sayısı. */
    fadeSamples: number;
  };
  thermal: {
    cWindingJPerK: number;
    rWindingStatorKPerW: number;
    cStatorJPerK: number;
    rStatorCoolantKPerW: number;
    coolantHeatCapJPerK: number;
    radiatorG0WPerK: number;
    radiatorG1WPerKPerMps: number;
    rSensorCoolantKPerW: number;
    rmseC: number;
  };
}

/** OCV tablosu: ölçülen pencere veriden, altı genel NMC eğrisinden (pencere alt ucunda sürekli). */
export function buildOcvTable(cal: LeafCalibration['battery'], seriesCells: number): Array<readonly [number, number]> {
  const vLo = cal.ocvPackAtLoV / seriesCells;
  const vHi = cal.ocvPackAtHiV / seriesCells;
  const slope = (vHi - vLo) / (cal.socHi - cal.socLo);
  // Genel eğriyi pencere alt ucundaki ölçülen değere ölçekle.
  const genericAtLo = interpGeneric(cal.socLo);
  const k = vLo / genericAtLo;
  const table: Array<readonly [number, number]> = [];
  for (const [s, v] of GENERIC_NMC_OCV) {
    if (s < cal.socLo - 1e-9) table.push([s, v * k]);
  }
  table.push([cal.socLo, vLo]);
  table.push([cal.socHi, vHi]);
  table.push([1.0, Math.min(4.2, vHi + slope * (1 - cal.socHi))]);
  return table;
}

function interpGeneric(soc: number): number {
  for (let i = 1; i < GENERIC_NMC_OCV.length; i++) {
    const [s0, v0] = GENERIC_NMC_OCV[i - 1];
    const [s1, v1] = GENERIC_NMC_OCV[i];
    if (soc <= s1) return v0 + ((v1 - v0) * (soc - s0)) / (s1 - s0);
  }
  return GENERIC_NMC_OCV[GENERIC_NMC_OCV.length - 1][1];
}

/**
 * Kalibrasyondan stok Leaf e+ yapılandırmasını kurar.
 * @param baseMassKg  yol aracı için boş ağırlık + sürücü; dinamometre karşılaştırması için test ağırlığı
 */
export function buildLeaf(cal: LeafCalibration, baseMassKg: number, name: string): VehicleConfig {
  const S = LEAF_SPECS;
  const A = LEAF_ASSUMPTIONS;
  const r2 = S.wheelRadiusM * S.wheelRadiusM;
  const rotorEqKg = (A.motorRotorInertiaKgM2 * S.gearRatio * S.gearRatio) / r2;
  // [VERİ] toplam dönen kütleden rotor payı çıkarılır; kalan dört tekere bölünür.
  const wheelInertia = Math.max(0.2, ((cal.road.rotatingMassKg - rotorEqKg) * r2) / 4);
  return {
    name,
    chassis: {
      label: 'Stok gövde',
      baseMassKg,
      massDeltaKg: 0,
      wheelbaseM: S.wheelbaseM,
      trackWidthM: S.trackWidthM,
      cgHeightM: A.cgHeightM,
      frontWeightFraction: A.frontWeightFraction,
      drivenAxle: 'front',
    },
    battery: {
      label: 'Stok 62 kWh (AESC NMC, 96s3p, pasif soğutma)',
      seriesCells: S.seriesCells,
      capacityAh: cal.capacityAh,
      usableFraction: S.usableFraction,
      ocvTable: buildOcvTable(cal.battery, S.seriesCells),
      r0Ohm: cal.battery.r0Ohm,
      r1Ohm: cal.battery.r1Ohm,
      tau1S: cal.battery.tau1S,
      peakDischargeA: A.battPeakDischargeA,
      contDischargeA: A.battContDischargeA,
      peakChargeA: A.battPeakChargeA,
      vMinCell: A.battVMinCell,
      heatCapacityJPerK: A.battHeatCapacityJPerK,
      tempDerateStartC: A.battTempDerateStartC,
      tempMaxC: A.battTempMaxC,
      massDeltaKg: 0,
    },
    motor: {
      label: 'Stok EM57 (160 kW / 340 Nm)',
      peakTorqueNm: A.motorHwTorqueNm,
      peakPowerKw: A.motorHwPowerKw,
      nominalVdc: A.motorNominalVdc,
      fwCornerRpm: A.motorFwCornerRpm,
      fwExponent: A.motorFwExponent,
      maxRpm: A.motorMaxRpm,
      ktNmPerA: A.ktNmPerA,
      kCopper: cal.motor.kCopper,
      kIron: cal.motor.kIron,
      kLoad: cal.motor.kLoad,
      copperRefTempC: cal.motor.copperRefTempC,
      cWindingJPerK: cal.thermal.cWindingJPerK,
      rWindingStatorKPerW: cal.thermal.rWindingStatorKPerW,
      cStatorJPerK: cal.thermal.cStatorJPerK,
      rStatorCoolantKPerW: cal.thermal.rStatorCoolantKPerW,
      windingDerateStartC: A.motorWindingDerateStartC,
      windingMaxC: A.motorWindingMaxC,
      regenTorqueNm: cal.regen.torqueCapNm,
      rotorInertiaKgM2: A.motorRotorInertiaKgM2,
      massDeltaKg: 0,
    },
    inverter: {
      label: 'Stok Si IGBT',
      tech: 'Si IGBT',
      maxPhaseCurrentA: A.inverterMaxPhaseA,
      lossLinWPerA: A.inverterLossLinWPerA,
      lossQuadWPerA2: A.inverterLossQuadWPerA2,
      rSensorCoolantKPerW: cal.thermal.rSensorCoolantKPerW,
      rJunctionKPerW: A.inverterRJunctionKPerW,
      junctionMaxC: A.inverterJunctionMaxC,
      massDeltaKg: 0,
    },
    software: {
      label: 'Fabrika yazılımı',
      powerCapKw: S.motorPowerKw,
      torqueCapNm: S.motorTorqueNm,
      battCurrentFraction: A.bmsCurrentFraction,
      speedLimiterKph: S.speedLimiterKph,
      thermalMarginC: 0,
      regenShare: cal.regen.share,
      regenPowerCapKw: cal.regen.powerCapKw,
      regenFadeSpeedMps: cal.regen.fadeSpeedMps,
    },
    cooling: {
      label: 'Stok (motor/inverter sıvı, batarya pasif)',
      radiatorG0WPerK: cal.thermal.radiatorG0WPerK,
      radiatorG1WPerKPerMps: cal.thermal.radiatorG1WPerKPerMps,
      coolantHeatCapJPerK: cal.thermal.coolantHeatCapJPerK,
      motorJacketFactor: 1,
      battSink: 'ambient',
      battConductanceWPerK: A.battPassiveConductanceWPerK,
      chillerSetpointC: 25,
      chillerMaxW: 0,
      auxPowerW: 0,
      massDeltaKg: 0,
    },
    aero: {
      label: 'Stok gövde (Cd 0,28)',
      cd: S.cd,
      frontalAreaM2: S.frontalAreaM2,
      liftCoeffFront: A.liftCoeffFront,
      liftCoeffRear: A.liftCoeffRear,
      massDeltaKg: 0,
    },
    tires: {
      label: 'Stok 215/50R17 eko lastik',
      muPeak: A.tireMuPeak,
      muLateral: A.tireMuLateral,
      crr: cal.road.crr,
      rollSpeedCoeffNPerMps: cal.road.rollSpeedCoeffNPerMps,
      radiusM: S.wheelRadiusM,
      wheelInertiaKgM2: wheelInertia,
      massDeltaKg: 0,
    },
    gear: {
      label: 'Stok 8,139:1',
      ratio: S.gearRatio,
      efficiency: A.gearEfficiency,
      maxInputTorqueNm: A.gearMaxInputTorqueNm,
      massDeltaKg: 0,
    },
    diff: {
      label: 'Açık diferansiyel',
      type: 'open',
      straightUtilization: A.openDiffUtilization,
      torqueBiasRatio: 1,
      cornerSpeedFactor: 1,
      massDeltaKg: 0,
    },
    brakes: {
      label: 'Stok frenler',
      maxForceN: A.brakeMaxDecelG * 9.80665 * (S.curbMassKg + A.driverKg),
      discHeatCapJPerK: A.brakeDiscHeatCapJPerK,
      coolingH0WPerK: A.brakeCoolingH0,
      coolingH1WPerKPerMps: A.brakeCoolingH1,
      fadeStartC: A.brakeFadeStartC,
      fadeEndC: A.brakeFadeEndC,
      fadeMinFactor: A.brakeFadeMinFactor,
      massDeltaKg: 0,
    },
    auxPowerW: cal.auxPowerW,
  };
}

/** Yol aracı (modifiye tabanı): boş ağırlık + sürücü. */
export function buildStockLeaf(cal: LeafCalibration): VehicleConfig {
  return buildLeaf(cal, LEAF_SPECS.curbMassKg + LEAF_ASSUMPTIONS.driverKg, 'Stok Leaf e+');
}

/** Dinamometre karşılaştırması: aynı araç, Argonne test ağırlığıyla. */
export function buildDynoLeaf(cal: LeafCalibration): VehicleConfig {
  return buildLeaf(cal, LEAF_SPECS.testWeightKg, 'Leaf e+ (dinamometre, 1928 kg)');
}
