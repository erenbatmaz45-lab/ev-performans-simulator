import { describe, expect, it } from 'vitest';
import { DEFAULT_REPS, simulateRepeatedAccel } from '../src/physics/endurance';
import { DEFAULT_LAPS, SAMPLE_TRACK, simulateLaps, trackLengthM } from '../src/physics/lap';
import { COND, stock, withMods } from './helpers';

describe('endurance (tekrarlı hızlanma)', () => {
  const veh = stock();
  const en = simulateRepeatedAccel(veh, COND);

  it('her tekrarda sargı daha sıcak; süreler kısalmaz', () => {
    expect(en.reps.length).toBe(DEFAULT_REPS);
    for (let i = 1; i < en.reps.length; i++) {
      expect(en.reps[i].peakWindingC).toBeGreaterThan(en.reps[i - 1].peakWindingC - 2);
      expect(en.reps[i].time0to100S!).toBeGreaterThanOrEqual(en.reps[i - 1].time0to100S! - 1e-6);
    }
    expect(en.reps[4].peakWindingC).toBeGreaterThan(en.reps[0].peakWindingC + 15);
  });

  it('stok araç ısınıp güç düşürür: son tekrar ilkinden yavaş ve ısıl sınırlayıcı etiketlenir', () => {
    expect(en.firstDerateRep).not.toBeNull();
    expect(en.firstDerateRep!).toBeGreaterThan(10);
    expect(en.reps[en.firstDerateRep! - 1].thermalLimiter).toBe('thermal_motor');
    expect(en.slowdownS!).toBeGreaterThan(0.1);
  });

  it('sıcak havada güç düşürme daha erken başlar; deterministik', () => {
    const hot = simulateRepeatedAccel(veh, { ambientC: 40, startSoc: 0.9 });
    expect(hot.firstDerateRep!).toBeLessThan(en.firstDerateRep!);
    const again = simulateRepeatedAccel(veh, COND);
    expect(again.reps.map((r) => r.time0to100S)).toEqual(en.reps.map((r) => r.time0to100S));
    expect(again.trace.windingC).toEqual(en.trace.windingC);
  });

  it('frenlemede rejenerasyon akımı negatif; SOC düşer; ilk tekrar aralığı kayıtlı', () => {
    expect(Math.min(...en.trace.battCurrentA)).toBeLessThan(0);
    expect(en.socUsedPct).toBeGreaterThan(1);
    expect(en.firstRepEndS).toBeGreaterThan(en.reps[0].time0to100S!);
    expect(en.firstRepEndS).toBeLessThan(en.durationS / (DEFAULT_REPS - 1));
  });
});

describe('lap (pist turu)', () => {
  const veh = stock();
  const lap = simulateLaps(veh, COND);

  it('pist uzunluğu ve tur sayısı', () => {
    expect(trackLengthM(SAMPLE_TRACK)).toBe(2260);
    expect(lap.lapTimesS.length).toBe(DEFAULT_LAPS);
    for (const t of lap.lapTimesS) {
      expect(t).toBeGreaterThan(60);
      expect(t).toBeLessThan(140);
    }
  });

  it('stok araç pistte ısınır: güç düşürme başlar ve tur zamanı uzar', () => {
    expect(lap.firstDerateLap).not.toBeNull();
    expect(lap.derateLimiter).toBe('thermal_motor');
    expect(lap.slowdownS).toBeGreaterThan(0.5);
    expect(lap.peakBatteryC).toBeGreaterThan(COND.ambientC + 10);
    expect(lap.peakBrakeC).toBeGreaterThan(300);
  });

  it('tutucu lastik ve daha çok güç turu kısaltır; soğutma paketi ısınmayı geciktirir', () => {
    expect(simulateLaps(withMods({ tires: 4 }), COND).lapTimesS[0]).toBeLessThan(lap.lapTimesS[0] - 3);
    const cooled = simulateLaps(withMods({ cooling: 3 }), COND);
    expect(cooled.peakCoolantC).toBeLessThan(lap.peakCoolantC);
    expect(cooled.peakBatteryC).toBeLessThan(lap.peakBatteryC);
    expect(cooled.firstDerateLap == null || cooled.firstDerateLap >= lap.firstDerateLap!).toBe(true);
  });

  it('fren kiti fade başlangıcını geciktirir; deterministik', () => {
    const better = simulateLaps(withMods({ brakes: 2 }), COND);
    expect(lap.firstFadeLap).not.toBeNull();
    expect(better.firstFadeLap == null || better.firstFadeLap > lap.firstFadeLap!).toBe(true);
    expect(better.peakBrakeC).toBeLessThan(lap.peakBrakeC);
    expect(simulateLaps(veh, COND).lapTimesS).toEqual(lap.lapTimesS);
  });
});
