/**
 * Kullanıcı sürüş profili için uyarılar. Hepsi tek bir DriveResult nesnesinden türetilir.
 */
import type { DriveResult } from '../physics/drive';
import { LIMITER_LABELS } from '../physics/powertrain';
import type { Limiter, VehicleConfig } from '../physics/types';
import { LEAF_CALIBRATION } from '../vehicle/garage';
import { highSocRegenWarning, type Severity, type Warning } from './warnings';

const f0 = (x: number): string => x.toFixed(0);
const f1 = (x: number): string => x.toFixed(1).replace('.', ',');
const mmss = (s: number): string => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;

/** Bir bölümün sabit hız kısmında en sık görülen sınırlayıcı (hız tutulamadığında nedeni). */
export function dominantLimiter(d: DriveResult, segment: number): Limiter | null {
  const counts = new Map<Limiter, number>();
  const tr = d.trace;
  for (let i = 0; i < tr.t.length; i++) {
    if (tr.segment[i] !== segment || tr.limiter[i] === 'none') continue;
    counts.set(tr.limiter[i], (counts.get(tr.limiter[i]) ?? 0) + 1);
  }
  let best: Limiter | null = null;
  let n = 0;
  for (const [l, c] of counts) {
    if (c > n) {
      best = l;
      n = c;
    }
  }
  return best;
}

export function buildDriveWarnings(d: DriveResult, veh: VehicleConfig): Warning[] {
  const w: Warning[] = [];
  if (d.batteryEmptyAtS != null) {
    w.push({
      severity: 'kritik',
      code: 'drive-empty',
      title: 'Batarya sürüş bitmeden bitiyor',
      detail: `Kullanılabilir enerji ${mmss(d.batteryEmptyAtS)}'de (dk:sn) bitiyor; araç durur. Gidilen mesafe ${f1(d.distanceKm)} km.`,
      part: 'battery',
    });
  }
  for (const s of d.segments) {
    if (s.targetKph <= 0) continue;
    const lim = dominantLimiter(d, s.index);
    const why = lim ? ` Nedeni: ${LIMITER_LABELS[lim]}.` : '';
    if (s.unreachable) {
      w.push({
        severity: 'uyarı',
        code: 'drive-unreachable',
        title: `${s.index}. bölüm: hedef hıza çıkılamıyor`,
        detail: `Hedef ${f0(s.targetKph)} km/h; araç en çok ${f0(s.maxKph)} km/h'e çıkabiliyor.${why}`,
        part: lim === 'traction' ? 'wheels' : lim?.startsWith('battery') ? 'battery' : lim?.startsWith('motor') ? 'motor' : 'inverter',
      });
    } else if (s.shortfallS > 1) {
      w.push({
        severity: 'uyarı',
        code: 'drive-shortfall',
        title: `${s.index}. bölümde hız tutulamıyor`,
        detail: `Hedef ${f0(s.targetKph)} km/h; ${f0(s.shortfallS)} s boyunca 2 km/h'ten fazla altında kalınıyor.${why}`,
        part: lim?.includes('battery') ? 'battery' : lim?.includes('inverter') ? 'inverter' : 'motor',
      });
    }
  }
  if (d.firstDerate) {
    w.push({
      severity: 'uyarı',
      code: 'drive-derate',
      title: 'Isınma yüzünden güç düşürülüyor',
      detail: `${mmss(d.firstDerate.tS)}'de (${d.firstDerate.segment}. bölüm) "${LIMITER_LABELS[d.firstDerate.limiter]}" devreye giriyor.`,
      part: d.firstDerate.limiter === 'thermal_battery' ? 'battery' : d.firstDerate.limiter === 'thermal_inverter' ? 'inverter' : 'motor',
    });
  }
  if (d.overContinuousS > 0) {
    w.push({
      severity: d.overContinuousS > 60 ? 'uyarı' : 'bilgi',
      code: 'drive-continuous',
      title: 'Batarya sürekli akım sınırının üstünde',
      detail: `${f0(d.overContinuousS)} s boyunca akım sürekli sınırın (${f0(veh.battery.contDischargeA)} A) üstünde; tepe ${f0(d.peakCurrentA)} A. Kısa süreli ise sorun değildir; uzarsa batarya ısınır ve yaşlanır.`,
      part: 'battery',
    });
  }
  if (d.peakBatteryC > veh.battery.tempDerateStartC - 3) {
    const over = d.peakBatteryC >= veh.battery.tempDerateStartC;
    w.push({
      severity: over ? 'uyarı' : 'bilgi',
      code: 'drive-battery-hot',
      title: over ? 'Batarya güç düşürme eşiğini aşıyor' : 'Batarya ısıl sınıra yaklaşıyor',
      detail: over
        ? `Batarya ${f1(d.peakBatteryC)} °C'ye çıkıyor (eşik ${f0(veh.battery.tempDerateStartC)} °C): izin verilen akım tavanı düşmeye başladı. Bu sürüşte tavan henüz gücü sınırlamadıysa hız etkilenmez; sürüş uzarsa sınırlar.`
        : `Batarya ${f1(d.peakBatteryC)} °C'ye çıkıyor; güç düşürme ${f0(veh.battery.tempDerateStartC)} °C'de başlar.`,
      part: 'battery',
    });
  }
  if (d.peakWindingC > veh.motor.windingDerateStartC - 15 && !d.firstDerate) {
    w.push({
      severity: 'bilgi',
      code: 'drive-motor-hot',
      title: 'Motor sargısı ısıl sınıra yaklaşıyor',
      detail: `Sargı ${f0(d.peakWindingC)} °C'ye çıkıyor; güç düşürme ${f0(veh.motor.windingDerateStartC)} °C'de başlar.`,
      part: 'motor',
    });
  }
  if (d.peakCoolantC > 95) {
    w.push({ severity: 'kritik', code: 'drive-coolant', title: 'Soğutma suyu aşırı ısınıyor', detail: `Su ${f0(d.peakCoolantC)} °C'ye çıkıyor.`, part: 'cooling' });
  }
  if (d.brakeFadeS > 0) {
    w.push({
      severity: 'uyarı',
      code: 'drive-fade',
      title: 'Frenler fade oluyor',
      detail: `Disk ${f0(d.brakeFadeS)} s boyunca fade eşiğinin (${f0(veh.brakes.fadeStartC)} °C) üstünde; tepe ${f0(d.peakBrakeC)} °C.`,
      part: 'brakes',
    });
  }
  if (d.batteryEmptyAtS == null && d.socEndPct < 10) {
    w.push({ severity: 'uyarı', code: 'drive-low-soc', title: 'Şarj çok düşüyor', detail: `Sürüş sonunda şarj %${f1(d.socEndPct)}.`, part: 'battery' });
  }
  const hs = highSocRegenWarning(
    d.socStartPct,
    LEAF_CALIBRATION.regen.chargeLimitOnsetSocPct,
    'Bu sürüşte frenlemede geri kazanılan enerji, tüketim ve şarj sonu biraz iyimser olabilir.',
  );
  if (hs) w.push(hs);
  const order: Record<Severity, number> = { kritik: 0, uyarı: 1, bilgi: 2 };
  return w.sort((a, b) => order[a.severity] - order[b.severity]);
}
