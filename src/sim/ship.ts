import type { LevelShip } from '../levels/schema';
import { DEG_TO_RAD, latLonToDir, type Vec3, vec3 } from './vec3';

export type ShipState = 'floating' | 'grounded' | 'docked';

/** Sürüklenme modeli (A/B, docs/04 risk tablosu). */
export type DriftModel = 'gradient' | 'current';

/** Gemi fiziği parametreleri tek yerde; F2.2'de lil-gui'ye bağlanacak. */
export interface ShipTuning {
  readonly model: DriftModel;
  /** Sürüklenme ivmesi katsayısı (rad/s² / sürüklenme birimi). */
  readonly kDrift: number;
  /** Doğrusal sönüm (1/s). */
  readonly kDamp: number;
  /** En yüksek teğet hız (rad/s). */
  readonly maxSpeed: number;
}

export const DEFAULT_SHIP_TUNING: ShipTuning = {
  model: 'gradient',
  kDrift: 1,
  kDamp: 1,
  maxSpeed: 1,
};

export interface Ship {
  /** Birim yön vektörü (gezegen yüzeyinde konum). */
  pos: Vec3;
  /** Yüzeye teğet hız (rad/s). */
  vel: Vec3;
  /** Render için baş yönü: yerel kuzeyden doğuya radyan. */
  heading: number;
  state: ShipState;
  /** Yüzmek için gereken en az su derinliği. */
  readonly draft: number;
  /** Çarpışma yarıçapı (derece). */
  readonly radius: number;
  /** Yanaştığı limanın indeksi; yanaşmadıysa -1. */
  dockedAt: number;
}

export const DEFAULT_SHIP_RADIUS_DEG = 1.5;

export function createShip(spec: LevelShip): Ship {
  return {
    pos: latLonToDir(spec.at[0], spec.at[1]),
    vel: vec3(0, 0, 0),
    heading: 0,
    state: 'floating',
    draft: spec.draft,
    radius: spec.radius ?? DEFAULT_SHIP_RADIUS_DEG,
    dockedAt: -1,
  };
}

export function shipRadiusRad(ship: Ship): number {
  return ship.radius * DEG_TO_RAD;
}
