import { describe, expect, it } from 'vitest';
import { usableEnergyKWh } from '../src/physics/battery';
import { simulateCycle } from '../src/physics/cycle';
import { computeRange, RANGE_CYCLE_SOC, steadyConsumptionWhPerKm } from '../src/physics/range';
import { standardCycles } from '../src/validation/data';
import { COND, stock, withMods } from './helpers';

function constantSpeedCycle(kph: number, seconds: number): { timeS: number[]; speedKph: number[] } {
  const timeS: number[] = [];
  const speedKph: number[] = [];
  for (let i = 0; i <= seconds; i++) {
    timeS.push(i);
    speedKph.push(kph);
  }
  return { timeS, speedKph };
}

describe('cycle', () => {
  const veh = stock();

  it('sabit hız döngüsünün tüketimi sabit hız hesabıyla aynı', () => {
    const c = constantSpeedCycle(80, 300);
    const r = simulateCycle(veh, { ...c, ambientC: COND.ambientC, startSoc: RANGE_CYCLE_SOC });
    const steady = steadyConsumptionWhPerKm(veh, COND, 80)!;
    expect(r.whPerKm).toBeGreaterThan(steady * 0.98);
    expect(r.whPerKm).toBeLessThan(steady * 1.02);
    expect(r.distanceKm).toBeCloseTo((80 * 300) / 3600, 6);
    expect(r.socPct[r.socPct.length - 1]).toBeLessThan(r.socPct[0]);
  });

  it('doğrulama modu: tork sıfırken akım yalnız yardımcı yükü taşır', () => {
    const c = constantSpeedCycle(0, 10);
    const r = simulateCycle(veh, {
      ...c,
      measuredTorqueNm: new Array(11).fill(0),
      ambientC: 25,
      startSoc: 0.9,
    });
    expect(r.battCurrentA[5] * r.battVoltageV[5]).toBeCloseTo(veh.auxPowerW, 3);
    expect(r.motorTorqueNm[5]).toBe(0);
  });

  it('yavaşlamada rejenerasyon akımı negatif olur', () => {
    const timeS: number[] = [];
    const speedKph: number[] = [];
    for (let i = 0; i <= 40; i++) {
      timeS.push(i);
      speedKph.push(i <= 20 ? 80 : Math.max(0, 80 - (i - 20) * 5));
    }
    const r = simulateCycle(veh, { timeS, speedKph, ambientC: 25, startSoc: 0.8 });
    expect(Math.min(...r.battCurrentA)).toBeLessThan(-10);
    expect(Math.min(...r.motorTorqueNm)).toBeLessThan(0);
    expect(r.saturatedSamples).toBe(0);
  });
});

describe('range', () => {
  const cycles = standardCycles();
  const base = computeRange(stock(), COND, cycles);

  it('menzil = kullanılabilir enerji / tüketim; değerler fiziksel aralıkta', () => {
    expect(base.usableKWh).toBeCloseTo(usableEnergyKWh(stock().battery), 9);
    expect(base.combinedRangeKm).toBeCloseTo((base.usableKWh * 1000) / base.combinedWhPerKm, 6);
    expect(base.combinedWhPerKm).toBeCloseTo(0.55 * base.cityWhPerKm + 0.45 * base.hwyWhPerKm, 9);
    expect(base.combinedWhPerKm).toBeGreaterThan(100);
    expect(base.combinedWhPerKm).toBeLessThan(160);
    expect(base.steady120WhPerKm!).toBeGreaterThan(base.hwyWhPerKm);
  });

  it('aerodinamik iyileştirme otoyolda, hafifletme şehirde daha çok kazandırır', () => {
    const aero = computeRange(withMods({ aero: 2 }), COND, cycles);
    const light = computeRange(withMods({ weight: 3 }), COND, cycles);
    expect(aero.steady120RangeKm!).toBeGreaterThan(base.steady120RangeKm!);
    expect(light.combinedRangeKm).toBeGreaterThan(base.combinedRangeKm);
    const aeroCityGain = base.cityWhPerKm - aero.cityWhPerKm;
    const aeroHwyGain = base.hwyWhPerKm - aero.hwyWhPerKm;
    expect(aeroHwyGain).toBeGreaterThan(aeroCityGain);
    const lightCityGain = base.cityWhPerKm - light.cityWhPerKm;
    const lightHwyGain = base.hwyWhPerKm - light.hwyWhPerKm;
    expect(lightCityGain).toBeGreaterThan(lightHwyGain);
  });

  it('SiC inverter ve düşük dirençli lastik menzili artırır; yarı slick ve kanat azaltır', () => {
    expect(computeRange(withMods({ inverter: 1 }), COND, cycles).combinedRangeKm).toBeGreaterThan(base.combinedRangeKm);
    expect(computeRange(withMods({ tires: 1 }), COND, cycles).combinedRangeKm).toBeGreaterThan(base.combinedRangeKm);
    expect(computeRange(withMods({ tires: 4 }), COND, cycles).combinedRangeKm).toBeLessThan(base.combinedRangeKm);
    expect(computeRange(withMods({ aero: 3 }), COND, cycles).steady120RangeKm!).toBeLessThan(base.steady120RangeKm!);
  });

  it('menzil başlangıç SOC ayarından etkilenmez', () => {
    const other = computeRange(stock(), { ambientC: 25, startSoc: 0.5 }, cycles);
    expect(other.combinedRangeKm).toBe(base.combinedRangeKm);
  });
});
