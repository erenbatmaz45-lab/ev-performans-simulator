import { describe, expect, it } from 'vitest';
import { batteryCoolingW, steadyStateTemps, stepThermal } from '../src/physics/thermal';
import { state0, stock, withMods } from './helpers';

describe('thermal', () => {
  it('sabit ısı girdisinde denge sıcaklıklarına yakınsar', () => {
    const veh = stock();
    const s = state0(veh);
    const heat = { copperW: 600, ironW: 900, inverterW: 400, batteryW: 0, brakeW: 0 };
    for (let i = 0; i < 20000; i++) stepThermal(veh, s, heat, 20, 25, 1);
    const ss = steadyStateTemps(veh, heat, 20, 25);
    expect(s.tWindingC).toBeCloseTo(ss.windingC, 1);
    expect(s.tStatorC).toBeCloseTo(ss.statorC, 1);
    expect(s.tCoolantC).toBeCloseTo(ss.coolantC, 1);
    expect(ss.windingC).toBeGreaterThan(ss.statorC);
    expect(ss.statorC).toBeGreaterThan(ss.coolantC);
    expect(ss.coolantC).toBeGreaterThan(25);
  });

  it('ısı girdisi yokken ortam sıcaklığına döner; büyük adımda kararlı kalır', () => {
    const veh = stock();
    const s = state0(veh, { tWindingC: 150, tStatorC: 120, tCoolantC: 80, tBrakeC: 500 });
    const zero = { copperW: 0, ironW: 0, inverterW: 0, batteryW: 0, brakeW: 0 };
    for (let i = 0; i < 400; i++) stepThermal(veh, s, zero, 10, 25, 60);
    expect(s.tWindingC).toBeCloseTo(25, 0);
    expect(s.tCoolantC).toBeCloseTo(25, 0);
    expect(s.tBrakeC).toBeCloseTo(25, 0);
    expect(Number.isFinite(s.tStatorC)).toBe(true);
  });

  it('enerji korunumu: ısı atımı kapalıyken sargı sıcaklığı Q/C kadar artar', () => {
    const veh = stock();
    veh.motor.rWindingStatorKPerW = 1e9;
    const s = state0(veh);
    const t0 = s.tWindingC;
    stepThermal(veh, s, { copperW: 2000, ironW: 0, inverterW: 0, batteryW: 0, brakeW: 0 }, 0, 25, 10);
    expect(s.tWindingC - t0).toBeCloseTo((2000 * 10) / veh.motor.cWindingJPerK, 3);
  });

  it('hız arttıkça radyatör daha çok ısı atar', () => {
    const veh = stock();
    const heat = { copperW: 1000, ironW: 1000, inverterW: 500 };
    expect(steadyStateTemps(veh, heat, 30, 25).coolantC).toBeLessThan(steadyStateTemps(veh, heat, 0, 25).coolantC);
  });

  it('chiller yalnız hedefin üstünde ve kapasitesi kadar soğutur; pasif paket ortama ısı verir', () => {
    const ch = withMods({ cooling: 3 });
    expect(batteryCoolingW(ch, ch.cooling.chillerSetpointC - 5, 25)).toBe(0);
    expect(batteryCoolingW(ch, ch.cooling.chillerSetpointC + 2, 25)).toBeCloseTo(
      2 * ch.cooling.battConductanceWPerK,
      6,
    );
    expect(batteryCoolingW(ch, 90, 25)).toBe(ch.cooling.chillerMaxW);
    const st = stock();
    expect(batteryCoolingW(st, 45, 25)).toBeCloseTo(20 * st.cooling.battConductanceWPerK, 6);
  });
});
