import type { LevelShip } from '../levels/schema';
import type { CelestialBody } from './bodies';
import { type TerrainHeightFn, terrainGradient } from './terrain';
import { tideGradient, tideHeight, tideRate } from './tide';
import {
  add,
  cross,
  DEG_TO_RAD,
  dot,
  latLonToDir,
  length,
  normalize,
  projectOnTangent,
  scale,
  sub,
  type Vec3,
  vec3,
} from './vec3';

export type ShipState = 'floating' | 'grounded' | 'docked';

/** Sürüklenme modeli (A/B, docs/04 risk tablosu). */
export type DriftModel = 'gradient' | 'current';

/** Gemi fiziği parametreleri tek yerde; F2.2'de lil-gui'ye bağlanacak. */
export interface ShipTuning {
  readonly model: DriftModel;
  /** Sürüklenme ivmesi katsayısı (rad/s² / sürüklenme birimi). */
  readonly kDrift: number;
  /** Doğrusal sönüm (1/s). */
  readonly kDamp: number;
  /** En yüksek teğet hız (rad/s). */
  readonly maxSpeed: number;
}

export const DEFAULT_SHIP_TUNING: ShipTuning = {
  model: 'gradient',
  // Tepe noktasında doğal frekans √(3·kDrift) ≈ 1.2 rad/s, sönüm ≈ kritik: gemi ~30°'yi
  // birkaç saniyede kat eder ve tepede salınmadan durur.
  kDrift: 0.5,
  kDamp: 2.5,
  maxSpeed: 0.5,
};

export interface Ship {
  /** Birim yön vektörü (gezegen yüzeyinde konum). */
  pos: Vec3;
  /** Yüzeye teğet hız (rad/s). */
  vel: Vec3;
  /** Render için baş yönü: yerel kuzeyden doğuya radyan. */
  heading: number;
  state: ShipState;
  /** Yüzmek için gereken en az su derinliği. */
  readonly draft: number;
  /** Çarpışma yarıçapı (derece). */
  readonly radius: number;
  /** Yanaştığı limanın indeksi; yanaşmadıysa -1. */
  dockedAt: number;
}

export const DEFAULT_SHIP_RADIUS_DEG = 1.5;

export function createShip(spec: LevelShip): Ship {
  return {
    pos: latLonToDir(spec.at[0], spec.at[1]),
    vel: vec3(0, 0, 0),
    heading: 0,
    state: 'floating',
    draft: spec.draft,
    radius: spec.radius ?? DEFAULT_SHIP_RADIUS_DEG,
    dockedAt: -1,
  };
}

export function shipRadiusRad(ship: Ship): number {
  return ship.radius * DEG_TO_RAD;
}

/** Yüzeydeki bir noktada skaler alanın gradyanı için sonlu fark adımı (radyan). */
const GRADIENT_EPS = 1e-3;
/** Hız bu değerin altındaysa baş yönü güncellenmez (rad/s). */
const HEADING_MIN_SPEED = 1e-3;
/** Gemi–gemi itmesi için ardışık çözüm sayısı. */
const COLLISION_ITERATIONS = 2;

const ZERO: Vec3 = vec3(0, 0, 0);

/** Birim küre üzerinde p'den dir (teğet) yönünde `angle` radyan jeodezik adım. */
function advance(p: Vec3, dir: Vec3, angle: number): Vec3 {
  return normalize(add(scale(p, Math.cos(angle)), scale(dir, Math.sin(angle))));
}

function angleBetween(a: Vec3, b: Vec3): number {
  return Math.atan2(length(cross(a, b)), dot(a, b));
}

/** Gemi başına su derinliği: `tideHeight(p) − terrain(p)`. */
export function shipDepth(
  p: Vec3,
  bodies: readonly CelestialBody[],
  terrain: TerrainHeightFn,
): number {
  return tideHeight(p, bodies) - terrain(p);
}

/** Yerel kuzeyden doğuya radyan cinsinden baş yönü. */
function headingOf(p: Vec3, v: Vec3): number {
  const east = normalize(cross(vec3(0, 1, 0), p));
  const north = cross(p, east);
  return Math.atan2(dot(v, east), dot(v, north));
}

/** Sürüklenme vektörü (yüzeye teğet), seçili modele göre. */
function driveAt(p: Vec3, bodies: readonly CelestialBody[], tuning: ShipTuning): Vec3 {
  if (tuning.model === 'gradient') {
    return tideGradient(p, bodies);
  }
  // 'current': su en hızlı yükseldiği yere doğru akar → ∇(dh/dt), sonlu farkla
  return terrainGradient((q) => tideRate(q, bodies), p, GRADIENT_EPS);
}

/**
 * Kıyı kontrolü için gradyan: derinliğin azaldığı yön (karaya/sığlığa doğru) = −∇(derinlik).
 * Derinlik = gelgit − arazi olduğundan arazi gradyanını ve çekilen suyu birlikte kapsar.
 */
function shoreDirection(p: Vec3, bodies: readonly CelestialBody[], terrain: TerrainHeightFn): Vec3 {
  const land = terrainGradient(terrain, p, GRADIENT_EPS);
  const water = tideGradient(p, bodies);
  return sub(land, water);
}

/**
 * Tek geminin bir tick'lik hareketi (çarpışma hariç). `docked` gemiler dokunulmaz.
 */
