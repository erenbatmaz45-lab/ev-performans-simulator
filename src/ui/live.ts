/**
 * Canlı oynatma: tekrarlı hızlanma testinin İLK tekrarının (0→100 km/h, frenleme, bekleme)
 * kayıtlı izinden anlık değerleri okur. Yeni hesap yapılmaz; değerler `FullResult` içindeki
 * simülasyon izinin örnekleridir.
 */
import type { FullResult } from '../physics/simulate';
import type { Limiter } from '../physics/types';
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
  phase: 'Tam gaz hızlanma' | 'Frenleme (rejenerasyon)' | 'Bekleme';
}

export function playbackDuration(r: FullResult): number {
  return r.endurance.firstRepEndS;
}

export function sampleAt(r: FullResult, t: number): LiveSample {
  const tr = r.endurance.trace;
  const dt = tr.t.length > 1 ? tr.t[1] - tr.t[0] : 0.1;
  const i = Math.min(tr.t.length - 1, Math.max(0, Math.round(t / dt)));
  const torque = tr.motorTorqueNm[i];
  const speed = tr.speedKph[i];
  const phase: LiveSample['phase'] =
    torque > 1 ? 'Tam gaz hızlanma' : speed > 0.3 ? 'Frenleme (rejenerasyon)' : 'Bekleme';
  return {
    t: tr.t[i],
    speedKph: speed,
    wheelPowerKw: tr.wheelPowerKw[i],
    battCurrentA: tr.battCurrentA[i],
    battVoltageV: tr.battVoltageV[i],
    battPowerKw: tr.battPowerKw[i],
    motorTorqueNm: torque,
    motorRpm: tr.motorRpm[i],
    lossMotorKw: tr.lossMotorKw[i],
    lossInverterKw: tr.lossInverterKw[i],
    windingC: tr.windingC[i],
    junctionC: tr.junctionC[i],
    batteryC: tr.batteryC[i],
    coolantC: tr.coolantC[i],
    brakeC: tr.brakeC[i],
    socPct: tr.socPct[i],
    limiter: tr.limiter[i],
    phase,
  };
}

interface Norms {
  peakPowerKw: number;
  maxMotorLossKw: number;
  maxInverterLossKw: number;
  peakCurrentA: number;
}

const normCache = new WeakMap<FullResult, Norms>();

function norms(r: FullResult): Norms {
  let n = normCache.get(r);
  if (!n) {
    const tr = r.endurance.trace;
    const end = Math.min(tr.t.length, Math.round(r.endurance.firstRepEndS / 0.1) + 1);
    let p = 1;
    let lm = 0.1;
    let li = 0.1;
    let ic = 1;
    for (let i = 0; i < end; i++) {
      p = Math.max(p, Math.abs(tr.battPowerKw[i]));
      lm = Math.max(lm, tr.lossMotorKw[i]);
      li = Math.max(li, tr.lossInverterKw[i]);
      ic = Math.max(ic, Math.abs(tr.battCurrentA[i]));
    }
    n = { peakPowerKw: p, maxMotorLossKw: lm, maxInverterLossKw: li, peakCurrentA: ic };
    normCache.set(r, n);
  }
  return n;
}

const clamp1 = (x: number): number => Math.max(-1, Math.min(1, x));

/** Anlık örneği sahnenin beklediği normalize değerlere çevirir. */
export function toSceneLive(r: FullResult, s: LiveSample): SceneLive {
  const n = norms(r);
  const v = r.vehicle;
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
    limiting: s.phase === 'Tam gaz hızlanma' ? limiterPart(s.limiter) : null,
  };
}
