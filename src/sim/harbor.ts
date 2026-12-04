import type { LevelHarbor } from '../levels/schema';
import type { Ship } from './ship';
import {
  add,
  cross,
  DEG_TO_RAD,
  dot,
  latLonToDir,
  length,
  normalize,
  scale,
  sub,
  type Vec3,
  vec3,
} from './vec3';

export interface Harbor {
  readonly pos: Vec3;
  /** Açısal yarıçap (radyan). */
  readonly radiusRad: number;
}

export function createHarbor(spec: LevelHarbor): Harbor {
  return {
    pos: latLonToDir(spec.at[0], spec.at[1]),
    radiusRad: spec.radius * DEG_TO_RAD,
  };
}

/** Yanaşmış geminin liman merkezine çekilme hızı (1/s, üstel yaklaşma). */
export const DOCK_PULL_RATE = 4;

function angleBetween(a: Vec3, b: Vec3): number {
  return Math.atan2(length(cross(a, b)), dot(a, b));
}

/**
 * Limanları işler (indeks sırasıyla):
 *  - `floating` geminin merkezi liman dairesine girdiyse gemi `docked` olur.
 *  - `docked` gemi liman merkezine yumuşakça çekilir, hızı sıfırlanır; sürüklenmez, çarpışmaz.
 * Bir limana birden fazla gemi yanaşabilir (şimdilik kapasite sınırı yok).
 */
export function stepHarbors(ships: readonly Ship[], harbors: readonly Harbor[], dt: number): void {
  const k = Math.min(1, DOCK_PULL_RATE * dt);
  for (let i = 0; i < ships.length; i += 1) {
    const ship = ships[i]!;
    if (ship.state === 'floating') {
      for (let h = 0; h < harbors.length; h += 1) {
        if (angleBetween(ship.pos, harbors[h]!.pos) <= harbors[h]!.radiusRad) {
          ship.state = 'docked';
          ship.dockedAt = h;
          break;
        }
      }
    }
    if (ship.state === 'docked') {
      const center = harbors[ship.dockedAt]!.pos;
      ship.pos = normalize(add(ship.pos, scale(sub(center, ship.pos), k)));
      ship.vel = vec3(0, 0, 0);
    }
  }
}
