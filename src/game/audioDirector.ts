import type { CelestialBody } from '../sim/bodies';

/** Cisimlerin açısal hızının (rad/s) 1.0 etkinliğe karşılık geldiği değer. */
export const ACTIVITY_FULL_SPEED = 1.6;

/**
 * Ambiyans için 0…1 "gelgit etkinliği": cisimlerin teğet hızı × genliği (|dh/dt|'nin gezegen genelindeki
 * ölçeğiyle orantılı). Sim durumundan yalnızca okur.
 */
export function tideActivity(bodies: readonly CelestialBody[]): number {
  let a = 0;
  for (let i = 0; i < bodies.length; i += 1) {
    const b = bodies[i]!;
    const speed = Math.hypot(b.vel.x, b.vel.y, b.vel.z);
    const rate = speed * Math.abs(b.amp) + Math.abs(b.ampVel);
    if (rate > a) a = rate;
  }
  const v = a / ACTIVITY_FULL_SPEED;
  return v > 1 ? 1 : v;
}
