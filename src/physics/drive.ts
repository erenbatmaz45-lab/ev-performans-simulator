/**
 * Kullanıcının tanımladığı sürüş profili (ileri yönlü simülasyon).
 *
 * Profil sıralı bölümlerden oluşur. Her bölümde araç önce hedef hıza GEÇER (bölümün geçiş biçimiyle),
 * sonra o hızda bölümün süresi kadar GİDER. Hız 0 = dur (bekleme).
 *
 * Her adımda (Δt = 0,1 s):
 *   1) İstenen ivme:  geçişte a = sınır(biçim), hedefe varırken tam inecek kadar;
 *                     sabit hızda a = (v_hedef − v)/Δt, biçimin ivme/yavaşlama sınırıyla kırpılır.
 *   2) İstenen kuvvet: F = m_etkin·a + F_yol(v)
 *      F ≥ 0 → güç aktarma zinciri (sınırlar, ısıl düşürmeler, çekiş dahil) ne verebiliyorsa o.
 *      F < 0 → önce rejenerasyon, kalanı sürtünme freni; toplam fren lastik/fren sınırını aşamaz.
 *   3) v ← v + (F_gerçek − F_yol)/m_etkin · Δt ;  batarya, SOC ve ısıl durum ilerletilir.
 * Araç hedef hızı tutamazsa (güç, ısı, hız sınırı, batarya) gerçek hız düşer ve bu kaydedilir.
 *
 * Bu modül mevcut fizik fonksiyonlarını (powertrain, brakes, roadload, battery) değiştirmeden kullanır.
 */
import { cRate, packOcv, usableEnergyKWh } from './battery';
import { brakeLimit, FRONT_BRAKE_SHARE } from './brakes';
import { KMH } from './constants';
import { motorRadS } from './drivetrain';
import { RAD_PER_RPM } from './motor';
import { advanceState, driveAtForce, driveLimits, electricalPoint, initialState, regenPoint } from './powertrain';
import { effectiveMassKg, roadLoadN } from './roadload';
import type { Conditions, Limiter, OperatingPoint, SimState, VehicleConfig } from './types';

export type Transition = 'yumusak' | 'normal' | 'tamgaz';

export interface DriveSegment {
  /** Hedef hız (km/h); 0 = dur. */
  speedKph: number;
  /** O hızda geçecek süre (s). Geçiş süresi buna eklenir. */
  durationS: number;
  /** Bu bölümün hızına nasıl geçilecek. */
  transition: Transition;
}

export const TRANSITION_LABELS: Record<Transition, string> = {
  yumusak: 'Yumuşak',
  normal: 'Normal',
  tamgaz: 'Tam gaz',
};

/**
 * Geçiş biçimlerinin ivme ve yavaşlama sınırları (m/s²). VARSAYIM: sürüş tarzı değerleri.
 * Yumuşak ≈ 0,10 g, normal ≈ 0,15 g (günlük sürüş), tam gaz = aracın verebildiği en yüksek ivme
 * ve ≈ 0,6 g sert fren (lastik/fren sınırıyla ayrıca kırpılır).
 */
export const TRANSITION_ACCEL: Record<Transition, number> = { yumusak: 1.0, normal: 1.5, tamgaz: Infinity };
export const TRANSITION_DECEL: Record<Transition, number> = { yumusak: 1.0, normal: 1.5, tamgaz: 6.0 };

/** Sınırlar (arayüzde de denetlenir). */
export const DRIVE_LIMITS = { maxSegments: 20, maxSpeedKph: 300, maxSegmentS: 4 * 3600, maxTotalS: 6 * 3600 };

const DT = 0.1;
const SAMPLE_S = 1;
/** Hedefe ulaşıldı sayılan fark (m/s ≈ 1 km/h). */
const REACH_TOL = 0.3;
/** Geçişte bu kadar süre hızlanma ilerlemezse "hedefe ulaşılamıyor" sayılır (s). */
const STALL_S = 5;
/** "Hız tutulamadı" sayılan fark (km/h). */
const SHORTFALL_KPH = 2;

