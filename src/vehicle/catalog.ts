/**
 * Modifiye kataloğu: 11 kategori, her birinde stok + birkaç kademe.
 *
 * Her kademe stok `VehicleConfig` üzerinde yalnız kendi alt nesnesini değiştirir. Değerlerin
 * kaynağı her kademede `source` alanında yazılıdır. Kaynak sınıfları:
 *   - "veri sayfası sınıfı": belirli bir ürün ailesinin yayımlanmış veri sayfalarındaki tipik
 *     değerler (birebir tek bir ürünün ölçümü değildir).
 *   - "literatür": ders kitabı / SAE-ORNL raporu / yönetmelik sınıfı aralıkları.
 *   - "varsayım": yayımlanmış ölçüm bulunmayan, mühendislik ölçeklemesiyle seçilen değer.
 * HİÇBİR modifiye kademesi araç üzerinde ölçülerek doğrulanmamıştır (bkz. README "Güvenilirlik").
 */
import type { VehicleConfig } from '../physics/types';

export type CategoryId =
  | 'battery'
  | 'motor'
  | 'inverter'
  | 'software'
  | 'cooling'
  | 'aero'
  | 'weight'
  | 'tires'
  | 'gear'
  | 'diff'
  | 'brakes';

export interface ModTier {
  /** Kısa ad (düğme üzerinde). */
  short: string;
  name: string;
  description: string;
  /** Değerlerin nereden geldiği. */
  source: string;
  /** Stok yapılandırmanın kopyası `v` üzerinde değişiklik yapar; `stock` yalnız okunur. */
  apply: (v: VehicleConfig, stock: VehicleConfig) => void;
}

export interface ModCategory {
  id: CategoryId;
  name: string;
  /** Bu kategorinin etkilediği 3D parça kimliği. */
  part: string;
  tiers: ModTier[];
}

const noop = (): void => undefined;

