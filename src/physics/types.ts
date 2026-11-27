/**
 * Tüm fizik modüllerinin paylaştığı veri tipleri.
 *
 * TEK KAYNAK KURALI: Bir aracın bütün özellikleri tek bir `VehicleConfig` nesnesinde durur.
 * Performans, menzil, akım, ısı, uyarılar ve 3D panelleri yalnız bu nesneyi okur; hiçbir modül
 * kendi kopyasını ya da varsayılanını tutmaz.
 */

export interface BatteryParams {
  label: string;
  /** Seri hücre grubu sayısı (Leaf e+: 96s3p). */
  seriesCells: number;
  /** Paket kapasitesi (Ah). */
  capacityAh: number;
  /** Kullanılabilir enerji oranı (kullanılabilir / nominal). */
  usableFraction: number;
  /** Hücre başına açık devre gerilimi tablosu: [SOC 0..1, V]. */
  ocvTable: ReadonlyArray<readonly [number, number]>;
  /** Paket omik direnci (Ω). */
  r0Ohm: number;
  /** Polarizasyon (RC) kolu direnci (Ω) ve zaman sabiti (s). */
  r1Ohm: number;
  tau1S: number;
  /** Hücrelerin ~10 s tepe deşarj akımı sınırı (A) — veri sayfası sınıfı değer. */
  peakDischargeA: number;
  /** Sürekli deşarj akımı sınırı (A). */
  contDischargeA: number;
  /** Rejeneratif (şarj yönü) tepe akım sınırı (A). */
  peakChargeA: number;
  /** Yük altında izin verilen en düşük hücre gerilimi (V). */
  vMinCell: number;
  /** Paket ısı kapasitesi (J/K). */
  heatCapacityJPerK: number;
  /** Güç düşürmenin başladığı ve akımın tabana indiği batarya sıcaklıkları (°C). */
  tempDerateStartC: number;
  tempMaxC: number;
  /** Stok pakete göre kütle farkı (kg). */
  massDeltaKg: number;
}

export interface MotorParams {
  label: string;
  /** Donanım tepe torku (Nm) — kısa süreli. */
  peakTorqueNm: number;
  /** Donanım tepe mekanik gücü (kW), `nominalVdc` geriliminde. Gerilimle orantılı ölçeklenir. */
  peakPowerKw: number;
  nominalVdc: number;
  /** Bu devrin üstünde alan zayıflatma nedeniyle güç (rpm_köşe/rpm)^fwExponent ile düşer. */
  fwCornerRpm: number;
  fwExponent: number;
  maxRpm: number;
  /** Tork sabiti (Nm / A rms faz akımı). */
  ktNmPerA: number;
  /** Kayıp katsayıları: P = kCopper·T² + kIron·ω + kLoad·|T|·ω  (T: Nm, ω: rad/s). */
  kCopper: number;
  kIron: number;
  kLoad: number;
  /** Bakır kaybı katsayısının geçerli olduğu referans sargı sıcaklığı (°C). */
  copperRefTempC: number;
  /** Isıl ağ: sargı düğümü ↔ stator düğümü → soğutma suyu. */
  cWindingJPerK: number;
  rWindingStatorKPerW: number;
  cStatorJPerK: number;
  rStatorCoolantKPerW: number;
  /** Sargı sıcaklığına bağlı güç düşürme penceresi (°C). */
  windingDerateStartC: number;
  windingMaxC: number;
  /** Rejeneratif tepe torku (Nm, pozitif sayı). */
  regenTorqueNm: number;
  rotorInertiaKgM2: number;
  massDeltaKg: number;
}

export type InverterTech = 'Si IGBT' | 'SiC MOSFET' | 'GaN HEMT';

export interface InverterParams {
  label: string;
  tech: InverterTech;
  /** En yüksek faz akımı (A rms). */
  maxPhaseCurrentA: number;
  /** Kayıp: P = lossLinWPerA·I + lossQuadWPerA2·I²  (I: faz akımı, A rms). */
  lossLinWPerA: number;
  lossQuadWPerA2: number;
  /** Soğutucu/sensör düğümünün soğutma suyuna göre ısınması (K/W). */
  rSensorCoolantKPerW: number;
  /** Yarı iletken jonksiyonunun sensör düğümüne göre ısınması (K/W). */
  rJunctionKPerW: number;
  /** Jonksiyon sıcaklığı sınırı (°C). */
  junctionMaxC: number;
  massDeltaKg: number;
}