export type DrivePhase = 'Geçiş' | 'Sabit hız' | 'Bekleme' | 'Batarya bitti';

export interface DriveTrace {
  t: number[];
  targetKph: number[];
  speedKph: number[];
  accelMps2: number[];
  distanceKm: number[];
  wheelPowerKw: number[];
  battPowerKw: number[];
  battCurrentA: number[];
  battVoltageV: number[];
  socPct: number[];
  motorTorqueNm: number[];
  motorRpm: number[];
  lossMotorKw: number[];
  lossInverterKw: number[];
  windingC: number[];
  junctionC: number[];
  batteryC: number[];
  coolantC: number[];
  brakeC: number[];
  limiter: Limiter[];
  segment: number[];
  phase: DrivePhase[];
}

export interface DriveSegmentResult {
  index: number;
  targetKph: number;
  transition: Transition;
  /** Geçişin sürdüğü süre (s). */
  transitionS: number;
  /** Sabit hız bölümünde geçen süre (s). */
  holdS: number;
  startS: number;
  endS: number;
  maxKph: number;
  /** Sabit hız bölümündeki ortalama hız (km/h). */
  holdAvgKph: number;
  distanceKm: number;
  /** Bölümde bataryadan çekilen net enerji (kWh; negatif = rejenerasyonla geri kazanım). */
  energyKWh: number;
  /** Bölüm tüketimi, geçiş dahil (Wh/km); durma bölümlerinde yok. */
  whPerKm: number | null;
  /** Sabit hız bölümünün tüketimiyle tam şarjda gidilebilecek mesafe (km). */
  rangeAtHoldKm: number | null;
  /** Sabit hız bölümünde hedefin 2 km/h'ten fazla altında kalınan süre (s). */
  shortfallS: number;
  /** Hedefe hiç ulaşılamadıysa true. */
  unreachable: boolean;
  peakWindingC: number;
  peakJunctionC: number;
  peakBatteryC: number;
  peakCurrentA: number;
  peakBrakeC: number;
  /** Bu bölümde devreye giren ilk ısıl sınırlayıcı. */
  thermalLimiter: Limiter | null;
}

export interface DriveResult {
  trace: DriveTrace;
  segments: DriveSegmentResult[];
  durationS: number;
  distanceKm: number;
  avgKph: number;
  maxKph: number;
  /** Bataryadan çekilen net enerji (kWh; rejenerasyon düşülmüş). */
  energyKWh: number;
  dischargeKWh: number;
  regenKWh: number;
  whPerKm: number | null;
  socStartPct: number;
  socEndPct: number;
  /** Sürüş sonunda kalan kullanılabilir enerji (kWh). */
  remainingKWh: number;
  /** Aynı tüketimle kalan menzil (km). */
  remainingRangeKm: number | null;
  peakCurrentA: number;
  rmsCurrentA: number;
  peakCRate: number;
  peakBattPowerKw: number;
  minVoltageV: number;
  /** Batarya akımının sürekli akım sınırının üstünde kaldığı süre (s). */
  overContinuousS: number;
  peakWindingC: number;
  peakJunctionC: number;
  peakBatteryC: number;
  peakCoolantC: number;
  peakBrakeC: number;
  /** Fren diskinin fade eşiğinin üstünde kaldığı süre (s). */
  brakeFadeS: number;
  peakMotorTorqueNm: number;
  peakMotorRpm: number;
  peakWheelPowerKw: number;
  motorLossKWh: number;
  inverterLossKWh: number;
  /** Bütün sabit hız bölümlerinde hedefin altında kalınan toplam süre (s). */
  shortfallS: number;
  firstDerate: { tS: number; limiter: Limiter; segment: number } | null;
  batteryEmptyAtS: number | null;
}

function emptyTrace(): DriveTrace {
  return {
    t: [],
    targetKph: [],
    speedKph: [],
    accelMps2: [],
    distanceKm: [],
    wheelPowerKw: [],
    battPowerKw: [],
    battCurrentA: [],
    battVoltageV: [],
    socPct: [],
    motorTorqueNm: [],
    motorRpm: [],
    lossMotorKw: [],
    lossInverterKw: [],
    windingC: [],
    junctionC: [],
    batteryC: [],
    coolantC: [],
    brakeC: [],
    limiter: [],
    segment: [],
    phase: [],
  };
}

