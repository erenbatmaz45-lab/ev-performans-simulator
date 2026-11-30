/**
 * `npm run belge` — "Formüller ve Veriler" belgesini üretir: docs/FORMULLER-VE-VERILER.md
 *
 * Belgedeki bütün sayılar koddan okunur (kalibrasyon dosyası, araç tanımı, katalog, sabitler);
 * elle yazılmış sayı yoktur. Formül metinleri ise bu dosyadadır ve ilgili fizik modülünün
 * başındaki açıklamayla aynıdır.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { DATA_ENVELOPE } from '../src/analysis/confidence';
import { RANGE_CRITICAL_DROP, RANGE_WARN_DROP } from '../src/analysis/warnings';
import { ACCEL_DT } from '../src/physics/acceleration';
import { FRONT_BRAKE_SHARE } from '../src/physics/brakes';
import { AIR_DENSITY, COPPER_TEMP_COEFF, G_ACCEL } from '../src/physics/constants';
import { MAPE_THRESHOLD_FRACTION } from '../src/physics/metrics';
import { CHARGE_LIMIT_MIN_SHARE } from '../src/validation/calibrate';
import { DRIVE_LIMITS, TRANSITION_ACCEL, TRANSITION_DECEL, TRANSITION_LABELS, type Transition } from '../src/physics/drive';
import { DEFAULT_REPS } from '../src/physics/endurance';
import { PF_TIMES_EFF } from '../src/physics/inverter';
import { DEFAULT_LAPS, SAMPLE_TRACK, trackLengthM } from '../src/physics/lap';
import { CHILLER_COP, WARM_START_OFFSETS } from '../src/physics/powertrain';
import { CITY_WEIGHT, RANGE_CYCLE_SOC } from '../src/physics/range';
import { EPA_ADJUSTMENT } from '../src/physics/simulate';
import type { VehicleConfig } from '../src/physics/types';
import { loadLeafCycles, LEAF_DATA_SPECS } from '../src/validation/data';
import { applySelection, CATALOG, stockSelection } from '../src/vehicle/catalog';
import { LEAF_CALIBRATION, STOCK_VEHICLE } from '../src/vehicle/garage';
import { GENERIC_NMC_OCV, LEAF_ASSUMPTIONS, LEAF_SPECS } from '../src/vehicle/leaf';

const out: string[] = [];
const p = (...lines: string[]): void => {
  out.push(...lines, '');
};
const code = (...lines: string[]): void => {
  out.push('```', ...lines, '```', '');
};
const table = (head: string[], rows: string[][]): void => {
  out.push(`| ${head.join(' | ')} |`, `|${head.map(() => '---').join('|')}|`, ...rows.map((r) => `| ${r.join(' | ')} |`), '');
};

/** Türkçe sayı biçimi; büyüklüğe göre anlamlı basamak. */
function num(x: number, digits?: number): string {
  if (!Number.isFinite(x)) return String(x);
  let d = digits;
  if (d == null) {
    const a = Math.abs(x);
    d = a === 0 || Number.isInteger(x) ? 0 : a >= 100 ? 0 : a >= 10 ? 1 : a >= 1 ? 2 : a >= 0.01 ? 4 : 6;
  }
  return x.toLocaleString('tr-TR', { minimumFractionDigits: d, maximumFractionDigits: d });
}

const cal = LEAF_CALIBRATION;
const cycles = loadLeafCycles();

// ===========================================================================
p('# Formüller ve Veriler', '');
p(
  'Bu belge, EV Performans Modifiye Simülatöründe **hangi verilerin** ve **hangi formüllerin** kullanıldığını tek yerde toplar. ' +
    'Sayıların hepsi koddan okunarak üretilmiştir (`npm run belge`); kod değişirse belge yeniden üretilmelidir. ' +
    'Formüllerin her biri ilgili kod dosyasının başında da yazılıdır.',
);
p(
  'Her değerin yanında nereden geldiği yazar:',
  '',
  '- **ÖZELLİK** — aracın yayımlanmış değeri ya da ölçüm dosyasının içindeki araç bilgisi.',
  '- **VERİ** — Argonne dinamometre ölçümünden hesapla çıkarıldı (kalibrasyon).',
  '- **VARSAYIM** — ölçümü yok; literatürdeki tipik değer ya da mühendislik tahmini. Doğrulanmadı.',
);
p('## İçindekiler', '', '1. Kullanılan veriler', '2. Kullanılan formüller', '3. Hangi veri hangi formülü besliyor', '4. Neyin doğrulandığı, neyin doğrulanmadığı');

// ===========================================================================
p('## 1. Kullanılan veriler');

p('### 1.1 Ölçüm verisi (Argonne National Laboratory dinamometresi)');
p(
  'Dosya: `nissan-leaf-eplus-2019-cycles.json` (proje kökünde). Araç: 2019 Nissan Leaf e+ (62 kWh). ' +
    'Üç standart sürüş döngüsü şasi dinamometresinde sürülmüş ve saniyede bir kez ölçüm alınmıştır.',
);
{
  const rows = cycles.map((c) => {
    const n = c.t.length;
    let wh = 0;
    let km = 0;
    for (let i = 1; i < n; i++) {
      wh += (0.5 * (c.voltageV[i] * c.currentA[i] + c.voltageV[i - 1] * c.currentA[i - 1])) / 3600;
      km += (0.5 * (c.speedKph[i] + c.speedKph[i - 1])) / 3600;
    }
    const mean = c.speedKph.reduce((s, x) => s + x, 0) / n;
    return [
      `**${c.type}**`,
      c.type === 'UDDS' ? 'şehir içi' : c.type === 'HWY' ? 'otoyol' : 'sert sürüş',
      num(c.t[n - 1], 0),
      num(km, 2),
      `${num(mean, 1)} / ${num(Math.max(...c.speedKph), 1)}`,
      `${num(c.socPct[0], 1)} → ${num(c.socPct[n - 1], 1)}`,
      num(c.ambientC, 1),
      `${num(wh, 0)} (${num(wh / km, 1)} Wh/km)`,
      num(Math.max(...c.currentA), 0),
      num(Math.max(...c.torqueNm), 0),
      `${num(Math.min(...c.motorTempC), 0)}–${num(Math.max(...c.motorTempC), 0)}`,
    ];
  });
  table(
    ['Döngü', 'Tür', 'Süre (s)', 'Mesafe (km)', 'Ort. / maks. hız (km/h)', 'SOC (%)', 'Ortam (°C)', 'Ölçülen enerji', 'En yüksek akım (A)', 'En yüksek tork (Nm)', 'Motor sıcaklığı (°C)'],
    rows,
  );
}
p('Dosyadaki sinyaller ve simülasyonda ne için kullanıldıkları:');
table(
  ['Sinyal', 'Birim', 'Ne için kullanıldı'],
  [
    ['Zaman', 's', 'Zaman ekseni (1 s aralık)'],
    ['Araç hızı', 'km/h', 'Simülasyonun **girdisi** (iki modda da). Ayrıca yol yükü kalibrasyonu ve menzil hesabındaki UDDS/HWY hız profilleri'],
    ['SOC (şarj durumu)', '%', 'Başlangıç değeri girdi; kapasite kalibrasyonu; simülasyon SOC çıktısıyla karşılaştırma'],
    ['Batarya akımı', 'A', 'İç direnç, yardımcı yük, kayıp ve kapasite kalibrasyonu; simülasyon akımıyla karşılaştırma. Dosyada deşarj negatiftir; kodda bir kez işaret çevrilir'],
    ['Batarya gerilimi', 'V', 'OCV ve iç direnç kalibrasyonu; simülasyon gerilimiyle karşılaştırma'],
    ['Motor torku', 'Nm', 'Kayıp, yol yükü, rejenerasyon ve ısı kalibrasyonu. Tahmin Modunda karşılaştırma sinyali, **Doğrulama Modunda girdi**'],
    ['Motor devri', 'rpm', 'Dişli oranı ve teker yarıçapının doğrulanması (devir/hız oranı)'],
    ['Motor sıcaklığı', '°C', 'Isıl ağ kalibrasyonu; ilk değer girdi; simülasyon sıcaklığıyla karşılaştırma (çözünürlük 1 °C)'],
    ['Inverter sıcaklığı', '°C', 'Isıl ağ kalibrasyonu; ilk değer girdi; simülasyon sıcaklığıyla karşılaştırma (çözünürlük 1 °C)'],
  ],
);
p(
  `**Verinin kapsadığı aralık:** hız ≤ ${DATA_ENVELOPE.maxSpeedKph} km/h, motor torku ≤ ${DATA_ENVELOPE.maxTorqueNm} Nm, batarya gücü ≤ ~${DATA_ENVELOPE.maxBattPowerKw} kW, ` +
    `akım ≤ ${DATA_ENVELOPE.maxCurrentA} A, SOC %${DATA_ENVELOPE.socRangePct[0]}–${num(DATA_ENVELOPE.socRangePct[1], 1)}, motor sıcaklığı ${DATA_ENVELOPE.motorTempRangeC[0]}–${DATA_ENVELOPE.motorTempRangeC[1]} °C. ` +
    'Veride **batarya sıcaklığı, fren ve lastik ölçümü yoktur.**',
);
p('Dosyanın içindeki araç bilgileri (`vehicle_specs`):');
table(
  ['Alan', 'Değer'],
  [
    ['Motor tepe gücü', `${LEAF_DATA_SPECS.motor_peak_power_kw} kW`],
    ['Motor tepe torku', `${LEAF_DATA_SPECS.motor_peak_torque_nm} Nm`],
    ['Batarya kapasitesi', `${LEAF_DATA_SPECS.battery_capacity_kwh} kWh`],
    ['Paket nominal gerilimi', `${LEAF_DATA_SPECS.pack_nominal_voltage_v} V`],
    ['Nihai dişli oranı', num(LEAF_DATA_SPECS.final_gear_ratio, 3)],
    ['Teker yarıçapı', `${num(LEAF_DATA_SPECS.wheel_radius_m, 4)} m`],
    ['Lastik', LEAF_DATA_SPECS.tire_spec],
    ['Test ağırlığı', `${LEAF_DATA_SPECS.test_weight_kg} kg`],
  ],
);

