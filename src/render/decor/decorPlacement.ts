import { createRng } from '../../core/rng';
import type { Level } from '../../levels/schema';
import { createPathNetwork } from '../../sim/paths';
import type { TerrainHeightFn } from '../../sim/terrain';
import { DEG_TO_RAD, dot, latLonToDir, normalize, type Vec3, vec3 } from '../../sim/vec3';

/** Kalite kademelerindeki en büyük ağaç sayısı; yerleşim hep bu kadar üretilir, kademeler önek alır. */
export const MAX_TREES = 250;
export const ROCK_COUNT = 14;
/** Gelgitin hiçbir zaman ulaşamayacağı yükseklik payı: `terrain > maxTide + pay`. */
export const DECOR_TIDE_MARGIN = 0.15;
/** Temizlik mesafeleri (derece). */
export const CLEAR_PATH_DEG = 2.6;
export const CLEAR_VILLAGE_DEG = 7.5;
export const CLEAR_HARBOR_EXTRA_DEG = 3;
export const TREE_SPACING_DEG = 1.5;
export const ROCK_SPACING_DEG = 2.2;
/** Bölüm sonu değişikliklerinin (ev, fener) çevresinde ağaç/kaya bırakılmayan yarıçap (derece). */
export const CLEAR_LEGACY_DEG = 2.4;

export interface DecorItem {
  readonly dir: Vec3;
  /** Yerleştirildiği noktadaki arazi yüksekliği (gelgit genliği birimi). */
  readonly ground: number;
  readonly scale: number;
  /** Yerel yön (radyan). */
  readonly yaw: number;
  /** Renk değişkeni [0, 1). */
  readonly tint: number;
}

export interface DecorPlacement {
  /** En fazla `MAX_TREES`; düşük kademeler baştan `n` tanesini kullanır. */
  readonly trees: readonly DecorItem[];
  readonly rocks: readonly DecorItem[];
}

export function angleDeg(a: Vec3, b: Vec3): number {
  return Math.acos(Math.min(1, Math.max(-1, dot(a, b)))) / DEG_TO_RAD;
}

/** `center`'dan `bearing` yönünde `distRad` kadar giden küre noktası. */
export function offsetPoint(center: Vec3, bearing: number, distRad: number): Vec3 {
  const helper = Math.abs(center.y) < 0.9 ? vec3(0, 1, 0) : vec3(1, 0, 0);
  // Teğet eksenler
  const t1 = normalize(
    vec3(
      helper.y * center.z - helper.z * center.y,
      helper.z * center.x - helper.x * center.z,
      helper.x * center.y - helper.y * center.x,
    ),
  );
  const t2 = vec3(
    center.y * t1.z - center.z * t1.y,
    center.z * t1.x - center.x * t1.z,
    center.x * t1.y - center.y * t1.x,
  );
  const c = Math.cos(distRad);
  const s = Math.sin(distRad);
  const cb = Math.cos(bearing);
  const sb = Math.sin(bearing);
  return vec3(
    center.x * c + (t1.x * cb + t2.x * sb) * s,
    center.y * c + (t1.y * cb + t2.y * sb) * s,
    center.z * c + (t1.z * cb + t2.z * sb) * s,
  );
}

/** Deniz fenerinin çevresinde ağaç/kaya bırakılmayan açısal yarıçap (derece). */
const CLEAR_LIGHTHOUSE_DEG = 2;

/**
 * Dekor yerleşimi (yalnızca render; sim'i etkilemez). `level.planet.seed` ile tohumlanır, aynı
 * bölüm her seferinde aynı sonucu verir. Aday noktalar ada damgalarının içinden seçilir ve şu
 * kurallara uymalıdır:
 *  - `terrain > maxTide + pay` (gelgit hiçbir zaman ulaşamaz; maxTide = cisim genliklerinin toplamı),
 *  - yollara, köylere ve limanlara belirli bir mesafe,
 *  - `avoid` (bölüm sonu değişiklikleri) çevresinde boşluk,
 *  - aynı türden öğeler arasında en az bir aralık (kayalar önce yerleşir; ağaçlar kayalardan kaçınır).
 */
export function computeDecor(
  level: Level,
  terrain: TerrainHeightFn,
  avoid: readonly Vec3[] = [],
): DecorPlacement {
  const islands = level.terrain.filter((s) => s.type === 'island');
  if (islands.length === 0) return { trees: [], rocks: [] };

  const maxTide = level.bodies.reduce((sum, b) => sum + b.amp, 0);
  const minGround = maxTide + DECOR_TIDE_MARGIN;
  const rng = createRng(level.planet.seed ^ 0x5eed1e);

  const net = createPathNetwork(level.paths, terrain);
  const pathPoints: Vec3[] = [...net.nodes];
  for (const e of net.edges) pathPoints.push(...e.samples);
  const villages = (level.villages ?? []).map((v) => latLonToDir(v.at[0], v.at[1]));
  const harbors = (level.harbors ?? []).map((h) => ({
    dir: latLonToDir(h.at[0], h.at[1]),
    clear: h.radius + CLEAR_HARBOR_EXTRA_DEG,
  }));

  const lighthouses = (level.lighthouses ?? []).map((l) => latLonToDir(l.at[0], l.at[1]));

  const placed: Vec3[] = [];
  const centers = islands.map((s) => latLonToDir(s.at[0], s.at[1]));

  const tryPlace = (spacingDeg: number, minScale: number, maxScale: number): DecorItem | null => {
    // Büyük adalar daha çok aday alsın: damga yarıçapıyla orantılı seçim
    let total = 0;
    for (const s of islands) total += s.radius * s.radius;
    let pick = rng.next() * total;
    let idx = 0;
    for (let i = 0; i < islands.length; i += 1) {
      pick -= islands[i]!.radius * islands[i]!.radius;
      if (pick <= 0) {
        idx = i;
        break;
      }
    }
    const stamp = islands[idx]!;
    const dist = Math.sqrt(rng.next()) * stamp.radius * DEG_TO_RAD;
    const dir = offsetPoint(centers[idx]!, rng.range(0, Math.PI * 2), dist);
    const ground = terrain(dir);
    if (ground <= minGround) return null;
    for (const p of pathPoints) if (angleDeg(dir, p) < CLEAR_PATH_DEG) return null;
    for (const v of villages) if (angleDeg(dir, v) < CLEAR_VILLAGE_DEG) return null;
    for (const h of harbors) if (angleDeg(dir, h.dir) < h.clear) return null;
    for (const l of lighthouses) if (angleDeg(dir, l) < CLEAR_LIGHTHOUSE_DEG) return null;
    for (const a of avoid) if (angleDeg(dir, a) < CLEAR_LEGACY_DEG) return null;
    for (const q of placed) if (angleDeg(dir, q) < spacingDeg) return null;
    return {
      dir,
      ground,
      scale: rng.range(minScale, maxScale),
      yaw: rng.range(0, Math.PI * 2),
      tint: rng.next(),
    };
  };

  const rocks: DecorItem[] = [];
  for (let attempt = 0; attempt < 4000 && rocks.length < ROCK_COUNT; attempt += 1) {
    const item = tryPlace(ROCK_SPACING_DEG, 0.7, 1.4);
    if (item) {
      rocks.push(item);
      placed.push(item.dir);
    }
  }
  const trees: DecorItem[] = [];
  for (let attempt = 0; attempt < 20000 && trees.length < MAX_TREES; attempt += 1) {
    const item = tryPlace(TREE_SPACING_DEG, 0.75, 1.2);
    if (item) {
      trees.push(item);
      placed.push(item.dir);
    }
  }
  return { trees, rocks };
}