export const CATALOG: ModCategory[] = [
  {
    id: 'battery',
    name: 'Batarya',
    part: 'battery',
    tiers: [
      {
        short: 'Stok',
        name: 'Stok 62 kWh (AESC NMC, pasif soğutma)',
        description: '96s3p, ~174 Ah. Hücre tepe akımı ~3,3C (580 A), sürekli ~1,5C.',
        source: 'Kapasite, iç direnç ve OCV: Argonne verisinden kalibre. Akım sınırları: varsayım (enerji tipi NMC kese hücre sınıfı).',
        apply: noop,
      },
      {
        short: 'K1',
        name: 'Yeni nesil 62 kWh (yüksek güçlü NMC kese hücre)',
        description: 'Aynı kapasite; tepe 4,5C (780 A), sürekli 2C; iç direnç −%25; −25 kg.',
        source:
          'Veri sayfası sınıfı: LG E66A tipi ~65 Ah kese hücreler (Taycan/e-tron GT paketi ~4–6C kısa süreli deşarj, ~260 Wh/kg). Direnç ölçeği varsayım.',
        apply: (v, s) => {
          v.battery.label = 'Yeni nesil 62 kWh NMC';
          v.battery.peakDischargeA = 780;
          v.battery.contDischargeA = 350;
          v.battery.peakChargeA = 300;
          v.battery.r0Ohm = s.battery.r0Ohm * 0.75;
          v.battery.r1Ohm = s.battery.r1Ohm * 0.75;
          v.battery.heatCapacityJPerK = s.battery.heatCapacityJPerK * 0.94;
          v.battery.massDeltaKg = -25;
        },
      },
      {
        short: 'K2',
        name: 'Büyük paket 82 kWh (96s4p eşdeğeri)',
        description: '~232 Ah; tepe 4,5C (1040 A), sürekli 2C; iç direnç −%44; +70 kg.',
        source:
          'Veri sayfası sınıfı: K1 hücreleri, paralel sayısı 3→4 (direnç ∝ 1/paralel). Kütle: ~+20 kWh × ~3,5 kg/kWh paket düzeyi (varsayım).',
        apply: (v, s) => {
          v.battery.label = 'Büyük paket 82 kWh';
          v.battery.capacityAh = s.battery.capacityAh * (4 / 3);
          v.battery.peakDischargeA = 1040;
          v.battery.contDischargeA = 465;
          v.battery.peakChargeA = 400;
          v.battery.r0Ohm = s.battery.r0Ohm * 0.75 * 0.75;
          v.battery.r1Ohm = s.battery.r1Ohm * 0.75 * 0.75;
          v.battery.heatCapacityJPerK = s.battery.heatCapacityJPerK * 1.17;
          v.battery.massDeltaKg = 70;
        },
      },
      {
        short: 'K3',
        name: 'Yarış paketi 45 kWh (yüksek güç silindirik hücre)',
        description: '~126 Ah; tepe 10C (1260 A), sürekli 5C; −130 kg. Menzil belirgin düşer.',
        source:
          'Veri sayfası sınıfı: Molicel P42A tipi 21700 güç hücresi (4,2 Ah, 45 A sürekli ≈ 10,7C, DCIR ~16 mΩ → Ah başına direnç stokun ~%55\'i). Paket kütlesi ~160 Wh/kg varsayımı.',
        apply: (v, s) => {
          const ahRatio = 126 / s.battery.capacityAh;
          v.battery.label = 'Yarış paketi 45 kWh';
          v.battery.capacityAh = 126;
          v.battery.peakDischargeA = 1260;
          v.battery.contDischargeA = 630;
          v.battery.peakChargeA = 500;
          v.battery.r0Ohm = (s.battery.r0Ohm / ahRatio) * 0.55;
          v.battery.r1Ohm = (s.battery.r1Ohm / ahRatio) * 0.55;
          v.battery.heatCapacityJPerK = s.battery.heatCapacityJPerK * 0.68;
          v.battery.tempDerateStartC = 55;
          v.battery.tempMaxC = 65;
          v.battery.massDeltaKg = -130;
        },
      },
    ],
  },
  {
    id: 'motor',
    name: 'Motor',
    part: 'motor',
    tiers: [
      {
        short: 'Stok',
        name: 'Stok EM57 (160 kW / 340 Nm)',
        description: 'Donanım zarfı ~180 kW / 360 Nm varsayıldı; fabrika yazılımı 160 kW / 340 Nm ile sınırlar.',
        source: 'Kayıp ve ısı parametreleri: Argonne verisinden kalibre. Donanım zarfı: varsayım.',
        apply: noop,
      },
      {
        short: 'K1',
        name: 'Yeniden sarılmış EM57 (200 kW / 400 Nm)',
        description: 'Hairpin sargı: bakır kaybı −%15; tepe tork için ~625 A faz akımı ister.',
        source:
          'Varsayım: dönüşüm (EV conversion) topluluğunda Leaf motorlarının fabrika gücünün üstünde çalıştırılması deneyimi; hairpin sargının dolgu faktörü kazancı (literatür ~%10–20 düşük DC direnç).',
        apply: (v, s) => {
          v.motor.label = 'Yeniden sarılmış EM57 (200 kW / 400 Nm)';
          v.motor.peakTorqueNm = 400;
          v.motor.peakPowerKw = 200;
          v.motor.kCopper = s.motor.kCopper * 0.85;
          v.motor.regenTorqueNm = Math.max(s.motor.regenTorqueNm, 250);
          v.motor.massDeltaKg = 3;
        },
      },
      {
        short: 'K2',
        name: 'Performans PMSM (250 kW / 450 Nm, yağ soğutmalı)',
        description: '16 000 rpm; tepe tork için ~800 A faz akımı ister; +10 kg.',
        source:
          'Veri sayfası sınıfı: Tesla Model 3 Performance arka tahrik ünitesi sınıfı (≈ 211–250 kW, ≈ 420–450 Nm, ≈ 17–18 bin rpm). Kayıp ve ısıl parametreler stok modelin ölçeklenmişi (varsayım).',
        apply: (v, s) => {
          v.motor.label = 'Performans PMSM (250 kW / 450 Nm)';
          v.motor.peakTorqueNm = 450;
          v.motor.peakPowerKw = 250;
          v.motor.fwCornerRpm = 6500;
          v.motor.maxRpm = 16000;
          v.motor.ktNmPerA = 0.56;
          v.motor.kCopper = s.motor.kCopper * 0.72;
          v.motor.kIron = s.motor.kIron * 0.9;
          v.motor.kLoad = s.motor.kLoad * 0.85;
          v.motor.cWindingJPerK = s.motor.cWindingJPerK * 1.3;
          v.motor.rWindingStatorKPerW = s.motor.rWindingStatorKPerW * 0.55;
          v.motor.cStatorJPerK = s.motor.cStatorJPerK * 1.35;
          v.motor.rStatorCoolantKPerW = s.motor.rStatorCoolantKPerW * 0.75;
          v.motor.regenTorqueNm = 300;
          v.motor.rotorInertiaKgM2 = 0.045;
          v.motor.massDeltaKg = 10;
        },
      },
      {
        short: 'K3',
        name: 'Yarış sınıfı ünite (350 kW / 600 Nm)',
        description: '18 000 rpm; tepe tork için ~1000 A faz akımı ister; +25 kg.',
        source:
          'Veri sayfası sınıfı: Tesla Plaid / Lucid sınıfı yüksek güç yoğunluklu PMSM (motor başına ≈ 300–500 kW). Kayıp ve ısıl parametreler stok modelin ölçeklenmişi (varsayım).',
        apply: (v, s) => {
          v.motor.label = 'Yarış sınıfı ünite (350 kW / 600 Nm)';
          v.motor.peakTorqueNm = 600;
          v.motor.peakPowerKw = 350;
          v.motor.fwCornerRpm = 6500;
          v.motor.maxRpm = 18000;
          v.motor.ktNmPerA = 0.6;
          v.motor.kCopper = s.motor.kCopper * 0.55;
          v.motor.kIron = s.motor.kIron * 1.3;
          v.motor.kLoad = s.motor.kLoad * 0.85;
          v.motor.cWindingJPerK = s.motor.cWindingJPerK * 1.7;
          v.motor.rWindingStatorKPerW = s.motor.rWindingStatorKPerW * 0.4;
          v.motor.cStatorJPerK = s.motor.cStatorJPerK * 1.7;
          v.motor.rStatorCoolantKPerW = s.motor.rStatorCoolantKPerW * 0.6;
          v.motor.regenTorqueNm = 400;
          v.motor.rotorInertiaKgM2 = 0.06;
          v.motor.massDeltaKg = 25;
        },
      },
    ],
  },
  {
    id: 'inverter',
    name: 'Inverter',
    part: 'inverter',
    tiers: [
      {
        short: 'Si IGBT',
        name: 'Stok Si IGBT (560 A rms)',
        description: 'Kayıp ≈ 3,84·I + 0,0036·I² W. Kısmi yükte diz gerilimi yüzünden verimsiz.',
        source: 'Veri sayfası sınıfı: 650–750 V otomotiv IGBT modülü, 5 kHz (hesap leaf.ts içinde). Akım sınırı: varsayım.',
        apply: noop,
      },
      {
        short: 'SiC',
        name: 'SiC MOSFET (650 A rms)',
        description: 'Kayıp ≈ 0,75·I + 0,0075·I² W: kısmi yükte ~3 kat az kayıp → menzil artar. T_j 175 °C.',
        source:
          'Veri sayfası sınıfı: 750–1200 V SiC güç modülleri (R_ds,on ≈ 2,5 mΩ sıcak → 3·R·I²; anahtarlama enerjisi Si IGBT\'nin ~%20–30\'u, 10 kHz). Literatür: SiC inverterle %3–6 menzil kazancı bildirimleri.',
        apply: (v) => {
          v.inverter.label = 'SiC MOSFET (650 A)';
          v.inverter.tech = 'SiC MOSFET';
          v.inverter.maxPhaseCurrentA = 650;
          v.inverter.lossLinWPerA = 0.75;
          v.inverter.lossQuadWPerA2 = 0.0075;
          v.inverter.rJunctionKPerW = 0.022;
          v.inverter.junctionMaxC = 175;
          v.inverter.massDeltaKg = -3;
        },
      },
      {
        short: 'SiC+',
        name: 'SiC MOSFET yüksek akım (900 A rms)',
        description: 'Daha büyük yonga alanı: kayıp ≈ 0,75·I + 0,0050·I² W; güçlü motorların tork akımını verir.',
        source: 'Veri sayfası sınıfı: paralel yongalı yüksek akım SiC modülleri (R_ds,on ≈ 1,7 mΩ sıcak). Varsayım: ısıl direnç yonga alanıyla ölçeklendi.',
        apply: (v) => {
          v.inverter.label = 'SiC MOSFET yüksek akım (900 A)';
          v.inverter.tech = 'SiC MOSFET';
          v.inverter.maxPhaseCurrentA = 900;
          v.inverter.lossLinWPerA = 0.75;
          v.inverter.lossQuadWPerA2 = 0.005;
          v.inverter.rJunctionKPerW = 0.016;
          v.inverter.junctionMaxC = 175;
          v.inverter.massDeltaKg = 0;
        },
      },
      {
        short: 'GaN',
        name: 'GaN HEMT (600 A rms, deneysel)',
        description: 'En düşük anahtarlama kaybı: ≈ 0,35·I + 0,0075·I² W. Bu güçte seri üretim çekiş inverteri yok.',
        source:
          'Literatür: 650 V GaN çekiş inverteri prototipleri (yüksek anahtarlama frekansı, çok düşük anahtarlama kaybı). Akım ve ısıl değerler varsayım; GaN\'ın R_on\'u sıcaklıkla hızlı artar, T_j 150 °C alındı.',
        apply: (v) => {
          v.inverter.label = 'GaN HEMT (600 A, deneysel)';
          v.inverter.tech = 'GaN HEMT';
          v.inverter.maxPhaseCurrentA = 600;
          v.inverter.lossLinWPerA = 0.35;
          v.inverter.lossQuadWPerA2 = 0.0075;
          v.inverter.rJunctionKPerW = 0.03;
          v.inverter.junctionMaxC = 150;
          v.inverter.massDeltaKg = -5;
        },
      },
    ],
  },
  {
    id: 'software',
    name: 'Yazılım',
    part: 'inverter',
    tiers: [
      {
        short: 'Stok',
        name: 'Fabrika yazılımı',
        description: '160 kW / 340 Nm tavan, BMS hücre tepe akımının %85\'i, 157 km/h sınırlayıcı.',
        source: 'Güç/tork/hız: Nissan özellikleri. BMS oranı: varsayım. Rejenerasyon payı ve tavanı: Argonne verisinden.',
        apply: noop,
      },
      {
        short: 'K1',
        name: 'Kademe 1: +%10 güç, sınırlayıcı 180 km/h',
        description: '176 kW / 360 Nm tavan, BMS %92. Donanım bunu veremiyorsa kazanç olmaz.',
        source: 'Literatür: piyasadaki EV yazılım paketleri tipik olarak +%10–20 güç verir (ör. üretici "hızlanma artışı" paketleri). Değerler varsayım.',
        apply: (v) => {
          v.software.label = 'Kademe 1 (+%10)';
          v.software.powerCapKw = 176;
          v.software.torqueCapNm = 360;
          v.software.battCurrentFraction = 0.92;
          v.software.speedLimiterKph = 180;
        },
      },
      {
        short: 'K2',
        name: 'Kademe 2: sınırlar donanıma kadar açık',
        description: 'Güç/tork tavanı yok, BMS hücre tepe akımının %100\'ü, hız sınırlayıcı kapalı, rejenerasyon 60 kW.',
        source: 'Varsayım: yazılım tavanlarının kaldırılıp donanım değerlerinin sınır yapılması.',
        apply: (v) => {
          v.software.label = 'Kademe 2 (donanım sınırı)';
          v.software.powerCapKw = null;
          v.software.torqueCapNm = null;
          v.software.battCurrentFraction = 1.0;
          v.software.speedLimiterKph = null;
          v.software.regenPowerCapKw = 60;
        },
      },
      {
        short: 'K3',
        name: 'Kademe 3: yarış haritası (hücre sınırının %15 üstü)',
        description: 'BMS %115 (hücre tepe sınırı AŞILIR), ısıl eşikler +10 °C, rejenerasyon 80 kW. Ömür ve güvenlik riski.',
        source: 'Varsayım: koruma paylarının bilinçli olarak kısılması. Hücre üreticisi sınırlarının aşılması garanti dışıdır.',
        apply: (v) => {
          v.software.label = 'Kademe 3 (yarış haritası)';
          v.software.powerCapKw = null;
          v.software.torqueCapNm = null;
          v.software.battCurrentFraction = 1.15;
          v.software.speedLimiterKph = null;
          v.software.thermalMarginC = 10;
          v.software.regenPowerCapKw = 80;
          v.software.regenShare = Math.max(v.software.regenShare, 0.9);
        },
      },
    ],
  },
  {
    id: 'cooling',
    name: 'Soğutma',
    part: 'cooling',
    tiers: [
      {
        short: 'Stok',
        name: 'Stok (motor/inverter sıvı, batarya pasif)',
        description: 'Batarya fansız: ısıyı çok yavaş atar (zaman sabiti ~8,5 saat).',
        source: 'Radyatör ve su devresi: Argonne verisinden kalibre. Batarya ısı atımı: varsayım (ölçüm yok).',
        apply: noop,
      },
      {
        short: 'K1',
        name: 'Büyük radyatör + yüksek debili pompa',
        description: 'Radyatör iletkenliği ×1,6; su hacmi +%20; motor ceketi akışı +%15; +40 W pompa.',
        source: 'Literatür: radyatör UA ön alanla ve hava debisiyle yaklaşık doğrusal artar; değerler varsayım.',
        apply: (v, s) => {
          v.cooling.label = 'Büyük radyatör + pompa';
          v.cooling.radiatorG0WPerK = s.cooling.radiatorG0WPerK * 1.6;
          v.cooling.radiatorG1WPerKPerMps = s.cooling.radiatorG1WPerKPerMps * 1.6;
          v.cooling.coolantHeatCapJPerK = s.cooling.coolantHeatCapJPerK * 1.2;
          v.cooling.motorJacketFactor = 1.15;
          v.cooling.auxPowerW = 40;
          v.cooling.massDeltaKg = 4;
        },
      },
      {
        short: 'K2',
        name: 'K1 + batarya sıvı soğutma plakası',
        description: 'Batarya ayrı radyatörle ortama ~150 W/K ısı atar (stok ~12 W/K); pompalar +70 W; +14 kg.',
        source: 'Literatür: sıvı soğutmalı paketlerde hücre–soğutucu iletkenliği pasif paketin 10 katı mertebesinde. Sonradan takma (retrofit) değeri varsayım.',
        apply: (v, s) => {
          v.cooling.label = 'Büyük radyatör + batarya soğutma plakası';
          v.cooling.radiatorG0WPerK = s.cooling.radiatorG0WPerK * 1.6;
          v.cooling.radiatorG1WPerKPerMps = s.cooling.radiatorG1WPerKPerMps * 1.6;
          v.cooling.coolantHeatCapJPerK = s.cooling.coolantHeatCapJPerK * 1.2;
          v.cooling.motorJacketFactor = 1.15;
          v.cooling.battSink = 'ambient';
          v.cooling.battConductanceWPerK = 150;
          v.cooling.auxPowerW = 70;
          v.cooling.massDeltaKg = 14;
        },
      },
      {
        short: 'K3',
        name: 'Chiller (batarya) + motor yağ püskürtme + çift radyatör',
        description:
          'Batarya 32 °C üstüne çıkınca klima devresi devreye girer (en çok 5 kW ısı; kompresör gücü ≈ ısı/2,5); radyatör ×2; motor ısı atımı ×1,6; pompalar +100 W; +22 kg.',
        source: 'Literatür: modern EV\'lerde chiller kapasitesi tipik 4–8 kW; yağ püskürtmeli stator soğutma su ceketine göre %40–80 daha iyi ısı atımı. Değerler varsayım.',
        apply: (v, s) => {
          v.cooling.label = 'Chiller + yağ püskürtme + çift radyatör';
          v.cooling.radiatorG0WPerK = s.cooling.radiatorG0WPerK * 2.0;
          v.cooling.radiatorG1WPerKPerMps = s.cooling.radiatorG1WPerKPerMps * 2.0;
          v.cooling.coolantHeatCapJPerK = s.cooling.coolantHeatCapJPerK * 1.3;
          v.cooling.motorJacketFactor = 1.6;
          v.cooling.battSink = 'chiller';
          v.cooling.battConductanceWPerK = 300;
          v.cooling.chillerSetpointC = 32;
          v.cooling.chillerMaxW = 5000;
          v.cooling.auxPowerW = 100;
          v.cooling.massDeltaKg = 22;
        },
      },
    ],
  },
  {
    id: 'aero',
    name: 'Aerodinamik',
    part: 'body',
    tiers: [
      {
        short: 'Stok',
        name: 'Stok gövde (Cd 0,28)',
        description: 'Ön alan 2,276 m²; hafif kaldırma.',
        source: 'Cd: Nissan. Ön alan: yaygın alıntılanan değer. Veriden serbest uydurulan Cd·A bununla %3 içinde örtüşüyor.',
        apply: noop,
      },
      {
        short: 'K1',
        name: 'Alt kaplama + düz jant kapakları (Cd 0,265)',
        description: 'Sürtünme −%5; menzile özellikle otoyolda yarar.',
        source: 'Literatür (Hucho, "Aerodynamics of Road Vehicles"): alt kaplama ΔCd ≈ −0,01…−0,02; kapalı jant ΔCd ≈ −0,005…−0,01.',
        apply: (v) => {
          v.aero.label = 'Alt kaplama + jant kapakları (Cd 0,265)';
          v.aero.cd = 0.265;
          v.aero.massDeltaKg = 4;
        },
      },
      {
        short: 'K2',
        name: 'K1 + 30 mm alçaltma + arka difüzör (Cd 0,25)',
        description: 'Ön alan −%1; kaldırma azalır.',
        source: 'Literatür (Hucho): 30 mm alçaltma ΔCd ≈ −0,01…−0,015 ve kaldırmada azalma. Değerler varsayım.',
        apply: (v, s) => {
          v.aero.label = 'Alçaltma + difüzör (Cd 0,25)';
          v.aero.cd = 0.25;
          v.aero.frontalAreaM2 = s.aero.frontalAreaM2 * 0.99;
          v.aero.liftCoeffFront = 0.02;
          v.aero.liftCoeffRear = 0.0;
          v.aero.massDeltaKg = 8;
        },
      },
      {
        short: 'Pist',
        name: 'Pist paketi: splitter + büyük arka kanat (Cd 0,34)',
        description: 'Bastırma kuvveti (C_L ≈ −0,40) viraj ve frenlemeye yarar; sürtünme +%21 → menzil ve son hız düşer.',
        source: 'Literatür: binek araca eklenen kanat/splitter paketlerinde ΔCd ≈ +0,03…+0,08, C_L ≈ −0,2…−0,5. Değerler varsayım.',
        apply: (v) => {
          v.aero.label = 'Pist paketi (Cd 0,34, bastırma)';
          v.aero.cd = 0.34;
          v.aero.frontalAreaM2 = 2.3;
          v.aero.liftCoeffFront = -0.12;
          v.aero.liftCoeffRear = -0.28;
          v.aero.massDeltaKg = 15;
        },
      },
    ],
  },
  {
    id: 'weight',
    name: 'Ağırlık azaltma',
    part: 'chassis',
    tiers: [
      { short: 'Stok', name: 'Stok', description: 'Boş ağırlık 1731 kg + 75 kg sürücü.', source: 'Boş ağırlık: yayımlanmış özellik.', apply: noop },
      {
        short: '−40',
        name: 'Hafif: −40 kg',
        description: 'Arka koltuk, bagaj döşemesi, hafif 12 V akü.',
        source: 'Varsayım: tipik sökülebilir parça kütleleri (arka koltuk ~20–25 kg, 12 V akü farkı ~8–10 kg).',
        apply: (v) => {
          v.chassis.label = 'Hafifletme −40 kg';
          v.chassis.massDeltaKg = -40;
        },
      },
      {
        short: '−90',
        name: 'Orta: −90 kg',
        description: 'Hafif ön koltuklar, iç trim ve ses yalıtımının sökülmesi.',
        source: 'Varsayım: pist günü araçlarında tipik hafifletme (ön koltuk başına ~10–15 kg, trim/yalıtım ~25–30 kg).',
        apply: (v) => {
          v.chassis.label = 'Hafifletme −90 kg';
          v.chassis.massDeltaKg = -90;
        },
      },
      {
        short: '−180',
        name: 'Yarış: −180 kg',
        description: 'Tam soyma, polikarbonat camlar, karbon kaput/kapak.',
        source: 'Varsayım: yarış hazırlığında ulaşılan tipik değerler; yola çıkış uygunluğunu etkiler.',
        apply: (v) => {
          v.chassis.label = 'Hafifletme −180 kg';
          v.chassis.massDeltaKg = -180;
        },
      },
    ],
  },
  {
    id: 'tires',
    name: 'Lastik ve teker',
    part: 'wheels',
    tiers: [
      {
        short: 'Stok',
        name: 'Stok 215/50R17 eko lastik',
        description: 'μ ≈ 0,90; Crr veriden 0,0089 (AB etiketi C sınıfına denk).',
        source: 'Crr ve hıza bağlı terim: Argonne verisinden kalibre. μ: varsayım (eko yaz lastiği, kuru asfalt).',
        apply: noop,
      },
      {
        short: 'Eko',
        name: 'Düşük dirençli eko lastik (AB etiketi A)',
        description: 'Crr 0,0062; tutuş biraz düşer (μ 0,88).',
        source: 'AB 2020/740 lastik etiketi: A sınıfı yuvarlanma direnci ≤ 6,5 kg/t. μ: varsayım.',
        apply: (v) => {
          v.tires.label = 'Düşük dirençli eko (A sınıfı)';
          v.tires.crr = 0.0062;
          v.tires.muPeak = 0.88;
          v.tires.muLateral = 0.86;
        },
      },
      {
        short: 'UHP',
        name: 'UHP yaz lastiği',
        description: 'μ 1,05; Crr 0,0100 (AB etiketi D); +2 kg.',
        source: 'AB 2020/740: D sınıfı 9,1–10,5 kg/t. μ: literatür (UHP yaz lastiği kuru asfalt ~1,0–1,1).',
        apply: (v) => {
          v.tires.label = 'UHP yaz lastiği';
          v.tires.crr = 0.01;
          v.tires.muPeak = 1.05;
          v.tires.muLateral = 1.03;
          v.tires.massDeltaKg = 2;
        },
      },
      {
        short: 'UHP+jant',
        name: 'UHP + hafif dövme jant (teker başına −4 kg)',
        description: 'Aynı lastik; dönel atalet −%18, toplam −16 kg.',
        source: 'Varsayım: 17" döküm → dövme jant kütle farkı ~3–5 kg/teker; atalet kütleyle ölçeklendi.',
        apply: (v, s) => {
          v.tires.label = 'UHP + hafif dövme jant';
          v.tires.crr = 0.01;
          v.tires.muPeak = 1.05;
          v.tires.muLateral = 1.03;
          v.tires.wheelInertiaKgM2 = s.tires.wheelInertiaKgM2 * 0.82;
          v.tires.massDeltaKg = -16;
        },
      },
      {
        short: 'Yarı slick',
        name: 'Yarı slick (200TW, 235 mm)',
        description: 'μ 1,25; Crr 0,0125; atalet +%5; +4 kg. Menzil düşer.',
        source: 'Literatür: 200 treadwear sınıfı pist lastiklerinde kuru μ ~1,2–1,4; yuvarlanma direnci AB etiketi E sınıfı ve üstü.',
        apply: (v, s) => {
          v.tires.label = 'Yarı slick (200TW)';
          v.tires.crr = 0.0125;
          v.tires.muPeak = 1.25;
          v.tires.muLateral = 1.22;
          v.tires.wheelInertiaKgM2 = s.tires.wheelInertiaKgM2 * 1.05;
          v.tires.massDeltaKg = 4;
        },
      },
    ],
  },
  {
    id: 'gear',
    name: 'Dişli oranı',
    part: 'gearbox',
    tiers: [
      {
        short: '8,14',
        name: 'Stok 8,139:1',
        description: 'Motor devir sınırında ~161 km/h.',
        source: 'Oran: veri dosyası (motor devri/hız oranıyla doğrulandı). Verim %97: literatür varsayımı.',
        apply: noop,
      },
      {
        short: '9,5',
        name: 'Kısa 9,5:1',
        description: 'Tekerlek torku +%17; son hız devir sınırıyla düşer. Güçlendirilmiş dişli (550 Nm).',
        source: 'Varsayım: piyasadaki alternatif nihai oran setleri; tork kapasitesi varsayım.',
        apply: (v) => {
          v.gear.label = 'Kısa 9,5:1';
          v.gear.ratio = 9.5;
          v.gear.maxInputTorqueNm = 550;
          v.gear.massDeltaKg = 1;
        },
      },
      {
        short: '7,0',
        name: 'Uzun 7,0:1',
        description: 'Tekerlek torku −%14; devir sınırı hızı yükselir. Güçlendirilmiş dişli (550 Nm).',
        source: 'Varsayım: piyasadaki alternatif nihai oran setleri; tork kapasitesi varsayım.',
        apply: (v) => {
          v.gear.label = 'Uzun 7,0:1';
          v.gear.ratio = 7.0;
          v.gear.maxInputTorqueNm = 550;
          v.gear.massDeltaKg = 1;
        },
      },
      {
        short: '6,0',
        name: 'Çok uzun 6,0:1',
        description: 'Yüksek hız için; kalkış zayıflar. Güçlendirilmiş dişli (650 Nm).',
        source: 'Varsayım: yüksek hız amaçlı özel nihai oran; dişli tork kapasitesi de varsayımdır (ölçüm yok).',
        apply: (v) => {
          v.gear.label = 'Çok uzun 6,0:1';
          v.gear.ratio = 6.0;
          v.gear.maxInputTorqueNm = 650;
          v.gear.massDeltaKg = 2;
        },
      },
    ],
  },
  {
    id: 'diff',
    name: 'Diferansiyel',
    part: 'differential',
    tiers: [
      {
        short: 'Açık',
        name: 'Açık diferansiyel',
        description: 'İki tekere eşit tork: tutuşu az olan teker sınırı belirler.',
        source: 'Varsayım: düz hatta ~%5 tutuş farkı kaybı; virajda iç teker yükü hesapla bulunur.',
        apply: noop,
      },
      {
        short: 'LSD',
        name: 'Helisel LSD (TBR 2,5)',
        description: 'Dış tekere iç tekerin 2,5 katına kadar tork; viraj çıkışı ve kalkış iyileşir; +3 kg.',
        source: 'Veri sayfası sınıfı: helisel (Torsen/Quaife ATB tipi) diferansiyeller, tork dağıtım oranı ~2–3.',
        apply: (v) => {
          v.diff.label = 'Helisel LSD';
          v.diff.type = 'lsd';
          v.diff.straightUtilization = 0.98;
          v.diff.torqueBiasRatio = 2.5;
          v.diff.massDeltaKg = 3;
        },
      },
      {
        short: 'Kilitli',
        name: 'Kilitli (spool)',
        description: 'Çekiş tam; ama viraja girişte önden kaydırır (viraj hızı −%3).',
        source: 'Varsayım: kilitli diferansiyelin önden çekişli araçta yarattığı önden kayma literatürde nitel olarak bilinir; %3 varsayım.',
        apply: (v) => {
          v.diff.label = 'Kilitli diferansiyel';
          v.diff.type = 'locked';
          v.diff.straightUtilization = 1.0;
          v.diff.torqueBiasRatio = 100;
          v.diff.cornerSpeedFactor = 0.97;
        },
      },
      {
        short: 'TV',
        name: 'Aktif tork vektörleme',
        description: 'Çekiş tam; savrulma momenti viraj hızını ~%2 artırır; +6 kg.',
        source: 'Literatür: tork vektörlemenin yanal ivme sınırına katkısı tipik %2–5. Değer varsayım.',
        apply: (v) => {
          v.diff.label = 'Tork vektörleme';
          v.diff.type = 'torque_vectoring';
          v.diff.straightUtilization = 1.0;
          v.diff.torqueBiasRatio = 100;
          v.diff.cornerSpeedFactor = 1.02;
          v.diff.massDeltaKg = 6;
        },
      },
    ],
  },
  {
    id: 'brakes',
    name: 'Frenler',
    part: 'brakes',
    tiers: [
      {
        short: 'Stok',
        name: 'Stok frenler (ön 283 mm)',
        description: 'Fade ~400 °C\'de başlar.',
        source: 'Disk ölçüsü: Nissan. Isı kapasitesi, soğuma ve fade eşiği: varsayım (ölçüm yok).',
        apply: noop,
      },
      {
        short: 'Balata',
        name: 'Performans balata + çelik örgü hortum + DOT 5.1',
        description: 'Fade 550 °C\'de başlar; fren kuvveti +%10.',
        source: 'Veri sayfası sınıfı: performans yol/pist balatalarının çalışma aralığı ~100–650 °C.',
        apply: (v, s) => {
          v.brakes.label = 'Performans balata';
          v.brakes.fadeStartC = 550;
          v.brakes.fadeEndC = 750;
          v.brakes.fadeMinFactor = 0.6;
          v.brakes.maxForceN = s.brakes.maxForceN * 1.1;
        },
      },
      {
        short: 'Büyük disk',
        name: 'Büyük disk kiti (330 mm, 4 pistonlu)',
        description: 'Isı kapasitesi ×1,5, soğuma ×1,3, kuvvet +%30; +6 kg.',
        source: 'Varsayım: disk kütlesi çap ve kalınlıkla ölçeklendi (330×32 mm ≈ 11 kg/disk).',
        apply: (v, s) => {
          v.brakes.label = 'Büyük disk kiti';
          v.brakes.discHeatCapJPerK = s.brakes.discHeatCapJPerK * 1.5;
          v.brakes.coolingH0WPerK = s.brakes.coolingH0WPerK * 1.3;
          v.brakes.coolingH1WPerKPerMps = s.brakes.coolingH1WPerKPerMps * 1.3;
          v.brakes.fadeStartC = 550;
          v.brakes.fadeEndC = 750;
          v.brakes.fadeMinFactor = 0.6;
          v.brakes.maxForceN = s.brakes.maxForceN * 1.3;
          v.brakes.massDeltaKg = 6;
        },
      },
      {
        short: 'Karbon',
        name: 'Karbon-seramik',
        description: 'Fade 900 °C\'ye kadar yok; −10 kg.',
        source: 'Literatür: karbon-seramik disklerde çalışma sıcaklığı ~900–1000 °C, kütle çelik diskin ~yarısı.',
        apply: (v, s) => {
          v.brakes.label = 'Karbon-seramik';
          v.brakes.discHeatCapJPerK = s.brakes.discHeatCapJPerK * 1.1;
          v.brakes.coolingH0WPerK = s.brakes.coolingH0WPerK * 1.3;
          v.brakes.coolingH1WPerKPerMps = s.brakes.coolingH1WPerKPerMps * 1.3;
          v.brakes.fadeStartC = 900;
          v.brakes.fadeEndC = 1100;
          v.brakes.fadeMinFactor = 0.8;
          v.brakes.maxForceN = s.brakes.maxForceN * 1.35;
          v.brakes.massDeltaKg = -10;
        },
      },
    ],
  },
];