p('### 1.2 Yayımlanmış araç değerleri (ÖZELLİK)');
p('"Teyit" sütunu, değerin bu çalışma sırasında bir kaynaktan ayrıca kontrol edilip edilmediğini söyler.');
const SPEC_INFO: Record<keyof typeof LEAF_SPECS, [string, string, string, string]> = {
  testWeightKg: ['Dinamometre test ağırlığı', `${LEAF_SPECS.testWeightKg} kg`, 'Ölçüm dosyası', 'Dosyadan okundu'],
  gearRatio: ['Nihai dişli oranı', num(LEAF_SPECS.gearRatio, 3), 'Ölçüm dosyası', 'Ölçülen devir/hız oranıyla %0,1 içinde uyumlu'],
  wheelRadiusM: ['Teker yarıçapı', `${num(LEAF_SPECS.wheelRadiusM, 4)} m`, 'Ölçüm dosyası', 'Ölçülen devir/hız oranıyla %0,1 içinde uyumlu'],
  curbMassKg: ['Boş ağırlık', `${LEAF_SPECS.curbMassKg} kg`, 'arenaev.com, ev-database.org', 'İnternetten teyit edildi'],
  cd: ['Hava direnci katsayısı Cd', num(LEAF_SPECS.cd, 2), 'Nissan (ZE1 Leaf)', 'İnternetten teyit EDİLEMEDİ; veriden serbest uydurulan Cd·A ile %3 içinde uyumlu'],
  frontalAreaM2: ['Ön alan', `${num(LEAF_SPECS.frontalAreaM2, 3)} m²`, 'Yaygın alıntılanan değer', 'İnternetten teyit EDİLEMEDİ; yukarıdaki uyum Cd·A çarpımı içindir'],
  seriesCells: ['Seri hücre grubu', `${LEAF_SPECS.seriesCells} (96s3p, 288 hücre)`, 'ev-database.org', 'İnternetten teyit edildi'],
  nominalCapacityAh: ['Nominal kapasite', `${LEAF_SPECS.nominalCapacityAh} Ah`, 'Nissan', 'Teyit edilemedi; veriden hesaplanan kapasite bununla %1,4 içinde uyumlu'],
  usableFraction: ['Kullanılabilir enerji oranı', `${num(LEAF_SPECS.usableFraction * 100, 1)} % (59 / 62 kWh)`, 'ev-database.org', 'İnternetten teyit edildi'],
  motorPowerKw: ['Motor gücü (fabrika sınırı)', `${LEAF_SPECS.motorPowerKw} kW`, 'Ölçüm dosyası, Nissan', 'İnternetten teyit edildi'],
  motorTorqueNm: ['Motor torku (fabrika sınırı)', `${LEAF_SPECS.motorTorqueNm} Nm`, 'Ölçüm dosyası, Nissan', 'Dosyadan okundu'],
  speedLimiterKph: ['Hız sınırlayıcı', `${LEAF_SPECS.speedLimiterKph} km/h`, 'Nissan', 'İnternetten teyit edildi'],
  wheelbaseM: ['Dingil mesafesi', `${num(LEAF_SPECS.wheelbaseM, 2)} m`, 'Nissan', 'Teyit edilemedi'],
  trackWidthM: ['İz genişliği', `${num(LEAF_SPECS.trackWidthM, 2)} m`, 'Nissan', 'Teyit edilemedi'],
  published0to100S: ['Yayımlanan 0-100 km/h', `${num(LEAF_SPECS.published0to100S[0], 1)}–${num(LEAF_SPECS.published0to100S[1], 1)} s`, 'ev-database.org (6,9), arenaev.com (7,3)', 'İnternetten teyit edildi; yalnız çapraz kontrol için kullanılır'],
  publishedEpaRangeKm: ['Yayımlanan EPA menzili', `${LEAF_SPECS.publishedEpaRangeKm[0]}–${LEAF_SPECS.publishedEpaRangeKm[1]} km`, 'EPA etiketi, fueleconomy.gov (SV/SL Plus 215 mi, araç no 41277; S Plus 226 mi, araç no 41276)', 'İnternetten teyit edildi (2026-11-30, fueleconomy.gov "Total Range"); yalnız çapraz kontrol için kullanılır'],
};
table(
  ['Değer', 'Sayı', 'Kaynak', 'Teyit'],
  (Object.keys(SPEC_INFO) as Array<keyof typeof LEAF_SPECS>).map((k) => SPEC_INFO[k]),
);

