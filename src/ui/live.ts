/**
 * Canlı oynatma kaynakları. 3D sahne iki kaynaktan birini oynatır:
 *  - Hızlanma testi: tekrarlı hızlanma testinin İLK tekrarı (0→100 km/h, frenleme, bekleme).
 *  - Kendi sürüşüm: kullanıcının tanımladığı sürüş profilinin simülasyonu.
 * Yeni hesap yapılmaz; değerler simülasyon izlerinin örnekleridir (örnekler arası doğrusal ara değer).
 */
import type { DriveResult } from '../physics/drive';
import type { FullResult } from '../physics/simulate';
import type { Limiter, VehicleConfig } from '../physics/types';
import { fmt } from './format';
import { limiterPart, type PartId, type SceneLive } from './scene3d';

const DIFF_SHORT: Record<string, string> = {
  open: 'açık',
  lsd: 'LSD',
  locked: 'kilitli',
  torque_vectoring: 'tork vektörleme',
};

/** 3D etiketlerinde gösterilen anlık değerler (yalnız biçimlendirme; yeni hesap yok). */
export function labelTexts(r: FullResult, s: LiveSample): Partial<Record<PartId, string>> {
  const v = r.vehicle;
  const mechKw = (s.motorTorqueNm * s.motorRpm * 2 * Math.PI) / 60 / 1000;
  const span = (t: string): string => `<span>${t}</span>`;
  return {
    battery: span(`${fmt(s.battPowerKw)} kW · ${fmt(s.battCurrentA)} A · ${fmt(s.batteryC, 1)} °C`),
    inverter: span(`kayıp ${fmt(s.lossInverterKw, 1)} kW · T<sub>j</sub> ${fmt(s.junctionC)} °C`),
    motor: span(`${fmt(mechKw)} kW · ${fmt(s.motorTorqueNm)} Nm · ${fmt(s.windingC)} °C`),
    gearbox: span(`${fmt(v.gear.ratio, 2)}:1 · ${fmt(s.motorRpm)} rpm`),
    differential: span(DIFF_SHORT[v.diff.type] ?? v.diff.type),
    wheels: span(`${fmt(s.wheelPowerKw)} kW · ${fmt(s.speedKph)} km/h`),
    brakes: span(`disk ${fmt(s.brakeC)} °C`),
    cooling: span(`su ${fmt(s.coolantC, 1)} °C`),
    body: span(`C<sub>d</sub> ${fmt(v.aero.cd, 3)}`),
    chassis: span(`${fmt(r.massKg)} kg`),
  };
}

export interface LiveSample {
  t: number;
  speedKph: number;
  wheelPowerKw: number;
  battCurrentA: number;
  battVoltageV: number;
  battPowerKw: number;
  motorTorqueNm: number;
  motorRpm: number;
  lossMotorKw: number;
  lossInverterKw: number;
  windingC: number;
  junctionC: number;
  batteryC: number;
  coolantC: number;
  brakeC: number;
  socPct: number;
  limiter: Limiter;
  /** Ne yapılıyor (ör. "Tam gaz hızlanma", "Sabit hız"). */
  phase: string;
  /** Kendi sürüşümde bölüm bilgisi (ör. "Bölüm 2/3 · hedef 120 km/h"). */
  context?: string;
  accelMps2?: number;
}

export interface Norms {
  peakPowerKw: number;
  maxMotorLossKw: number;
  maxInverterLossKw: number;
  peakCurrentA: number;
}

export interface PlaybackSource {
  kind: 'accel' | 'drive';
  title: string;
  duration: number;
  sample: (t: number) => LiveSample;
  norms: Norms;
}

/** Sayısal iz dizilerinden t anındaki değeri doğrusal ara değerle okur. */
function lerpAt(ts: number[], ys: number[], t: number): number {
  const n = ts.length;
  if (n === 0) return 0;
  if (t <= ts[0]) return ys[0];
  if (t >= ts[n - 1]) return ys[n - 1];
  const dt = ts[1] - ts[0];
  const i = Math.min(n - 2, Math.floor((t - ts[0]) / dt));
  const f = (t - ts[i]) / (ts[i + 1] - ts[i]);
  return ys[i] + (ys[i + 1] - ys[i]) * f;
}

function nearestIndex(ts: number[], t: number): number {
  if (ts.length < 2) return 0;
  const dt = ts[1] - ts[0];
  return Math.min(ts.length - 1, Math.max(0, Math.round((t - ts[0]) / dt)));
}

function makeNorms(power: number[], lossM: number[], lossI: number[], current: number[], end = power.length): Norms {
  let p = 1;
  let lm = 0.1;
  let li = 0.1;
  let ic = 1;
  for (let i = 0; i < end; i++) {
    p = Math.max(p, Math.abs(power[i]));
    lm = Math.max(lm, lossM[i]);
    li = Math.max(li, lossI[i]);
    ic = Math.max(ic, Math.abs(current[i]));
  }
  return { peakPowerKw: p, maxMotorLossKw: lm, maxInverterLossKw: li, peakCurrentA: ic };
}

