import { createRng } from '../core/rng';
import {
  add,
  clamp,
  cross,
  DEG_TO_RAD,
  dot,
  latLonToDir,
  length,
  normalize,
  scale,
  type Vec3,
  vec3,
} from './vec3';

export interface SeabedConfig {
  readonly depth: number;
  readonly noiseAmp: number;
  readonly noiseFreq: number;
}

export interface IslandStamp {
  readonly type: 'island';
  /** [latDeg, lonDeg] */
  readonly at: readonly [number, number];
  /** Açısal yarıçap (derece) */
  readonly radius: number;
  /** Deniz seviyesine göre hedef zirve yüksekliği (gelgit genliği biriminde) */
  readonly height: number;
  /** Kenar yumuşaklığı [0.05, 1] */
  readonly softness?: number;
}

export interface ReefStamp {
  readonly type: 'reef';
  readonly at: readonly [number, number];
  readonly radius: number;
  readonly height: number;
  readonly softness?: number;
}

export interface SandbarStamp {
  readonly type: 'sandbar';
  /** [latDeg, lonDeg] – büyük çember yayının başlangıcı */
  readonly from: readonly [number, number];
  /** [latDeg, lonDeg] – büyük çember yayının sonu */
  readonly to: readonly [number, number];
  /** Kum dilinin açısal genişliği (derece, tam genişlik) */
  readonly width: number;
  /** Deniz seviyesine göre hedef yükseklik (gelgit genliği biriminde) */
  readonly height: number;
  /** Kenar yumuşaklığı [0.05, 1] */
  readonly softness?: number;
}

export type TerrainStamp = IslandStamp | ReefStamp | SandbarStamp;

export interface TerrainConfig {
  readonly seed: number;
  readonly seabed: SeabedConfig;
  readonly stamps: readonly TerrainStamp[];
}

export type TerrainHeightFn = (p: Vec3) => number;

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Tohumlu 3B gradyan gürültüsü (Perlin-benzeri, tamamen deterministik).
 */
function createNoise3D(seed: number): (x: number, y: number, z: number) => number {
  const rng = createRng(seed);
  const perm = new Uint8Array(512);
  const base = new Uint8Array(256);

  for (let i = 0; i < 256; i += 1) {
    base[i] = i;
  }
  for (let i = 255; i > 0; i -= 1) {
    const j = rng.int(0, i);
    const tmp = base[i]!;
    base[i] = base[j]!;
    base[j] = tmp;
  }
  for (let i = 0; i < 512; i += 1) {
    perm[i] = base[i & 255]!;
  }

  const fade = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10);
  const lerp = (a: number, b: number, t: number): number => a + t * (b - a);

  const grad = (hash: number, x: number, y: number, z: number): number => {
    const h = hash & 15;
    const u = h < 8 ? x : y;
    const v = h < 4 ? y : h === 12 || h === 14 ? x : z;
    return ((h & 1) === 0 ? u : -u) + ((h & 2) === 0 ? v : -v);
  };

  return (x: number, y: number, z: number): number => {
    const X = Math.floor(x) & 255;
    const Y = Math.floor(y) & 255;
    const Z = Math.floor(z) & 255;

    const xf = x - Math.floor(x);
    const yf = y - Math.floor(y);
    const zf = z - Math.floor(z);

    const u = fade(xf);
    const v = fade(yf);
    const w = fade(zf);

    const A = perm[X]! + Y;
    const AA = perm[A]! + Z;
    const AB = perm[A + 1]! + Z;
    const B = perm[X + 1]! + Y;
    const BA = perm[B]! + Z;
    const BB = perm[B + 1]! + Z;

    return lerp(
      lerp(
        lerp(grad(perm[AA]!, xf, yf, zf), grad(perm[BA]!, xf - 1, yf, zf), u),
        lerp(grad(perm[AB]!, xf, yf - 1, zf), grad(perm[BB]!, xf - 1, yf - 1, zf), u),
        v,
      ),
      lerp(
        lerp(grad(perm[AA + 1]!, xf, yf, zf - 1), grad(perm[BA + 1]!, xf - 1, yf, zf - 1), u),
        lerp(
          grad(perm[AB + 1]!, xf, yf - 1, zf - 1),
          grad(perm[BB + 1]!, xf - 1, yf - 1, zf - 1),
          u,
        ),
        v,
      ),
      w,
    );
  };
}

interface PreparedStamp {
  readonly center: Vec3;
  /** Yalnızca kum dili: yayın bitiş noktası (birim yön). Yoksa damga dairesel (ada/resif). */
  readonly end: Vec3 | null;
  /** Yayın büyük çemberinin birim normali (yalnızca kum dili, yay dejenere değilse). */
  readonly normal: Vec3 | null;
  readonly radiusRad: number;
  readonly height: number;
  readonly softness: number;
}

function prepareStamp(stamp: TerrainStamp): PreparedStamp {
  const softness = clamp(stamp.softness ?? 0.45, 0.05, 1.0);
  if (stamp.type === 'sandbar') {
    const a = latLonToDir(stamp.from[0], stamp.from[1]);
    const b = latLonToDir(stamp.to[0], stamp.to[1]);
    const n = cross(a, b);
    return {
      center: a,
      end: b,
      normal: length(n) > 1e-9 ? normalize(n) : null,
      // `width` tam genişliktir; maske yarıçapı yarısıdır.
      radiusRad: Math.max(0.01, (stamp.width * DEG_TO_RAD) / 2),
      height: stamp.height,
      softness,
    };
  }
  return {
    center: latLonToDir(stamp.at[0], stamp.at[1]),
    end: null,
    normal: null,
    radiusRad: Math.max(0.01, stamp.radius * DEG_TO_RAD),
    height: stamp.height,
    softness,
  };
}