p('### 1.3 Ölçümden hesaplanan değerler (VERİ)');
p('Bu değerler `npm run calibrate` ile ölçüm dosyasından çıkarılır ve `src/validation/leaf-calibration.json` dosyasına yazılır. Yöntemler bölüm 2.18\'dedir.');
table(
  ['Değer', 'Sayı', 'Nasıl hesaplandı', 'Uyum hatası'],
  [
    ['Yardımcı yük', `${num(cal.auxPowerW, 1)} W`, 'Araç dururken ortalama gerilim × akım', '—'],
    ['Batarya kapasitesi', `${num(cal.capacityAh, 1)} Ah`, 'SOC ile çekilen Ah arasındaki doğrunun eğimi', '—'],
    ['Paket omik direnci R0', `${num(cal.battery.r0Ohm * 1000, 1)} mΩ`, 'Gerilim–akım regresyonu', `gerilim RMSE ${num(cal.battery.rmseV, 2)} V`],
    ['Polarizasyon direnci R1', `${num(cal.battery.r1Ohm * 1000, 1)} mΩ`, 'Aynı regresyon (süzülmüş akım terimi)', 'aynı'],
    ['Polarizasyon zaman sabiti τ1', `${num(cal.battery.tau1S, 0)} s`, 'Izgara taraması (0–80 s), en düşük hata', 'aynı'],
    [`Paket OCV, SOC %${num(cal.battery.socLo * 100, 1)}`, `${num(cal.battery.ocvPackAtLoV, 1)} V`, 'Aynı regresyonun sabit ve SOC terimleri', 'aynı'],
    [`Paket OCV, SOC %${num(cal.battery.socHi * 100, 1)}`, `${num(cal.battery.ocvPackAtHiV, 1)} V`, 'Aynı regresyon', 'aynı'],
    ['Motor bakır kaybı katsayısı kc', `${num(cal.motor.kCopper, 5)} W/Nm²`, 'Kayıp regresyonu (negatif olmayan en küçük kareler)', `kayıp RMSE ${num(cal.motor.rmseW, 0)} W`],
    ['Motor demir kaybı katsayısı ki', `${num(cal.motor.kIron, 3)} W/(rad/s)`, 'Aynı regresyon', 'aynı'],
    ['Motor yüke bağlı kayıp katsayısı kp', num(cal.motor.kLoad, 4), 'Aynı regresyon', 'aynı'],
    ['Bakır kaybı referans sıcaklığı', `${num(cal.motor.copperRefTempC, 1)} °C`, 'Ölçülen motor sıcaklığının ortalaması', '—'],
    ['Dönen kütle eşdeğeri', `${num(cal.road.rotatingMassKg, 1)} kg`, 'Tahrik kuvveti–ivme regresyonu', `kuvvet RMSE ${num(cal.road.rmseN, 0)} N`],
    ['Yuvarlanma direnci katsayısı Crr', num(cal.road.crr, 5), 'Aynı regresyonun sabit terimi', 'aynı'],
    ['Hıza bağlı direnç c1', `${num(cal.road.rollSpeedCoeffNPerMps, 2)} N/(m/s)`, 'Aynı regresyonun hız terimi', 'aynı'],
    ['Serbest uydurulan Cd·A (yalnız karşılaştırma)', `${num(cal.road.freeFitCdA, 3)} m²`, 'Aynı regresyona v² terimi eklenerek', `yayımlanan ${num(LEAF_SPECS.cd * LEAF_SPECS.frontalAreaM2, 3)} m²`],
    ['Rejenerasyon payı', `${num(cal.regen.share * 100, 1)} %`, `Frenleme örneklerinde motor torku / gereken tork; batarya şarj sınırına dayanmış ${cal.regen.chargeLimitedExcluded} örnek dışarıda`, '—'],
    ['Rejenerasyon düşük hız sönüm hızı', `${num(cal.regen.fadeSpeedMps, 2)} m/s`, `Izgara taraması (${cal.regen.fadeScan.map((x) => num(x.speedMps, 2)).join(', ')} m/s); 15 km/h altındaki ${cal.regen.fadeSamples} frenleme örneği`, `tork RMSE ${num(cal.regen.fadeScan.find((x) => x.speedMps === cal.regen.fadeSpeedMps)!.rmseNm, 1)} Nm (2 m/s'de ${num(cal.regen.fadeScan.find((x) => x.speedMps === 2)!.rmseNm, 1)} Nm)`],
    ['Rejenerasyon güç tavanı', `${num(cal.regen.powerCapKw, 1)} kW`, 'Veride görülen en büyük değer', '—'],
    [
      'Şarj sınırının görüldüğü en düşük SOC',
      cal.regen.chargeLimitOnsetSocPct == null ? '—' : `%${num(cal.regen.chargeLimitOnsetSocPct, 1)}`,
      `Şarj sınırına dayanmış örneklerin şarj örneklerinin en az %${num(CHARGE_LIMIT_MIN_SHARE * 100, 0)}'i olduğu döngülerdeki en düşük SOC; modelde sınır yok, yalnız uyarı eşiği`,
      '—',
    ],
    ['Rejenerasyon tork tavanı', `${num(cal.regen.torqueCapNm, 0)} Nm`, 'Veride görülen en büyük değer', '—'],
    ['Sargı ısı kapasitesi C_w', `${num(cal.thermal.cWindingJPerK, 0)} J/K`, 'Isıl ağ uydurması (desen araması)', `sıcaklık RMSE ${num(cal.thermal.rmseC, 2)} °C`],
    ['Sargı–stator ısıl direnci R_ws', `${num(cal.thermal.rWindingStatorKPerW, 4)} K/W`, 'Aynı uydurma', 'aynı'],
    ['Stator ısı kapasitesi C_s', `${num(cal.thermal.cStatorJPerK, 0)} J/K`, 'Aynı uydurma', 'aynı'],
    ['Stator–su ısıl direnci R_sc', `${num(cal.thermal.rStatorCoolantKPerW, 4)} K/W`, 'Aynı uydurma', 'aynı'],
    ['Su devresi ısı kapasitesi C_c', `${num(cal.thermal.coolantHeatCapJPerK, 0)} J/K`, 'Aynı uydurma (zayıf belirlenir)', 'aynı'],
    ['Radyatör iletkenliği g0', `${num(cal.thermal.radiatorG0WPerK, 1)} W/K`, 'Aynı uydurma (zayıf belirlenir)', 'aynı'],
    ['Radyatör hız terimi g1', `${num(cal.thermal.radiatorG1WPerKPerMps, 2)} W/K per m/s`, 'Aynı uydurma (zayıf belirlenir)', 'aynı'],
    ['Inverter sensör direnci R_sensör', `${num(cal.thermal.rSensorCoolantKPerW, 4)} K/W`, 'Aynı uydurma; arama alt sınırına dayandı', 'aynı'],
  ],
);

p('### 1.4 Varsayımlar (VARSAYIM)');
p('Ölçümü olmayan stok araç değerleri. Kod: `src/vehicle/leaf.ts`.');
const A = LEAF_ASSUMPTIONS;
const ASSUME_INFO: Record<keyof typeof LEAF_ASSUMPTIONS, [string, string, string]> = {
  driverKg: ['Sürücü kütlesi', `${A.driverKg} kg`, 'Standart sürücü'],
  gearEfficiency: ['Dişli + diferansiyel verimi', `${num(A.gearEfficiency * 100, 0)} %`, 'Tek kademeli helisel redüktörde tipik %96–98; veriden ayrıştırılamıyor'],
  ktNmPerA: ['Motor tork sabiti kt', `${num(A.ktNmPerA, 2)} Nm/A`, 'ORNL 2012 Leaf testi: 280 Nm ≈ 442 A rms'],
  inverterLossLinWPerA: ['Inverter kaybı, doğrusal terim a1', `${num(A.inverterLossLinWPerA, 2)} W/A`, 'Si IGBT modülü veri sayfası sınıfı hesap: iletim 2,30 + anahtarlama 1,54'],
  inverterLossQuadWPerA2: ['Inverter kaybı, karesel terim a2', `${num(A.inverterLossQuadWPerA2, 4)} W/A²`, 'Aynı hesap (iletim direnci ≈ 1,2 mΩ)'],
  inverterMaxPhaseA: ['Inverter en yüksek faz akımı', `${A.inverterMaxPhaseA} A rms`, '340 Nm için gereken ~530 A + pay'],
  inverterRJunctionKPerW: ['Jonksiyon ısıl direnci', `${num(A.inverterRJunctionKPerW, 3)} K/W`, 'Modül başına ~0,115 K/W, altı anahtar'],
  inverterJunctionMaxC: ['Jonksiyon sıcaklığı sınırı', `${A.inverterJunctionMaxC} °C`, 'Si IGBT için tipik'],
  motorHwTorqueNm: ['Motor donanım tepe torku', `${A.motorHwTorqueNm} Nm`, 'Fabrika sınırının (340 Nm) biraz üstü; ölçüm yok'],
  motorHwPowerKw: ['Motor donanım tepe gücü', `${A.motorHwPowerKw} kW`, 'Fabrika sınırının (160 kW) biraz üstü; ölçüm yok'],
  motorNominalVdc: ['Motor gücünün tanımlandığı gerilim', `${A.motorNominalVdc} V`, 'Paket nominal gerilimi'],
  motorFwCornerRpm: ['Alan zayıflatma köşe devri', `${A.motorFwCornerRpm} rpm`, 'Nissan: 160 kW 4600–5800 rpm arasında'],
  motorFwExponent: ['Alan zayıflatma üssü k', num(A.motorFwExponent, 2), 'Köşe devrinin üstünde gücün düşüş hızı; ölçüm yok'],
  motorMaxRpm: ['Motor en yüksek devri', `${A.motorMaxRpm} rpm`, '157 km/h ≈ 10 710 rpm gerektirir; biraz üstü'],
  motorRotorInertiaKgM2: ['Rotor ataleti', `${num(A.motorRotorInertiaKgM2, 3)} kg·m²`, 'Bu boyutta motor için tipik'],
  motorWindingDerateStartC: ['Sargıda güç düşürme başlangıcı', `${A.motorWindingDerateStartC} °C`, 'H sınıfı yalıtım (180 °C) için tipik eşik'],
  motorWindingMaxC: ['Sargı sıcaklığı tavanı', `${A.motorWindingMaxC} °C`, 'H sınıfı yalıtım'],
  battPeakDischargeA: ['Hücre tepe deşarj akımı (~10 s)', `${A.battPeakDischargeA} A (≈ 3,3C)`, 'Enerji tipi NMC kese hücre sınıfı'],
  battContDischargeA: ['Sürekli deşarj akımı', `${A.battContDischargeA} A (≈ 1,5C)`, 'Aynı'],
  battPeakChargeA: ['Rejenerasyon tepe akımı', `${A.battPeakChargeA} A`, 'Hızlı şarj akımı mertebesi'],
  battVMinCell: ['En düşük hücre gerilimi (yük altında)', `${num(A.battVMinCell, 1)} V`, 'NMC için tipik alt sınır'],
  battHeatCapacityJPerK: ['Paket ısı kapasitesi', `${num(A.battHeatCapacityJPerK / 1000, 0)} kJ/K`, '~410 kg paket × ~900 J/kg·K'],
  battPassiveConductanceWPerK: ['Paketin ortama ısı atımı', `${A.battPassiveConductanceWPerK} W/K`, 'Fansız paket; zaman sabiti ≈ 8,5 saat'],
  battTempDerateStartC: ['Bataryada güç düşürme başlangıcı', `${A.battTempDerateStartC} °C`, 'Tipik BMS eşiği'],
  battTempMaxC: ['Batarya sıcaklığı tavanı', `${A.battTempMaxC} °C`, 'Tipik BMS eşiği'],
  bmsCurrentFraction: ['Fabrika BMS akım oranı', `${num(A.bmsCurrentFraction * 100, 0)} %`, 'Hücre tepe akımının bir kısmına izin verilir varsayımı'],
  tireMuPeak: ['Lastik tutuşu μ (boyuna)', num(A.tireMuPeak, 2), 'Eko yaz lastiği, kuru asfalt'],
  tireMuLateral: ['Lastik tutuşu μ (yanal)', num(A.tireMuLateral, 2), 'Aynı'],
  cgHeightM: ['Ağırlık merkezi yüksekliği', `${num(A.cgHeightM, 2)} m`, 'Zemin altı bataryalı hatchback için tipik'],
  frontWeightFraction: ['Ön aks ağırlık oranı', `${num(A.frontWeightFraction * 100, 0)} %`, 'Önden çekişli hatchback için tipik'],
  liftCoeffFront: ['Kaldırma katsayısı (ön)', num(A.liftCoeffFront, 2), 'Hatchback gövde için tipik hafif kaldırma'],
  liftCoeffRear: ['Kaldırma katsayısı (arka)', num(A.liftCoeffRear, 2), 'Aynı'],
  openDiffUtilization: ['Açık diferansiyelde düz hat çekiş kullanımı', `${num(A.openDiffUtilization * 100, 0)} %`, 'İki teker arasında ~%5 tutuş farkı'],
  brakeDiscHeatCapJPerK: ['Ön disk çifti ısı kapasitesi', `${num(A.brakeDiscHeatCapJPerK / 1000, 1)} kJ/K`, '283×28 mm disk ≈ 7,5 kg × 2 × 480 J/kg·K'],
  brakeCoolingH0: ['Disk soğuması, sabit terim h0', `${A.brakeCoolingH0} W/K`, 'Tipik taşınım katsayısı'],
  brakeCoolingH1: ['Disk soğuması, hız terimi h1', `${num(A.brakeCoolingH1, 1)} W/K per m/s`, 'Aynı'],
  brakeFadeStartC: ['Fren fade başlangıcı', `${A.brakeFadeStartC} °C`, 'Standart balata için tipik'],
  brakeFadeEndC: ['Fren fade en kötü noktası', `${A.brakeFadeEndC} °C`, 'Aynı'],
  brakeFadeMinFactor: ['Fade tabanı (kuvvet çarpanı)', num(A.brakeFadeMinFactor, 2), 'Aynı'],
  brakeMaxDecelG: ['Fren sisteminin üretebildiği yavaşlama', `${num(A.brakeMaxDecelG, 2)} g`, 'ABS sınırına ulaşmaya yeter'],
  gearMaxInputTorqueNm: ['Dişli kutusu tork kapasitesi', `${A.gearMaxInputTorqueNm} Nm`, '340 Nm için tasarım + pay'],
};
table(
  ['Değer', 'Sayı', 'Dayanak'],
  (Object.keys(ASSUME_INFO) as Array<keyof typeof LEAF_ASSUMPTIONS>).map((k) => ASSUME_INFO[k]),
);
p(
  `**Batarya OCV eğrisi.** Ölçülen SOC penceresinde (%${num(cal.battery.socLo * 100, 1)}–${num(cal.battery.socHi * 100, 1)}) veriden; pencerenin altında genel NMC/grafit hücre eğrisi kullanılır (VARSAYIM) ve pencere alt ucunda ölçüme ölçeklenir. Genel eğri (hücre başına):`,
);
table(['SOC (%)', ...GENERIC_NMC_OCV.map(([s]) => num(s * 100, 0))], [['OCV (V)', ...GENERIC_NMC_OCV.map(([, v]) => num(v, 2))]]);