export function stepShip(
  ship: Ship,
  bodies: readonly CelestialBody[],
  terrain: TerrainHeightFn,
  tuning: ShipTuning,
  dt: number,
): void {
  if (ship.state === 'docked') return;

  // 1-2. Derinlik: sığsa karaya oturur, yeterince su gelince kendiliğinden yüzer.
  const depth = shipDepth(ship.pos, bodies, terrain);
  if (depth < ship.draft) {
    ship.state = 'grounded';
    ship.vel = ZERO;
    return;
  }
  ship.state = 'floating';

  // 3. Hız: v += (kDrift·drive − kDamp·v)·dt, teğete izdüşüm, maxSpeed sınırı
  const drive = driveAt(ship.pos, bodies, tuning);
  let vel = vec3(
    ship.vel.x + (tuning.kDrift * drive.x - tuning.kDamp * ship.vel.x) * dt,
    ship.vel.y + (tuning.kDrift * drive.y - tuning.kDamp * ship.vel.y) * dt,
    ship.vel.z + (tuning.kDrift * drive.z - tuning.kDamp * ship.vel.z) * dt,
  );
  vel = projectOnTangent(vel, ship.pos);
  const speed = length(vel);
  if (speed > tuning.maxSpeed) {
    vel = scale(vel, tuning.maxSpeed / speed);
  }

  // Aday konum (jeodezik adım) ve kıyı kontrolü
  let moveDir = vel;
  let candidate = normalize(add(ship.pos, scale(vel, dt)));
  if (shipDepth(candidate, bodies, terrain) < ship.draft) {
    // Kayma: hızın kıyıya doğru bileşenini çıkar, adımı bir kez tekrar dene.
    const shore = projectOnTangent(shoreDirection(candidate, bodies, terrain), ship.pos);
    const shoreLen = length(shore);
    let slid = vel;
    if (shoreLen > 1e-9) {
      const n = scale(shore, 1 / shoreLen);
      slid = sub(vel, scale(n, Math.max(0, dot(vel, n))));
    }
    const retry = normalize(add(ship.pos, scale(slid, dt)));
    if (shipDepth(retry, bodies, terrain) < ship.draft) {
      // Hâlâ olmuyor: yerinde dur. `grounded` olmaz; yalnızca su çekilince olur.
      ship.vel = ZERO;
      return;
    }
    vel = slid;
    moveDir = slid;
    candidate = retry;
  }

  ship.pos = candidate;
  ship.vel = projectOnTangent(vel, candidate);
  if (length(moveDir) > HEADING_MIN_SPEED) {
    ship.heading = headingOf(candidate, moveDir);
  }
}

/**
 * Basit açısal daire itmesi: üst üste binen çifti simetrik ayırır (biri karadaysa yalnızca diğeri
 * hareket eder) ve birbirine yaklaşan hız bileşenini siler. Çiftler indeks sırasıyla çözülür.
 */
export function resolveShipCollisions(
  ships: readonly Ship[],
  bodies: readonly CelestialBody[],
  terrain: TerrainHeightFn,
): void {
  for (let iter = 0; iter < COLLISION_ITERATIONS; iter += 1) {
    for (let i = 0; i < ships.length; i += 1) {
      const a = ships[i]!;
      if (a.state === 'docked') continue;
      for (let j = i + 1; j < ships.length; j += 1) {
        const b = ships[j]!;
        if (b.state === 'docked') continue;

        const minDist = (a.radius + b.radius) * DEG_TO_RAD;
        const dist = angleBetween(a.pos, b.pos);
        if (dist >= minDist) continue;

        const overlap = minDist - dist;
        // a'dan b'ye teğet yön; tam üst üste ise indekse bağlı deterministik yön
        let toB = projectOnTangent(b.pos, a.pos);
        if (length(toB) < 1e-9) {
          toB = cross(vec3(0, 1, 0), a.pos);
          if (length(toB) < 1e-9) toB = vec3(0, 0, 1);
        }
        toB = normalize(toB);
        const toA = normalize(projectOnTangent(a.pos, b.pos));
        const aFixed = a.state === 'grounded';
        const bFixed = b.state === 'grounded';
        if (aFixed && bFixed) continue;
        const share = aFixed || bFixed ? 1 : 0.5;

        if (!aFixed) pushShip(a, toB, -overlap * share, bodies, terrain);
        if (!bFixed) pushShip(b, toA, -overlap * share, bodies, terrain);

        // Yaklaşma hızını sil
        a.vel = removeApproach(a.vel, toB);
        b.vel = removeApproach(b.vel, toA);
      }
    }
  }
}

/** `toward` yönündeki (diğer gemiye doğru) pozitif hız bileşenini çıkarır. */
function removeApproach(vel: Vec3, toward: Vec3): Vec3 {
  return sub(vel, scale(toward, Math.max(0, dot(vel, toward))));
}

/** Gemiyi `dir` yönünde (negatif açı = ters yön) iter; adım kıyıya düşüyorsa iptal eder. */
function pushShip(
  ship: Ship,
  dir: Vec3,
  angle: number,
  bodies: readonly CelestialBody[],
  terrain: TerrainHeightFn,
): void {
  const next = advance(ship.pos, dir, angle);
  if (shipDepth(next, bodies, terrain) < ship.draft) return;
  ship.pos = next;
  ship.vel = projectOnTangent(ship.vel, next);
}

/** Tüm gemileri indeks sırasıyla ilerletir, sonra gemi–gemi çarpışmasını çözer. */
export function stepShips(
  ships: readonly Ship[],
  bodies: readonly CelestialBody[],
  terrain: TerrainHeightFn,
  tuning: ShipTuning,
  dt: number,
): void {
  for (let i = 0; i < ships.length; i += 1) {
    stepShip(ships[i]!, bodies, terrain, tuning, dt);
  }
  resolveShipCollisions(ships, bodies, terrain);
}