export const CATEGORY_IDS: CategoryId[] = CATALOG.map((c) => c.id);

/** Bir paket: her kategori için seçilen kademe indisi (0 = stok). */
export type Selection = Record<CategoryId, number>;

export function stockSelection(): Selection {
  const s = {} as Selection;
  for (const c of CATALOG) s[c.id] = 0;
  return s;
}

export function selectionKey(sel: Selection): string {
  return CATEGORY_IDS.map((id) => sel[id]).join('-');
}

export function categoryById(id: CategoryId): ModCategory {
  const c = CATALOG.find((x) => x.id === id);
  if (!c) throw new Error(`Bilinmeyen kategori: ${id}`);
  return c;
}

/**
 * Stok araca bir paketi uygular ve TEK `VehicleConfig` döndürür.
 * Stok nesne değişmez (derin kopya üzerinde çalışılır).
 */
export function applySelection(stock: VehicleConfig, sel: Selection, name = 'Modifiyeli'): VehicleConfig {
  const v = structuredClone(stock);
  v.name = name;
  for (const c of CATALOG) {
    const idx = sel[c.id] ?? 0;
    const tier = c.tiers[idx];
    if (!tier) throw new Error(`${c.name}: geçersiz kademe ${idx}`);
    tier.apply(v, stock);
  }
  return v;
}