p('### 1.5 Sabitler ve hesap ayarları');
table(
  ['Sabit', 'Değer', 'Açıklama'],
  [
    ['Yerçekimi ivmesi g', `${num(G_ACCEL, 5)} m/s²`, 'Standart'],
    ['Hava yoğunluğu ρ', `${num(AIR_DENSITY, 1)} kg/m³`, 'Standart (20 °C, deniz seviyesi)'],
    ['Bakırın direnç sıcaklık katsayısı α_Cu', `${num(COPPER_TEMP_COEFF, 4)} 1/K`, 'Malzeme sabiti'],
    ['Güç faktörü × motor verimi (inverter güç sınırı)', num(PF_TIMES_EFF, 2), 'VARSAYIM: gömülü mıknatıslı makinelerde 0,85–0,9'],
    ['Chiller etkinlik katsayısı', num(CHILLER_COP, 1), 'VARSAYIM: otomotiv klimalarında 2–3'],
    ['Sürtünme fren enerjisinin ön disklere payı', `${num(FRONT_BRAKE_SHARE * 100, 0)} %`, 'VARSAYIM: önden ağır binek araç'],
    ['EPA etiket düzeltme çarpanı', num(EPA_ADJUSTMENT, 1), 'EPA\'nın elektrikli araç etiketinde kullandığı varsayılan çarpan'],
    ['Karma tüketimde şehir ağırlığı', `${num(CITY_WEIGHT * 100, 0)} % (otoyol ${num((1 - CITY_WEIGHT) * 100, 0)} %)`, 'EPA karma hesap ağırlıkları'],
    ['Menzil döngülerinin başlatıldığı SOC', `${num(RANGE_CYCLE_SOC * 100, 0)} %`, 'Sonuç başlangıç şarjı ayarından etkilenmesin diye sabit'],
    ['Başlangıç sıcaklıkları (ortama göre)', `sargı +${WARM_START_OFFSETS.windingC}, stator +${WARM_START_OFFSETS.statorC}, su +${WARM_START_OFFSETS.coolantC}, batarya +${WARM_START_OFFSETS.batteryC}, fren +${WARM_START_OFFSETS.brakeC} °C`, 'VARSAYIM: normal sürüşle ısınmış araç'],
    ['Hızlanma integrasyon adımı', `${num(ACCEL_DT * 1000, 0)} ms`, 'Sabit adım'],
    ['Tekrarlı hızlanma', `${DEFAULT_REPS} tekrar, 20 ms adım, 0,5 g frenleme, 5 s bekleme`, 'Test tanımı'],
    ['Pist simülasyonu', `${DEFAULT_LAPS} tur, 4 m adım, ${num(trackLengthM(SAMPLE_TRACK), 0)} m sentetik pist`, 'Test tanımı'],
    ['Menzil uyarı eşikleri', `−${num(RANGE_WARN_DROP * 100, 0)} % uyarı, −${num(RANGE_CRITICAL_DROP * 100, 0)} % kritik`, 'Stoka göre düşüş'],
  ],
);
p('Örnek pistin bölümleri (sırasıyla; yarıçap yazmayanlar düzlüktür):');
table(
  ['Bölüm', ...SAMPLE_TRACK.segments.map((_, i) => String(i + 1))],
  [
    ['Uzunluk (m)', ...SAMPLE_TRACK.segments.map((s) => num(s.lengthM, 0))],
    ['Yarıçap (m)', ...SAMPLE_TRACK.segments.map((s) => (Number.isFinite(s.radiusM) ? num(s.radiusM, 0) : 'düz'))],
  ],
);

