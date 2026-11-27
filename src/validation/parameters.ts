/**
 * Leaf modelindeki her değerin kaynağını listeler (arayüz ve README tablosu için).
 * Sınıflar: ÖZELLİK (yayımlanmış araç değeri), VERİ (dinamometre verisinden kalibre),
 * VARSAYIM (literatür; doğrulanmadı).
 */
import { LEAF_ASSUMPTIONS as A, LEAF_SPECS as S, type LeafCalibration } from '../vehicle/leaf';

export type ParamKind = 'ÖZELLİK' | 'VERİ' | 'VARSAYIM';

export interface ParamRow {
  name: string;
  value: string;
  kind: ParamKind;
  note: string;
}

const n = (x: number, d = 2): string => x.toLocaleString('tr-TR', { minimumFractionDigits: d, maximumFractionDigits: d });

export function leafParameterTable(cal: LeafCalibration): ParamRow[] {
  return [
    { name: 'Test ağırlığı (dinamometre)', value: `${S.testWeightKg} kg`, kind: 'ÖZELLİK', note: 'Veri dosyası (Argonne; EPA ETW 4250 lb)' },
    { name: 'Boş ağırlık (yol aracı)', value: `${S.curbMassKg} kg + ${A.driverKg} kg sürücü`, kind: 'ÖZELLİK', note: 'Yayımlanmış değer; sürücü kütlesi varsayım' },
    { name: 'Dişli oranı / teker yarıçapı', value: `${n(S.gearRatio, 3)} / ${n(S.wheelRadiusM, 4)} m`, kind: 'ÖZELLİK', note: 'Veri dosyası; ölçülen motor devri/hız oranıyla %0,1 içinde tutarlı' },
    { name: 'Cd · ön alan', value: `${n(S.cd)} · ${n(S.frontalAreaM2, 3)} m² = ${n(S.cd * S.frontalAreaM2, 3)} m²`, kind: 'ÖZELLİK', note: `Nissan; veriden serbest uydurma ${n(cal.road.freeFitCdA, 3)} m² verir` },
    { name: 'Batarya dizilimi', value: `${S.seriesCells}s3p, nominal ${S.nominalCapacityAh} Ah`, kind: 'ÖZELLİK', note: 'Yayımlanmış değer' },
    { name: 'Motor gücü / torku / hız sınırlayıcı', value: `${S.motorPowerKw} kW / ${S.motorTorqueNm} Nm / ${S.speedLimiterKph} km/h`, kind: 'ÖZELLİK', note: 'Nissan (fabrika yazılım sınırları)' },
    { name: 'Yardımcı yük', value: `${n(cal.auxPowerW, 0)} W`, kind: 'VERİ', note: 'Araç dururken ortalama V·I' },
    { name: 'Batarya kapasitesi', value: `${n(cal.capacityAh, 1)} Ah`, kind: 'VERİ', note: 'SOC–Ah regresyonunun eğimi' },
    { name: 'Batarya R0 / R1 / τ', value: `${n(cal.battery.r0Ohm * 1000, 1)} mΩ / ${n(cal.battery.r1Ohm * 1000, 1)} mΩ / ${n(cal.battery.tau1S, 0)} s`, kind: 'VERİ', note: `V = OCV − R0·I − V_RC regresyonu; gerilim RMSE ${n(cal.battery.rmseV)} V` },
    { name: 'OCV (ölçülen pencere)', value: `%${n(cal.battery.socLo * 100, 1)}: ${n(cal.battery.ocvPackAtLoV, 1)} V · %${n(cal.battery.socHi * 100, 1)}: ${n(cal.battery.ocvPackAtHiV, 1)} V`, kind: 'VERİ', note: 'Pencere dışı SOC için genel NMC eğrisi (VARSAYIM)' },
    { name: 'Motor kaybı katsayıları', value: `kc ${n(cal.motor.kCopper * 1000, 1)} mW/Nm² · ki ${n(cal.motor.kIron, 2)} W·s/rad · kp ${n(cal.motor.kLoad * 100, 2)} %`, kind: 'VERİ', note: `V·I − T·ω − yardımcı − inverter kaybı regresyonu; RMSE ${n(cal.motor.rmseW, 0)} W` },
    { name: 'Dönen kütle eşdeğeri', value: `${n(cal.road.rotatingMassKg, 1)} kg`, kind: 'VERİ', note: 'Tahrik örneklerinde kuvvet–ivme regresyonu' },
    { name: 'Yuvarlanma direnci Crr / hız terimi', value: `${n(cal.road.crr, 4)} / ${n(cal.road.rollSpeedCoeffNPerMps, 2)} N·s/m`, kind: 'VERİ', note: `Aynı regresyon; kuvvet RMSE ${n(cal.road.rmseN, 0)} N` },
    { name: 'Rejenerasyon payı / güç tavanı', value: `%${n(cal.regen.share * 100, 0)} / ${n(cal.regen.powerCapKw, 1)} kW`, kind: 'VERİ', note: `Frenleme örnekleri; batarya şarj sınırına dayanmış ${cal.regen.chargeLimitedExcluded} örnek dışarıda; tavan = veride görülen en büyük değer` },
    { name: 'Rejenerasyon düşük hız sönümü', value: `${n(cal.regen.fadeSpeedMps, 2)} m/s (${n(cal.regen.fadeSpeedMps * 3.6, 1)} km/h)`, kind: 'VERİ', note: `15 km/h altındaki ${cal.regen.fadeSamples} frenleme örneğinde tork hatasını en aza indiren ızgara değeri (önceden 2 m/s varsayımdı)` },
    { name: 'Sargı ısı kapasitesi / direnci', value: `${n(cal.thermal.cWindingJPerK, 0)} J/K / ${n(cal.thermal.rWindingStatorKPerW, 3)} K/W`, kind: 'VERİ', note: `Motor + inverter sıcaklığı uydurması; RMSE ${n(cal.thermal.rmseC)} °C` },
    { name: 'Stator ısı kapasitesi / suya direnç', value: `${n(cal.thermal.cStatorJPerK, 0)} J/K / ${n(cal.thermal.rStatorCoolantKPerW, 4)} K/W`, kind: 'VERİ', note: 'Aynı uydurma' },
    { name: 'Su devresi kapasitesi / radyatör', value: `${n(cal.thermal.coolantHeatCapJPerK / 1000, 1)} kJ/K / ${n(cal.thermal.radiatorG0WPerK, 0)} + ${n(cal.thermal.radiatorG1WPerKPerMps, 2)}·v W/K`, kind: 'VERİ', note: 'Zayıf belirlenir: veride su yalnız ~5 K ısınıyor' },
    { name: 'Dişli verimi', value: `%${n(A.gearEfficiency * 100, 0)}`, kind: 'VARSAYIM', note: 'Tek kademeli redüktör için tipik; veriden ayrıştırılamıyor' },
    { name: 'Inverter kaybı (Si IGBT)', value: `${n(A.inverterLossLinWPerA)}·I + ${n(A.inverterLossQuadWPerA2, 4)}·I² W`, kind: 'VARSAYIM', note: 'Veri sayfası sınıfı hesap; veri yalnız motor+inverter toplamını verir' },
    { name: 'Tork sabiti', value: `${n(A.ktNmPerA)} Nm/A`, kind: 'VARSAYIM', note: 'ORNL 2012 Leaf testine dayalı' },
    { name: 'Motor donanım zarfı', value: `${A.motorHwTorqueNm} Nm / ${A.motorHwPowerKw} kW / ${A.motorMaxRpm} rpm`, kind: 'VARSAYIM', note: 'Fabrika sınırının üstü ölçülmedi' },
    { name: 'Batarya akım sınırları', value: `tepe ${A.battPeakDischargeA} A / sürekli ${A.battContDischargeA} A, BMS %${n(A.bmsCurrentFraction * 100, 0)}`, kind: 'VARSAYIM', note: 'Veride en çok 257 A görülüyor' },
    { name: 'Batarya ısı kapasitesi / ısı atımı', value: `${n(A.battHeatCapacityJPerK / 1000, 0)} kJ/K / ${A.battPassiveConductanceWPerK} W/K`, kind: 'VARSAYIM', note: 'Veride batarya sıcaklığı yok' },
    { name: 'Lastik tutuşu μ', value: `${n(A.tireMuPeak)} (yanal ${n(A.tireMuLateral)})`, kind: 'VARSAYIM', note: 'Eko yaz lastiği, kuru asfalt' },
    { name: 'Isıl sınırlar', value: `sargı ${A.motorWindingDerateStartC}–${A.motorWindingMaxC} °C · T_j ${A.inverterJunctionMaxC} °C · batarya ${A.battTempDerateStartC}–${A.battTempMaxC} °C`, kind: 'VARSAYIM', note: 'Yalıtım sınıfı ve tipik BMS eşikleri' },
    { name: 'Fren ve şasi değerleri', value: `fade ${A.brakeFadeStartC} °C · CG ${n(A.cgHeightM)} m · ön %${n(A.frontWeightFraction * 100, 0)}`, kind: 'VARSAYIM', note: 'Ölçüm yok' },
  ];
}
