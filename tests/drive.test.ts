import { describe, expect, it } from 'vitest';
import { usableEnergyKWh } from '../src/physics/battery';
import {
  DRIVE_LIMITS,
  DRIVE_PRESETS,
  simulateDrive,
  TRANSITION_ACCEL,
  validateProfile,
  type DriveSegment,
} from '../src/physics/drive';
import { RANGE_CYCLE_SOC, steadyConsumptionWhPerKm } from '../src/physics/range';
import { topSpeed } from '../src/physics/acceleration';
import { COND, stock, withMods } from './helpers';

const seg = (speedKph: number, minutes: number, transition: DriveSegment['transition'] = 'normal'): DriveSegment => ({
  speedKph,
  durationS: minutes * 60,
  transition,
});

describe('drive (kullanıcı sürüş profili)', () => {
  const veh = stock();

  it('profil denetimi: boş, aralık dışı ve çok uzun profiller reddedilir', () => {
    expect(validateProfile([])).not.toBeNull();
    expect(validateProfile([seg(-5, 1)])).not.toBeNull();
    expect(validateProfile([seg(DRIVE_LIMITS.maxSpeedKph + 1, 1)])).not.toBeNull();
    expect(validateProfile([seg(100, 0)])).not.toBeNull();
    expect(validateProfile([seg(100, 300), seg(100, 100)])).not.toBeNull();
    expect(validateProfile(DRIVE_PRESETS[0].segments)).toBeNull();
    expect(() => simulateDrive(veh, COND, [])).toThrow();
  });

  it('sabit hız bölümünde hedef hız tutulur ve süre kadar gidilir', () => {
    const r = simulateDrive(veh, COND, [seg(90, 5)]);
    const s = r.segments[0];
    expect(s.holdS).toBeCloseTo(300, 0);
    expect(s.holdAvgKph).toBeGreaterThan(89.5);
    expect(s.holdAvgKph).toBeLessThan(90.5);
    expect(s.shortfallS).toBe(0);
    expect(s.unreachable).toBe(false);
    expect(r.durationS).toBeCloseTo(s.transitionS + s.holdS, 6);
    expect(r.distanceKm).toBeGreaterThan((90 * 5) / 60);
  });

  it('sabit 120 km/h tüketimi, menzil hesabındaki sabit hız tüketimiyle %4 içinde', () => {
    const r = simulateDrive(veh, { ambientC: 25, startSoc: RANGE_CYCLE_SOC }, [seg(120, 10)]);
    const steady = steadyConsumptionWhPerKm(veh, COND, 120)!;
    const holdWhPerKm = (usableEnergyKWh(veh.battery) * 1000) / r.segments[0].rangeAtHoldKm!;
    expect(Math.abs(holdWhPerKm - steady) / steady).toBeLessThan(0.04);
  });

  it('geçiş biçimleri: tam gaz en hızlı, yumuşak en yavaş; normal ivme ≈ 1,5 m/s²', () => {
    const tt = (tr: DriveSegment['transition']) => simulateDrive(veh, COND, [seg(100, 0.5, tr)]).segments[0].transitionS;
    const soft = tt('yumusak');
    const normal = tt('normal');
    const full = tt('tamgaz');
    expect(full).toBeLessThan(normal);
    expect(normal).toBeLessThan(soft);
    expect(normal).toBeGreaterThan(100 / 3.6 / TRANSITION_ACCEL.normal - 0.5);
    expect(normal).toBeLessThan(100 / 3.6 / TRANSITION_ACCEL.normal + 1.5);
    expect(full).toBeLessThan(8);
  });

  it('araç hedef hıza çıkamıyorsa ulaşılabilen en yüksek hızda kalır ve bu raporlanır', () => {
    const r = simulateDrive(veh, COND, [seg(200, 1, 'tamgaz')]);
    const s = r.segments[0];
    expect(s.unreachable).toBe(true);
    expect(s.maxKph).toBeCloseTo(topSpeed(veh, COND).kph, 0);
    expect(s.shortfallS).toBeGreaterThan(59);
  });

  it('enerji ve şarj tutarlı: net enerji = çekilen − geri kazanılan; SOC düşer; bekleme yalnız yardımcı yükü harcar', () => {
    const r = simulateDrive(veh, COND, DRIVE_PRESETS[0].segments);
    expect(r.energyKWh).toBeCloseTo(r.dischargeKWh - r.regenKWh, 9);
    expect(r.regenKWh).toBeGreaterThan(0);
    expect(r.socEndPct).toBeLessThan(r.socStartPct);
    const usedKWh = ((r.socStartPct - r.socEndPct) / 100) * veh.battery.capacityAh * 0.39;
    expect(Math.abs(usedKWh - r.energyKWh) / r.energyKWh).toBeLessThan(0.05);
    const idle = simulateDrive(veh, COND, [seg(0, 10)]);
    expect(idle.distanceKm).toBe(0);
    expect(idle.energyKWh).toBeCloseTo((veh.auxPowerW * 600) / 3.6e6, 3);
    expect(idle.segments[0].whPerKm).toBeNull();
  });

  it('düşük şarjla uzun sürüşte batarya biter ve araç durur', () => {
    const r = simulateDrive(veh, { ambientC: 25, startSoc: 0.1 }, [seg(130, 60)]);
    expect(r.batteryEmptyAtS).not.toBeNull();
    expect(r.trace.phase).toContain('Batarya bitti');
    expect(r.trace.speedKph[r.trace.speedKph.length - 1]).toBeLessThan(5);
    expect(r.shortfallS).toBeGreaterThan(600);
  });

  it('sıcaklıklar artar, iz saniyede bir örneklenir ve bütün sayılar sonlu', () => {
    const r = simulateDrive(veh, COND, [seg(150, 10)]);
    expect(r.peakWindingC).toBeGreaterThan(COND.ambientC + 20);
    expect(r.peakBatteryC).toBeGreaterThan(COND.ambientC + 5);
    expect(r.trace.t.length).toBeGreaterThan(600);
    expect(r.trace.t[1] - r.trace.t[0]).toBeCloseTo(1, 6);
    for (const arr of [r.trace.speedKph, r.trace.battCurrentA, r.trace.windingC, r.trace.socPct, r.trace.battVoltageV]) {
      expect(arr.every((x) => Number.isFinite(x))).toBe(true);
    }
    expect(Number.isFinite(r.remainingRangeKm!)).toBe(true);
  });

  it('tam gaz hızlanma akımı BMS sınırını aşmaz; yükseltilmiş paket aynı profili daha hızlı geçer', () => {
    const hard = DRIVE_PRESETS.find((p) => p.id === 'hard')!.segments;
    const a = simulateDrive(veh, COND, hard);
    expect(a.peakCurrentA).toBeLessThanOrEqual(veh.battery.peakDischargeA * veh.software.battCurrentFraction + 1e-6);
    const big = withMods({ motor: 3, battery: 2, inverter: 2, software: 2, tires: 2 });
    const b = simulateDrive(big, COND, hard);
    expect(b.durationS).toBeLessThan(a.durationS);
    expect(b.peakCurrentA).toBeGreaterThan(a.peakCurrentA);
  });

  it('her çalıştırmada aynı sonuç', () => {
    const p = DRIVE_PRESETS[1].segments;
    const a = simulateDrive(veh, COND, p);
    const b = simulateDrive(veh, COND, p);
    expect(b.energyKWh).toBe(a.energyKWh);
    expect(b.trace.windingC).toEqual(a.trace.windingC);
  });
});
