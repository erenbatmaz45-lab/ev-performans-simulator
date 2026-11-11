import { describe, expect, it } from 'vitest';
import { computeEffects } from '../src/analysis/effects';
import { usableEnergyKWh } from '../src/physics/battery';
import { vehicleMassKg } from '../src/physics/roadload';
import { EPA_ADJUSTMENT, keyMetrics } from '../src/physics/simulate';
import {
  applySelection,
  CATALOG,
  PRESETS,
  presetSelection,
  selectionKey,
  stockSelection,
  type Selection,
} from '../src/vehicle/catalog';
import { DEFAULT_CONDITIONS, simulateSelection, simulateStock, STOCK_VEHICLE } from '../src/vehicle/garage';

const sim = (s: Selection) => simulateSelection(s, DEFAULT_CONDITIONS);

describe('katalog', () => {
  it('11 kategori var; her birinde stok + en az 2 kademe ve her kademenin kaynağı yazılı', () => {
    expect(CATALOG.map((c) => c.id).sort()).toEqual(
      ['aero', 'battery', 'brakes', 'cooling', 'diff', 'gear', 'inverter', 'motor', 'software', 'tires', 'weight'].sort(),
    );
    for (const c of CATALOG) {
      expect(c.tiers.length).toBeGreaterThanOrEqual(3);
      for (const t of c.tiers) {
        expect(t.source.length).toBeGreaterThan(10);
        expect(t.description.length).toBeGreaterThan(5);
      }
    }
    const inv = CATALOG.find((c) => c.id === 'inverter')!;
    const techs = inv.tiers.map((_, i) => applySelection(STOCK_VEHICLE, { ...stockSelection(), inverter: i }).inverter.tech);
    expect(new Set(techs)).toEqual(new Set(['Si IGBT', 'SiC MOSFET', 'GaN HEMT']));
    const diff = CATALOG.find((c) => c.id === 'diff')!;
    const types = diff.tiers.map((_, i) => applySelection(STOCK_VEHICLE, { ...stockSelection(), diff: i }).diff.type);
    expect(types).toEqual(['open', 'lsd', 'locked', 'torque_vectoring']);
  });

  it('stok seçim stok aracı verir; uygulama stok nesneyi değiştirmez', () => {
    const before = JSON.stringify(STOCK_VEHICLE);
    const v = applySelection(STOCK_VEHICLE, stockSelection(), STOCK_VEHICLE.name);
    expect(JSON.stringify(v)).toBe(before);
    applySelection(STOCK_VEHICLE, presetSelection('track'));
    expect(JSON.stringify(STOCK_VEHICLE)).toBe(before);
  });

  it('her kademe yapılandırmayı değiştirir (sessizce boş kademe yok)', () => {
    const stockJson = JSON.stringify(applySelection(STOCK_VEHICLE, stockSelection(), 'x'));
    for (const c of CATALOG) {
      for (let i = 1; i < c.tiers.length; i++) {
        const v = applySelection(STOCK_VEHICLE, { ...stockSelection(), [c.id]: i }, 'x');
        expect(JSON.stringify(v), `${c.name} / ${c.tiers[i].name}`).not.toBe(stockJson);
      }
    }
  });

  it('HİÇBİR seçim sessizce etkisiz değil: her kademe ya bir sonucu değiştirir ya da nedeni yazılır', () => {
    for (const c of CATALOG) {
      for (let i = 1; i < c.tiers.length; i++) {
        const sel = { ...stockSelection(), [c.id]: i };
        const eff = computeEffects(sel, sim);
        expect(eff.length).toBe(1);
        const e = eff[0];
        const label = `${c.name} / ${c.tiers[i].name}`;
        if (e.lines.length === 0) {
          expect(e.noEffect, label).toBe(true);
          expect(e.note, label).toBeTruthy();
        } else {
          expect(e.noEffect, label).toBe(false);
        }
      }
    }
  });

  it('hazır paketler geçerli ve anahtarları benzersiz', () => {
    const keys = PRESETS.map((p) => selectionKey(presetSelection(p.id)));
    expect(new Set(keys).size).toBe(PRESETS.length);
    expect(() => applySelection(STOCK_VEHICLE, { ...stockSelection(), motor: 99 })).toThrow();
  });
});

