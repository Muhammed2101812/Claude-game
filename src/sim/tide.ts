import { dot, type Vec3 } from './vec3';

export const MAX_TIDE_BODIES = 3;

export interface TideBody {
  /** Gök cisminin gecikmeli etkin birim yön vektörü (m). */
  readonly dir: Vec3;
  /** Etkin yönün küre yüzeyine teğet hızı (ṁ). */
  readonly vel: Vec3;
  /** Etkin gelgit genliği (A). */
  readonly amp: number;
  /** Genliğin zamana göre türevi (Ȧ). */
  readonly ampVel: number;
}

/**
 * Legendre P2 denge gelgit yüksekliği:
 * h(p) = Σ A * 0.5 * (3c² - 1),  c = p · m
 *
 * NOT: src/shaders/common/tide.glsl ile birebir senkron tutulmalıdır.
 */
export function tideHeight(p: Vec3, bodies: readonly TideBody[]): number {
  let h = 0;
  for (let i = 0; i < bodies.length; i += 1) {
    const b = bodies[i]!;
    const c = dot(p, b.dir);
    h += b.amp * 0.5 * (3 * c * c - 1);
  }
  return h;
}

/**
 * Yüzey gradyanı (küre yüzeyine teğet):
 * ∇h(p) = Σ 3 * A * c * (m - c * p)
 *
 * NOT: src/shaders/common/tide.glsl ile birebir senkron tutulmalıdır.
 */
export function tideGradient(p: Vec3, bodies: readonly TideBody[]): Vec3 {
  return tideGradientInto(p, bodies, { x: 0, y: 0, z: 0 });
}

/** `tideGradient` ile aynı formül; kare döngüsünde tahsis etmemek için sonucu `out`'a yazar. */
export function tideGradientInto(
  p: Vec3,
  bodies: readonly TideBody[],
  out: { x: number; y: number; z: number },
): { x: number; y: number; z: number } {
  let gx = 0;
  let gy = 0;
  let gz = 0;

  for (let i = 0; i < bodies.length; i += 1) {
    const b = bodies[i]!;
    const c = dot(p, b.dir);
    const k = 3 * b.amp * c;
    gx += k * (b.dir.x - c * p.x);
    gy += k * (b.dir.y - c * p.y);
    gz += k * (b.dir.z - c * p.z);
  }

  out.x = gx;
  out.y = gy;
  out.z = gz;
  return out;
}

/**
 * Gelgit yüksekliğinin zamana göre analitik türevi:
 * dh/dt = Σ [3 * A * c * (p · ṁ) + 0.5 * (3c² - 1) * Ȧ]
 *
 * NOT: src/shaders/common/tide.glsl ile birebir senkron tutulmalıdır.
 */
export function tideRate(p: Vec3, bodies: readonly TideBody[]): number {
  let rate = 0;
  for (let i = 0; i < bodies.length; i += 1) {
    const b = bodies[i]!;
    const c = dot(p, b.dir);
    const pDotMdot = dot(p, b.vel);
    rate += 3 * b.amp * c * pDotMdot + 0.5 * (3 * c * c - 1) * b.ampVel;
  }
  return rate;
}