export interface SoftwareParams {
  label: string;
  /** Motor mili güç tavanı (kW); null = yazılım sınırı yok, donanım belirler. */
  powerCapKw: number | null;
  /** Motor torku tavanı (Nm); null = yok. */
  torqueCapNm: number | null;
  /** BMS'in izin verdiği akım = bu oran × hücre tepe akım sınırı. 1'in üstü hücre sınırını aşar. */
  battCurrentFraction: number;
  /** Hız sınırlayıcı (km/h); null = yok. */
  speedLimiterKph: number | null;
  /** Isıl güç düşürme eşiklerini bu kadar °C geciktirir (0 = fabrika). */
  thermalMarginC: number;
  /** Rejeneratif frenleme: tekerlek fren talebinin motorla karşılanan oranı ve güç tavanı. */
  regenShare: number;
  regenPowerCapKw: number;
  /** Rejeneratif torkun düşük hızda doğrusal olarak sıfıra indiği hız (m/s); altında tork ∝ hız. */
  regenFadeSpeedMps: number;
}

export interface CoolingParams {
  label: string;
  /** Radyatör iletkenliği: g = g0 + g1·v  (W/K; v m/s). */
  radiatorG0WPerK: number;
  radiatorG1WPerKPerMps: number;
  /** Güç elektroniği/motor devresindeki soğutma suyunun ısı kapasitesi (J/K). */
  coolantHeatCapJPerK: number;
  /** Stator→soğutma suyu iletkenliğini çarpar (ör. yağ püskürtmeli soğutma > 1). */
  motorJacketFactor: number;
  /** Bataryanın ısı attığı yer ve iletkenliği (W/K). */
  battSink: 'ambient' | 'chiller';
  battConductanceWPerK: number;
  /** Chiller varsa hedef sıcaklık (°C) ve en çok çekebildiği ısı (W). */
  chillerSetpointC: number;
  chillerMaxW: number;
  /** Ek pompa/fan/kompresör elektrik tüketimi (W, sürekli ortalama). */
  auxPowerW: number;
  massDeltaKg: number;
}

export interface AeroParams {
  label: string;
  cd: number;
  frontalAreaM2: number;
  /** Kaldırma katsayıları (ön/arka aks); negatif = bastırma kuvveti. */
  liftCoeffFront: number;
  liftCoeffRear: number;
  massDeltaKg: number;
}

export interface TireParams {
  label: string;
  /** Kuru asfaltta tepe boyuna sürtünme katsayısı. */
  muPeak: number;
  /** Yanal tepe sürtünme katsayısı. */
  muLateral: number;
  /** Yuvarlanma direnci katsayısı (sabit terim). */
  crr: number;
  /** Hıza bağlı doğrusal direnç terimi (N / (m/s)); lastik + aktarma viskoz kayıpları. */
  rollSpeedCoeffNPerMps: number;
  /** Etkin yuvarlanma yarıçapı (m). */
  radiusM: number;
  /** Tek bir tekerlek + lastiğin dönel ataleti (kg·m²). */
  wheelInertiaKgM2: number;
  /** Dört tekerlek + lastik toplam kütle farkı (kg, stok takıma göre). */
  massDeltaKg: number;
}

export interface GearParams {
  label: string;
  ratio: number;
  /** Dişli + diferansiyel mekanik verimi. */
  efficiency: number;
  /** Dişli kutusunun taşıyabildiği motor torku (Nm) — aşılırsa uyarı. */
  maxInputTorqueNm: number;
  massDeltaKg: number;
}

export type DiffType = 'open' | 'lsd' | 'locked' | 'torque_vectoring';

export interface DiffParams {
  label: string;
  type: DiffType;
  /** Düz hatta kullanılabilen çekiş oranı (iki teker arasındaki tutuş farkı yüzünden <1). */
  straightUtilization: number;
  /** Tork dağıtım oranı (TBR): dış tekere iç tekerin kaç katı tork gidebilir. Açık dif = 1. */
  torqueBiasRatio: number;
  /** Viraj hızı çarpanı (kilitli dif önden kaydırır <1; tork vektörleme >1). */
  cornerSpeedFactor: number;
  massDeltaKg: number;
}

