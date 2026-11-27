/**
 * Tıklanan parçanın paneli: parça değerleri (tek `VehicleConfig`), simülasyon sonucu
 * (`FullResult`) ve canlı oynatma verisi (aynı sonucun izi). Burada yeni fizik yok; yalnız
 * gösterim için mevcut fonksiyonlar aynı yapılandırmayla çağrılır.
 */
import { packEnergyKWh, usableEnergyKWh } from '../physics/battery';
import { brakeFadeFactor } from '../physics/brakes';
import { G_ACCEL } from '../physics/constants';
import { wheelForceFromTorque } from '../physics/drivetrain';
import { LIMITER_LABELS } from '../physics/powertrain';
import { aeroDragN, downforceN, massBreakdown, rollingResistanceN } from '../physics/roadload';
import type { FullResult } from '../physics/simulate';
import { tractionLimitN } from '../physics/tires';
import { fmt, fmtSigned, kv } from './format';
import type { LiveSample } from './live';
import { limiterPart, PART_LABELS, type PartId } from './scene3d';

function head(part: PartId, sub: string, limiting: boolean): string {
  return `<h4>${PART_LABELS[part]} ${limiting ? '<span class="badge lim">şu an sınırlıyor</span>' : ''}</h4><div class="sub">${sub}</div>`;
}

const sect = (t: string): string => `<div class="sect">${t}</div>`;

