import { createRng } from '../../core/rng';
import type { Level } from '../../levels/schema';
import { createPathNetwork } from '../../sim/paths';
import type { TerrainHeightFn } from '../../sim/terrain';
import { DEG_TO_RAD, latLonToDir, type Vec3 } from '../../sim/vec3';
import { angleDeg, offsetPoint } from './decorPlacement';

/**
 * Bölüm sonu sahneleri (docs/01 §8): bir bölüm kazanılınca gezegende kalıcı küçük bir değişiklik
 * olur. Değişiklikler oyuncu ilerlemesinden (kazanılan bölüm kimlikleri) türetilir, bölüm
 * verisinde tutulmaz; her bölümde, o bölümün karasına deterministik biçimde yerleşir. Karası
 * olmayan bölümlerde (ör. 1-1) görünür değişiklik yoktur. Yalnızca render; sim'i etkilemez.
 */

export type LegacyReward = 'house' | 'window' | 'lighthouse' | 'lanterns' | 'festival';
export type LegacyKind = 'house' | 'lighthouse' | 'lanterns' | 'festival';

export interface LegacyItem {
  /** Bu öğeyi en son değiştiren bölümün kimliği (ev ilk yapıldığında ya da penceresi yandığında). */
  source: string;
  readonly kind: LegacyKind;
  readonly dir: Vec3;
  /** Yerleştirildiği noktadaki arazi yüksekliği (gelgit genliği birimi). */
  readonly ground: number;
  /** Yerel yön (radyan). */
  readonly yaw: number;
  /** Evin penceresi yanıyor mu? */
  lit: boolean;
}

/** Tüm bölüm yuvaları, oyun sırasıyla (`levelSelect.CHAPTER_SLOT_COUNTS` ile aynı). */
const SLOT_COUNTS: readonly (readonly [number, number])[] = [
  [1, 8],
  [2, 10],
];
export const LEGACY_LEVEL_IDS: readonly string[] = SLOT_COUNTS.flatMap(([chapter, count]) =>
  Array.from({ length: count }, (_, i) => `${chapter}-${i + 1}`),
);

/**
 * Bölüm başına ödül: 1-8 sonunda fener yanar, 2-5 sonunda köy meydanında fenerler, 2-10 sonunda
 * (bölümün finali) büyük fener festivali; diğerlerinde tek sayılı bölümler yeni bir ev, çift
 * sayılılar bir evin penceresini yakar.
 */
export function rewardOf(levelId: string): LegacyReward {
  if (levelId === '1-8') return 'lighthouse';
  if (levelId === '2-5') return 'lanterns';
  if (levelId === '2-10') return 'festival';
  const n = Number(levelId.split('-')[1]);
  return Number.isFinite(n) && n % 2 === 0 ? 'window' : 'house';
}

/**
 * Yerleşim için en düşük arazi yüksekliği, en yüksek gelgitin (cisim genliklerinin toplamı) bu oranıdır.
 * Bölüm adaları ~1.0 yüksekliğinde olduğundan ağaç eşiği (tepe + pay) hiçbirine uymaz; evler adanın
 * tepesine kurulur ve yalnızca Ay tam tepedeyken (en yüksek gelgit) ayak izi hafifçe ıslanabilir.
 */
export const LEGACY_MIN_GROUND_FRACTION = 0.9;

/** Öğelerin arasında bırakılan en az açı (derece) ve öbür yapılara uzaklıklar. */
export const LEGACY_SPACING_DEG = 4;
/** Festival alanı büyüktür: diğer öğelerden bu kadar uzak durur. */
export const FESTIVAL_SPACING_DEG = 9;
const CLEAR_PATH_DEG = 3;
const CLEAR_VILLAGE_DEG = 8;
const CLEAR_HARBOR_EXTRA_DEG = 3;
const CLEAR_LIGHTHOUSE_DEG = 4;
const ATTEMPTS = 600;

interface Spot {
  readonly dir: Vec3;
  readonly ground: number;
  readonly yaw: number;
}

/**
 * Bölümün karasında, gelgitin ulaşamayacağı, yol/köy/liman/fenerden uzak, `taken` noktalarından
 * en az `LEGACY_SPACING_DEG` açıda bir nokta bulur. `nearVillage`: önce ilk köyün 8–15° çevresi denenir.
 */