/**
 * p noktasının damganın "iskeletine" açısal uzaklığı (radyan).
 * Ada/resif için merkez noktası; kum dili için from–to büyük çember YAYI (segment, tam çember değil).
 */
function stampDistance(p: Vec3, s: PreparedStamp): number {
  const toStart = Math.acos(clamp(dot(p, s.center), -1, 1));
  if (s.end === null) {
    return toStart;
  }
  const toEnd = Math.acos(clamp(dot(p, s.end), -1, 1));
  const endpointDist = Math.min(toStart, toEnd);
  if (s.normal === null) {
    return endpointDist; // from ≈ to: yuvarlak uçlu nokta
  }
  // p'nin çember düzlemine izdüşümü yayın içinde mi? (a×q·n ≥ 0 ve q×b·n ≥ 0)
  const off = dot(p, s.normal);
  const q = vec3(p.x - s.normal.x * off, p.y - s.normal.y * off, p.z - s.normal.z * off);
  if (dot(cross(s.center, q), s.normal) >= 0 && dot(cross(q, s.end), s.normal) >= 0) {
    return Math.asin(clamp(Math.abs(off), 0, 1));
  }
  // Yay dışında: en yakın uç (yuvarlatılmış uç)
  return endpointDist;
}

/**
 * Bölüm arazi yapılandırmasından tek kaynaklı terrainHeight(p) fonksiyonunu oluşturur.
 * Hem kara mesh'i hem R16F derinlik texture'ı hem de simülasyon bu fonksiyonu kullanır.
 *
 * Damgalar `Math.max` ile birleşir: ada/kum dili tabanı yükseltir; resif (negatif yükseklik)
 * tabanı yükseltir ama deniz seviyesine çıkmaz ve hiçbir damga başka bir damgayı alçaltmaz.
 */
export function createTerrainSampler(config: TerrainConfig): TerrainHeightFn {
  const noise3 = createNoise3D(config.seed);
  const { depth, noiseAmp, noiseFreq } = config.seabed;

  const prepared: PreparedStamp[] = config.stamps.map(prepareStamp);

  return (p: Vec3): number => {
    // 2 oktavlı yumuşak 3B gürültü
    const n1 = noise3(p.x * noiseFreq, p.y * noiseFreq, p.z * noiseFreq);
    const n2 = noise3(p.x * noiseFreq * 2.15, p.y * noiseFreq * 2.15, p.z * noiseFreq * 2.15);
    const baseNoise = (n1 * 0.7 + n2 * 0.3) * noiseAmp;

    let h = depth + baseNoise;

    for (let i = 0; i < prepared.length; i += 1) {
      const s = prepared[i]!;
      const dist = stampDistance(p, s);
      if (dist >= s.radiusRad * 1.4) {
        continue;
      }

      // Organik kıyı şeridi için açısal mesafeye hafif gürültü bükümü ekle
      const coastWarp = n2 * 0.16 * s.radiusRad;
      const effectiveDist = Math.max(0, dist + coastWarp);
      const innerEdge = s.radiusRad * (1 - s.softness);
      const outerEdge = s.radiusRad * 1.15;
      const mask = 1 - smoothstep(innerEdge, outerEdge, effectiveDist);

      if (mask > 0) {
        // Kıyıdan zirveye yumuşak yükseliş, zirvede hafif arazi detayı
        const targetH = s.height + n2 * 0.18;
        h = Math.max(h, depth + (targetH - depth) * mask + baseNoise * (1 - mask * 0.65));
      }
    }

    return h;
  };
}

/** Bölümün `planet` ve `terrain` alanlarından arazi yükseklik fonksiyonunu üretir. */
export function createTerrainFromLevel(level: {
  readonly planet: { readonly seed: number; readonly seabed: SeabedConfig };
  readonly terrain: readonly TerrainStamp[];
}): TerrainHeightFn {
  return createTerrainSampler({
    seed: level.planet.seed,
    seabed: level.planet.seabed,
    stamps: level.terrain,
  });
}

/**
 * Arazi yüksekliğinin yüzey gradyanı: iki teğet yönde merkezi sonlu fark.
 * `eps` açısal adımdır (radyan). Sonuç p'ye teğettir (p · sonuç = 0).
 */
export function terrainGradient(fn: TerrainHeightFn, p: Vec3, eps = 1e-3): Vec3 {
  const helper = Math.abs(p.y) < 0.9 ? vec3(0, 1, 0) : vec3(1, 0, 0);
  const t1 = normalize(cross(helper, p));
  const t2 = cross(p, t1);
  const c = Math.cos(eps);
  const sn = Math.sin(eps);
  const at = (t: Vec3, sign: number): number => fn(add(scale(p, c), scale(t, sign * sn)));
  const g1 = (at(t1, 1) - at(t1, -1)) / (2 * eps);
  const g2 = (at(t2, 1) - at(t2, -1)) / (2 * eps);
  return add(scale(t1, g1), scale(t2, g2));
}

/**
 * Faz 1 "İlk Büyü" prototipi: tek prosedürel ada (gürültü + bir ada damgası).
 * Ekvator yakınında, gelgit kabardığında sahili sular altında kalıp çekildiğinde açılacak şekilde ayarlıdır.
 */
export const PROTOTYPE_TERRAIN: TerrainConfig = {
  seed: 1337,
  seabed: {
    depth: -1.8,
    noiseAmp: 0.35,
    noiseFreq: 1.8,
  },
  stamps: [
    {
      type: 'island',
      at: [8, 25],
      radius: 26,
      height: 1.65,
      softness: 0.65,
    },
  ],
};
