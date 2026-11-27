/**
 * Güç aktarma zinciri ve darboğaz tespiti.
 *
 * Tam gazda motor torku, aşağıdaki sınırların EN KÜÇÜĞÜ kadardır; hangisi en küçükse
 * o an tekere giden gücü o parça sınırlıyordur:
 *
 *   motor tork zarfı · motor güç zarfı (V_dc ile ölçekli) · motor devir sınırı
 *   inverter faz akımı (tork ve görünür güç)
 *   batarya akımı (BMS) / batarya en düşük gerilimi  →  elektriksel güç bütçesinden tork
 *   yazılım tork tavanı · yazılım güç tavanı · hız sınırlayıcı
 *   ısıl düşürmeler (motor sargısı, inverter jonksiyonu, batarya)
 *   lastik çekişi (en son uygulanır)
 *
 * Elektriksel güç bütçesi:
 *   P_batarya = T·ω + P_bakır + P_demir + P_inverter + P_yardımcı
 * Verilen batarya gücü için tork, bu denklemin T'ye göre ikinci derece çözümüdür.
 */
import {
  batteryHeatW,
  batteryThermalFactor,
  chargeLimitPowerW,
  currentForPower,
  dischargeLimit,
  emf,
  stepBattery,
} from './battery';
import { KMH } from './constants';
import { motorRadS, torqueFromWheelForce, wheelForceFromTorque } from './drivetrain';
import { inverterLossW, inverterTemps, inverterThermalCurrentA, inverterTorqueCap } from './inverter';
import { copperCoeff, motorEnvelope, motorLosses, motorThermalFactor, phaseCurrentA } from './motor';
import { batteryCoolingW, stepThermal } from './thermal';
import { tractionLimitN } from './tires';
import type {
  Conditions,
  DriveLimitResult,
  LimitBreakdown,
  Limiter,
  OperatingPoint,
  SimState,
  VehicleConfig,
} from './types';
import { clamp } from './util';

/** Başlangıç ısıl durumu: normal sürüşle ısınmış araç varsayımı (ortam sıcaklığına göre ofsetler). */
export const WARM_START_OFFSETS = { windingC: 15, statorC: 15, coolantC: 10, batteryC: 5, brakeC: 25 };

export function initialState(_veh: VehicleConfig, cond: Conditions): SimState {
  return {
    soc: cond.startSoc,
    vPol: 0,
    tWindingC: cond.ambientC + WARM_START_OFFSETS.windingC,
    tStatorC: cond.ambientC + WARM_START_OFFSETS.statorC,
    tCoolantC: cond.ambientC + WARM_START_OFFSETS.coolantC,
    tBatteryC: cond.ambientC + WARM_START_OFFSETS.batteryC,
    tBrakeC: cond.ambientC + WARM_START_OFFSETS.brakeC,
  };
}

/** Chiller'ın etkinlik katsayısı (çekilen ısı / kompresör elektrik gücü); otomotiv klimalarında tipik 2–3. */
export const CHILLER_COP = 2.5;

/**
 * Toplam yardımcı yük (W): araç yardımcıları + soğutma pompaları/fanları + (varsa) chiller
 * kompresörü. Chiller yalnız batarya hedef sıcaklığın üstündeyken çalışır.
 */
export function totalAuxW(veh: VehicleConfig, state: SimState): number {
  const chiller = veh.cooling.battSink === 'chiller' ? batteryCoolingW(veh, state.tBatteryC, 0) / CHILLER_COP : 0;
  return veh.auxPowerW + veh.cooling.auxPowerW + chiller;
}