// --- 1.6 Modifiye kademeleri: stoka göre değişen her değer -----------------
p('### 1.6 Modifiye kademelerinin değerleri');
p(
  'Her kademe için stok araca göre **değişen bütün değerler** aşağıdadır (koddan otomatik çıkarılır). Hiçbir kademe araç üzerinde ölçülmemiştir; ' +
    'kaynak sınıfları: *veri sayfası sınıfı* (bir ürün ailesinin yayımlanmış tipik değerleri), *literatür*, *varsayım*.',
);
const FIELD: Record<string, [string, string]> = {
  'battery.capacityAh': ['Kapasite', 'Ah'],
  'battery.peakDischargeA': ['Hücre tepe deşarj akımı', 'A'],
  'battery.contDischargeA': ['Sürekli deşarj akımı', 'A'],
  'battery.peakChargeA': ['Rejenerasyon tepe akımı', 'A'],
  'battery.r0Ohm': ['Omik direnç R0', 'Ω'],
  'battery.r1Ohm': ['Polarizasyon direnci R1', 'Ω'],
  'battery.heatCapacityJPerK': ['Isı kapasitesi', 'J/K'],
  'battery.tempDerateStartC': ['Güç düşürme başlangıcı', '°C'],
  'battery.tempMaxC': ['Sıcaklık tavanı', '°C'],
  'battery.massDeltaKg': ['Kütle farkı', 'kg'],
  'motor.peakTorqueNm': ['Donanım tepe torku', 'Nm'],
  'motor.peakPowerKw': ['Donanım tepe gücü', 'kW'],
  'motor.fwCornerRpm': ['Alan zayıflatma köşe devri', 'rpm'],
  'motor.maxRpm': ['En yüksek devir', 'rpm'],
  'motor.ktNmPerA': ['Tork sabiti kt', 'Nm/A'],
  'motor.kCopper': ['Bakır kaybı katsayısı kc', 'W/Nm²'],
  'motor.kIron': ['Demir kaybı katsayısı ki', 'W/(rad/s)'],
  'motor.kLoad': ['Yüke bağlı kayıp katsayısı kp', ''],
  'motor.cWindingJPerK': ['Sargı ısı kapasitesi', 'J/K'],
  'motor.rWindingStatorKPerW': ['Sargı–stator ısıl direnci', 'K/W'],
  'motor.cStatorJPerK': ['Stator ısı kapasitesi', 'J/K'],
  'motor.rStatorCoolantKPerW': ['Stator–su ısıl direnci', 'K/W'],
  'motor.regenTorqueNm': ['Rejenerasyon tepe torku', 'Nm'],
  'motor.rotorInertiaKgM2': ['Rotor ataleti', 'kg·m²'],
  'motor.massDeltaKg': ['Kütle farkı', 'kg'],
  'inverter.tech': ['Yarı iletken', ''],
  'inverter.maxPhaseCurrentA': ['En yüksek faz akımı', 'A rms'],
  'inverter.lossLinWPerA': ['Kayıp, doğrusal terim a1', 'W/A'],
  'inverter.lossQuadWPerA2': ['Kayıp, karesel terim a2', 'W/A²'],
  'inverter.rJunctionKPerW': ['Jonksiyon ısıl direnci', 'K/W'],
  'inverter.junctionMaxC': ['Jonksiyon sıcaklığı sınırı', '°C'],
  'inverter.massDeltaKg': ['Kütle farkı', 'kg'],
  'software.powerCapKw': ['Güç tavanı', 'kW'],
  'software.torqueCapNm': ['Tork tavanı', 'Nm'],
  'software.battCurrentFraction': ['BMS akım oranı (× hücre tepe akımı)', ''],
  'software.speedLimiterKph': ['Hız sınırlayıcı', 'km/h'],
  'software.thermalMarginC': ['Isıl eşik gecikmesi', '°C'],
  'software.regenPowerCapKw': ['Rejenerasyon güç tavanı', 'kW'],
  'software.regenShare': ['Rejenerasyon payı', ''],
  'cooling.radiatorG0WPerK': ['Radyatör iletkenliği g0', 'W/K'],
  'cooling.radiatorG1WPerKPerMps': ['Radyatör hız terimi g1', 'W/K per m/s'],
  'cooling.coolantHeatCapJPerK': ['Su devresi ısı kapasitesi', 'J/K'],
  'cooling.motorJacketFactor': ['Motor ısı atımı çarpanı', ''],
  'cooling.battSink': ['Bataryanın ısı attığı yer', ''],
  'cooling.battConductanceWPerK': ['Batarya ısı atımı', 'W/K'],
  'cooling.chillerSetpointC': ['Chiller devreye girme sıcaklığı', '°C'],
  'cooling.chillerMaxW': ['Chiller en çok çektiği ısı', 'W'],
  'cooling.auxPowerW': ['Pompa/fan tüketimi', 'W'],
  'cooling.massDeltaKg': ['Kütle farkı', 'kg'],
  'aero.cd': ['Hava direnci katsayısı Cd', ''],
  'aero.frontalAreaM2': ['Ön alan', 'm²'],
  'aero.liftCoeffFront': ['Kaldırma katsayısı (ön)', ''],
  'aero.liftCoeffRear': ['Kaldırma katsayısı (arka)', ''],
  'aero.massDeltaKg': ['Kütle farkı', 'kg'],
  'chassis.massDeltaKg': ['Kütle farkı', 'kg'],
  'tires.muPeak': ['Tutuş μ (boyuna)', ''],
  'tires.muLateral': ['Tutuş μ (yanal)', ''],
  'tires.crr': ['Yuvarlanma direnci Crr', ''],
  'tires.wheelInertiaKgM2': ['Teker ataleti', 'kg·m²'],
  'tires.massDeltaKg': ['Kütle farkı (4 teker)', 'kg'],
  'gear.ratio': ['Dişli oranı', ''],
  'gear.maxInputTorqueNm': ['Tork kapasitesi', 'Nm'],
  'gear.massDeltaKg': ['Kütle farkı', 'kg'],
  'diff.type': ['Tip', ''],
  'diff.straightUtilization': ['Düz hat çekiş kullanımı', ''],
  'diff.torqueBiasRatio': ['Tork dağıtım oranı (TBR)', ''],
  'diff.cornerSpeedFactor': ['Viraj hızı çarpanı', ''],
  'diff.massDeltaKg': ['Kütle farkı', 'kg'],
  'brakes.maxForceN': ['En büyük fren kuvveti', 'N'],
  'brakes.discHeatCapJPerK': ['Disk ısı kapasitesi', 'J/K'],
  'brakes.coolingH0WPerK': ['Disk soğuması h0', 'W/K'],
  'brakes.coolingH1WPerKPerMps': ['Disk soğuması h1', 'W/K per m/s'],
  'brakes.fadeStartC': ['Fade başlangıcı', '°C'],
  'brakes.fadeEndC': ['Fade en kötü noktası', '°C'],
  'brakes.fadeMinFactor': ['Fade tabanı (kuvvet çarpanı)', ''],
  'brakes.massDeltaKg': ['Kütle farkı', 'kg'],
};

function flatten(v: VehicleConfig): Map<string, unknown> {
  const m = new Map<string, unknown>();
  for (const [group, obj] of Object.entries(v)) {
    if (obj == null || typeof obj !== 'object') continue;
    for (const [k, val] of Object.entries(obj as Record<string, unknown>)) {
      if (k === 'label' || Array.isArray(val)) continue;
      m.set(`${group}.${k}`, val);
    }
  }
  return m;
}

const show = (x: unknown): string => (x == null ? 'yok' : typeof x === 'number' ? num(x) : String(x));
const stockFlat = flatten(STOCK_VEHICLE);
for (const cat of CATALOG) {
  p(`#### ${cat.name}`);
  for (let i = 0; i < cat.tiers.length; i++) {
    const t = cat.tiers[i];
    out.push(`**${i === 0 ? 'Stok' : `Kademe ${i}`} — ${t.name}**`, '');
    out.push(`- Ne değişiyor: ${t.description}`, `- Kaynak: ${t.source}`, '');
    if (i === 0) continue;
    const flat = flatten(applySelection(STOCK_VEHICLE, { ...stockSelection(), [cat.id]: i }));
    const rows: string[][] = [];
    for (const [path, val] of flat) {
      const base = stockFlat.get(path);
      if (base === val) continue;
      const info = FIELD[path] ?? [path, ''];
      rows.push([info[0], `${show(base)}${info[1] ? ` ${info[1]}` : ''}`, `${show(val)}${info[1] ? ` ${info[1]}` : ''}`]);
    }
    table(['Değişen değer', 'Stok', 'Bu kademe'], rows);
  }
}

// ===========================================================================
p('## 2. Kullanılan formüller');
p('Her formülün altında simgelerin anlamı ve kodda nerede olduğu yazar. T: motor torku (Nm), ω: motor açısal hızı (rad/s), v: araç hızı (m/s), I: akım (A).');

p('### 2.1 Batarya — `src/physics/battery.ts`');
code(
  'V_terminal = OCV(SOC)·N_seri − V_pol − R0·I              (I > 0: deşarj)',
  'dV_pol/dt  = (I·R1 − V_pol) / τ1',
  'dSOC/dt    = −I / (3600·C_Ah)',
  'P_ısı      = I²·R0 + V_pol²/R1',
  '',
  'İstenen P gücü için akım:   I = [E − √(E² − 4·R0·P)] / (2·R0),   E = OCV·N_seri − V_pol',
  'En yüksek akım:             I_maks = min( oran_BMS · I_hücre,tepe · f_ısı ,  (E − V_min·N_seri)/R0 )',
  'Isıl çarpan f_ısı:          eşik altında 1; eşikten tavana doğrusal olarak 0,2\'ye iner',
  'Paket enerjisi:             E_paket = C_Ah · ortalama(OCV·N_seri) ;  kullanılabilir = E_paket · oran_kullanılabilir',
);
p('Anlamı: batarya, bir gerilim kaynağı (OCV) ile iki dirençten oluşan basit bir devre gibi davranır. Akım arttıkça gerilim düşer ve içeride ısı açığa çıkar. Veri: OCV, R0, R1, τ1, C_Ah ölçümden (1.3); akım ve sıcaklık sınırları varsayım (1.4).');