/** Hızlanma testinin ilk tekrarı. */
export function accelSource(r: FullResult): PlaybackSource {
  const tr = r.endurance.trace;
  const duration = r.endurance.firstRepEndS;
  const end = Math.min(tr.t.length, nearestIndex(tr.t, duration) + 1);
  return {
    kind: 'accel',
    title: 'Hızlanma testi (ilk tekrar: tam gaz 0→100, frenleme, bekleme)',
    duration,
    norms: makeNorms(tr.battPowerKw, tr.lossMotorKw, tr.lossInverterKw, tr.battCurrentA, end),
    sample(t: number): LiveSample {
      const i = nearestIndex(tr.t, t);
      const L = (ys: number[]): number => lerpAt(tr.t, ys, t);
      const torque = tr.motorTorqueNm[i];
      const speed = L(tr.speedKph);
      return {
        t,
        speedKph: speed,
        wheelPowerKw: L(tr.wheelPowerKw),
        battCurrentA: L(tr.battCurrentA),
        battVoltageV: L(tr.battVoltageV),
        battPowerKw: L(tr.battPowerKw),
        motorTorqueNm: L(tr.motorTorqueNm),
        motorRpm: L(tr.motorRpm),
        lossMotorKw: L(tr.lossMotorKw),
        lossInverterKw: L(tr.lossInverterKw),
        windingC: L(tr.windingC),
        junctionC: L(tr.junctionC),
        batteryC: L(tr.batteryC),
        coolantC: L(tr.coolantC),
        brakeC: L(tr.brakeC),
        socPct: L(tr.socPct),
        limiter: tr.limiter[i],
        phase: torque > 1 ? 'Tam gaz hızlanma' : speed > 0.3 ? 'Frenleme (rejenerasyon)' : 'Bekleme',
      };
    },
  };
}

/** Kullanıcının sürüş profili. */
export function driveSource(d: DriveResult, title: string): PlaybackSource {
  const tr = d.trace;
  const nSeg = d.segments.length;
  return {
    kind: 'drive',
    title,
    duration: tr.t[tr.t.length - 1] ?? 0,
    norms: makeNorms(tr.battPowerKw, tr.lossMotorKw, tr.lossInverterKw, tr.battCurrentA),
    sample(t: number): LiveSample {
      const i = nearestIndex(tr.t, t);
      const L = (ys: number[]): number => lerpAt(tr.t, ys, t);
      return {
        t,
        speedKph: L(tr.speedKph),
        wheelPowerKw: L(tr.wheelPowerKw),
        battCurrentA: L(tr.battCurrentA),
        battVoltageV: L(tr.battVoltageV),
        battPowerKw: L(tr.battPowerKw),
        motorTorqueNm: L(tr.motorTorqueNm),
        motorRpm: L(tr.motorRpm),
        lossMotorKw: L(tr.lossMotorKw),
        lossInverterKw: L(tr.lossInverterKw),
        windingC: L(tr.windingC),
        junctionC: L(tr.junctionC),
        batteryC: L(tr.batteryC),
        coolantC: L(tr.coolantC),
        brakeC: L(tr.brakeC),
        socPct: L(tr.socPct),
        limiter: tr.limiter[i],
        phase: tr.phase[i],
        context: `Bölüm ${tr.segment[i]}/${nSeg} · hedef ${fmt(tr.targetKph[i])} km/h`,
        accelMps2: L(tr.accelMps2),
      };
    },
  };
}

const clamp1 = (x: number): number => Math.max(-1, Math.min(1, x));

/** Anlık örneği sahnenin beklediği normalize değerlere çevirir. */
export function toSceneLive(v: VehicleConfig, s: LiveSample, n: Norms): SceneLive {
  const iFrac = s.battCurrentA / n.peakCurrentA;
  return {
    speedMps: s.speedKph / 3.6,
    dcFlow: clamp1(s.battPowerKw / n.peakPowerKw),
    mechFlow: clamp1(s.wheelPowerKw / n.peakPowerKw),
    motorHeat: clamp1(s.lossMotorKw / n.maxMotorLossKw),
    inverterHeat: clamp1(s.lossInverterKw / n.maxInverterLossKw),
    batteryHeat: clamp1(iFrac * iFrac),
    motorTemp: (s.windingC - 40) / (v.motor.windingDerateStartC - 40),
    inverterTemp: (s.junctionC - 40) / (v.inverter.junctionMaxC - 40),
    batteryTemp: (s.batteryC - 25) / (v.battery.tempDerateStartC - 25),
    brakeTemp: (s.brakeC - 60) / (v.brakes.fadeStartC - 60),
    limiting: s.limiter !== 'none' ? limiterPart(s.limiter) : null,
  };
}