function findSpot(
  level: Level,
  terrain: TerrainHeightFn,
  source: string,
  taken: readonly Vec3[],
  nearVillage: boolean,
  spacingDeg: number = LEGACY_SPACING_DEG,
): Spot | null {
  const islands = level.terrain.filter((s) => s.type === 'island');
  if (islands.length === 0) return null;
  const maxTide = level.bodies.reduce((sum, b) => sum + b.amp, 0);
  const minGround = maxTide * LEGACY_MIN_GROUND_FRACTION;
  const rng = createRng(level.planet.seed ^ 0x1e6ac1 ^ hashId(source));

  const net = createPathNetwork(level.paths, terrain);
  const pathPoints: Vec3[] = [...net.nodes];
  for (const e of net.edges) pathPoints.push(...e.samples);
  const villages = (level.villages ?? []).map((v) => latLonToDir(v.at[0], v.at[1]));
  const harbors = (level.harbors ?? []).map((h) => ({
    dir: latLonToDir(h.at[0], h.at[1]),
    clear: h.radius + CLEAR_HARBOR_EXTRA_DEG,
  }));
  const lighthouses = (level.lighthouses ?? []).map((l) => latLonToDir(l.at[0], l.at[1]));
  const centers = islands.map((s) => latLonToDir(s.at[0], s.at[1]));
  const village = villages[0];

  const accept = (dir: Vec3): Spot | null => {
    const ground = terrain(dir);
    if (ground <= minGround) return null;
    for (const p of pathPoints) if (angleDeg(dir, p) < CLEAR_PATH_DEG) return null;
    for (const v of villages) if (angleDeg(dir, v) < CLEAR_VILLAGE_DEG) return null;
    for (const h of harbors) if (angleDeg(dir, h.dir) < h.clear) return null;
    for (const l of lighthouses) if (angleDeg(dir, l) < CLEAR_LIGHTHOUSE_DEG) return null;
    for (const q of taken) if (angleDeg(dir, q) < spacingDeg) return null;
    return { dir, ground, yaw: rng.range(0, Math.PI * 2) };
  };

  if (nearVillage && village) {
    for (let i = 0; i < ATTEMPTS; i += 1) {
      const dist = rng.range(CLEAR_VILLAGE_DEG, 15) * DEG_TO_RAD;
      const spot = accept(offsetPoint(village, rng.range(0, Math.PI * 2), dist));
      if (spot) return spot;
    }
  }
  let total = 0;
  for (const s of islands) total += s.radius * s.radius;
  for (let i = 0; i < ATTEMPTS * 4; i += 1) {
    let pick = rng.next() * total;
    let idx = 0;
    for (let k = 0; k < islands.length; k += 1) {
      pick -= islands[k]!.radius * islands[k]!.radius;
      if (pick <= 0) {
        idx = k;
        break;
      }
    }
    const dist = Math.sqrt(rng.next()) * islands[idx]!.radius * DEG_TO_RAD;
    const spot = accept(offsetPoint(centers[idx]!, rng.range(0, Math.PI * 2), dist));
    if (spot) return spot;
  }
  return null;
}

function hashId(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i += 1) {
    h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  }
  return h >>> 0;
}

/**
 * Kazanılan bölümlerin bu bölümdeki kalıcı değişiklikleri. Yer, bölümün tüm yuvaları sırayla
 * hesaplanarak belirlenir ve kazanılmış olsun olmasın aynı kalır (kazanma sırası konumu değiştirmez);
 * yalnızca kazanılanlar döndürülür. Karası olmayan bölümde boş liste.
 */
export function computeLegacy(
  level: Level,
  terrain: TerrainHeightFn,
  cleared: ReadonlySet<string>,
): LegacyItem[] {
  const spots = new Map<string, Spot>();
  const taken: Vec3[] = [];
  for (const id of LEGACY_LEVEL_IDS) {
    // Pencere ödülünün kendi yeri yoktur: mevcut bir evi yakar (ev yoksa görünür değişiklik olmaz).
    if (rewardOf(id) === 'window') continue;
    const reward = rewardOf(id);
    const spot = findSpot(
      level,
      terrain,
      id,
      taken,
      reward === 'lanterns' || reward === 'festival',
      reward === 'festival' ? FESTIVAL_SPACING_DEG : LEGACY_SPACING_DEG,
    );
    if (!spot) continue;
    spots.set(id, spot);
    taken.push(spot.dir);
  }

  const items: LegacyItem[] = [];
  for (const id of LEGACY_LEVEL_IDS) {
    if (!cleared.has(id)) continue;
    const reward = rewardOf(id);
    if (reward === 'window') {
      // Yanan pencere: en son yapılan, penceresi yanmayan evde.
      let target: LegacyItem | undefined;
      for (const it of items) if (it.kind === 'house' && !it.lit) target = it;
      if (target) {
        target.lit = true;
        target.source = id;
      }
      continue;
    }
    const spot = spots.get(id);
    if (!spot) continue;
    const kind: LegacyKind = reward;
    items.push({
      source: id,
      kind,
      dir: spot.dir,
      ground: spot.ground,
      yaw: spot.yaw,
      lit: reward !== 'house',
    });
  }
  return items;
}

/** Birim yönün [enlem, boylam] karşılığı (derece); fener görselini bölüm verisi biçiminde beslemek için. */
export function legacyLatLon(dir: Vec3): [number, number] {
  return [
    (Math.asin(Math.max(-1, Math.min(1, dir.y))) * 180) / Math.PI,
    (Math.atan2(dir.z, dir.x) * 180) / Math.PI,
  ];
}