/** Verilen motor torku ve devri için bütün elektrik/mekanik büyüklükler. */
export function electricalPoint(veh: VehicleConfig, state: SimState, torqueNm: number, radS: number): OperatingPoint {
  const loss = motorLosses(veh.motor, torqueNm, radS, state.tWindingC);
  const iPh = phaseCurrentA(veh.motor, torqueNm);
  const invLoss = inverterLossW(veh.inverter, iPh);
  const aux = totalAuxW(veh, state);
  const mech = torqueNm * radS;
  const pBatt = mech + loss.copperW + loss.ironW + invLoss + aux;
  const bp = currentForPower(veh.battery, emf(veh.battery, state), pBatt);
  const temps = inverterTemps(veh.inverter, state.tCoolantC, invLoss);
  const wheelForce = wheelForceFromTorque(veh, torqueNm);
  const speed = (radS * veh.tires.radiusM) / veh.gear.ratio;
  return {
    motorTorqueNm: torqueNm,
    motorRadS: radS,
    wheelForceN: wheelForce,
    mechPowerW: mech,
    wheelPowerW: wheelForce * speed,
    lossCopperW: loss.copperW,
    lossIronW: loss.ironW,
    lossInverterW: invLoss,
    auxW: aux,
    battPowerW: bp.currentA * bp.voltageV,
    battCurrentA: bp.currentA,
    battVoltageV: bp.voltageV,
    phaseCurrentA: iPh,
    junctionTempC: temps.junctionC,
    inverterSensorTempC: temps.sensorC,
  };
}

/**
 * Bataryadan çekilebilen elektriksel güç (yardımcı yük düşülmüş) ile üretilebilecek motor torku.
 *   (kc + a2/kt²)·T² + (ω·(1+kp) + a1/kt)·T + (ki·ω − P) = 0
 */
export function torqueForElectricPower(veh: VehicleConfig, state: SimState, powerW: number, radS: number): number {
  const m = veh.motor;
  const inv = veh.inverter;
  const a = copperCoeff(m, state.tWindingC) + inv.lossQuadWPerA2 / (m.ktNmPerA * m.ktNmPerA);
  const b = radS * (1 + m.kLoad) + inv.lossLinWPerA / m.ktNmPerA;
  const c = m.kIron * radS - powerW;
  if (c >= 0) return 0;
  return (-b + Math.sqrt(b * b - 4 * a * c)) / (2 * a);
}

const CAP_TO_LIMITER: ReadonlyArray<readonly [keyof LimitBreakdown, Limiter]> = [
  ['softwareTorque', 'software_torque'],
  ['softwarePower', 'software_power'],
  ['motorTorque', 'motor_torque'],
  ['motorPower', 'motor_power'],
  ['inverterCurrent', 'inverter_current'],
  ['batteryCurrent', 'battery_current'],
];

const THERMAL_TO_LIMITER: ReadonlyArray<readonly [keyof LimitBreakdown, Limiter]> = [
  ['thermalMotor', 'thermal_motor'],
  ['thermalInverter', 'thermal_inverter'],
  ['thermalBattery', 'thermal_battery'],
];

/** Hız sınırlayıcının yumuşak bölgesi (km/h): sınırın yarım bant altında kısmaya başlar, yarım bant üstünde torku sıfırlar. */
const SPEED_LIMITER_BAND_KPH = 1.0;

/**
 * Tam gazda verilebilecek en yüksek tahrik ve hangi sınırın belirlediği.
 * @param tractionN null → düz hat çekiş sınırı hesaplanır; sayı → dışarıdan verilen çekiş sınırı
 *                  (viraj); Infinity → çekiş sınırı uygulanmaz (yalnız güç aktarma kapasitesi).
 */
