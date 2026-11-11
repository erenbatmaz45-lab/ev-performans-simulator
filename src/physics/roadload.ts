/**
 * Yol yükü ve kütle.
 *
 *   F_yol = Crr·m·g + c1·v + ½·ρ·Cd·A·v²
 *   m_etkin = m + 4·J_teker/r² + J_rotor·G²/r²      (dönen kütlelerin eşdeğeri)
 */
import { AIR_DENSITY, G_ACCEL } from './constants';
import type { VehicleConfig } from './types';

/** Toplam araç kütlesi (kg): stok taban + bütün parçaların kütle farkları. Tek yerde hesaplanır. */
export function vehicleMassKg(veh: VehicleConfig): number {
  return (
    veh.chassis.baseMassKg +
    veh.chassis.massDeltaKg +
    veh.battery.massDeltaKg +
    veh.motor.massDeltaKg +
    veh.inverter.massDeltaKg +
    veh.cooling.massDeltaKg +
    veh.aero.massDeltaKg +
    veh.tires.massDeltaKg +
    veh.gear.massDeltaKg +
    veh.diff.massDeltaKg +
    veh.brakes.massDeltaKg
  );
}

/** Kütle dökümü (arayüzde gösterim için; `vehicleMassKg` ile aynı terimler). */
export function massBreakdown(veh: VehicleConfig): Array<{ label: string; kg: number }> {
  return [
    { label: 'Stok araç + sürücü', kg: veh.chassis.baseMassKg },
    { label: 'Ağırlık azaltma', kg: veh.chassis.massDeltaKg },
    { label: 'Batarya', kg: veh.battery.massDeltaKg },
    { label: 'Motor', kg: veh.motor.massDeltaKg },
    { label: 'Inverter', kg: veh.inverter.massDeltaKg },
    { label: 'Soğutma', kg: veh.cooling.massDeltaKg },
    { label: 'Aerodinamik', kg: veh.aero.massDeltaKg },
    { label: 'Lastik/teker', kg: veh.tires.massDeltaKg },
    { label: 'Dişli', kg: veh.gear.massDeltaKg },
    { label: 'Diferansiyel', kg: veh.diff.massDeltaKg },
    { label: 'Frenler', kg: veh.brakes.massDeltaKg },
  ];
}

/** Dönen parçaların eşdeğer kütlesi (kg). */
export function rotatingMassKg(veh: VehicleConfig): number {
  const r2 = veh.tires.radiusM * veh.tires.radiusM;
  return (4 * veh.tires.wheelInertiaKgM2) / r2 + (veh.motor.rotorInertiaKgM2 * veh.gear.ratio * veh.gear.ratio) / r2;
}

export function effectiveMassKg(veh: VehicleConfig): number {
  return vehicleMassKg(veh) + rotatingMassKg(veh);
}

export function aeroDragN(veh: VehicleConfig, speedMps: number): number {
  return 0.5 * AIR_DENSITY * veh.aero.cd * veh.aero.frontalAreaM2 * speedMps * speedMps;
}

/** Yuvarlanma direnci (sabit + hıza bağlı terim). */
export function rollingResistanceN(veh: VehicleConfig, speedMps: number): number {
  if (speedMps <= 0.05) return 0;
  return veh.tires.crr * vehicleMassKg(veh) * G_ACCEL + veh.tires.rollSpeedCoeffNPerMps * speedMps;
}

export function roadLoadN(veh: VehicleConfig, speedMps: number): number {
  return rollingResistanceN(veh, speedMps) + aeroDragN(veh, speedMps);
}

/** Aerodinamik bastırma kuvveti (N; + aşağı doğru). Kaldırma katsayısı negatifse bastırır. */
export function downforceN(veh: VehicleConfig, speedMps: number): { front: number; rear: number } {
  const q = 0.5 * AIR_DENSITY * veh.aero.frontalAreaM2 * speedMps * speedMps;
  return { front: -veh.aero.liftCoeffFront * q, rear: -veh.aero.liftCoeffRear * q };
}
