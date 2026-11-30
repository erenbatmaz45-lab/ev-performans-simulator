/**
 * Güven düzeyi: her sonuç grubunun neye dayandığını ve ne kadar güvenilir olduğunu söyler.
 *
 * Argonne verisi YALNIZ stok aracı, YALNIZ veri aralığında doğrular:
 *   hız ≤ 129 km/h, motor torku ≤ 238 Nm, batarya gücü ≤ ~97 kW, akım ≤ 257 A,
 *   SOC %86–97,5, motor sıcaklığı 23–67 °C. Batarya sıcaklığı, fren ve lastik ölçümü yok.
 * Modifiye sonuçları hiçbir ölçümle doğrulanmamıştır; aynı fizik modelinin değişen girdilerle
 * çalıştırılmasıdır.
 */
import type { CategoryId, Selection } from '../vehicle/catalog';
import { LOCO_ROWS } from '../vehicle/garage';

/**
 * Döngü enerjisi hatasının aralığı (%), kalibrasyon dışında bırakılan döngüde (çapraz doğrulama,
 * `npm run calibrate` üretir). Elle yazılmış bir sayı değil: kalibrasyon değişince metin de değişir.
 */
export function heldOutEnergyErrorRangePct(): [number, number] {
  const d = LOCO_ROWS.filter((r) => r.signal === 'energy' && r.diffPct != null).map((r) => r.diffPct!);
  return [Math.min(...d), Math.max(...d)];
}

const pctTr = (x: number): string => `${x < 0 ? '−' : '+'}%${Math.abs(x).toFixed(1).replace('.', ',')}`;

export type ConfidenceLevel = 'yüksek' | 'orta' | 'düşük';

export interface ConfidenceNote {
  group: string;
  level: ConfidenceLevel;
  basis: string;
}

/** Veri setinin kapsadığı aralık (arayüzde ve README'de gösterilir). */
export const DATA_ENVELOPE = {
  maxSpeedKph: 129,
  maxTorqueNm: 238,
  maxBattPowerKw: 97,
  maxCurrentA: 257,
  socRangePct: [86, 97.5] as const,
  motorTempRangeC: [23, 67] as const,
};

const has = (sel: Selection, ids: CategoryId[]): boolean => ids.some((id) => sel[id] > 0);

export function confidenceNotes(sel: Selection): ConfidenceNote[] {
  const powerMod = has(sel, ['battery', 'motor', 'inverter']);
  const softwareMod = has(sel, ['software']);
  const roadMod = has(sel, ['aero', 'weight', 'tires', 'gear']);
  const coolingMod = has(sel, ['cooling']);
  const notes: ConfidenceNote[] = [];
  const [eLo, eHi] = heldOutEnergyErrorRangePct();
  const energy = `kalibrasyon dışında bırakılan döngüde enerji hatası ${pctTr(eLo)} ile ${pctTr(eHi)} arası`;

  notes.push({
    group: 'Menzil ve tüketim',
    level: powerMod ? 'orta' : 'yüksek',
    basis: powerMod
      ? `Stok model ölçümle doğrulandı (${energy}); ancak değiştirilen batarya/motor/inverterin kayıp değerleri veri sayfası sınıfı ve varsayımdır.`
      : roadMod
        ? `Model ölçümle doğrulandı (${energy}). Kütle, Cd·A ve yuvarlanma direnci değişiklikleri aynı doğrulanmış denklemin girdileridir; kademelerin kendi değerleri literatürden.`
        : `Leaf dinamometre ölçümüyle doğrulandı: ${energy} (Araba Testleri).`,
  });
  notes.push({
    group: '0-100, tepe güç, maksimum hız',
    level: powerMod || softwareMod ? 'düşük' : 'orta',
    basis:
      powerMod || softwareMod
        ? 'Tam güç bölgesi veride yok (en çok ~97 kW ölçüldü) ve yükseltilen parçaların sınırları ölçülmedi. Sonuç fiziksel olarak tutarlıdır ama doğrulanmamıştır; ±%10 ve üstü sapma beklenebilir.'
        : 'Tam güç (160 kW) bölgesi veride yok; ekstrapolasyon. Çapraz kontrol: stok 0-100 simülasyonu yayımlanan 6,9–7,3 s aralığının hemen üstünde.',
  });
  notes.push({
    group: 'Batarya akımı ve gerilimi',
    level: has(sel, ['battery']) ? 'düşük' : powerMod || softwareMod ? 'orta' : 'yüksek',
    basis: has(sel, ['battery'])
      ? 'Yeni paketin iç direnci ve akım sınırları ölçülmedi (veri sayfası sınıfı).'
      : 'İç direnç ve OCV veriden (gerilim hatası < 0,5 V). 257 A üstü akımlar ve %86 altı SOC ekstrapolasyondur.',
  });
  notes.push({
    group: 'Motor ve inverter sıcaklığı',
    level: has(sel, ['motor', 'inverter']) || coolingMod ? 'düşük' : 'orta',
    basis:
      has(sel, ['motor', 'inverter']) || coolingMod
        ? 'Isı modeli stok parçalarla 23–67 °C aralığında doğrulandı; değiştirilen motor/inverter/soğutmanın ısıl değerleri varsayımdır.'
        : 'Isı modeli ölçümle doğrulandı (hata ~1 °C) ama yalnız 23–67 °C ve ≤ 238 Nm aralığında; tekrarlı tam gaz ve pist bunun çok dışındadır. Inverter jonksiyon sıcaklığı hiç ölçülmedi.',
  });
  notes.push({
    group: 'Batarya sıcaklığı',
    level: 'düşük',
    basis: 'Veride batarya sıcaklığı yok. Isı kapasitesi ve ısı atımı literatür değerleridir; yalnız eğilim için kullanın.',
  });
  notes.push({
    group: 'Pist turu, fren, lastik tutuşu',
    level: 'düşük',
    basis: 'Ölçüm yok. Basitleştirilmiş nokta-kütle modeli ve literatür sürtünme katsayıları; mutlak değer değil, paketler arası fark anlamlıdır.',
  });
  return notes;
}

export function overallConfidence(sel: Selection): { level: ConfidenceLevel; text: string } {
  const anyMod = Object.values(sel).some((x) => x > 0);
  if (!anyMod) {
    return {
      level: 'yüksek',
      text: 'Stok araç: menzil, akım ve gerilim Leaf ölçümüyle doğrulandı. Tam güç ve tekrarlı hızlanma sonuçları veri aralığının dışında (ekstrapolasyon).',
    };
  }
  const powerMod = has(sel, ['battery', 'motor', 'inverter', 'software', 'cooling']);
  return powerMod
    ? {
        level: 'düşük',
        text: 'Modifiye sonuçları ölçümle DOĞRULANMADI. Doğrulanmış stok modelin, veri sayfası ve literatür değerleriyle değiştirilmiş hâlidir. Paketleri birbirine göre sıralamak ve darboğazı görmek için güvenilir; mutlak sayılar ±%10 ve üstü sapabilir.',
      }
    : {
        level: 'orta',
        text: 'Modifiye sonuçları ölçümle DOĞRULANMADI. Ancak bu paket yalnız doğrulanmış yol yükü denkleminin girdilerini (kütle, Cd·A, lastik, dişli) değiştiriyor; kademe değerleri literatürden.',
      };
}
