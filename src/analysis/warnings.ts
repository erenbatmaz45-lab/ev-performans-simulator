/**
 * Uyarılar: bir modifiye başka bir parçayı sınırının ötesine zorluyorsa bunu söyler.
 * Bütün uyarılar tek `FullResult` nesnesinden türetilir (ayrı hesap yapılmaz).
 */
import { LIMITER_LABELS } from '../physics/powertrain';
import { RANGE_CYCLE_SOC } from '../physics/range';
import type { FullResult } from '../physics/simulate';
import { LEAF_CALIBRATION } from '../vehicle/garage';

export type Severity = 'bilgi' | 'uyarı' | 'kritik';

export interface Warning {
  severity: Severity;
  code: string;
  title: string;
  detail: string;
  /** İlgili 3D parça kimliği (vurgulama için). */
  part?: string;
}

const f0 = (x: number): string => x.toFixed(0);
const f1 = (x: number): string => x.toFixed(1).replace('.', ',');
const f2 = (x: number): string => x.toFixed(2).replace('.', ',');

/** Menzil düşüşü eşikleri (stoka göre). */
export const RANGE_WARN_DROP = 0.1;
export const RANGE_CRITICAL_DROP = 0.25;

/**
 * Batarya neredeyse doluyken başlayan simülasyon: stok Leaf verisinde bu SOC'nin üstünde frenleme
 * şarj akımı BMS tarafından sınırlanıyor (kalibrasyon: `chargeLimitOnsetSocPct`), model ise bu
 * sınırı içermiyor. O yüzden frenlemede geri kazanılan enerji iyimser olabilir.
 * @param startSocPct başlangıç şarjı (%)
 * @param onsetPct    sınırın veride görüldüğü en düşük SOC (%); null → uyarı yok
 * @param affected    etkilenen sonuçların kısa listesi (ekrana göre değişir)
 */
export function highSocRegenWarning(startSocPct: number, onsetPct: number | null, affected: string): Warning | null {
  if (onsetPct == null || startSocPct <= onsetPct) return null;
  return {
    severity: 'bilgi',
    code: 'high-soc-regen',
    title: 'Batarya doluyken frenleme kazancı iyimser olabilir',
    detail: `Başlangıç şarjı %${f0(startSocPct)}. Stok Leaf ölçümünde batarya %${f1(onsetPct)} ve üstündeyken frenlemede şarj akımı batarya yönetimince sınırlanıyor; model bu sınırı içermez. ${affected}`,
    part: 'battery',
  };
}