export function driveLimits(
  veh: VehicleConfig,
  state: SimState,
  speedMps: number,
  tractionN: number | null = null,
): DriveLimitResult {
  const m = veh.motor;
  const inv = veh.inverter;
  const sw = veh.software;
  const b = veh.battery;
  const v = Math.max(speedMps, 0);
  const radS = motorRadS(veh, v);
  const wP = Math.max(radS, 1);
  const e = emf(b, state);
  const aux = totalAuxW(veh, state);

  const fM = motorThermalFactor(m, state.tWindingC, sw.thermalMarginC);
  const fB = batteryThermalFactor(b, state.tBatteryC, sw.thermalMarginC);
  const iInvTh = inverterThermalCurrentA(inv, state.tCoolantC);

  const limNo = dischargeLimit(b, e, sw.battCurrentFraction, 1);
  const tBattNo = torqueForElectricPower(veh, state, limNo.powerW - aux, radS);
  const tBattTh =
    fB < 1 ? torqueForElectricPower(veh, state, dischargeLimit(b, e, sw.battCurrentFraction, fB).powerW - aux, radS) : Infinity;

  let vdc = e - b.r0Ohm * limNo.currentA * 0.6;
  let caps: LimitBreakdown = {
    motorTorque: 0,
    motorPower: 0,
    inverterCurrent: 0,
    batteryCurrent: 0,
    softwareTorque: 0,
    softwarePower: 0,
    thermalMotor: Infinity,
    thermalInverter: Infinity,
    thermalBattery: Infinity,
  };
  let torque = 0;
  let limiter: Limiter = 'none';
  let point = electricalPoint(veh, state, 0, radS);

  // V_dc yük altında çöker ve motor/inverter güç zarfını değiştirir → sabit nokta yinelemesi.
  for (let it = 0; it < 4; it++) {
    const env = motorEnvelope(m, radS, vdc);
    caps = {
      motorTorque: env.torqueCapNm,
      motorPower: env.powerCapNm,
      inverterCurrent: inverterTorqueCap(m, wP, vdc, inv.maxPhaseCurrentA),
      batteryCurrent: tBattNo,
      softwareTorque: sw.torqueCapNm ?? Infinity,
      softwarePower: sw.powerCapKw != null ? (sw.powerCapKw * 1000) / wP : Infinity,
      thermalMotor: fM < 1 ? Math.min(env.torqueCapNm, env.powerCapNm) * fM : Infinity,
      thermalInverter: iInvTh < inv.maxPhaseCurrentA ? inverterTorqueCap(m, wP, vdc, iInvTh) : Infinity,
      thermalBattery: tBattTh,
    };
    torque = Infinity;
    limiter = 'none';
    for (const [key, name] of CAP_TO_LIMITER) {
      if (caps[key] < torque) {
        torque = caps[key];
        limiter = name;
      }
    }
    if (limiter === 'battery_current' && limNo.limitedBy === 'voltage') limiter = 'battery_voltage';
    if (env.overspeed) {
      torque = 0;
      limiter = 'motor_rpm';
    }
    for (const [key, name] of THERMAL_TO_LIMITER) {
      if (caps[key] < torque * 0.999) {
        torque = caps[key];
        limiter = name;
      }
    }
    if (sw.speedLimiterKph != null) {
      const f = clamp(((sw.speedLimiterKph + SPEED_LIMITER_BAND_KPH / 2) * KMH - v) / (SPEED_LIMITER_BAND_KPH * KMH), 0, 1);
      if (f < 1) {
        const limited = torque * f;
        // Sınırlayıcı yalnız gerçekten torku kıstığında etiketlenir.
        if (limited < torque) {
          torque = limited;
          limiter = 'speed_limiter';
        }
      }
    }
    point = electricalPoint(veh, state, torque, radS);
    vdc = point.battVoltageV;
  }

  const powertrainForceN = point.wheelForceN;
  const trac = tractionN ?? tractionLimitN(veh, v);
  if (powertrainForceN > trac) {
    torque = torqueFromWheelForce(veh, trac);
    limiter = 'traction';
    point = electricalPoint(veh, state, torque, radS);
  }
  return { point, limiter, caps, powertrainForceN, tractionForceN: trac };
}

/** Kısmi gaz: istenen tekerlek kuvvetini (N ≥ 0) sınırlar içinde verir. */
export function driveAtForce(
  veh: VehicleConfig,
  state: SimState,
  speedMps: number,
  forceN: number,
  tractionN: number | null = null,
): { point: OperatingPoint; limiter: Limiter; saturated: boolean } {
  const lim = driveLimits(veh, state, speedMps, tractionN);
  if (forceN >= lim.point.wheelForceN) return { point: lim.point, limiter: lim.limiter, saturated: true };
  const torque = torqueFromWheelForce(veh, Math.max(0, forceN));
  return { point: electricalPoint(veh, state, torque, motorRadS(veh, speedMps)), limiter: 'none', saturated: false };
}