export function partInfoHtml(part: PartId, r: FullResult, stock: FullResult, s: LiveSample): string {
  const v = r.vehicle;
  const limiting = s.limiter !== 'none' && limiterPart(s.limiter) === part;
  const speed = s.speedKph / 3.6;
  switch (part) {
    case 'battery': {
      const b = v.battery;
      return (
        head(part, b.label, limiting) +
        sect('Parça değerleri') +
        kv('Kapasite', `${fmt(b.capacityAh, 0)} Ah · ${fmt(packEnergyKWh(b), 1)} kWh`) +
        kv('Kullanılabilir enerji', `${fmt(usableEnergyKWh(b), 1)} kWh`) +
        kv('Dizilim / OCV', `${b.seriesCells}s · ${fmt(s.battVoltageV + s.battCurrentA * b.r0Ohm, 0)} V`) +
        kv('İç direnç R0 + R1', `${fmt(b.r0Ohm * 1000, 1)} + ${fmt(b.r1Ohm * 1000, 1)} mΩ`) +
        kv('Hücre tepe / sürekli akım', `${fmt(b.peakDischargeA)} / ${fmt(b.contDischargeA)} A`) +
        kv('BMS izin verdiği akım', `${fmt(r.batteryStress.bmsLimitA)} A`) +
        kv('Isı atımı', `${fmt(v.cooling.battConductanceWPerK)} W/K (${v.cooling.battSink === 'chiller' ? 'chiller' : 'ortama'})`) +
        sect('Canlı (oynatma)') +
        kv('Akım', `${fmt(s.battCurrentA)} A (${fmt(Math.abs(s.battCurrentA) / b.capacityAh, 2)}C)`) +
        kv('Gerilim', `${fmt(s.battVoltageV, 1)} V`) +
        kv('Güç', `${fmt(s.battPowerKw, 1)} kW`) +
        kv('SOC', `%${fmt(s.socPct, 2)}`) +
        kv('Sıcaklık', `${fmt(s.batteryC, 1)} °C`) +
        kv('İç ısı (I²·R0)', `${fmt((s.battCurrentA * s.battCurrentA * b.r0Ohm) / 1000, 2)} kW`) +
        sect('Simülasyon sonucu') +
        kv('Tepe akım', `${fmt(r.batteryStress.peakCurrentA)} A · hücre sınırının %${fmt(r.batteryStress.peakFraction * 100)}`) +
        kv('Zorlanma', r.batteryStress.level) +
        kv('Gerilim çöküşü', `%${fmt(r.batteryStress.sagPct, 1)}`) +
        kv('Pist sonu sıcaklık', `${fmt(r.lap.peakBatteryC, 1)} °C (sınır ${fmt(b.tempDerateStartC)} °C)`)
      );
    }
    case 'inverter': {
      const inv = v.inverter;
      const sw = v.software;
      const phase = Math.abs(s.motorTorqueNm) / v.motor.ktNmPerA;
      const through = Math.abs(s.battPowerKw);
      return (
        head(part, `${inv.label} · yazılım: ${sw.label}`, limiting) +
        sect('Parça değerleri') +
        kv('Yarı iletken', inv.tech) +
        kv('En yüksek faz akımı', `${fmt(inv.maxPhaseCurrentA)} A rms`) +
        kv('Kayıp modeli', `${fmt(inv.lossLinWPerA, 2)}·I + ${fmt(inv.lossQuadWPerA2, 4)}·I² W`) +
        kv('Jonksiyon sınırı', `${fmt(inv.junctionMaxC)} °C`) +
        kv('Yazılım güç / tork tavanı', `${sw.powerCapKw == null ? 'yok' : fmt(sw.powerCapKw) + ' kW'} / ${sw.torqueCapNm == null ? 'yok' : fmt(sw.torqueCapNm) + ' Nm'}`) +
        kv('Hız sınırlayıcı', sw.speedLimiterKph == null ? 'yok' : `${fmt(sw.speedLimiterKph)} km/h`) +
        kv('BMS oranı', `%${fmt(sw.battCurrentFraction * 100)}`) +
        sect('Canlı (oynatma)') +
        kv('Faz akımı', `${fmt(phase)} A rms (%${fmt((phase / inv.maxPhaseCurrentA) * 100)})`) +
        kv('Kayıp', `${fmt(s.lossInverterKw, 2)} kW`) +
        kv('Verim', through > 1 ? `%${fmt((1 - s.lossInverterKw / through) * 100, 1)}` : '—') +
        kv('Jonksiyon sıcaklığı', `${fmt(s.junctionC)} °C`) +
        kv('Sınırlayıcı', LIMITER_LABELS[s.limiter]) +
        sect('Simülasyon sonucu') +
        kv('Tepe jonksiyon (20 hızlanma)', `${fmt(r.endurance.peakJunctionC)} °C`) +
        kv('Tepe jonksiyon (pist)', `${fmt(r.lap.peakJunctionC)} °C`)
      );
    }
    case 'motor': {
      const m = v.motor;
      const mech = (s.motorTorqueNm * s.motorRpm * 2 * Math.PI) / 60 / 1000;
      const eff = mech > 1 ? mech / (mech + s.lossMotorKw) : mech < -1 ? (-mech - s.lossMotorKw) / -mech : null;
      return (
        head(part, m.label, limiting) +
        sect('Parça değerleri') +
        kv('Donanım tepe tork / güç', `${fmt(m.peakTorqueNm)} Nm / ${fmt(m.peakPowerKw)} kW`) +
        kv('En yüksek devir', `${fmt(m.maxRpm)} rpm`) +
        kv('Tork sabiti', `${fmt(m.ktNmPerA, 2)} Nm/A → tepe tork için ${fmt(m.peakTorqueNm / m.ktNmPerA)} A`) +
        kv('Bakır kaybı katsayısı', `${fmt(m.kCopper * 1000, 1)} mW/Nm²`) +
        kv('Sargı güç düşürme', `${fmt(m.windingDerateStartC)}–${fmt(m.windingMaxC)} °C`) +
        sect('Canlı (oynatma)') +
        kv('Tork', `${fmt(s.motorTorqueNm)} Nm`) +
        kv('Devir', `${fmt(s.motorRpm)} rpm`) +
        kv('Mekanik güç', `${fmt(mech, 1)} kW`) +
        kv('Kayıp', `${fmt(s.lossMotorKw, 2)} kW`) +
        kv('Verim', eff == null ? '—' : `%${fmt(eff * 100, 1)}`) +
        kv('Sargı sıcaklığı', `${fmt(s.windingC, 1)} °C`) +
        sect('Simülasyon sonucu') +
        kv('Tepe sargı (20 hızlanma)', `${fmt(r.endurance.peakWindingC)} °C`) +
        kv('Tepe sargı (pist)', `${fmt(r.lap.peakWindingC)} °C`) +
        kv('Isıl güç düşürme', r.endurance.firstDerateRep ? `${r.endurance.firstDerateRep}. hızlanmada` : 'yok (20 tekrar)')
      );
    }
    case 'gearbox': {
      const g = v.gear;
      const wheelTorque = wheelForceFromTorque(v, s.motorTorqueNm) * v.tires.radiusM;
      return (
        head(part, g.label, limiting) +
        sect('Parça değerleri') +
        kv('Oran', `${fmt(g.ratio, 3)} : 1`) +
        kv('Verim', `%${fmt(g.efficiency * 100)}`) +
        kv('Tork kapasitesi (giriş)', `${fmt(g.maxInputTorqueNm)} Nm`) +
        sect('Canlı (oynatma)') +
        kv('Giriş torku (motor)', `${fmt(s.motorTorqueNm)} Nm`) +
        kv('Çıkış torku (tekerlek)', `${fmt(wheelTorque)} Nm`) +
        kv('Motor / teker devri', `${fmt(s.motorRpm)} / ${fmt(s.motorRpm / g.ratio)} rpm`) +
        sect('Simülasyon sonucu') +
        kv('Maksimum hız', `${fmt(r.top.kph)} km/h`) +
        kv('Maks. hızı belirleyen', r.top.limiter === 'drag' ? 'güç = hava direnci dengesi' : LIMITER_LABELS[r.top.limiter])
      );
    }
    case 'differential': {
      const d = v.diff;
      const wheelTorque = wheelForceFromTorque(v, s.motorTorqueNm) * v.tires.radiusM;
      return (
        head(part, d.label, limiting) +
        sect('Parça değerleri') +
        kv('Tip', d.label) +
        kv('Tork dağıtım oranı (TBR)', d.torqueBiasRatio >= 50 ? 'kilitli' : fmt(d.torqueBiasRatio, 1)) +
        kv('Düz hat çekiş kullanımı', `%${fmt(d.straightUtilization * 100)}`) +
        kv('Viraj hızı çarpanı', fmt(d.cornerSpeedFactor, 2)) +
        sect('Canlı (oynatma)') +
        kv('Teker başına tork', `${fmt(wheelTorque / 2)} Nm`) +
        kv('Çekiş sınırı', `${fmt(tractionLimitN(v, speed))} N`) +
        sect('Simülasyon sonucu') +
        kv('Tur zamanı', `${fmt(r.lap.lapTimesS[0], 2)} s (stok ${fmt(stock.lap.lapTimesS[0], 2)} s)`)
      );
    }
    case 'wheels': {
      const t = v.tires;
      const trac = tractionLimitN(v, speed);
      const force = wheelForceFromTorque(v, s.motorTorqueNm);
      return (
        head(part, t.label, limiting) +
        sect('Parça değerleri') +
        kv('Tutuş μ (boyuna / yanal)', `${fmt(t.muPeak, 2)} / ${fmt(t.muLateral, 2)}`) +
        kv('Yuvarlanma direnci Crr', fmt(t.crr, 4)) +
        kv('Yarıçap', `${fmt(t.radiusM, 4)} m`) +
        kv('Teker ataleti', `${fmt(t.wheelInertiaKgM2, 2)} kg·m²`) +
        sect('Canlı (oynatma)') +
        kv('Hız', `${fmt(s.speedKph, 1)} km/h`) +
        kv('Tekerlek kuvveti', `${fmt(force)} N`) +
        kv('Çekiş sınırı', `${fmt(trac)} N (%${fmt((Math.max(0, force) / trac) * 100)} kullanılıyor)`) +
        kv('Yuvarlanma direnci', `${fmt(rollingResistanceN(v, speed))} N`) +
        sect('Simülasyon sonucu') +
        kv('Kalkışta yere aktarılan tork', `${fmt(r.accel.peakWheelTorqueNm)} Nm`) +
        kv('100-0 fren mesafesi', `${fmt(r.stop.distanceM, 1)} m`)
      );
    }
    case 'brakes': {
      const b = v.brakes;
      return (
        head(part, b.label, limiting) +
        sect('Parça değerleri') +
        kv('En büyük fren kuvveti', `${fmt(b.maxForceN / 1000, 1)} kN`) +
        kv('Disk ısı kapasitesi (ön çift)', `${fmt(b.discHeatCapJPerK / 1000, 1)} kJ/K`) +
        kv('Fade aralığı', `${fmt(b.fadeStartC)}–${fmt(b.fadeEndC)} °C`) +
        sect('Canlı (oynatma)') +
        kv('Disk sıcaklığı', `${fmt(s.brakeC)} °C`) +
        kv('Fade çarpanı', fmt(brakeFadeFactor(b, s.brakeC), 2)) +
        kv('Rejenerasyon gücü', s.battPowerKw < 0 ? `${fmt(-s.battPowerKw, 1)} kW bataryaya` : '—') +
        sect('Simülasyon sonucu') +
        kv('100-0 fren', `${fmt(r.stop.distanceM, 1)} m · sınırlayan: ${r.stop.limitedBy === 'tire' ? 'lastik tutuşu' : 'fren sistemi'}`) +
        kv('Pistte tepe disk', `${fmt(r.lap.peakBrakeC)} °C`) +
        kv('Fade', r.lap.firstFadeLap ? `${r.lap.firstFadeLap}. turdan itibaren` : 'yok')
      );
    }
    case 'cooling': {
      const c = v.cooling;
      const g = c.radiatorG0WPerK + c.radiatorG1WPerKPerMps * speed;
      return (
        head(part, c.label, limiting) +
        sect('Parça değerleri') +
        kv('Radyatör iletkenliği', `${fmt(c.radiatorG0WPerK)} + ${fmt(c.radiatorG1WPerKPerMps, 1)}·v W/K`) +
        kv('Su ısı kapasitesi', `${fmt(c.coolantHeatCapJPerK / 1000, 1)} kJ/K`) +
        kv('Motor ceketi çarpanı', fmt(c.motorJacketFactor, 2)) +
        kv('Batarya ısı atımı', `${fmt(c.battConductanceWPerK)} W/K${c.battSink === 'chiller' ? ` · chiller ${fmt(c.chillerMaxW / 1000, 1)} kW` : ''}`) +
        kv('Pompa/fan tüketimi', `${fmt(c.auxPowerW)} W`) +
        sect('Canlı (oynatma)') +
        kv('Soğutma suyu', `${fmt(s.coolantC, 1)} °C`) +
        kv('Isı yükü (motor + inverter)', `${fmt(s.lossMotorKw + s.lossInverterKw, 2)} kW`) +
        kv('Radyatörün attığı ısı', `${fmt((g * (s.coolantC - r.conditions.ambientC)) / 1000, 2)} kW`) +
        sect('Simülasyon sonucu') +
        kv('Pistte tepe su sıcaklığı', `${fmt(r.lap.peakCoolantC)} °C`) +
        kv('Pistte güç düşürme', r.lap.firstDerateLap ? `${r.lap.firstDerateLap}. turda (${LIMITER_LABELS[r.lap.derateLimiter ?? 'none']})` : 'yok (12 tur)')
      );
    }
    case 'body': {
      const a = v.aero;
      const drag = aeroDragN(v, speed);
      const df = downforceN(v, speed);
      return (
        head(part, a.label, limiting) +
        sect('Parça değerleri') +
        kv('Cd', fmt(a.cd, 3)) +
        kv('Ön alan', `${fmt(a.frontalAreaM2, 3)} m²`) +
        kv('Cd·A', `${fmt(a.cd * a.frontalAreaM2, 3)} m² (stok ${fmt(stock.vehicle.aero.cd * stock.vehicle.aero.frontalAreaM2, 3)})`) +
        kv('Kaldırma katsayısı (ön / arka)', `${fmt(a.liftCoeffFront, 2)} / ${fmt(a.liftCoeffRear, 2)}`) +
        sect('Canlı (oynatma)') +
        kv('Hava direnci', `${fmt(drag)} N · ${fmt((drag * speed) / 1000, 1)} kW`) +
        kv('Bastırma kuvveti', `${fmt(df.front + df.rear)} N`) +
        sect('Simülasyon sonucu') +
        kv('120 km/h tüketimi', r.range.steady120WhPerKm == null ? '—' : `${fmt(r.range.steady120WhPerKm)} Wh/km`) +
        kv('120 km/h menzili', r.range.steady120RangeKm == null ? '—' : `${fmt(r.range.steady120RangeKm)} km`) +
        kv('Maksimum hız', `${fmt(r.top.kph)} km/h`)
      );
    }
    case 'chassis': {
      const c = v.chassis;
      const parts = massBreakdown(v)
        .filter((p, i) => i === 0 || Math.abs(p.kg) > 0.01)
        .map((p, i) => kv(p.label, i === 0 ? `${fmt(p.kg)} kg` : `${fmtSigned(p.kg)} kg`))
        .join('');
      const idx = Math.min(r.accel.trace.t.length - 1, Math.round(s.t / 0.05));
      const accel = s.accelMps2 ?? (s.phase === 'Tam gaz hızlanma' ? r.accel.trace.accelMps2[idx] : 0);
      return (
        head(part, c.label, limiting) +
        sect('Parça değerleri') +
        kv('Toplam kütle', `${fmt(r.massKg)} kg (stok ${fmt(stock.massKg)})`) +
        parts +
        kv('Etkin kütle (dönenler dahil)', `${fmt(r.effectiveMassKg)} kg`) +
        kv('Ön aks ağırlık oranı', `%${fmt(c.frontWeightFraction * 100)}`) +
        kv('Dingil mesafesi / CG', `${fmt(c.wheelbaseM, 2)} m / ${fmt(c.cgHeightM, 2)} m`) +
        sect('Canlı (oynatma)') +
        kv('İvme', `${fmt(accel / G_ACCEL, 2)} g`) +
        kv('Öne/arkaya yük transferi', `${fmt((r.massKg * accel * c.cgHeightM) / c.wheelbaseM)} N`)
      );
    }
  }
}