/** Arayüz ve testler için hazır paketler (kabul senaryoları). */
export const PRESETS: Array<{ id: string; name: string; selection: Partial<Selection> }> = [
  { id: 'stock', name: 'Stok', selection: {} },
  { id: 'motor-only', name: 'Yalnız motor (en üst)', selection: { motor: 3 } },
  { id: 'motor-batt-sw', name: 'Motor + batarya + yazılım', selection: { motor: 3, battery: 2, software: 2 } },
  {
    id: 'power-full',
    name: 'Tam güç zinciri',
    selection: { motor: 3, battery: 2, software: 2, inverter: 2, cooling: 3, tires: 2, diff: 1 },
  },
  { id: 'eco', name: 'Hafif + aerodinamik (menzil)', selection: { weight: 2, aero: 2 } },
  {
    id: 'track',
    name: 'Pist paketi',
    selection: { motor: 2, battery: 3, software: 2, inverter: 2, cooling: 3, aero: 3, weight: 3, tires: 4, diff: 1, brakes: 2 },
  },
];

export function presetSelection(id: string): Selection {
  const p = PRESETS.find((x) => x.id === id);
  if (!p) throw new Error(`Bilinmeyen hazır paket: ${id}`);
  return { ...stockSelection(), ...p.selection };
}