/**
 * Rejeneratif frenleme çalışma noktası.
 * Düşük hızda tork `software.regenFadeSpeedMps` altında hızla orantılı sıfıra iner
 * (stok Leaf için bu hız veriden kalibre edilir; bkz. validation/calibrate.ts adım 6).
 * @param brakeForceDemandN tekerlekte istenen toplam fren kuvveti (N, pozitif)
 * @returns çalışma noktası ve motorun karşıladığı tekerlek fren kuvveti (N, pozitif)
 */
export function regenPoint(
  veh: VehicleConfig,
  state: SimState,
  speedMps: number,
  brakeForceDemandN: number,
): { point: OperatingPoint; regenWheelForceN: number } {
  const m = veh.motor;
  const sw = veh.software;
  const radS = motorRadS(veh, Math.max(speedMps, 0));
  const wP = Math.max(radS, 1);
  const e = emf(veh.battery, state);
  const fB = batteryThermalFactor(veh.battery, state.tBatteryC, sw.thermalMarginC);
  const env = motorEnvelope(m, radS, e);
  const want = Math.abs(torqueFromWheelForce(veh, -sw.regenShare * Math.max(0, brakeForceDemandN)));
  const caps = [
    want,
    m.regenTorqueNm,
    env.powerCapNm,
    (sw.regenPowerCapKw * 1000) / wP,
    // Bataryanın kabul ettiği güç; motor+inverter kayıpları için ~%10 pay.
    chargeLimitPowerW(veh.battery, e, fB) / (0.9 * wP),
  ];
  const fade = clamp(speedMps / Math.max(sw.regenFadeSpeedMps, 1e-3), 0, 1);
  const torque = -Math.min(...caps) * fade;
  const point = electricalPoint(veh, state, torque, radS);
  return { point, regenWheelForceN: Math.abs(point.wheelForceN) };
}

/** Batarya ve ısıl durumu bir çalışma noktasıyla `dt` kadar ilerletir. */
export function advanceState(
  veh: VehicleConfig,
  state: SimState,
  point: OperatingPoint,
  speedMps: number,
  ambientC: number,
  dt: number,
  brakeHeatW = 0,
): void {
  stepBattery(veh.battery, state, point.battCurrentA, dt);
  stepThermal(
    veh,
    state,
    {
      copperW: point.lossCopperW,
      ironW: point.lossIronW,
      inverterW: point.lossInverterW,
      batteryW: batteryHeatW(veh.battery, point.battCurrentA, state.vPol),
      brakeW: brakeHeatW,
    },
    speedMps,
    ambientC,
    dt,
  );
}

/** Arayüz için Türkçe sınırlayıcı adları. */
export const LIMITER_LABELS: Record<Limiter, string> = {
  none: 'Sınır yok (kısmi yük)',
  traction: 'Lastik çekişi',
  motor_torque: 'Motor (tork sınırı)',
  motor_power: 'Motor (güç/gerilim sınırı)',
  motor_rpm: 'Motor (devir sınırı)',
  inverter_current: 'Inverter (faz akımı)',
  battery_current: 'Batarya akımı',
  battery_voltage: 'Batarya gerilimi (çöküş)',
  software_torque: 'Yazılım (tork sınırı)',
  software_power: 'Yazılım (güç sınırı)',
  speed_limiter: 'Yazılım (hız sınırlayıcı)',
  thermal_motor: 'Isı (motor sargısı)',
  thermal_inverter: 'Isı (inverter)',
  thermal_battery: 'Isı (batarya)',
};

/** Sınırlayıcının ait olduğu parça grubu (3D vurgulama ve özet için). */
export type LimiterGroup = 'traction' | 'motor' | 'inverter' | 'battery' | 'software' | 'thermal' | 'none';

export function limiterGroup(l: Limiter): LimiterGroup {
  switch (l) {
    case 'traction':
      return 'traction';
    case 'motor_torque':
    case 'motor_power':
    case 'motor_rpm':
      return 'motor';
    case 'inverter_current':
      return 'inverter';
    case 'battery_current':
    case 'battery_voltage':
      return 'battery';
    case 'software_torque':
    case 'software_power':
    case 'speed_limiter':
      return 'software';
    case 'thermal_motor':
    case 'thermal_inverter':
    case 'thermal_battery':
      return 'thermal';
    default:
      return 'none';
  }
}