export interface BrakeParams {
  label: string;
  /** Fren sisteminin lastiğe uygulayabildiği en büyük toplam kuvvet (N). */
  maxForceN: number;
  /** Ön disk çiftinin ısı kapasitesi (J/K). */
  discHeatCapJPerK: number;
  /** Disk soğuması: h = h0 + h1·v (W/K). */
  coolingH0WPerK: number;
  coolingH1WPerKPerMps: number;
  /** Fade'in başladığı ve en kötü olduğu disk sıcaklıkları (°C) ve en kötü kuvvet çarpanı. */
  fadeStartC: number;
  fadeEndC: number;
  fadeMinFactor: number;
  massDeltaKg: number;
}

export interface ChassisParams {
  label: string;
  /** Stok boş ağırlık + sürücü (kg). */
  baseMassKg: number;
  /** Ek kütle farkı (ağırlık azaltma kademesi; negatif = hafifletme). */
  massDeltaKg: number;
  wheelbaseM: number;
  trackWidthM: number;
  cgHeightM: number;
  /** Statik ön aks ağırlık oranı. */
  frontWeightFraction: number;
  /** Tahrik aksı. */
  drivenAxle: 'front' | 'rear';
}

export interface VehicleConfig {
  name: string;
  chassis: ChassisParams;
  battery: BatteryParams;
  motor: MotorParams;
  inverter: InverterParams;
  software: SoftwareParams;
  cooling: CoolingParams;
  aero: AeroParams;
  tires: TireParams;
  gear: GearParams;
  diff: DiffParams;
  brakes: BrakeParams;
  /** Araç dururken ölçülen yardımcı yük (W). */
  auxPowerW: number;
}

export interface Conditions {
  ambientC: number;
  /** Başlangıç şarj durumu (0..1). */
  startSoc: number;
}

/** Simülasyon sırasında taşınan durum (tek bir yapı; bütün modüller bunu günceller). */
export interface SimState {
  soc: number;
  /** Batarya polarizasyon gerilimi (V). */
  vPol: number;
  tWindingC: number;
  tStatorC: number;
  tCoolantC: number;
  tBatteryC: number;
  tBrakeC: number;
}

export type Limiter =
  | 'none'
  | 'traction'
  | 'motor_torque'
  | 'motor_power'
  | 'motor_rpm'
  | 'inverter_current'
  | 'battery_current'
  | 'battery_voltage'
  | 'software_torque'
  | 'software_power'
  | 'speed_limiter'
  | 'thermal_motor'
  | 'thermal_inverter'
  | 'thermal_battery';

/** Bir çalışma noktasının bütün elektrik/mekanik büyüklükleri. */
export interface OperatingPoint {
  motorTorqueNm: number;
  motorRadS: number;
  /** Tekerlekteki tahrik kuvveti (dişli kayıpları sonrası, N). Negatif = rejeneratif frenleme. */
  wheelForceN: number;
  mechPowerW: number;
  wheelPowerW: number;
  lossCopperW: number;
  lossIronW: number;
  lossInverterW: number;
  auxW: number;
  /** Batarya terminal gücü (W; + deşarj). */
  battPowerW: number;
  /** Batarya akımı (A; + deşarj). */
  battCurrentA: number;
  battVoltageV: number;
  phaseCurrentA: number;
  /** Inverter jonksiyon ve sensör sıcaklığı tahmini (°C). */
  junctionTempC: number;
  inverterSensorTempC: number;
}

/** Tam gazda her sınırın tek başına izin verdiği motor torku (Nm) — darboğaz zinciri için. */
export interface LimitBreakdown {
  motorTorque: number;
  motorPower: number;
  inverterCurrent: number;
  batteryCurrent: number;
  softwareTorque: number;
  softwarePower: number;
  thermalMotor: number;
  thermalInverter: number;
  thermalBattery: number;
}

export interface DriveLimitResult {
  point: OperatingPoint;
  limiter: Limiter;
  /** Her sınırın izin verdiği motor torku (Nm); sonsuz = sınır yok. */
  caps: LimitBreakdown;
  /** Çekiş sınırı uygulanmadan önceki (yalnız güç aktarma) tekerlek kuvveti (N). */
  powertrainForceN: number;
  tractionForceN: number;
}
