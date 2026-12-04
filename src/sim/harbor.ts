import type { LevelHarbor } from '../levels/schema';
import { DEG_TO_RAD, latLonToDir, type Vec3 } from './vec3';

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
