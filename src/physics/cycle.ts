/**
 * Sürüş döngüsü takibi (geriye dönük model).
 *
 * Tahmin modu:    yalnız hız profili verilir.
 *                 F_teker = m_etkin·a + F_yol(v);  F ≥ 0 → motor torku, F < 0 → rejeneratif pay.
 * Doğrulama modu: ölçülen motor torku girdi olarak verilir; yalnız elektrik, batarya ve ısı
 *                 modelleri çalışır (tork tahmininin hatası ayrılır).
 *
 * Örnek i'deki çıktı, i anındaki durumla hesaplanır; durum sonra (t[i+1] − t[i]) kadar ilerletilir.
 */
import { KMH } from './constants';
import { motorRadS } from './drivetrain';
import { RAD_PER_RPM } from './motor';
import { advanceState, driveAtForce, electricalPoint, initialState, regenPoint } from './powertrain';
import { effectiveMassKg, roadLoadN } from './roadload';
import type { OperatingPoint, SimState, VehicleConfig } from './types';

export interface CycleInput {
  timeS: ArrayLike<number>;
  speedKph: ArrayLike<number>;
  /** Verilirse doğrulama modu: bu tork (Nm) doğrudan uygulanır. */
  measuredTorqueNm?: ArrayLike<number> | null;
  ambientC: number;
  startSoc: number;
  /** Başlangıç durumunun bilinen kısımları (ör. ölçülen ilk sıcaklıklar). */
  initial?: Partial<SimState>;
}

export interface CycleResult {
  t: number[];
  speedKph: number[];
  motorTorqueNm: number[];
  motorRpm: number[];
  /** Batarya akımı (A; + deşarj). */
  battCurrentA: number[];
  battVoltageV: number[];
  socPct: number[];
  /** Motor sargı düğümü sıcaklığı (°C). */
  motorTempC: number[];
  /** Inverter sensör düğümü sıcaklığı (°C). */
  inverterTempC: number[];
  batteryTempC: number[];
  coolantTempC: number[];
  /** Bataryadan çekilen net enerji (Wh; rejenerasyon düşülmüş). */
  energyWh: number;
  distanceKm: number;
  whPerKm: number;
  /** Hız profilinin gerektirdiği kuvvetin sınırları aştığı örnek sayısı. */
  saturatedSamples: number;
  endState: SimState;
}

export function simulateCycle(veh: VehicleConfig, input: CycleInput): CycleResult {
  const n = input.timeS.length;
  const state: SimState = {
    ...initialState(veh, { ambientC: input.ambientC, startSoc: input.startSoc }),
    ...input.initial,
  };
  const mEff = effectiveMassKg(veh);
  const out: CycleResult = {
    t: [],
    speedKph: [],
    motorTorqueNm: [],
    motorRpm: [],
    battCurrentA: [],
    battVoltageV: [],
    socPct: [],
    motorTempC: [],
    inverterTempC: [],
    batteryTempC: [],
    coolantTempC: [],
    energyWh: 0,
    distanceKm: 0,
    whPerKm: 0,
    saturatedSamples: 0,
    endState: state,
  };
  let prevPower = 0;
  for (let i = 0; i < n; i++) {
    const v = Math.max(0, input.speedKph[i] * KMH);
    const radS = motorRadS(veh, v);
    let point: OperatingPoint;
    if (input.measuredTorqueNm) {
      point = electricalPoint(veh, state, input.measuredTorqueNm[i], radS);
    } else {
      // Merkezi fark ivmesi (uçlarda tek taraflı).
      const i0 = Math.max(0, i - 1);
      const i1 = Math.min(n - 1, i + 1);
      const a = ((input.speedKph[i1] - input.speedKph[i0]) * KMH) / (input.timeS[i1] - input.timeS[i0]);
      const force = v < 0.05 && a <= 0 ? 0 : mEff * a + roadLoadN(veh, v);
      if (force >= 0) {
        const res = driveAtForce(veh, state, v, force);
        if (res.saturated && force > res.point.wheelForceN * 1.02) out.saturatedSamples++;
        point = res.point;
      } else {
        point = regenPoint(veh, state, v, -force).point;
      }
    }
    out.t.push(input.timeS[i]);
    out.speedKph.push(input.speedKph[i]);
    out.motorTorqueNm.push(point.motorTorqueNm);
    out.motorRpm.push(radS / RAD_PER_RPM);
    out.battCurrentA.push(point.battCurrentA);
    out.battVoltageV.push(point.battVoltageV);
    out.socPct.push(state.soc * 100);
    out.motorTempC.push(state.tWindingC);
    out.inverterTempC.push(point.inverterSensorTempC);
    out.batteryTempC.push(state.tBatteryC);
    out.coolantTempC.push(state.tCoolantC);
    if (i > 0) {
      const dtPrev = input.timeS[i] - input.timeS[i - 1];
      out.energyWh += (0.5 * (prevPower + point.battPowerW) * dtPrev) / 3600;
      out.distanceKm += (0.5 * (input.speedKph[i] + input.speedKph[i - 1]) * dtPrev) / 3600;
    }
    prevPower = point.battPowerW;
    if (i < n - 1) advanceState(veh, state, point, v, input.ambientC, input.timeS[i + 1] - input.timeS[i]);
  }
  out.whPerKm = out.distanceKm > 0 ? out.energyWh / out.distanceKm : 0;
  return out;
}
