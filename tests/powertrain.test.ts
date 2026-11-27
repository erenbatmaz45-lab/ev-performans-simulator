import { describe, expect, it } from 'vitest';
import { KMH } from '../src/physics/constants';
import { motorRadS } from '../src/physics/drivetrain';
import {
  advanceState,
  driveAtForce,
  driveLimits,
  electricalPoint,
  limiterGroup,
  regenPoint,
  torqueForElectricPower,
  totalAuxW,
} from '../src/physics/powertrain';
import { state0, stock, withMods } from './helpers';

describe('powertrain', () => {
  const veh = stock();

  it('enerji dengesi: batarya gücü = mekanik + kayıplar + yardımcı yük', () => {
    const s = state0(veh);
    const p = electricalPoint(veh, s, 200, 500);
    expect(p.battPowerW).toBeCloseTo(p.mechPowerW + p.lossCopperW + p.lossIronW + p.lossInverterW + p.auxW, 3);
    expect(p.battCurrentA * p.battVoltageV).toBeCloseTo(p.battPowerW, 6);
    expect(p.auxW).toBeCloseTo(totalAuxW(veh, s), 9);
  });

  it('torqueForElectricPower, electricalPoint ile tutarlı (gidiş-dönüş)', () => {
    const s = state0(veh);
    const p = electricalPoint(veh, s, 180, 600);
    expect(torqueForElectricPower(veh, s, p.battPowerW - p.auxW, 600)).toBeCloseTo(180, 6);
  });

  it('stok: düşük hızda yazılım tork sınırı (340 Nm), orta hızda yazılım güç sınırı (160 kW)', () => {
    const s = state0(veh);
    const low = driveLimits(veh, s, 30 * KMH, Infinity);
    expect(low.limiter).toBe('software_torque');
    expect(low.point.motorTorqueNm).toBeCloseTo(340, 6);
    const mid = driveLimits(veh, s, 90 * KMH, Infinity);
    expect(mid.limiter).toBe('software_power');
    expect(mid.point.mechPowerW).toBeCloseTo(160000, 0);
  });

  it('kalkışta lastik çekişi sınırlar', () => {
    const r = driveLimits(veh, state0(veh), 10 * KMH);
    expect(r.limiter).toBe('traction');
    expect(r.point.wheelForceN).toBeCloseTo(r.tractionForceN, 6);
    expect(r.powertrainForceN).toBeGreaterThan(r.tractionForceN);
  });

  it('yalnız motor yükseltmek tekerlek gücünü artırmaz (sınır yazılımda kalır)', () => {
    const big = withMods({ motor: 3 });
    const a = driveLimits(veh, state0(veh), 90 * KMH, Infinity);
    const b = driveLimits(big, state0(big), 90 * KMH, Infinity);
    expect(b.limiter).toBe('software_power');
    expect(b.point.wheelPowerW).toBeCloseTo(a.point.wheelPowerW, 0);
  });

  it('yazılım açılınca sınır donanıma geçer: stok bataryada batarya akımı', () => {
    const v = withMods({ motor: 3, inverter: 2, software: 2 });
    const r = driveLimits(v, state0(v), 120 * KMH, Infinity);
    expect(r.limiter).toBe('battery_current');
    expect(r.point.battCurrentA).toBeCloseTo(v.battery.peakDischargeA * v.software.battCurrentFraction, 3);
  });

  it('ısıl sınırlar: sıcak sargı, sıcak batarya ve sıcak su torku düşürür ve doğru etiketlenir', () => {
    const cold = driveLimits(veh, state0(veh), 90 * KMH, Infinity);
    const hotMotor = driveLimits(veh, state0(veh, { tWindingC: 172 }), 90 * KMH, Infinity);
    expect(hotMotor.limiter).toBe('thermal_motor');
    expect(hotMotor.point.motorTorqueNm).toBeLessThan(cold.point.motorTorqueNm);
    const hotBatt = driveLimits(veh, state0(veh, { tBatteryC: 59 }), 90 * KMH, Infinity);
    expect(hotBatt.limiter).toBe('thermal_battery');
    const hotCoolant = driveLimits(veh, state0(veh, { tCoolantC: 138 }), 40 * KMH, Infinity);
    expect(hotCoolant.limiter).toBe('thermal_inverter');
    expect(hotCoolant.point.junctionTempC).toBeLessThanOrEqual(veh.inverter.junctionMaxC + 0.5);
  });

  it('hız sınırlayıcı ve devir sınırı', () => {
    const lim = driveLimits(veh, state0(veh), 158 * KMH, Infinity);
    expect(lim.limiter).toBe('speed_limiter');
    expect(lim.point.motorTorqueNm).toBeCloseTo(0, 6);
    const free = withMods({ software: 2 });
    const over = driveLimits(free, state0(free), 165 * KMH, Infinity);
    expect(over.limiter).toBe('motor_rpm');
    expect(over.point.motorTorqueNm).toBe(0);
  });

  it('düşük SOC ve gerilim tabanı: batarya gerilimi sınırlar', () => {
    const v = withMods({ motor: 3, inverter: 2, software: 2 });
    v.battery.vMinCell = 3.3;
    const r = driveLimits(v, state0(v, { soc: 0.08 }), 120 * KMH, Infinity);
    expect(r.limiter).toBe('battery_voltage');
    expect(r.point.battVoltageV).toBeGreaterThanOrEqual(3.3 * v.battery.seriesCells - 0.5);
  });

  it('kısmi gaz istenen kuvveti verir; rejenerasyon negatif tork ve şarj akımı üretir', () => {
    const s = state0(veh);
    const part = driveAtForce(veh, s, 60 * KMH, 1000);
    expect(part.saturated).toBe(false);
    expect(part.point.wheelForceN).toBeCloseTo(1000, 6);
    const rg = regenPoint(veh, s, 60 * KMH, 4000);
    expect(rg.point.motorTorqueNm).toBeLessThan(0);
    expect(rg.point.battCurrentA).toBeLessThan(0);
    expect(-rg.point.mechPowerW).toBeLessThanOrEqual(veh.software.regenPowerCapKw * 1000 + 1);
    expect(rg.regenWheelForceN).toBeLessThanOrEqual(4000);
    expect(regenPoint(veh, s, 0, 4000).point.motorTorqueNm).toBeCloseTo(0, 9);
  });

  it('rejenerasyon düşük hızda kalibre edilen sönüm hızının altında hızla orantılı azalır', () => {
    const s = state0(veh);
    const vs = veh.software.regenFadeSpeedMps;
    expect(vs).toBeGreaterThan(0);
    expect(vs).toBeLessThan(2); // eski 2 m/s varsayımından küçük (veri daha geç sönümlendiğini gösterdi)
    const full = regenPoint(veh, s, vs, 2000).point.motorTorqueNm;
    const half = regenPoint(veh, s, vs / 2, 2000).point.motorTorqueNm;
    expect(full).toBeLessThan(0);
    expect(half / full).toBeCloseTo(0.5, 6);
    // Sönüm hızının üstünde (ör. 1 m/s ≈ 3,6 km/h) tam rejeneratif tork verilir.
    const at1 = regenPoint(veh, s, 1, 2000).point.motorTorqueNm;
    const at2 = regenPoint(veh, s, 2, 2000).point.motorTorqueNm;
    expect(at1 / at2).toBeCloseTo(1, 6);
    const slow = { ...veh, software: { ...veh.software, regenFadeSpeedMps: 2 } };
    expect(regenPoint(slow, s, 1, 2000).point.motorTorqueNm / at2).toBeCloseTo(0.5, 6);
  });

  it('advanceState: deşarj SOC düşürür, kayıplar sargıyı ısıtır', () => {
    const s = state0(veh);
    const p = electricalPoint(veh, s, 300, motorRadS(veh, 15));
    const soc0 = s.soc;
    const tw0 = s.tWindingC;
    advanceState(veh, s, p, 15, 25, 5);
    expect(s.soc).toBeLessThan(soc0);
    expect(s.tWindingC).toBeGreaterThan(tw0);
  });

  it('limiterGroup sınırlayıcıları parça gruplarına eşler', () => {
    expect(limiterGroup('battery_voltage')).toBe('battery');
    expect(limiterGroup('software_power')).toBe('software');
    expect(limiterGroup('thermal_motor')).toBe('thermal');
    expect(limiterGroup('traction')).toBe('traction');
  });
});
