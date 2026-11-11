/**
 * Her seçimin etkisi: "bu kademe olmasaydı ne değişirdi?"
 *
 * Seçili her kategori için, yalnız o kategori stoka döndürülmüş paket yeniden simüle edilir ve
 * farklar listelenir. Hiçbir ölçü eşiğin üstünde değişmiyorsa seçim "etkisiz" işaretlenir ve
 * FİZİKSEL NEDENİ yazılır (ör. güç parçası için: o an gücü hangi sınırın belirlediği).
 * Böylece hiçbir seçim sessizce etkisiz kalmaz.
 */
import { keyMetrics, type FullResult, type KeyMetrics } from '../physics/simulate';
import { CATALOG, type CategoryId, type Selection } from '../vehicle/catalog';

export interface EffectLine {
  key: keyof KeyMetrics;
  label: string;
  delta: number;
  text: string;
  /** true = iyileşme, false = kötüleşme, null = yön yok. */
  good: boolean | null;
}

export interface ModEffect {
  category: CategoryId;
  categoryName: string;
  tierName: string;
  lines: EffectLine[];
  noEffect: boolean;
  /** Etkisizliğin ya da gücün artmamasının fiziksel nedeni. */
  note: string | null;
}

interface MetricDef {
  key: keyof KeyMetrics;
  label: string;
  unit: string;
  digits: number;
  threshold: number;
  /** true: küçük olan iyi; false: büyük olan iyi; null: yön yok. */
  lowerBetter: boolean | null;
}

export const EFFECT_METRICS: MetricDef[] = [
  { key: 't0to100S', label: '0-100', unit: 's', digits: 2, threshold: 0.02, lowerBetter: true },
  { key: 'peakWheelPowerKw', label: 'Tekerlek gücü', unit: 'kW', digits: 0, threshold: 0.5, lowerBetter: false },
  { key: 'topSpeedKph', label: 'Maks. hız', unit: 'km/h', digits: 0, threshold: 0.5, lowerBetter: false },
  { key: 'epaLikeRangeKm', label: 'Menzil', unit: 'km', digits: 0, threshold: 1, lowerBetter: false },
  { key: 'range120Km', label: '120 km/h menzili', unit: 'km', digits: 0, threshold: 1, lowerBetter: false },
  { key: 'enduranceLastS', label: 'Son (20.) hızlanma', unit: 's', digits: 2, threshold: 0.03, lowerBetter: true },
  { key: 'lapFirstS', label: 'Tur zamanı', unit: 's', digits: 2, threshold: 0.05, lowerBetter: true },
  { key: 'lapLastS', label: 'Son tur', unit: 's', digits: 2, threshold: 0.05, lowerBetter: true },
  { key: 'stopDistanceM', label: '100-0 fren', unit: 'm', digits: 1, threshold: 0.2, lowerBetter: true },
  { key: 'endurancePeakWindingC', label: 'Sargı (tekrarlı)', unit: '°C', digits: 0, threshold: 1, lowerBetter: true },
  { key: 'endurancePeakJunctionC', label: 'Inverter T_j', unit: '°C', digits: 0, threshold: 1, lowerBetter: true },
  { key: 'lapPeakBatteryC', label: 'Batarya (pist)', unit: '°C', digits: 1, threshold: 0.5, lowerBetter: true },
  { key: 'lapPeakCoolantC', label: 'Soğutma suyu (pist)', unit: '°C', digits: 0, threshold: 1, lowerBetter: true },
  { key: 'lapPeakBrakeC', label: 'Fren diski (pist)', unit: '°C', digits: 0, threshold: 5, lowerBetter: true },
  { key: 'peakCurrentA', label: 'Tepe akım', unit: 'A', digits: 0, threshold: 3, lowerBetter: null },
  { key: 'massKg', label: 'Kütle', unit: 'kg', digits: 0, threshold: 0.5, lowerBetter: true },
];

const POWER_CATEGORIES: CategoryId[] = ['battery', 'motor', 'inverter', 'software'];

function fmtDelta(d: number, digits: number, unit: string): string {
  const s = Math.abs(d).toFixed(digits).replace('.', ',');
  return `${d > 0 ? '+' : '−'}${s} ${unit}`;
}

export function diffMetrics(withMod: KeyMetrics, without: KeyMetrics): EffectLine[] {
  const lines: EffectLine[] = [];
  for (const m of EFFECT_METRICS) {
    const a = withMod[m.key];
    const b = without[m.key];
    if (a == null || b == null) {
      if (a !== b) {
        lines.push({
          key: m.key,
          label: m.label,
          delta: NaN,
          text: a == null ? 'ulaşılamıyor' : 'artık ulaşılıyor',
          good: a != null,
        });
      }
      continue;
    }
    const d = a - b;
    if (Math.abs(d) < m.threshold) continue;
    lines.push({
      key: m.key,
      label: m.label,
      delta: d,
      text: fmtDelta(d, m.digits, m.unit),
      good: m.lowerBetter == null ? null : m.lowerBetter ? d < 0 : d > 0,
    });
  }
  return lines;
}

function noEffectReason(cat: CategoryId, full: FullResult): string {
  switch (cat) {
    case 'battery':
    case 'motor':
    case 'inverter':
    case 'software':
      return `Tekere giden gücü şu an "${full.bottleneck.label}" sınırlıyor; bu parça zincirin zayıf halkası değil.`;
    case 'brakes':
      return `Tek frenlemede mesafeyi lastik tutuşu belirliyor (fren sistemi zaten tekerleri kilitleyebiliyor). Pist turunda disk sıcaklığı ${full.lap.peakBrakeC.toFixed(0)} °C ile fade eşiğinin (${full.vehicle.brakes.fadeStartC.toFixed(0)} °C) altında kaldığı için fark oluşmadı.`;
    case 'diff':
      return 'Kalkışta ve viraj çıkışlarında güç lastik tutuş sınırına ulaşmıyor; diferansiyelin dağıtacağı fazla tork yok.';
    case 'cooling':
      return 'Simüle edilen testlerde sıcaklıklar güç düşürme eşiklerinin altında kaldı ve ölçülebilir fark oluşmadı.';
    default:
      return 'Bu kademe, simüle edilen testlerde ölçülebilir fark yaratmadı.';
  }
}

/**
 * @param sel   incelenen paket
 * @param sim   bir paketi simüle eden (önbellekli) fonksiyon
 */
export function computeEffects(sel: Selection, sim: (s: Selection) => FullResult): ModEffect[] {
  const full = sim(sel);
  const fullM = keyMetrics(full);
  const out: ModEffect[] = [];
  for (const cat of CATALOG) {
    const idx = sel[cat.id];
    if (!idx) continue;
    const without = sim({ ...sel, [cat.id]: 0 });
    const lines = diffMetrics(fullM, keyMetrics(without));
    const noEffect = lines.length === 0;
    let note: string | null = null;
    if (noEffect) {
      note = noEffectReason(cat.id, full);
    } else if (POWER_CATEGORIES.includes(cat.id) && !lines.some((l) => l.key === 'peakWheelPowerKw')) {
      const next = full.bottleneck.next;
      note = `Tekere giden tepe güç artmadı: sınırlayan "${full.bottleneck.label}" (${full.curve.wheelPowerKw[full.curve.peakIndex].toFixed(0)} kW).${next ? ` O sınır kalkarsa sıradaki "${next.label}" (${next.wheelPowerKw.toFixed(0)} kW).` : ''}`;
    }
    out.push({ category: cat.id, categoryName: cat.name, tierName: cat.tiers[idx].name, lines, noEffect, note });
  }
  return out;
}