const isThermal = (l: Limiter): boolean => l === 'thermal_motor' || l === 'thermal_inverter' || l === 'thermal_battery';

/** SOC aralığında kalan paket enerjisi (kWh): ∫ OCV(s)·C ds. */
function energyBetweenKWh(veh: VehicleConfig, socLo: number, socHi: number): number {
  if (socHi <= socLo) return 0;
  const n = 100;
  const ds = (socHi - socLo) / n;
  let sum = 0;
  for (let i = 0; i < n; i++) sum += packOcv(veh.battery, socLo + (i + 0.5) * ds);
  return (sum * ds * veh.battery.capacityAh) / 1000;
}

/** Profil geçerli mi? Geçersizse Türkçe hata metni döner. */
export function validateProfile(segments: DriveSegment[]): string | null {
  if (segments.length === 0) return 'En az bir bölüm gerekli.';
  if (segments.length > DRIVE_LIMITS.maxSegments) return `En çok ${DRIVE_LIMITS.maxSegments} bölüm girilebilir.`;
  let total = 0;
  for (let i = 0; i < segments.length; i++) {
    const s = segments[i];
    if (!Number.isFinite(s.speedKph) || s.speedKph < 0 || s.speedKph > DRIVE_LIMITS.maxSpeedKph) {
      return `${i + 1}. bölüm: hız 0–${DRIVE_LIMITS.maxSpeedKph} km/h arasında olmalı.`;
    }
    if (!Number.isFinite(s.durationS) || s.durationS < 0 || s.durationS > DRIVE_LIMITS.maxSegmentS) {
      return `${i + 1}. bölüm: süre 0–${DRIVE_LIMITS.maxSegmentS / 60} dakika arasında olmalı.`;
    }
    total += s.durationS;
  }
  if (total > DRIVE_LIMITS.maxTotalS) return `Toplam süre en çok ${DRIVE_LIMITS.maxTotalS / 3600} saat olabilir.`;
  if (total <= 0) return 'Toplam süre sıfırdan büyük olmalı.';
  return null;
}

