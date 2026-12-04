import type { Level } from '../levels/schema';
import { type CelestialBody, createMoonBody, setBodyTarget, stepBodies } from './bodies';
import { allPrimaryMet, countStars, createGoals, evaluateGoals, type GoalsState } from './goals';
import { createHarbor, type Harbor, stepHarbors } from './harbor';
import { createShip, stepShips, DEFAULT_SHIP_TUNING, type Ship, type ShipTuning } from './ship';
import type { TerrainHeightFn } from './terrain';
import { cross, dot, length, type Vec3 } from './vec3';

export type WorldStatus = 'playing' | 'won';

export interface World {
  /** Bu zamana kadar işlenmiş tick sayısı. Zaman yalnızca `tick × dt` (duvar saati yok). */
  tick: number;
  readonly bodies: CelestialBody[];
  readonly ships: Ship[];
  readonly harbors: readonly Harbor[];
  readonly goals: GoalsState;
  /** Oyuncunun verdiği HEDEF yönün toplam açısal yolu (derece); gecikmeli yönün değil. */
  moonTravelDeg: number;
  status: WorldStatus;
  /** Kazanıldığı tick; kazanılana kadar null. */
  wonAtTick: number | null;
  /** Kazanıldığı anda dondurulan yıldız sayısı; kazanılana kadar null. */
  stars: number | null;
  /** Arazi (tek kaynak). Sim durumunun parçası değildir, hash'e girmez. */
  readonly terrain: TerrainHeightFn;
  /** Gemi fiziği ayarları (canlı değiştirilebilir). */
  tuning: ShipTuning;
  readonly level: Level;
}

export interface WorldInput {
  /** Cisim başına bu tick'in hedef yönü; `null` = değişmedi. Dizi indeksi `bodies` indeksidir. */
  readonly moonTargets: readonly (Vec3 | null)[];
}

export function createWorld(
  level: Level,
  terrain: TerrainHeightFn,
  tuning: ShipTuning = DEFAULT_SHIP_TUNING,
): World {
  return {
    tick: 0,
    bodies: level.bodies.map((b, i) =>
      createMoonBody({
        id: `moon${i}`,
        startLonDeg: b.start ?? 0,
        amp: b.amp,
        response: b.response,
        orbit: b.orbit,
      }),
    ),
    ships: level.ships.map(createShip),
    harbors: level.harbors.map(createHarbor),
    goals: createGoals(level),
    moonTravelDeg: 0,
    status: 'playing',
    wonAtTick: null,
    stars: null,
    terrain,
    tuning,
    level,
  };
}

/** İki birim vektör arasındaki açı (radyan); küçük açılarda da kararlı. */
function angleBetween(a: Vec3, b: Vec3): number {
  return Math.atan2(length(cross(a, b)), dot(a, b));
}

/**
 * Dünyayı bir sabit adım ilerletir. Sıra sabittir:
 *   1. girdi   – Ay hedefleri işlenir, `moonTravelDeg` birikir
 *   2. cisimler – `stepBodies` (gecikmeli yön/genlik)
 *   3. gemiler  – `stepShips`
 *   4. limanlar – `stepHarbors`
 *   5. hedefler – `evaluateGoals` → kazanma
 * `tick` sayacı fonksiyonun başında artar.
 * Kazanıldıktan sonra fizik sürer (animasyon için) ama hedefler ve sonuç dondurulmuştur.
 */
export function tickWorld(world: World, input: WorldInput, dt: number): void {
  world.tick += 1; // bu tick artık işleniyor: wonAtTick = işlenen tick sayısı

  // 1. Girdi
  const n = Math.min(world.bodies.length, input.moonTargets.length);
  for (let i = 0; i < n; i += 1) {
    const t = input.moonTargets[i];
    if (t === null || t === undefined) continue;
    const body = world.bodies[i]!;
    const before = body.target;
    setBodyTarget(body, t);
    world.moonTravelDeg += (angleBetween(before, body.target) * 180) / Math.PI;
  }

  // 2. Cisimler
  stepBodies(world.bodies, dt);

  // 3. Gemiler (sürüklenme, kıyı, gemi–gemi çarpışması)
  stepShips(world.ships, world.bodies, world.terrain, world.tuning, dt);

  // 4. Limanlar (yanaşma ve merkeze çekilme)
  stepHarbors(world.ships, world.harbors, dt);

  // 5. Hedefler: kazanıldığı tick'te sonuç dondurulur
  if (world.status === 'playing') {
    evaluateGoals(world.goals, world);
    if (allPrimaryMet(world.goals)) {
      world.status = 'won';
      world.wonAtTick = world.tick;
      world.stars = countStars(world.goals);
    }
  }
}

const f = (x: number): string => x.toFixed(9);
const fv = (v: Vec3): string => `${f(v.x)},${f(v.y)},${f(v.z)}`;

/** Determinizm testleri için tüm durumun sabit sıralı özeti (sayılar `toFixed(9)`). */
export function hashWorld(world: World): string {
  const parts: string[] = [
    `t${world.tick}`,
    world.status,
    String(world.wonAtTick),
    String(world.stars),
    f(world.moonTravelDeg),
  ];
  for (const b of world.bodies) {
    parts.push(
      `b:${fv(b.dir)}|${fv(b.vel)}|${fv(b.target)}|${f(b.amp)}|${f(b.targetAmp)}|${f(b.ampVel)}`,
    );
  }
  for (const s of world.ships) {
    parts.push(`s:${fv(s.pos)}|${fv(s.vel)}|${f(s.heading)}|${s.state}|${s.dockedAt}`);
  }
  for (const g of [...world.goals.primary, ...world.goals.stars]) {
    parts.push(`g:${g.met ? 1 : 0}`);
  }
  return parts.join(';');
}
