import type { TideBody } from './tide';
import {
  add,
  clamp,
  cross,
  dot,
  latLonToDir,
  length,
  normalize,
  projectOnTangent,
  scale,
  type Vec3,
  vec3,
} from './vec3';

export type BodyKind = 'moon' | 'sun';
export type BodyOrbit = 'equatorial' | 'free';

export interface CelestialBody extends TideBody {
  readonly id: string;
  readonly kind: BodyKind;
  readonly orbit: BodyOrbit;
  dir: Vec3;
  vel: Vec3;
  target: Vec3;
  amp: number;
  targetAmp: number;
  ampVel: number;
  /** Tepki hızı (rad/s) – kritik sönümlü yay doğal frekansı w. */
  response: number;
}

export interface CreateMoonOptions {
  id?: string;
  startLonDeg?: number;
  amp?: number;
  response?: number;
  orbit?: BodyOrbit;
}

export function clampDirectionToOrbit(dir: Vec3, orbit: BodyOrbit): Vec3 {
  if (orbit === 'equatorial') {
    const projected = vec3(dir.x, 0, dir.z);
    if (length(projected) <= 1e-8) {
      return vec3(1, 0, 0);
    }
    return normalize(projected);
  }
  return normalize(dir);
}

export function createMoonBody(options: CreateMoonOptions = {}): CelestialBody {
  const orbit = options.orbit ?? 'equatorial';
  const startDir = clampDirectionToOrbit(latLonToDir(0, options.startLonDeg ?? 0), orbit);
  const amp = options.amp ?? 1.0;

  return {
    id: options.id ?? 'moon',
    kind: 'moon',
    orbit,
    dir: startDir,
    vel: vec3(0, 0, 0),
    target: startDir,
    amp,
    targetAmp: amp,
    ampVel: 0,
    response: options.response ?? 2.8,
  };
}

export function setBodyTarget(body: CelestialBody, targetDir: Vec3): void {
  body.target = clampDirectionToOrbit(targetDir, body.orbit);
}

/**
 * Tek gök cisminin gecikmeli yönünü ve genliğini kritik sönümlü yay modeliyle günceller.
 * Küre üzerinde jeodezik açı farkı kullanılarak 180° karşıt zıplamalarda dahi
 * taşma (overshoot) ve kilitlenme olmadan yerleşir.
 */
export function stepBody(body: CelestialBody, dt: number): void {
  if (dt <= 0) {
    return;
  }

  const w = Math.max(0.01, body.response);
  const target = clampDirectionToOrbit(body.target, body.orbit);
  const current = body.dir;

  const cosAngle = clamp(dot(current, target), -1, 1);
  const angle = Math.acos(cosAngle);

  let dispTangent: Vec3;
  if (angle < 1e-7) {
    dispTangent = vec3(0, 0, 0);
  } else {
    const rawTangent = projectOnTangent(target, current);
    const tangentLen = length(rawTangent);
    if (tangentLen > 1e-6) {
      dispTangent = scale(rawTangent, angle / tangentLen);
    } else {
      // Tam 180° karşıt noktada deterministik bir teğet yön seç (ekvatorda +Y ekseni etrafında).
      const fallbackAxis =
        body.orbit === 'equatorial' || Math.abs(current.y) < 0.9 ? vec3(0, 1, 0) : vec3(1, 0, 0);
      const fallbackTangent = normalize(cross(fallbackAxis, current));
      dispTangent = scale(fallbackTangent, angle);
    }
  }

  // Kritik sönümlü yay: a = w² * hata - 2w * v
  const accelX = dispTangent.x * w * w - body.vel.x * 2 * w;
  const accelY = dispTangent.y * w * w - body.vel.y * 2 * w;
  const accelZ = dispTangent.z * w * w - body.vel.z * 2 * w;

  let nextVel = vec3(body.vel.x + accelX * dt, body.vel.y + accelY * dt, body.vel.z + accelZ * dt);
  if (body.orbit === 'equatorial') {
    nextVel = vec3(nextVel.x, 0, nextVel.z);
  }

  const nextDir = clampDirectionToOrbit(add(current, scale(nextVel, dt)), body.orbit);
  let projectedVel = projectOnTangent(nextVel, nextDir);
  if (body.orbit === 'equatorial') {
    projectedVel = vec3(projectedVel.x, 0, projectedVel.z);
  }

  body.dir = nextDir;
  body.vel = projectedVel;

  // Genlik yayı (Bölüm 4 uzaklık/pinch veya canlı GUI değişiklikleri için pürüzsüz geçiş)
  const ampAccel = (body.targetAmp - body.amp) * w * w - body.ampVel * 2 * w;
  body.ampVel += ampAccel * dt;
  body.amp += body.ampVel * dt;
}

export function stepBodies(bodies: readonly CelestialBody[], dt: number): void {
  for (let i = 0; i < bodies.length; i += 1) {
    stepBody(bodies[i]!, dt);
  }
}