export function simulateDrive(veh: VehicleConfig, cond: Conditions, segments: DriveSegment[]): DriveResult {
  const err = validateProfile(segments);
  if (err) throw new Error(err);
  const state: SimState = initialState(veh, cond);
  const mEff = effectiveMassKg(veh);
  const socFloor = 1 - veh.battery.usableFraction;
  const tr = emptyTrace();
  const segOut: DriveSegmentResult[] = [];

  let t = 0;
  let v = 0;
  let x = 0;
  let nextSample = 0;
  let dischargeJ = 0;
  let regenJ = 0;
  let i2 = 0;
  let overCont = 0;
  let fade = 0;
  let lossMotorJ = 0;
  let lossInvJ = 0;
  let firstDerate: DriveResult['firstDerate'] = null;
  let emptyAt: number | null = null;
  const peak = { current: 0, battKw: 0, minV: Infinity, winding: -Infinity, junction: -Infinity, battery: -Infinity, coolant: -Infinity, brake: -Infinity, torque: 0, rpm: 0, wheelKw: 0, speed: 0 };
  const soc0 = state.soc;

  for (let k = 0; k < segments.length; k++) {
    const seg = segments[k];
    const target = seg.speedKph * KMH;
    const aMax = TRANSITION_ACCEL[seg.transition];
    const dMax = TRANSITION_DECEL[seg.transition];
    let phase: 'gecis' | 'sabit' = Math.abs(target - v) <= REACH_TOL ? 'sabit' : 'gecis';
    let holdT = 0;
    let transT = 0;
    let bestV = v;
    let lastProgress = 0;
    let unreachable = false;
    const so: DriveSegmentResult = {
      index: k + 1,
      targetKph: seg.speedKph,
      transition: seg.transition,
      transitionS: 0,
      holdS: 0,
      startS: t,
      endS: t,
      maxKph: v / KMH,
      holdAvgKph: 0,
      distanceKm: 0,
      energyKWh: 0,
      whPerKm: null,
      rangeAtHoldKm: null,
      shortfallS: 0,
      unreachable: false,
      peakWindingC: -Infinity,
      peakJunctionC: -Infinity,
      peakBatteryC: -Infinity,
      peakCurrentA: 0,
      peakBrakeC: -Infinity,
      thermalLimiter: null,
    };
    let segEnergyJ = 0;
    let segDist = 0;
    let holdDist = 0;
    let holdEnergyJ = 0;
    // Geçiş en çok 10 dakika sürebilir (araç hedefe ulaşamıyorsa takılı kalmasın).
    const maxTransS = 600;

    while (phase === 'gecis' || holdT < seg.durationS - 1e-9) {
      const errV = target - v;
      // Geçiş bitti mi?
      if (phase === 'gecis') {
        if (Math.abs(errV) <= REACH_TOL) phase = 'sabit';
        else if (errV > 0) {
          if (v > bestV + 0.05) {
            bestV = v;
            lastProgress = transT;
          } else if (transT - lastProgress > STALL_S) {
            phase = 'sabit';
            unreachable = true;
          }
        }
        if (transT > maxTransS) {
          phase = 'sabit';
          unreachable = errV > 0;
        }
        if (phase === 'sabit') continue;
      }

      // 1) İstenen ivme
      let aDes: number;
      if (errV > 0) aDes = Math.min(aMax, errV / DT);
      else aDes = Math.max(-dMax, errV / DT);
      const empty = state.soc <= socFloor;
      if (empty && emptyAt == null) emptyAt = t;

      // 2) Kuvvet ve çalışma noktası
      const fRoad = roadLoadN(veh, v);
      const radS = motorRadS(veh, v);
      let point: OperatingPoint;
      let fWheel: number;
      let limiter: Limiter = 'none';
      let brakeHeat = 0;
      const fReq = aDes === Infinity ? Infinity : mEff * aDes + fRoad;
      if (fReq >= 0 && empty) {
        point = electricalPoint(veh, state, 0, radS);
        fWheel = 0;
      } else if (fReq >= 0) {
        if (fReq === Infinity) {
          const lim = driveLimits(veh, state, v);
          point = lim.point;
          limiter = lim.limiter;
        } else {
          const res = driveAtForce(veh, state, v, fReq);
          point = res.point;
          limiter = res.saturated ? res.limiter : 'none';
        }
        fWheel = point.wheelForceN;
      } else {
        const bl = brakeLimit(veh, v, state.tBrakeC);
        const demand = Math.min(-fReq, bl.brakeForceN);
        const rg = regenPoint(veh, state, v, demand);
        point = rg.point;
        const friction = Math.max(0, demand - rg.regenWheelForceN);
        fWheel = -(rg.regenWheelForceN + friction);
        brakeHeat = friction * v * FRONT_BRAKE_SHARE;
      }
      if (isThermal(limiter)) {
        if (!firstDerate) firstDerate = { tS: t, limiter, segment: k + 1 };
        if (!so.thermalLimiter) so.thermalLimiter = limiter;
      }
      const a = (fWheel - fRoad) / mEff;

      // Ölçüler
      const pB = point.battPowerW;
      if (pB >= 0) dischargeJ += pB * DT;
      else regenJ += -pB * DT;
      segEnergyJ += pB * DT;
      i2 += point.battCurrentA * point.battCurrentA * DT;
      if (point.battCurrentA > veh.battery.contDischargeA) overCont += DT;
      if (state.tBrakeC > veh.brakes.fadeStartC) fade += DT;
      lossMotorJ += (point.lossCopperW + point.lossIronW) * DT;
      lossInvJ += point.lossInverterW * DT;
      peak.current = Math.max(peak.current, point.battCurrentA);
      peak.battKw = Math.max(peak.battKw, pB / 1000);
      peak.minV = Math.min(peak.minV, point.battVoltageV);
      peak.winding = Math.max(peak.winding, state.tWindingC);
      peak.junction = Math.max(peak.junction, point.junctionTempC);
      peak.battery = Math.max(peak.battery, state.tBatteryC);
      peak.coolant = Math.max(peak.coolant, state.tCoolantC);
      peak.brake = Math.max(peak.brake, state.tBrakeC);
      peak.torque = Math.max(peak.torque, point.motorTorqueNm);
      peak.rpm = Math.max(peak.rpm, radS / RAD_PER_RPM);
      peak.wheelKw = Math.max(peak.wheelKw, point.wheelPowerW / 1000);
      so.peakWindingC = Math.max(so.peakWindingC, state.tWindingC);
      so.peakJunctionC = Math.max(so.peakJunctionC, point.junctionTempC);
      so.peakBatteryC = Math.max(so.peakBatteryC, state.tBatteryC);
      so.peakBrakeC = Math.max(so.peakBrakeC, state.tBrakeC);
      so.peakCurrentA = Math.max(so.peakCurrentA, point.battCurrentA);

      if (t >= nextSample - 1e-9) {
        tr.t.push(t);
        tr.targetKph.push(seg.speedKph);
        tr.speedKph.push(v / KMH);
        tr.accelMps2.push(a);
        tr.distanceKm.push(x / 1000);
        tr.wheelPowerKw.push(point.wheelPowerW / 1000);
        tr.battPowerKw.push(pB / 1000);
        tr.battCurrentA.push(point.battCurrentA);
        tr.battVoltageV.push(point.battVoltageV);
        tr.socPct.push(state.soc * 100);
        tr.motorTorqueNm.push(point.motorTorqueNm);
        tr.motorRpm.push(radS / RAD_PER_RPM);
        tr.lossMotorKw.push((point.lossCopperW + point.lossIronW) / 1000);
        tr.lossInverterKw.push(point.lossInverterW / 1000);
        tr.windingC.push(state.tWindingC);
        tr.junctionC.push(point.junctionTempC);
        tr.batteryC.push(state.tBatteryC);
        tr.coolantC.push(state.tCoolantC);
        tr.brakeC.push(state.tBrakeC);
        tr.limiter.push(limiter);
        tr.segment.push(k + 1);
        tr.phase.push(empty ? 'Batarya bitti' : phase === 'gecis' ? 'Geçiş' : seg.speedKph === 0 ? 'Bekleme' : 'Sabit hız');
        nextSample += SAMPLE_S;
      }

      // 3) İlerlet
      advanceState(veh, state, point, v, cond.ambientC, DT, brakeHeat);
      const vNew = Math.max(0, v + a * DT);
      const dx = 0.5 * (v + vNew) * DT;
      x += dx;
      segDist += dx;
      if (phase === 'sabit') {
        holdT += DT;
        holdDist += dx;
        holdEnergyJ += pB * DT;
        if (vNew / KMH < seg.speedKph - SHORTFALL_KPH) so.shortfallS += DT;
      } else {
        transT += DT;
      }
      v = vNew;
      peak.speed = Math.max(peak.speed, v);
      so.maxKph = Math.max(so.maxKph, v / KMH);
      t += DT;
    }

    so.transitionS = transT;
    so.holdS = holdT;
    so.endS = t;
    so.unreachable = unreachable;
    so.distanceKm = segDist / 1000;
    so.energyKWh = segEnergyJ / 3.6e6;
    // Durma bölümlerinde (hedef 0) Wh/km anlamsız: enerji çoğunlukla rejenerasyonla geri kazanılır.
    so.whPerKm = seg.speedKph > 0 && segDist > 50 ? segEnergyJ / 3600 / (segDist / 1000) : null;
    so.holdAvgKph = holdT > 0 ? holdDist / holdT / KMH : 0;
    const holdWhPerKm = holdDist > 200 ? holdEnergyJ / 3600 / (holdDist / 1000) : null;
    so.rangeAtHoldKm = holdWhPerKm != null && holdWhPerKm > 0 ? (usableEnergyKWh(veh.battery) * 1000) / holdWhPerKm : null;
    segOut.push(so);
  }

  const energyKWh = (dischargeJ - regenJ) / 3.6e6;
  const distanceKm = x / 1000;
  const whPerKm = distanceKm > 0.05 ? (energyKWh * 1000) / distanceKm : null;
  const remainingKWh = energyBetweenKWh(veh, socFloor, state.soc);
  return {
    trace: tr,
    segments: segOut,
    durationS: t,
    distanceKm,
    avgKph: t > 0 ? distanceKm / (t / 3600) : 0,
    maxKph: peak.speed / KMH,
    energyKWh,
    dischargeKWh: dischargeJ / 3.6e6,
    regenKWh: regenJ / 3.6e6,
    whPerKm,
    socStartPct: soc0 * 100,
    socEndPct: state.soc * 100,
    remainingKWh,
    remainingRangeKm: whPerKm != null && whPerKm > 0 ? (remainingKWh * 1000) / whPerKm : null,
    peakCurrentA: peak.current,
    rmsCurrentA: Math.sqrt(i2 / Math.max(t, DT)),
    peakCRate: cRate(veh.battery, peak.current),
    peakBattPowerKw: peak.battKw,
    minVoltageV: peak.minV,
    overContinuousS: overCont,
    peakWindingC: peak.winding,
    peakJunctionC: peak.junction,
    peakBatteryC: peak.battery,
    peakCoolantC: peak.coolant,
    peakBrakeC: peak.brake,
    brakeFadeS: fade,
    peakMotorTorqueNm: peak.torque,
    peakMotorRpm: peak.rpm,
    peakWheelPowerKw: peak.wheelKw,
    motorLossKWh: lossMotorJ / 3.6e6,
    inverterLossKWh: lossInvJ / 3.6e6,
    shortfallS: segOut.reduce((s, x2) => s + x2.shortfallS, 0),
    firstDerate,
    batteryEmptyAtS: emptyAt,
  };
}