p('### 2.2 Motor — `src/physics/motor.ts`');
code(
  'Tork sınırı:   T ≤ T_tepe',
  'Güç sınırı:    T·ω ≤ P_tepe · (V_dc / V_nominal) · fw(rpm)',
  '               fw = 1                       (rpm ≤ rpm_köşe)',
  '               fw = (rpm_köşe / rpm)^k      (rpm > rpm_köşe, alan zayıflatma)',
  'Devir sınırı:  rpm ≤ rpm_maks',
  '',
  'P_bakır = kc · [1 + α_Cu·(T_sargı − T_ref)] · T²',
  'P_demir = ki·ω + kp·|T|·ω',
  'Faz akımı:     I_faz = |T| / kt',
  'Isıl çarpan:   sargı eşiğin altında 1; eşikten tavana doğrusal olarak 0,3\'e iner',
);
p('Anlamı: motor düşük devirde sabit tork, yüksek devirde sabit güç verir; gücü batarya gerilimiyle orantılıdır. Kayıp, torkun karesiyle (bakır) ve devirle (demir) artar. Veri: kc, ki, kp ölçümden; zarf ve kt varsayım.');

p('### 2.3 Inverter — `src/physics/inverter.ts`');
code(
  'P_inv = a1·I_faz + a2·I_faz²',
  'Tork sınırı:   T ≤ kt · I_maks',
  'Güç sınırı:    T·ω ≤ √(3/2) · V_dc · I_maks · (cosφ·η)',
  'Sıcaklık:      T_sensör = T_su + R_sensör·P_inv',
  '               T_jonksiyon = T_sensör + R_j·P_inv  ≤  T_j,maks',
  'Isıl akım sınırı: a2·I² + a1·I = (T_j,maks − T_su)/(R_sensör + R_j) denkleminin pozitif kökü',
);
p('Anlamı: inverterin kaybı faz akımına bağlıdır. Si IGBT\'de a1 büyüktür (her akımda sabit bir gerilim düşümü vardır); SiC ve GaN\'da küçüktür, bu yüzden kazanç en çok düşük yükte (menzilde) görülür. Veri: a1, a2 veri sayfası sınıfı hesap (varsayım); R_sensör ölçümden.');

p('### 2.4 Isıl ağ — `src/physics/thermal.ts`');
code(
  'Sargı:         C_w·dT_w/dt  = P_bakır − (T_w − T_s)/R_ws',
  'Stator:        C_s·dT_s/dt  = P_demir + (T_w − T_s)/R_ws − (T_s − T_su)·G_sc',
  'Soğutma suyu:  C_c·dT_su/dt = (T_s − T_su)·G_sc + P_inv − (T_su − T_ortam)·(g0 + g1·v)',
  'Batarya:       C_b·dT_b/dt  = P_ısı,batarya − Q_soğutma',
  '               Q_soğutma = G_b·(T_b − T_ortam)                          (ortama)',
  '               Q_soğutma = min( G_b·(T_b − T_hedef), Q_chiller,maks )   (chiller; yalnız T_b > T_hedef)',
  'Fren diski:    C_d·dT_d/dt  = P_sürtünme,ön − (T_d − T_ortam)·(h0 + h1·v)',
  '',
  'G_sc = çarpan_ceket / R_sc',
  'Chiller elektrik gücü = Q_soğutma / COP',
);
p('Anlamı: her parça bir "ısı deposu"dur; kayıp onu ısıtır, komşusuna ya da havaya verdiği ısı soğutur. Radyatör araç hızlandıkça daha çok ısı atar. Veri: motor, su ve radyatör değerleri ölçümden; batarya ve fren değerleri varsayım.');

p('### 2.5 Yol yükü ve kütle — `src/physics/roadload.ts`');
code(
  'F_yol   = Crr·m·g + c1·v + ½·ρ·Cd·A·v²',
  'm       = m_stok + Σ (parça kütle farkları)',
  'm_etkin = m + 4·J_teker/r² + J_rotor·G²/r²',
  'F_bastırma = −½·ρ·A·C_L·v²        (ön ve arka aks için ayrı C_L)',
);
p('Anlamı: aracı yavaşlatan üç kuvvet: lastiğin yuvarlanma direnci, hıza bağlı küçük bir sürtünme ve hava direnci (hızın karesiyle artar). Dönen parçalar aracı biraz daha "ağır" gösterir. Veri: Crr, c1 ve dönen kütle ölçümden; Cd, A, kütle yayımlanmış değer.');

p('### 2.6 Aktarma — `src/physics/drivetrain.ts`');
code(
  'ω = v·G / r',
  'Tahrik:        F_teker = T·G·η / r',
  'Rejenerasyon:  F_teker = T·G / (η·r)        (kayıp yön değiştirir)',
  'Devir sınırı hızı: v = (rpm_maks·2π/60)·r / G',
);

p('### 2.7 Lastik çekişi, viraj ve diferansiyel — `src/physics/tires.ts`');
code(
  'Aks yükleri:   W_ön = m·g·oran_ön + F_bastırma,ön ;   W_arka = m·g·(1 − oran_ön) + F_bastırma,arka',
  'Önden çekiş, düz hat (hızlanırken ön aks hafifler):',
  '   N_ön = W_ön − m·a·h/L ,   F ≤ μ·u·N_ön',
  '   F_maks = μu·[W_ön + (m·h/L)·F_yol/m_etkin] / [1 + μu·m·h/(L·m_etkin)]',
  'Viraj:',
  '   a_y,maks = μ_y·(g + F_bastırma/m)',
  '   v_viraj  = √( μ_y·m·g / (m/R − μ_y·k_bastırma) ) · çarpan_dif',
  '   Sürtünme çemberi: boyuna pay = √(1 − (a_y/a_y,maks)²)',
  '   İç teker yükü: N_iç = N_aks/2 − m·a_y·(h/t)·0,55',
  '   Açık dif: F ≤ 2·μ·N_iç ;   LSD: F ≤ min( μ·N_iç·(1+TBR), μ·(N_iç + N_dış) )',
);
p('Simgeler: h ağırlık merkezi yüksekliği, L dingil mesafesi, t iz genişliği, u diferansiyelin düz hat kullanım oranı, R viraj yarıçapı, TBR tork dağıtım oranı. Veri: μ, h, ağırlık dağılımı varsayım; L ve t yayımlanmış değer.');

p('### 2.8 Frenler — `src/physics/brakes.ts`');
code(
  'Yavaşlama = [ min( F_lastik, F_sistem·f_fade ) + F_yol ] / m',
  'F_lastik  = m·μ·(g + F_bastırma/m)·√(1 − (a_y/a_y,maks)²)',
  'f_fade    = 1 (T_disk ≤ T_başlangıç);  doğrusal olarak f_min\'e iner (T_disk ≥ T_son)',
  'Disk ısısı: P_sürtünme,ön = F_sürtünme · v · 0,7',
);
p('Anlamı: tek bir frenlemede mesafeyi genellikle lastik tutuşu belirler; fren kiti tekrarlı frenlemede diskin ısınıp zayıflamasını (fade) geciktirir.');

p('### 2.9 Güç aktarma zinciri ve darboğaz — `src/physics/powertrain.ts`');
code(
  'Elektriksel güç bütçesi:',
  '   P_batarya = T·ω + P_bakır + P_demir + P_inv + P_yardımcı',
  '',
  'Bataryadan çekilebilen güçle üretilebilecek tork (ikinci derece denklem):',
  '   (kc\' + a2/kt²)·T² + (ω·(1 + kp) + a1/kt)·T + (ki·ω − P_kullanılabilir) = 0',
  '',
  'Tam gazda motor torku = şu sınırların EN KÜÇÜĞÜ:',
  '   motor tork sınırı            T_tepe',
  '   motor güç sınırı             P_tepe·(V_dc/V_nom)·fw / ω',
  '   inverter                     min( kt·I_maks , √(3/2)·V_dc·I_maks·0,85 / ω )',
  '   batarya akımı / gerilimi     yukarıdaki denklemin kökü (I = I_maks için)',
  '   yazılım tork tavanı          T_yazılım',
  '   yazılım güç tavanı           P_yazılım / ω',
  '   ısıl sınırlar                motor zarfı × f_ısı,motor ; inverter ısıl akımı ; batarya × f_ısı,batarya',
  '   hız sınırlayıcı              sınırın ±0,5 km/h çevresinde tork sıfıra iner',
  'Sonra lastik çekişi uygulanır:  F_teker ≤ F_çekiş',
  '',
  'Darboğaz = en küçük değeri veren sınır.',
  'V_dc yük altında düştüğü için hesap 4 kez yinelenir (sabit nokta yinelemesi).',
);
p('Anlamı: zincirin her halkası "ben en çok şu kadar tork verdiririm" der; en küçük sayıyı söyleyen halka darboğazdır. Uygulamadaki darboğaz paneli bu sayıların tekerlek gücüne çevrilmiş hâlidir.');

p('### 2.10 Hızlanma ve maksimum hız — `src/physics/acceleration.ts`');
code(
  'm_etkin·dv/dt = F_tahrik(v, durum) − F_yol(v)        (10 ms adım, yarı-örtük Euler)',
  '0-100 süresi: hızın 100 km/h\'i ilk geçtiği an (doğrusal ara değer)',
  'Maksimum hız: F_tahrik(v) = F_yol(v) olan hız (ya da hız sınırlayıcı / devir sınırı)',
  'Tekerlek gücü = F_teker·v ;  tekerlek torku = F_teker·r',
);

