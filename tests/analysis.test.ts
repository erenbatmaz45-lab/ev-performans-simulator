import { describe, expect, it } from 'vitest';
import { confidenceNotes, heldOutEnergyErrorRangePct, overallConfidence } from '../src/analysis/confidence';
import { buildDriveWarnings } from '../src/analysis/driveWarnings';
import { computeEffects, diffMetrics } from '../src/analysis/effects';
import { buildWarnings, highSocRegenWarning } from '../src/analysis/warnings';
import { simulateDrive } from '../src/physics/drive';
import { keyMetrics } from '../src/physics/simulate';
import { chargeLimitOnsetSocPct } from '../src/validation/calibrate';
import { loadLeafCycles } from '../src/validation/data';
import { applySelection, CATALOG, presetSelection, stockSelection, type Selection } from '../src/vehicle/catalog';
import { DEFAULT_CONDITIONS, LEAF_CALIBRATION, LOCO_ROWS, simulateSelection, simulateStock, STOCK_VEHICLE } from '../src/vehicle/garage';

const sim = (s: Selection) => simulateSelection(s, DEFAULT_CONDITIONS);
const codes = (s: Selection) => buildWarnings(sim(s), simulateStock()).map((w) => w.code);

describe('uyarılar', () => {
  it('stok: kritik uyarı yok; pistte ısınma uyarısı var', () => {
    const w = buildWarnings(simulateStock(), simulateStock());
    expect(w.some((x) => x.severity === 'kritik')).toBe(false);
    expect(w.map((x) => x.code)).toContain('lap-derate');
    expect(w.map((x) => x.code)).toContain('endurance-derate');
  });

  it('yarış yazılımı + güçlü motor/inverter, stok bataryada hücre akım sınırını aşar', () => {
    const sel = { ...stockSelection(), motor: 3, inverter: 2, software: 3 };
    const r = sim(sel);
    expect(r.batteryStress.peakFraction).toBeGreaterThan(1);
    expect(r.batteryStress.level).toBe('sınır dışı');
    const w = buildWarnings(r, simulateStock());
    const over = w.find((x) => x.code === 'batt-over-current');
    expect(over?.severity).toBe('kritik');
    expect(w[0].severity).toBe('kritik');
    expect(w.map((x) => x.code)).toContain('thermal-margin');
  });

  it('motor + yazılım, stok batarya: batarya ya da inverter darboğaz uyarısı', () => {
    const c = codes({ ...stockSelection(), motor: 3, inverter: 2, software: 2 });
    expect(c).toContain('batt-bottleneck');
    const c2 = codes({ ...stockSelection(), motor: 3, battery: 2, software: 2 });
    expect(c2).toContain('inverter-bottleneck');
  });

  it('pist paketi: menzil kabul edilemez ölçüde düşüyor; yarış bataryası tek başına da uyarır', () => {
    expect(codes(presetSelection('track'))).toContain('range-critical');
    const c = codes({ ...stockSelection(), battery: 3 });
    expect(c.includes('range-critical') || c.includes('range-drop')).toBe(true);
  });

  it('çekiş, dişli torku, son hız ve GaN bilgilendirmeleri', () => {
    expect(codes(presetSelection('power-full'))).toContain('traction');
    expect(codes({ ...stockSelection(), gear: 1 })).toContain('rpm-topspeed');
    expect(codes({ ...stockSelection(), inverter: 3 })).toContain('gan-experimental');
    expect(codes({ ...stockSelection(), motor: 3, battery: 2, inverter: 2, software: 2, tires: 4 })).toContain('gear-torque');
    expect(codes(presetSelection('motor-batt-sw'))).toContain('tire-speed');
  });

  it('fren kiti fade uyarısını kaldırır', () => {
    expect(codes(stockSelection())).toContain('brake-fade');
    expect(codes({ ...stockSelection(), brakes: 3 })).not.toContain('brake-fade');
  });
});

describe('etki analizi', () => {
  it('diffMetrics yalnız eşiği geçen farkları ve yönünü raporlar', () => {
    const a = keyMetrics(simulateStock());
    expect(diffMetrics(a, a)).toEqual([]);
    const b = { ...a, t0to100S: a.t0to100S! - 0.5, epaLikeRangeKm: a.epaLikeRangeKm - 20, massKg: a.massKg + 0.1 };
    const lines = diffMetrics(b, a);
    expect(lines.map((l) => l.key).sort()).toEqual(['epaLikeRangeKm', 't0to100S']);
    expect(lines.find((l) => l.key === 't0to100S')!.good).toBe(true);
    expect(lines.find((l) => l.key === 'epaLikeRangeKm')!.good).toBe(false);
  });

  it('sonuç değişmiyorsa her kategori için fiziksel neden üretilir', () => {
    const same = simulateStock();
    for (const c of CATALOG) {
      const eff = computeEffects({ ...stockSelection(), [c.id]: 1 }, () => same);
      expect(eff[0].noEffect).toBe(true);
      expect(eff[0].note!.length).toBeGreaterThan(20);
    }
  });

  it('hafifletme + aerodinamik: ikisi de menzili artırır; aerodinamik otoyolda daha çok', () => {
    const eff = computeEffects(presetSelection('eco'), sim);
    const aero = eff.find((e) => e.category === 'aero')!;
    const weight = eff.find((e) => e.category === 'weight')!;
    const g = (e: typeof aero, k: string) => e.lines.find((l) => l.key === k)?.delta ?? 0;
    expect(g(aero, 'epaLikeRangeKm')).toBeGreaterThan(0);
    expect(g(weight, 'epaLikeRangeKm')).toBeGreaterThan(0);
    expect(g(aero, 'range120Km')).toBeGreaterThan(g(weight, 'range120Km'));
    expect(g(weight, 't0to100S')).toBeLessThan(0);
  });
});

