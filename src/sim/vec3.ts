export interface Vec3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export const DEG_TO_RAD = Math.PI / 180;

export function vec3(x: number, y: number, z: number): Vec3 {
  return { x, y, z };
}

export function dot(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

export function cross(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

export function add(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

export function sub(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

export function scale(v: Vec3, s: number): Vec3 {
  return { x: v.x * s, y: v.y * s, z: v.z * s };
}

export function lengthSq(v: Vec3): number {
  return v.x * v.x + v.y * v.y + v.z * v.z;
}

export function length(v: Vec3): number {
  return Math.sqrt(lengthSq(v));
}

export function normalize(v: Vec3): Vec3 {
  const len = length(v);
  if (len <= 1e-12) {
    return { x: 1, y: 0, z: 0 };
  }
  const inv = 1 / len;
  return { x: v.x * inv, y: v.y * inv, z: v.z * inv };
}

export function projectOnTangent(v: Vec3, normal: Vec3): Vec3 {
  const d = dot(v, normal);
  return {
    x: v.x - normal.x * d,
    y: v.y - normal.y * d,
    z: v.z - normal.z * d,
  };
}

export function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

/**
 * Enlem/boylam (derece) koordinatını birim küre yön vektörüne çevirir.
 * lat = 0, lon = 0 -> (+1, 0, 0)
 * lat = 0, lon = 90 -> (0, 0, +1)
 * lat = +90 -> (0, +1, 0)
 */
export function latLonToDir(latDeg: number, lonDeg: number): Vec3 {
  const lat = latDeg * DEG_TO_RAD;
  const lon = lonDeg * DEG_TO_RAD;
  const cosLat = Math.cos(lat);
  return {
    x: cosLat * Math.cos(lon),
    y: Math.sin(lat),
    z: cosLat * Math.sin(lon),
  };
}

/**
 * Birim yön vektörünü equirectangular [0, 1] x [0, 1] UV koordinatına çevirir.
 * GLSL tarafındaki dirToEquirectUV() ile birebir aynı formüldür.
 */
export function dirToEquirectUV(p: Vec3): { u: number; v: number } {
  const u = Math.atan2(p.z, p.x) / (2 * Math.PI) + 0.5;
  const v = Math.asin(clamp(p.y, -1, 1)) / Math.PI + 0.5;
  return { u, v };
}

/**
 * Equirectangular [0, 1] x [0, 1] UV koordinatını birim yön vektörüne çevirir.
 */
export function equirectUVToDir(u: number, v: number): Vec3 {
  const lon = (u - 0.5) * 2 * Math.PI;
  const lat = (v - 0.5) * Math.PI;
  const cosLat = Math.cos(lat);
  return {
    x: cosLat * Math.cos(lon),
    y: Math.sin(lat),
    z: cosLat * Math.sin(lon),
  };
}