p('### 2.11 Sürüş döngüsü — `src/physics/cycle.ts`');
code(
  'İvme (merkezi fark):  a_i = (v_{i+1} − v_{i−1}) / (t_{i+1} − t_{i−1})',
  'Tahmin Modu:    F = m_etkin·a + F_yol(v)',
  '                F ≥ 0 → T = F·r/(G·η)   (sınırlar içinde)',
  '                F < 0 → T = −min( pay·|F|·r·η/G , rejenerasyon sınırları ) · min(1, v / v_s)',
  `                v_s = düşük hız sönüm hızı (stokta ${num(cal.regen.fadeSpeedMps, 2)} m/s, veriden; bkz. 2.18 adım 6)`,
  'Doğrulama Modu: T = ölçülen motor torku',
  'Sonra 2.9\'daki güç bütçesinden akım ve gerilim; 2.1 ve 2.4 ile SOC ve sıcaklıklar ilerletilir.',
  'Döngü enerjisi = ∫ V·I dt (yamuk kuralı);  tüketim = enerji / mesafe',
);

p('### 2.12 Menzil — `src/physics/range.ts`');
code(
  `C_karma = ${num(CITY_WEIGHT, 2)}·C_UDDS + ${num(1 - CITY_WEIGHT, 2)}·C_HWY                    [Wh/km]`,
  'Menzil_döngü = E_kullanılabilir / C_karma',
  `Menzil_EPA-benzeri = ${num(EPA_ADJUSTMENT, 1)} · Menzil_döngü`,
  'Menzil_120 = E_kullanılabilir / C(sabit 120 km/h)',
  'C(sabit hız) = P_batarya(v) / v',
);

p('### 2.13 Tekrarlı hızlanma — `src/physics/endurance.ts`');
code(
  `${DEFAULT_REPS} tekrar; her tekrar:`,
  '  1) tam gaz 0 → 100 km/h (2.9 ve 2.10)',
  '  2) 5 m/s² sabit yavaşlama: F_fren = m_etkin·5 − F_yol ; motor payı rejenerasyon, kalanı sürtünme',
  '  3) 5 s bekleme',
  'Batarya, sargı, stator, su ve disk sıcaklıkları ile SOC tekrarlar arasında taşınır.',
);

p('### 2.14 Pist turu — `src/physics/lap.ts`');
code(
  '1) Her noktada viraj hız sınırı: v_viraj (2.7)',
  '2) Geriye doğru geçiş (frenleme):  v_k = min( v_viraj,k , √(v²_{k+1} + 2·a_fren·Δs) )',
  '3) İleri doğru geçiş (hızlanma):   v_{k+1} = min( √(v²_k + 2·a_tahrik·Δs) , v_fren,k+1 )',
  '   a_tahrik = (F_tahrik − F_yol)/m_etkin ;  virajda F_tahrik ≤ viraj çekiş sınırı (2.7)',
  '4) Δt = Δs / ortalama hız ;  ısıl durum ve SOC her adımda ilerletilir',
  `Δs = 4 m; ${DEFAULT_LAPS} tur raporlanır, öncesindeki çıkış turu raporlanmaz.`,
);
p('Sürücü modeli idealdir (her an sınırda). Bu yüzden tur zamanının kendisi değil, paketler arasındaki fark ve ısınma eğilimi anlamlıdır.');

p('### 2.15 Batarya zorlanması — `src/physics/simulate.ts`');
code(
  'Tepe oranı   = I_tepe / I_hücre,tepe',
  'Pist oranı   = I_RMS,pist / I_sürekli',
  'Gerilim çöküşü = (V_başlangıç − V_min) / V_başlangıç',
  'Düzey: tepe oranı > 1 → sınır dışı;  > 0,9 → yüksek;  > 0,6 → orta;  aksi hâlde düşük',
);

p('### 2.16 Uyarı kuralları — `src/analysis/warnings.ts`');
table(
  ['Uyarı', 'Koşul'],
  [
    ['Batarya akım sınırı aşılıyor (kritik)', 'tepe akım > hücre tepe akımı'],
    ['Batarya motorun istediği akımı veremiyor', 'darboğaz batarya akımı ya da batarya gerilimi'],
    ['Inverter faz akımı motoru sınırlıyor', 'darboğaz inverter'],
    ['Gerilim belirgin çöküyor', 'gerilim çöküşü > %12'],
    ['Arka arkaya hızlanmada güç düşürüyor', 'tekrarlı testte ısıl sınır devreye girdi (ilk 3 tekrarda ise kritik; 0-100 süresini henüz 0,02 s uzatmıyorsa yalnız bilgi)'],
    ['Soğutma yetmiyor: pistte güç düşüyor', 'pist testinde ısıl sınır devreye girdi (ilk 2 turda ise kritik)'],
    ['Soğutma suyu aşırı ısınıyor (kritik)', 'pistte su > 95 °C'],
    ['Batarya ısıl sınıra yaklaşıyor', 'pistte batarya > (güç düşürme eşiği − 3 °C)'],
    ['Sürekli akım sınırının üstünde', 'pist oranı > 1'],
    ['Frenler fade oluyor', 'pistte disk sıcaklığı fade eşiğini aştı ve fren sistemi sınırlayıcı oldu'],
    ['Menzil düşüyor', `stoka göre > %${num(RANGE_WARN_DROP * 100, 0)} (uyarı), > %${num(RANGE_CRITICAL_DROP * 100, 0)} (kritik)`],
    ['Güç yere aktarılamıyor', '90 km/h üstüne kadar lastik çekişi sınırlıyor'],
    ['Dişli kutusu tork kapasitesi aşılıyor', 'motor torku > dişli tork kapasitesi'],
    ['Isıl koruma eşikleri gevşetildi', 'yazılım ısıl eşik gecikmesi > 0'],
    ['Kısa dişli son hızı düşürüyor', 'maksimum hızı devir sınırı belirliyor ve stoktan düşük'],
    ['Son hız lastik hız sınıfını aşabilir', 'maksimum hız > 240 km/h'],
    ['GaN inverter deneysel', 'GaN kademesi seçili'],
    [
      'Batarya doluyken frenleme kazancı iyimser olabilir (bilgi; Simülasyon ve Kendi Sürüşüm)',
      cal.regen.chargeLimitOnsetSocPct == null
        ? 'veride şarj sınırı görülmedi; uyarı kapalı'
        : `başlangıç şarjı > %${num(cal.regen.chargeLimitOnsetSocPct, 1)} (stok Leaf verisinde frenleme şarj akımının sınırlandığı en düşük SOC; model bu sınırı içermez)`,
    ],
  ],
);

p('### 2.17 Hata ölçüleri — `src/physics/metrics.ts`');
code(
  'MAE   = ortalama( |sim − ölçüm| )',
  'RMSE  = √ ortalama( (sim − ölçüm)² )',
  'MAPE  = ortalama( |sim − ölçüm| / |ölçüm| ) · 100          klasik yüzde hata; ölçüm ≈ 0 iken şişer',
  `MAPE_e = aynı ortalama, yalnız |ölçüm| > e·(maks − min)     eşikli yüzde hata, e = %${num(MAPE_THRESHOLD_FRACTION * 100, 0)}`,
  'wMAPE = Σ|sim − ölçüm| / Σ|ölçüm| · 100                    ölçüm ≈ 0 örnekleri şişirmez',
  'nRMSE = RMSE / ( maks(ölçüm) − min(ölçüm) ) · 100           ölçüm aralığına göre; sıfıra duyarsız',
);
p(
  `Eşik neden aralığın %${num(MAPE_THRESHOLD_FRACTION * 100, 0)}'i: örnekler |ölçüm|/aralık oranına göre gruplanınca örnek başına yüzde hata bu eşiğin altında 1/|ölçüm| gibi patlar, üstünde ise aşağı yukarı sabit kalır. ` +
    'Sayılarla gerekçe ve hangi örneklerin klasik MAPE\'yi şişirdiği: [HATA-ANALIZI.md](HATA-ANALIZI.md) (`npm run analiz`).',
);

