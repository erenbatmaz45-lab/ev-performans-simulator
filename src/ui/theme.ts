/** Arayüzün ortak renkleri ve sınırlayıcı grup adları (3D, grafikler ve paneller aynı renkleri kullanır). */
import { limiterGroup, type LimiterGroup } from '../physics/powertrain';
import type { Limiter } from '../physics/types';

export const LIMITER_GROUP_COLORS: Record<LimiterGroup, string> = {
  traction: '#9aa7b8',
  motor: '#ff7a59',
  inverter: '#5b9dff',
  battery: '#3fd68c',
  software: '#f5a524',
  thermal: '#ff4d6d',
  none: '#4a5568',
};

export const LIMITER_GROUP_LABELS: Record<LimiterGroup, string> = {
  traction: 'Lastik çekişi',
  motor: 'Motor',
  inverter: 'Inverter',
  battery: 'Batarya',
  software: 'Yazılım sınırı',
  thermal: 'Isı',
  none: 'Sınır yok',
};

export function limiterColor(l: Limiter): string {
  return LIMITER_GROUP_COLORS[limiterGroup(l)];
}

/** #rrggbb → rgba(r,g,b,a) */
export function withAlpha(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}
