import type { Level } from '../levels/schema';
import { type CelestialBody, createMoonBody, setBodyTarget, stepBodies } from './bodies';
import { allPrimaryMet, countStars, createGoals, evaluateGoals, type GoalsState } from './goals';
import { type Collectible, createCollectible, stepCollectibles } from './collectibles';
import { createVillage, maxPeakFlood, stepFloods, type Village } from './flood';
import { createPathNetwork, type PathNetwork } from './paths';
import { createHarbor, type Harbor, stepHarbors } from './harbor';
import { createShip, stepShips, DEFAULT_SHIP_TUNING, type Ship, type ShipTuning } from './ship';
import type { TerrainHeightFn } from './terrain';
import { createVillagers, stepVillagers, type Villager } from './villager';
import { cross, dot, length, type Vec3 } from './vec3';

export type WorldStatus = 'playing' | 'won' | 'lost';

/** Kaybetme nedeni (şimdilik yalnızca sel). */
export interface LostReason {
  readonly type: 'flood';
  readonly villageIndex: number;
}

export interface World {
  /** Bu zamana kadar işlenmiş tick sayısı. Zaman yalnızca `tick × dt` (duvar saati yok). */
  tick: number;
  readonly bodies: CelestialBody[];
  readonly ships: Ship[];
  readonly harbors: readonly Harbor[];
  /** Yol ağı (yoksa boş) ve köylüler. */
  readonly paths: PathNetwork;
  readonly villagers: Villager[];
  /**
   * Köylü grubu başına yola çıkış izni (1 = serbest). `startsAfter` koşulu olmayan gruplar hep 1;
   * koşullu gruplar koşul sağlanınca 1 olur. Her tick yeniden hesaplanır (koşullar kalıcıdır).
   */
  readonly groupReleased: Uint8Array;
  readonly villages: Village[];
  readonly collectibles: Collectible[];
  /** Bölüm boyunca herhangi bir köyün ulaştığı en yüksek sel sayacı (`noFlood`). */
  peakFlood: number;
  readonly goals: GoalsState;
  /** Oyuncunun verdiği HEDEF yönün toplam açısal yolu (derece); gecikmeli yönün değil. */
  moonTravelDeg: number;
  status: WorldStatus;
  /** Kaybedildiği tick ve nedeni; kaybedilene kadar null. */
  lostAtTick: number | null;
  lostReason: LostReason | null;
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
  /** Bu tick toplanmak istenen toplanabilir kimlikleri (oyuncunun dokunuşu). Açıkta değilse yok sayılır. */
  readonly collect?: readonly string[];
}

export function createWorld(
  level: Level,
  terrain: TerrainHeightFn,
  tuning: ShipTuning = DEFAULT_SHIP_TUNING,
): World {
  const paths = createPathNetwork(level.paths, terrain);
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
    paths,
    villagers: createVillagers(level.villagers, paths),
    groupReleased: new Uint8Array(level.villagers?.length ?? 0).fill(1),
    villages: (level.villages ?? []).map(createVillage),
    collectibles: (level.collectibles ?? []).map((c) => createCollectible(c, terrain)),
    peakFlood: 0,
    goals: createGoals(level),
    moonTravelDeg: 0,
    status: 'playing',
    lostAtTick: null,
    lostReason: null,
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
 * Köylü gruplarının `startsAfter` koşullarını değerlendirir. `shipsDocked`: tüm gemiler yanaştı;
 * `previousGroup`: önceki grubun tüm köylüleri vardı. Her iki koşul da kalıcıdır (yanaşma ve varış
 * geri alınmaz), bu yüzden her tick yeniden hesaplamak yeterlidir.
 */
function updateGroupGates(world: World): void {
  const specs = world.level.villagers;
  if (!specs) return;
  for (let g = 0; g < specs.length; g += 1) {
    const cond = specs[g]!.startsAfter;
    if (cond === 'shipsDocked') {
      let all = world.ships.length > 0;
      for (let i = 0; all && i < world.ships.length; i += 1) {
        if (world.ships[i]!.state !== 'docked') all = false;
      }
      world.groupReleased[g] = all ? 1 : 0;
    } else if (cond === 'previousGroup' && g > 0) {
      let all = true;
      for (let i = 0; all && i < world.villagers.length; i += 1) {
        const v = world.villagers[i]!;
        if (v.group === g - 1 && v.state !== 'arrived') all = false;
      }
      world.groupReleased[g] = all ? 1 : 0;
    }
  }
}

/**
 * Dünyayı bir sabit adım ilerletir. Sıra sabittir:
 *   1. girdi   – Ay hedefleri işlenir, `moonTravelDeg` birikir
 *   2. cisimler – `stepBodies` (gecikmeli yön/genlik)
 *   3. gemiler  – `stepShips`
 *   4. limanlar – `stepHarbors`
 *   5. köylüler – grup koşulları, `stepVillagers` (yol ağı, rota, yürüme/geri kaçma)
 *   6. sel      – `stepFloods` → kaybetme (yalnızca oyun sürerken)
 *   7. toplanabilirler – `stepCollectibles` (girdideki `collect` istekleri)
 *   8. hedefler – `evaluateGoals` → kazanma (kaybetme aynı tick'te öncelikli)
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

  // 5. Köylüler (sonuç dondurulduktan sonra da animasyon için sürer)
  updateGroupGates(world);
  stepVillagers(world.villagers, world.paths, world.bodies, world.terrain, dt, world.groupReleased);

  // 6. Sel: sayaç dolan köy kaybedilir; sonuç dondurulur (kaybetme kazanmaya göre öncelikli)
  if (world.status === 'playing') {
    const lost = stepFloods(world.villages, world.bodies, dt);
    world.peakFlood = maxPeakFlood(world.villages);
    if (lost >= 0) {
      world.status = 'lost';
      world.lostAtTick = world.tick;
      world.lostReason = { type: 'flood', villageIndex: lost };
    }
  }

  // 7. Toplanabilirler (sonuç dondurulduktan sonra toplama yok)
  if (world.status === 'playing') {
    stepCollectibles(world.collectibles, world.bodies, input.collect);
  }

  // 8. Hedefler: kazanıldığı tick'te sonuç dondurulur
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
    String(world.lostAtTick),
    world.lostReason ? `${world.lostReason.type}:${world.lostReason.villageIndex}` : 'null',
  ];
  for (const b of world.bodies) {
    parts.push(
      `b:${fv(b.dir)}|${fv(b.vel)}|${fv(b.target)}|${f(b.amp)}|${f(b.targetAmp)}|${f(b.ampVel)}`,
    );
  }
  for (const s of world.ships) {
    parts.push(`s:${fv(s.pos)}|${fv(s.vel)}|${f(s.heading)}|${s.state}|${s.dockedAt}`);
  }
  for (const v of world.villagers) {
    parts.push(
      `vr:${fv(v.pos)}|${v.state}|${v.node}|${v.edge}|${f(v.progressDeg)}|${f(v.holdoff)}`,
    );
  }
  for (const v of world.villages) {
    parts.push(`v:${f(v.floodLevel)}|${f(v.peakFlood)}`);
  }
  for (const c of world.collectibles) {
    parts.push(`c:${c.id}|${c.collected ? 1 : 0}`);
  }
  for (const g of [...world.goals.primary, ...world.goals.stars]) {
    parts.push(`g:${g.met ? 1 : 0}`);
  }
  return parts.join(';');
}
