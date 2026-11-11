import { describe, expect, it } from 'vitest';
import {
  motorRadS,
  rpmLimitedSpeed,
  speedFromMotorRadS,
  torqueFromWheelForce,
  wheelForceFromTorque,
} from '../src/physics/drivetrain';
import { RAD_PER_RPM } from '../src/physics/motor';
import { stock, withMods } from './helpers';

describe('drivetrain', () => {
  const veh = stock();

  it('157 km/h ≈ 10 710 rpm; devir sınırı hızı ≈ 161 km/h', () => {
    expect(motorRadS(veh, 157 / 3.6) / RAD_PER_RPM).toBeCloseTo(10710, -2);
    expect(rpmLimitedSpeed(veh) * 3.6).toBeGreaterThan(160);
    expect(rpmLimitedSpeed(veh) * 3.6).toBeLessThan(163);
    expect(speedFromMotorRadS(veh, motorRadS(veh, 33))).toBeCloseTo(33, 9);
  });

  it('tork ↔ kuvvet gidiş-dönüş; rejenerasyonda kayıp yön değiştirir', () => {
    expect(torqueFromWheelForce(veh, wheelForceFromTorque(veh, 250))).toBeCloseTo(250, 9);
    expect(torqueFromWheelForce(veh, wheelForceFromTorque(veh, -120))).toBeCloseTo(-120, 9);
    const drive = wheelForceFromTorque(veh, 100);
    const regen = wheelForceFromTorque(veh, -100);
    expect(drive).toBeCloseTo((100 * veh.gear.ratio * veh.gear.efficiency) / veh.tires.radiusM, 9);
    expect(Math.abs(regen)).toBeGreaterThan(drive);
  });

  it('kısa dişli tekerlek kuvvetini artırır, devir sınırı hızını düşürür', () => {
    const short = withMods({ gear: 1 });
    expect(wheelForceFromTorque(short, 300)).toBeGreaterThan(wheelForceFromTorque(veh, 300));
    expect(rpmLimitedSpeed(short)).toBeLessThan(rpmLimitedSpeed(veh));
  });
});
