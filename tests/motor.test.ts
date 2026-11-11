import { describe, expect, it } from 'vitest';
import { motorEnvelope, motorLosses, motorThermalFactor, phaseCurrentA, RAD_PER_RPM } from '../src/physics/motor';
import { stock } from './helpers';

describe('motor', () => {
  const m = stock().motor;

  it('zarf: düşük devirde sabit tork, yüksek devirde güç sınırı', () => {
    const low = motorEnvelope(m, 1000 * RAD_PER_RPM, m.nominalVdc);
    expect(low.torqueCapNm).toBe(m.peakTorqueNm);
    expect(low.powerCapNm).toBeGreaterThan(m.peakTorqueNm);
    const hi = motorEnvelope(m, 5500 * RAD_PER_RPM, m.nominalVdc);
    expect(hi.powerCapNm * 5500 * RAD_PER_RPM).toBeCloseTo(m.peakPowerKw * 1000, 3);
    expect(hi.powerCapNm).toBeLessThan(m.peakTorqueNm);
  });

  it('tepe güç DC gerilimle orantılı; alan zayıflatmada düşer; devir sınırı üstünde sıfır', () => {
    const w = 5000 * RAD_PER_RPM;
    expect(motorEnvelope(m, w, m.nominalVdc * 0.9).powerCapNm).toBeCloseTo(
      motorEnvelope(m, w, m.nominalVdc).powerCapNm * 0.9,
      6,
    );
    const wc = m.fwCornerRpm * RAD_PER_RPM;
    const wh = 10000 * RAD_PER_RPM;
    const pCorner = motorEnvelope(m, wc, m.nominalVdc).powerCapNm * wc;
    const pHigh = motorEnvelope(m, wh, m.nominalVdc).powerCapNm * wh;
    expect(pHigh).toBeLessThan(pCorner);
    expect(motorEnvelope(m, (m.maxRpm + 100) * RAD_PER_RPM, m.nominalVdc).overspeed).toBe(true);
  });

  it('kayıplar: bakır ∝ T² ve sıcaklıkla artar; demir devirle artar; duran motorda sıfır', () => {
    const a = motorLosses(m, 100, 300, m.copperRefTempC);
    const b = motorLosses(m, 200, 300, m.copperRefTempC);
    expect(b.copperW).toBeCloseTo(4 * a.copperW, 6);
    expect(motorLosses(m, 100, 300, m.copperRefTempC + 100).copperW).toBeCloseTo(a.copperW * 1.39, 6);
    expect(motorLosses(m, 100, 600, m.copperRefTempC).ironW).toBeCloseTo(2 * a.ironW, 6);
    const z = motorLosses(m, 0, 0, 40);
    expect(z.copperW + z.ironW).toBe(0);
    expect(motorLosses(m, -100, 300, m.copperRefTempC).copperW).toBeCloseTo(a.copperW, 9);
  });

  it('ısıl çarpan ve faz akımı', () => {
    expect(motorThermalFactor(m, m.windingDerateStartC - 1, 0)).toBe(1);
    expect(motorThermalFactor(m, m.windingMaxC, 0)).toBeCloseTo(0.3);
    expect(motorThermalFactor(m, m.windingDerateStartC + 5, 10)).toBe(1);
    expect(phaseCurrentA(m, -m.ktNmPerA * 100)).toBeCloseTo(100, 9);
  });
});