export function buildWarnings(r: FullResult, stock: FullResult): Warning[] {
  const w: Warning[] = [];
  const v = r.vehicle;
  const bs = r.batteryStress;

  // 1) Batarya akımı hücre sınırını aşıyor mu?
  if (bs.peakFraction > 1.001) {
    w.push({
      severity: 'kritik',
      code: 'batt-over-current',
      title: 'Batarya akım sınırı aşılıyor',
      detail: `Tepe akım ${f0(bs.peakCurrentA)} A (${f1(bs.peakCRate)}C); hücre tepe sınırı ${f0(bs.cellPeakA)} A'nın %${f0(bs.peakFraction * 100)}'i. Yazılım BMS'e hücre sınırının %${f0(v.software.battCurrentFraction * 100)}'ine izin veriyor. Lityum kaplama, hızlı yaşlanma ve aşırı ısınma riski.`,
      part: 'battery',
    });
  }

  // 2) Darboğaz batarya ise (güç oradan sınırlanıyorsa)
  if (r.bottleneck.limiter === 'battery_current' || r.bottleneck.limiter === 'battery_voltage') {
    const next = r.bottleneck.next;
    w.push({
      severity: 'uyarı',
      code: 'batt-bottleneck',
      title: 'Batarya, motorun isteyebileceği akımı veremiyor',
      detail: `Tekerlek gücü ${f0(r.curve.wheelPowerKw[r.curve.peakIndex])} kW'ta "${r.bottleneck.label}" yüzünden sınırlanıyor (BMS sınırı ${f0(bs.bmsLimitA)} A).${next ? ` Batarya yükseltilirse sıradaki sınır "${next.label}" (${f0(next.wheelPowerKw)} kW).` : ''}`,
      part: 'battery',
    });
  }

  // 3) Inverter darboğazı
  if (r.bottleneck.limiter === 'inverter_current') {
    const need = v.motor.peakTorqueNm / v.motor.ktNmPerA;
    w.push({
      severity: 'uyarı',
      code: 'inverter-bottleneck',
      title: 'Inverter faz akımı motoru sınırlıyor',
      detail: `Motor tepe torku (${f0(v.motor.peakTorqueNm)} Nm) için ~${f0(need)} A faz akımı gerekir; inverter en çok ${f0(v.inverter.maxPhaseCurrentA)} A veriyor.`,
      part: 'inverter',
    });
  }

  // 4) Gerilim çöküşü
  if (bs.sagPct > 12) {
    w.push({
      severity: 'uyarı',
      code: 'voltage-sag',
      title: 'Batarya gerilimi tam gazda belirgin çöküyor',
      detail: `Gerilim %${f1(bs.sagPct)} düşüyor (${f0(r.accel.minBattVoltageV)} V). Düşük gerilim motorun yüksek devirdeki gücünü de azaltır; düşük SOC'de etki büyür.`,
      part: 'battery',
    });
  }

  // 5) Arka arkaya hızlanmada ısıl güç düşürme
  const en = r.endurance;
  if (en.firstDerateRep != null) {
    const rep = en.reps[en.firstDerateRep - 1];
    const first = en.reps[0].time0to100S;
    const last = en.reps[en.reps.length - 1].time0to100S;
    // Güç düşürme son tekrarda yeni başlıyor ve süreyi henüz etkilemiyorsa yalnız bilgi ver.
    const barely = first != null && last != null && last - first < 0.02;
    w.push({
      severity: barely ? 'bilgi' : en.firstDerateRep <= 3 ? 'kritik' : 'uyarı',
      code: 'endurance-derate',
      title: 'Arka arkaya hızlanmada ısınıp güç düşürüyor',
      detail: `${en.firstDerateRep}. hızlanmada "${LIMITER_LABELS[rep.thermalLimiter ?? 'none']}" devreye giriyor. 0-100 süresi ${first != null ? f2(first) : '—'} s → ${last != null ? f2(last) : '100 km/h\'e ulaşamıyor'}${last != null ? ' s' : ''} (${en.reps.length} tekrar). Tepe sargı ${f0(en.peakWindingC)} °C, inverter jonksiyonu ${f0(en.peakJunctionC)} °C.`,
      part: rep.thermalLimiter === 'thermal_battery' ? 'battery' : rep.thermalLimiter === 'thermal_inverter' ? 'inverter' : 'motor',
    });
  } else if (en.peakWindingC > v.motor.windingDerateStartC - 15) {
    w.push({
      severity: 'bilgi',
      code: 'endurance-near',
      title: 'Motor sargısı ısıl sınıra yaklaşıyor',
      detail: `${en.reps.length} tekrarda sargı ${f0(en.peakWindingC)} °C'ye çıkıyor; güç düşürme ${f0(v.motor.windingDerateStartC)} °C'de başlar. Birkaç tekrar daha yapılırsa güç düşer.`,
      part: 'motor',
    });
  }

  // 6) Pistte soğutma yetiyor mu?
  const lap = r.lap;
  if (lap.firstDerateLap != null) {
    w.push({
      severity: lap.firstDerateLap <= 2 ? 'kritik' : 'uyarı',
      code: 'lap-derate',
      title: 'Soğutma yetmiyor: pistte güç düşüyor',
      detail: `${lap.firstDerateLap}. turda "${LIMITER_LABELS[lap.derateLimiter ?? 'none']}" devreye giriyor; tur zamanı ${f2(lap.lapTimesS[0])} s → ${f2(lap.lapTimesS[lap.lapTimesS.length - 1])} s. Tepe: sargı ${f0(lap.peakWindingC)} °C, soğutma suyu ${f0(lap.peakCoolantC)} °C, batarya ${f1(lap.peakBatteryC)} °C.`,
      part: 'cooling',
    });
  }
  if (lap.peakCoolantC > 95) {
    w.push({
      severity: 'kritik',
      code: 'coolant-hot',
      title: 'Soğutma suyu aşırı ısınıyor',
      detail: `Pistte soğutma suyu ${f0(lap.peakCoolantC)} °C'ye çıkıyor. Radyatör bu ısı yükünü atamıyor.`,
      part: 'cooling',
    });
  }
  if (lap.peakBatteryC > v.battery.tempDerateStartC - 3 && lap.derateLimiter !== 'thermal_battery') {
    w.push({
      severity: 'uyarı',
      code: 'battery-hot',
      title: 'Batarya pistte ısıl sınıra yaklaşıyor',
      detail: `${lap.lapTimesS.length} turda batarya ${f1(lap.peakBatteryC)} °C; güç düşürme ${f0(v.battery.tempDerateStartC)} °C'de başlar.`,
      part: 'battery',
    });
  }
  if (bs.trackRmsFraction > 1) {
    w.push({
      severity: 'uyarı',
      code: 'battery-continuous',
      title: 'Pistte batarya sürekli akım sınırının üstünde',
      detail: `Tur ortalaması (RMS) ${f0(lap.rmsCurrentA)} A; sürekli akım sınırı ${f0(v.battery.contDischargeA)} A (%${f0(bs.trackRmsFraction * 100)}). Uzun süreli kullanımda batarya hızla ısınır ve yaşlanır.`,
      part: 'battery',
    });
  }
  if (lap.firstFadeLap != null) {
    w.push({
      severity: 'uyarı',
      code: 'brake-fade',
      title: 'Frenler pistte fade oluyor',
      detail: `${lap.firstFadeLap}. turdan itibaren disk sıcaklığı fade eşiğini (${f0(v.brakes.fadeStartC)} °C) aşıyor; tepe ${f0(lap.peakBrakeC)} °C. Frenleme mesafesi uzuyor.`,
      part: 'brakes',
    });
  }

  // 7) Menzil
  const drop = 1 - r.epaLikeRangeKm / stock.epaLikeRangeKm;
  if (drop > RANGE_CRITICAL_DROP) {
    w.push({
      severity: 'kritik',
      code: 'range-critical',
      title: 'Menzil kabul edilemez ölçüde düşüyor',
      detail: `Menzil ${f0(stock.epaLikeRangeKm)} km → ${f0(r.epaLikeRangeKm)} km (−%${f0(drop * 100)}).`,
      part: 'battery',
    });
  } else if (drop > RANGE_WARN_DROP) {
    w.push({
      severity: 'uyarı',
      code: 'range-drop',
      title: 'Menzil belirgin düşüyor',
      detail: `Menzil ${f0(stock.epaLikeRangeKm)} km → ${f0(r.epaLikeRangeKm)} km (−%${f0(drop * 100)}).`,
      part: 'battery',
    });
  }

  // 8) Çekiş
  const tractionBand = r.accel.bands.find((b) => b.limiter === 'traction');
  if (tractionBand && tractionBand.toKph > 90) {
    w.push({
      severity: 'bilgi',
      code: 'traction',
      title: 'Güç yere aktarılamıyor',
      detail: `${f0(tractionBand.toKph)} km/h'e kadar lastik çekişi sınırlıyor (önden çekiş, hızlanırken ön aks hafifler). Daha tutucu lastik ya da LSD kazandırır; daha fazla motor gücü bu hız aralığında kazandırmaz.`,
      part: 'wheels',
    });
  }

  // 9) Dişli kutusu torku
  const peakMotorTorque = Math.max(...r.accel.trace.motorTorqueNm);
  if (peakMotorTorque > v.gear.maxInputTorqueNm * 1.001) {
    w.push({
      severity: 'uyarı',
      code: 'gear-torque',
      title: 'Dişli kutusu tork kapasitesi aşılıyor',
      detail: `Motor torku ${f0(peakMotorTorque)} Nm; dişli kutusu ${f0(v.gear.maxInputTorqueNm)} Nm için tasarlanmış varsayıldı. Dişli/aks kırılma riski.`,
      part: 'gearbox',
    });
  }

  // 10) Yazılım ısıl payları
  if (v.software.thermalMarginC > 0) {
    w.push({
      severity: 'uyarı',
      code: 'thermal-margin',
      title: 'Isıl koruma eşikleri gevşetildi',
      detail: `Yazılım güç düşürmeyi ${f0(v.software.thermalMarginC)} °C geciktiriyor. Parçalar daha sıcak çalışır; yalıtım ve hücre ömrü kısalır.`,
      part: 'inverter',
    });
  }

  // 11) Devir sınırı son hızı düşürüyorsa
  if (r.top.limiter === 'motor_rpm' && r.top.kph < stock.top.kph - 0.5) {
    w.push({
      severity: 'bilgi',
      code: 'rpm-topspeed',
      title: 'Kısa dişli son hızı düşürüyor',
      detail: `Motor devir sınırı (${f0(v.motor.maxRpm)} rpm) ${f0(r.top.kph)} km/h'te doluyor (stok ${f0(stock.top.kph)} km/h).`,
      part: 'gearbox',
    });
  }

  // 12) Lastik hız sınıfı (modellenmeyen sınır)
  if (r.top.kph > 240) {
    w.push({
      severity: 'bilgi',
      code: 'tire-speed',
      title: 'Hesaplanan son hız lastik hız sınıfını aşabilir',
      detail: `Güç ve dişli ${f0(r.top.kph)} km/h'e izin veriyor; ancak lastik hız sınıfı (stok V: 240 km/h), yüksek hız dengesi ve aks titreşimleri modellenmedi.`,
      part: 'wheels',
    });
  }

  // 13) Deneysel teknoloji
  if (v.inverter.tech === 'GaN HEMT') {
    w.push({
      severity: 'bilgi',
      code: 'gan-experimental',
      title: 'GaN inverter deneysel',
      detail: 'Bu güç sınıfında seri üretim GaN çekiş inverteri yok; değerler prototip literatürüne dayanır ve en az güvenilir kademedir.',
      part: 'inverter',
    });
  }

  const hs = highSocRegenWarning(
    r.conditions.startSoc * 100,
    LEAF_CALIBRATION.regen.chargeLimitOnsetSocPct,
    `Frenleme içeren sonuçlar (tekrarlı hızlanma, pist) biraz iyimser olabilir. Menzil hesabı %${f0(RANGE_CYCLE_SOC * 100)} şarjla yapıldığı için etkilenmez.`,
  );
  if (hs) w.push(hs);

  const order: Record<Severity, number> = { kritik: 0, uyarı: 1, bilgi: 2 };
  return w.sort((a, b) => order[a.severity] - order[b.severity]);
}