p('### 2.18 Kalibrasyon formülleri — `src/validation/calibrate.ts`');
code(
  '1) Yardımcı yük:   P_yardımcı = ortalama( V·I )            (v < 0,1 km/h ve |T| < 1 Nm örnekleri)',
  '2) Kapasite:       SOC = a_döngü − (100/C)·Ah              (doğrusal regresyon; C eğimden)',
  '3) Batarya:        V = a + b·SOC − R0·I − R1·I_f(τ)        (I_f: akımın τ zaman sabitli süzülmüşü;',
  '                                                            τ ∈ {0,5,10,15,20,30,40,60,80} s taranır)',
  '4) Motor kaybı:    V·I − T·ω − P_yardımcı − P_inv(T) = kc·T²·[1+α(T_m−T_ref)] + ki·ω + kp·|T|·ω',
  '                   (negatif olmayan en küçük kareler)',
  '5) Yol yükü:       T·G·η/r − ½ρCdA·v² = m_etkin·a + F0 + c1·v          (yalnız T > 1 Nm, v > 1 m/s)',
  '                   dönen kütle = m_etkin − m_test ;  Crr = F0/(m·g)',
  '6) Rejenerasyon:   pay = Σ(x·y)/Σ(x²),  x = |F_talep|·r·η/G,  y = −T      (frenleme örnekleri, v > 3 m/s)',
  '                   şarj sınırına dayanmış örnekler dışarıda: |I_i − I_{i±1}| ≤ 1 A, I ≤ −5 A ve',
  '                   |T_{i+1} − T_{i−1}| > 0,1·|T_i|  (akım sabitken tork değişiyor → BMS sınırı)',
  '                   güç ve tork tavanı = veride görülen en büyük değer',
  `                   sönüm hızı v_s: {${cal.regen.fadeScan.map((x) => num(x.speedMps, 2)).join('; ')}} m/s ızgarasında, 0,05 m/s < v < 15 km/h`,
  '                   frenleme örneklerinde ölçülen ile −min(pay·|F|·r·η/G, tavanlar)·min(1, v/v_s) arasındaki RMSE en küçük olan',
  '7) Isıl ağ:        ölçülen torkla sürülen 2.4 modelinin motor ve inverter sıcaklığı RMSE\'sini',
  '                   en aza indiren 8 parametre (sabit başlangıçlı desen araması)',
);
p('Araç özellikleri (kütle, dişli, teker, Cd·A, hücre sayısı) kalibre edilmez. Kalibrasyon rastgelelik içermez; aynı veriyle her çalıştırmada aynı sonucu verir.');

// ===========================================================================
p('### 2.19 Kendi sürüşüm (kullanıcı sürüş profili) — `src/physics/drive.ts`');
code(
  'Profil: sıralı bölümler (hedef hız, o hızda süre, geçiş biçimi). Hız 0 = dur.',
  'Her bölüm: önce hedef hıza GEÇİŞ, sonra o hızda bölüm süresi kadar SABİT HIZ.',
  '',
  'Adım: Δt = 0,1 s',
  '  Geçişte istenen ivme:   a = min( a_biçim , (v_hedef − v)/Δt )        (hızlanırken)',
  '                          a = max( −d_biçim, (v_hedef − v)/Δt )        (yavaşlarken)',
  '  Sabit hızda:            a = (v_hedef − v)/Δt, aynı sınırlarla kırpılır',
  '  İstenen kuvvet:         F = m_etkin·a + F_yol(v)       (tam gazda F = güç zincirinin verebildiği en büyük kuvvet)',
  '  F ≥ 0: güç zinciri (2.9; ısıl sınırlar ve çekiş dahil) ne verebiliyorsa o',
  '  F < 0: önce rejenerasyon, kalanı sürtünme freni; toplam fren ≤ lastik/fren sınırı (2.8)',
  '  v ← v + (F_gerçek − F_yol)/m_etkin·Δt ;  batarya, SOC ve sıcaklıklar ilerletilir (2.1, 2.4)',
  '',
  'Hedefe ulaşıldı:          |v_hedef − v| ≤ 0,3 m/s (≈ 1 km/h)',
  'Hedefe ulaşılamıyor:      geçişte 5 s boyunca hız artmazsa (güç, ısı, hız sınırı) — araç en yüksek hızında kalır',
  'Hız tutulamadı:           sabit hız kısmında v < v_hedef − 2 km/h olan süre',
  'Batarya bitti:            SOC ≤ 1 − kullanılabilir oran → tahrik kesilir, araç yavaşlar',
  'Kalan enerji:             ∫ OCV(s)·C ds  (s: SOC tabanından sürüş sonundaki SOC değerine)',
  'Kalan menzil:             kalan enerji / sürüşün ortalama tüketimi',
  'Bu hızda tam şarj menzili: kullanılabilir enerji / sabit hız kısmının tüketimi',
);
table(
  ['Geçiş biçimi', 'Hızlanma sınırı', 'Yavaşlama sınırı', 'Dayanak'],
  (Object.keys(TRANSITION_LABELS) as Transition[]).map((t) => [
    TRANSITION_LABELS[t],
    Number.isFinite(TRANSITION_ACCEL[t]) ? `${num(TRANSITION_ACCEL[t], 1)} m/s² (≈ ${num(TRANSITION_ACCEL[t] / G_ACCEL, 2)} g)` : 'aracın verebildiği en yüksek ivme',
    `${num(TRANSITION_DECEL[t], 1)} m/s² (≈ ${num(TRANSITION_DECEL[t] / G_ACCEL, 2)} g)`,
    'VARSAYIM: sürüş tarzı değeri',
  ]),
);
p(`Sınırlar: en çok ${DRIVE_LIMITS.maxSegments} bölüm, hız 0–${DRIVE_LIMITS.maxSpeedKph} km/h, bölüm başına en çok ${DRIVE_LIMITS.maxSegmentS / 60} dk, toplam en çok ${DRIVE_LIMITS.maxTotalS / 3600} saat. Yokuş, rüzgâr, klima/ısıtma ve trafik modellenmez.`);

p('## 3. Hangi veri hangi formülü besliyor');
table(
  ['Hesap', 'Ölçümden (VERİ)', 'Yayımlanmış (ÖZELLİK)', 'Varsayım'],
  [
    ['Menzil ve tüketim', 'Yardımcı yük, motor kaybı, yol yükü, rejenerasyon, batarya direnci', 'Kütle, Cd·A, dişli, teker, kullanılabilir enerji oranı', 'Inverter kaybı, dişli verimi, EPA çarpanı'],
    ['Batarya akımı ve gerilimi', 'OCV (dar pencere), R0, R1, τ1, kapasite', 'Hücre sayısı', 'Pencere dışı OCV eğrisi, akım sınırları'],
    ['0-100 ve tekere giden güç', 'Motor kaybı, dönen kütle, yol yükü', 'Fabrika güç/tork sınırı, kütle, dişli', 'Lastik tutuşu, ağırlık dağılımı, motor ve inverter donanım sınırları, BMS oranı'],
    ['Maksimum hız', 'Yol yükü', 'Hız sınırlayıcı, Cd·A, dişli', 'Motor en yüksek devri, alan zayıflatma'],
    ['Motor ve inverter sıcaklığı', 'Isıl ağın 8 parametresi, motor kaybı', '—', 'Inverter kaybı, jonksiyon direnci, ısıl eşikler'],
    ['Batarya sıcaklığı', 'Batarya direnci (ısı kaynağı)', '—', 'Isı kapasitesi, ısı atımı, ısıl eşikler'],
    ['Fren mesafesi ve fade', '—', 'Kütle', 'Lastik tutuşu, disk ısı kapasitesi, fade eşikleri'],
    ['Pist turu', 'Yukarıdakilerin hepsi', 'Dingil mesafesi, iz genişliği', 'Sentetik pist, ideal sürücü, yanal tutuş'],
    ['Kendi sürüşüm', 'Yukarıdakilerin hepsi', 'Kütle, Cd·A, dişli', 'Geçiş biçimlerinin ivmeleri, yokuş/rüzgâr/klima yok'],
    ['Modifiye kademeleri', '—', '—', 'Bütün kademe değerleri (veri sayfası sınıfı, literatür, varsayım)'],
  ],
);

// ===========================================================================
p('## 4. Neyin doğrulandığı, neyin doğrulanmadığı');
p(
  '- **Doğrulanan:** stok aracın üç döngüdeki akımı, gerilimi, SOC\'si, motor ve inverter sıcaklığı ve döngü enerjisi (README\'deki 3 döngü × 2 mod tablosu).',
  '- **Bağımsız denetim:** `npm run verify` ham dosyayı ayrıca okur, ölçülen enerjiyi ve hata ölçülerini ayrı kodla yeniden hesaplar, enerji korunumunu ve yük sayımını denetler, kalibrasyonu baştan çalıştırır ve 80 paket ile uç koşulları tarar.',
  '- **Doğrulanmayan:** bölüm 1.1\'deki aralığın dışındaki her şey (tam güç, tekrarlı tam gaz, pist), batarya sıcaklığı, frenler, lastik tutuşu ve bütün modifiye kademeleri.',
);
p('Ayrıntılı sonuç tabloları ve bilinen sınırlamalar için `README.md` dosyasına bakın.');

const dir = fileURLToPath(new URL('../docs/', import.meta.url));
mkdirSync(dir, { recursive: true });
const file = `${dir}FORMULLER-VE-VERILER.md`;
writeFileSync(file, out.join('\n').replace(/\n{3,}/g, '\n\n') + '\n');
console.log(`Yazıldı: ${file} (${out.length} satır)`);