/** Arayüzdeki hazır profiller. */
export const DRIVE_PRESETS: Array<{ id: string; name: string; segments: DriveSegment[] }> = [
  {
    id: 'mix',
    name: 'Şehir + otoyol',
    segments: [
      { speedKph: 50, durationS: 300, transition: 'normal' },
      { speedKph: 120, durationS: 1200, transition: 'normal' },
      { speedKph: 0, durationS: 120, transition: 'normal' },
    ],
  },
  {
    id: 'city',
    name: 'Şehir içi',
    segments: [
      { speedKph: 50, durationS: 120, transition: 'normal' },
      { speedKph: 0, durationS: 30, transition: 'normal' },
      { speedKph: 30, durationS: 90, transition: 'yumusak' },
      { speedKph: 0, durationS: 30, transition: 'normal' },
      { speedKph: 60, durationS: 180, transition: 'normal' },
      { speedKph: 0, durationS: 30, transition: 'normal' },
    ],
  },
  {
    id: 'hwy120',
    name: 'Otoyol 120 km/h, 30 dk',
    segments: [
      { speedKph: 120, durationS: 1800, transition: 'normal' },
      { speedKph: 0, durationS: 60, transition: 'normal' },
    ],
  },
  {
    id: 'hwy150',
    name: 'Otoyol 150 km/h, 20 dk',
    segments: [
      { speedKph: 150, durationS: 1200, transition: 'normal' },
      { speedKph: 0, durationS: 60, transition: 'normal' },
    ],
  },
  {
    id: 'hard',
    name: 'Sert: 3 × tam gaz 0→130',
    segments: [
      { speedKph: 130, durationS: 10, transition: 'tamgaz' },
      { speedKph: 0, durationS: 15, transition: 'tamgaz' },
      { speedKph: 130, durationS: 10, transition: 'tamgaz' },
      { speedKph: 0, durationS: 15, transition: 'tamgaz' },
      { speedKph: 130, durationS: 10, transition: 'tamgaz' },
      { speedKph: 0, durationS: 15, transition: 'tamgaz' },
    ],
  },
];