describe('tek kaynak: bütün sonuçlar aynı VehicleConfig nesnesinden', () => {
  const sel = { ...stockSelection(), battery: 2, motor: 3, software: 2, weight: 2, aero: 2 };
  const r = sim(sel);

  it('kütle, batarya ve menzil aynı yapılandırmayı kullanır', () => {
    expect(r.massKg).toBe(vehicleMassKg(r.vehicle));
    expect(r.range.usableKWh).toBeCloseTo(usableEnergyKWh(r.vehicle.battery), 9);
    expect(r.batteryStress.cellPeakA).toBe(r.vehicle.battery.peakDischargeA);
    expect(r.batteryStress.bmsLimitA).toBe(r.vehicle.battery.peakDischargeA * r.vehicle.software.battCurrentFraction);
    expect(r.epaLikeRangeKm).toBeCloseTo(r.range.combinedRangeKm * EPA_ADJUSTMENT, 9);
    expect(r.accel.peakBattCurrentA).toBeLessThanOrEqual(r.batteryStress.bmsLimitA + 1e-6);
  });

  it('batarya değişikliği performans, menzil, akım VE ısı sonuçlarına birlikte yansır', () => {
    const without = sim({ ...sel, battery: 0 });
    expect(r.range.usableKWh).toBeGreaterThan(without.range.usableKWh * 1.25);
    expect(r.epaLikeRangeKm).toBeGreaterThan(without.epaLikeRangeKm);
    expect(r.accel.peakBattCurrentA).toBeGreaterThan(without.accel.peakBattCurrentA);
    expect(r.curve.wheelPowerKw[r.curve.peakIndex]).toBeGreaterThan(without.curve.wheelPowerKw[without.curve.peakIndex]);
    expect(r.lap.peakBatteryC).not.toBeCloseTo(without.lap.peakBatteryC, 1);
    expect(r.massKg - without.massKg).toBe(70);
  });

  it('aynı seçim önbellekten aynı nesneyi döndürür; keyMetrics FullResult ile tutarlı', () => {
    expect(sim(sel)).toBe(r);
    const k = keyMetrics(r);
    expect(k.t0to100S).toBe(r.accel.t0to100);
    expect(k.topSpeedKph).toBe(r.top.kph);
    expect(k.massKg).toBe(r.massKg);
    expect(k.lapFirstS).toBe(r.lap.lapTimesS[0]);
  });
});

describe('darboğaz zinciri', () => {
  it('stok: yazılım güç sınırı; sınırlar küçükten büyüğe sıralı ve ilki etkin', () => {
    const r = simulateStock();
    expect(r.bottleneck.limiter).toBe('software_power');
    const kw = r.bottleneck.entries.map((e) => e.wheelPowerKw);
    expect([...kw].sort((a, b) => a - b)).toEqual(kw);
    expect(r.bottleneck.entries[0].active).toBe(true);
    expect(r.bottleneck.next).not.toBeNull();
    expect(r.bottleneck.headroomKw!).toBeGreaterThan(0);
  });

  it('yalnız motor (en üst): güç artmaz, darboğaz yazılımda kalır ve açıklanır', () => {
    const stock = simulateStock();
    const sel = presetSelection('motor-only');
    const r = sim(sel);
    expect(r.bottleneck.limiter).toBe('software_power');
    expect(r.curve.wheelPowerKw[r.curve.peakIndex]).toBeCloseTo(stock.curve.wheelPowerKw[stock.curve.peakIndex], 0);
    const eff = computeEffects(sel, sim)[0];
    expect(eff.lines.some((l) => l.key === 'peakWheelPowerKw')).toBe(false);
    expect(eff.note).toContain('Yazılım (güç sınırı)');
  });

  it('motor + yazılım (batarya stok): darboğaz donanıma geçer; batarya da eklenince güç artar', () => {
    const a = sim({ ...stockSelection(), motor: 3, software: 2 });
    expect(['battery_current', 'inverter_current']).toContain(a.bottleneck.limiter);
    const b = sim(presetSelection('motor-batt-sw'));
    expect(b.curve.wheelPowerKw[b.curve.peakIndex]).toBeGreaterThan(a.curve.wheelPowerKw[a.curve.peakIndex]);
    const c = sim({ ...presetSelection('motor-batt-sw'), inverter: 2 });
    expect(c.curve.wheelPowerKw[c.curve.peakIndex]).toBeGreaterThan(b.curve.wheelPowerKw[b.curve.peakIndex] + 50);
  });
});