describe('batarya doluyken frenleme uyarısı', () => {
  const onset = LEAF_CALIBRATION.regen.chargeLimitOnsetSocPct!;

  it('eşik veriden: UDDS\'de şarj sınırının görüldüğü en düşük SOC; UDDS dışarıdayken hiç görülmez', () => {
    expect(onset).toBeGreaterThan(95);
    expect(onset).toBeLessThan(96);
    const cycles = loadLeafCycles();
    expect(chargeLimitOnsetSocPct(cycles.filter((c) => c.type !== 'UDDS'))).toBeNull();
  });

  it('highSocRegenWarning: yalnız başlangıç şarjı eşiğin üstündeyse', () => {
    expect(highSocRegenWarning(95, 95.3, '')).toBeNull();
    expect(highSocRegenWarning(100, null, '')).toBeNull();
    const w = highSocRegenWarning(100, 95.3, 'Etkilenen: X.')!;
    expect(w.severity).toBe('bilgi');
    expect(w.code).toBe('high-soc-regen');
    expect(w.detail).toContain('%95,3');
    expect(w.detail).toContain('Etkilenen: X.');
  });

  it('simülasyon ve kendi sürüşüm uyarıları %100 başlangıçta uyarır, %90\'da uyarmaz', () => {
    const full = buildWarnings(simulateSelection(stockSelection(), { ambientC: 25, startSoc: 1 }), simulateStock()).map((x) => x.code);
    expect(full).toContain('high-soc-regen');
    expect(codes(stockSelection())).not.toContain('high-soc-regen');
    const veh = applySelection(STOCK_VEHICLE, stockSelection());
    const seg = [{ speedKph: 50, durationS: 60, transition: 'normal' as const }, { speedKph: 0, durationS: 5, transition: 'normal' as const }];
    const dHigh = buildDriveWarnings(simulateDrive(veh, { ambientC: 25, startSoc: 1 }, seg), veh).map((x) => x.code);
    const dLow = buildDriveWarnings(simulateDrive(veh, { ambientC: 25, startSoc: 0.9 }, seg), veh).map((x) => x.code);
    expect(dHigh).toContain('high-soc-regen');
    expect(dLow).not.toContain('high-soc-regen');
  });
});

describe('güven düzeyi', () => {
  it('menzil notundaki enerji hatası elle yazılmış değil, çapraz doğrulama satırlarından', () => {
    const [lo, hi] = heldOutEnergyErrorRangePct();
    const e = LOCO_ROWS.filter((r) => r.signal === 'energy').map((r) => r.diffPct!);
    expect(lo).toBe(Math.min(...e));
    expect(hi).toBe(Math.max(...e));
    const note = confidenceNotes(stockSelection()).find((x) => x.group.startsWith('Menzil'))!.basis;
    expect(note).not.toContain('±%3');
    expect(note).toContain(Math.abs(lo).toFixed(1).replace('.', ','));
    expect(note).toContain(Math.abs(hi).toFixed(1).replace('.', ','));
  });

  it('stokta menzil yüksek güvenli; batarya sıcaklığı her zaman düşük', () => {
    const n = confidenceNotes(stockSelection());
    expect(n.find((x) => x.group.startsWith('Menzil'))!.level).toBe('yüksek');
    expect(n.find((x) => x.group.startsWith('Batarya sıcaklığı'))!.level).toBe('düşük');
    expect(overallConfidence(stockSelection()).level).toBe('yüksek');
  });

  it('güç parçaları değişince güven düşer ve metin doğrulanmadığını söyler', () => {
    const sel = presetSelection('motor-batt-sw');
    expect(overallConfidence(sel).level).toBe('düşük');
    expect(overallConfidence(sel).text).toContain('DOĞRULANMADI');
    expect(confidenceNotes(sel).find((x) => x.group.startsWith('0-100'))!.level).toBe('düşük');
    expect(overallConfidence(presetSelection('eco')).level).toBe('orta');
  });
});
