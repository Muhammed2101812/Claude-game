import type { Level } from '../levels/schema';
import type { ShipTuning } from './ship';
import type { TerrainHeightFn } from './terrain';
import { latLonToDir, type Vec3 } from './vec3';
import { countArrived } from './villager';
import { createWorld, hashWorld, type LostReason, tickWorld, type WorldStatus } from './world';

/** Ay hedefi anahtar karesi: `tick`'ten itibaren hedef boylam (ekvator, derece). */
export interface MoonKeyframe {
  readonly tick: number;
  readonly lonDeg: number;
}

/** Toplama olayı: `tick`'te kimliği `collect` olan toplanabilir toplanmak istenir. */
export interface CollectEvent {
  readonly tick: number;
  readonly collect: string;
}

/** Script adımı: Ay anahtar karesi veya toplama olayı. */
export type ScriptStep = MoonKeyframe | CollectEvent;

export interface RunResult {
  readonly status: WorldStatus;
  readonly wonAtTick: number | null;
  readonly lostAtTick: number | null;
  readonly lostReason: LostReason | null;
  /** Koşu sonunda varmış köylü sayısı ve toplanan toplanabilir kimlikleri. */
  readonly villagersArrived: number;
  readonly collected: readonly string[];
  readonly stars: number | null;
  readonly moonTravelDeg: number;
  readonly hash: string;
}

/** Headless koşucunun sabit adımı; `core/loop.ts`'teki SIM_DT ile aynıdır. */
export const RUN_DT = 1 / 60;

/**
 * Anahtar kare dizisinden tick'teki hedef boylamı hesaplar: kareler arası lineer interpolasyon,
 * ilk kareden önce ilk değer, son kareden sonra son değer. `script` tick'e göre sıralı olmalıdır.
 */
export function scriptLonAt(script: readonly MoonKeyframe[], tick: number): number | null {
  if (script.length === 0) return null;
  const first = script[0]!;
  if (tick <= first.tick) return first.lonDeg;
  for (let i = 1; i < script.length; i += 1) {
    const b = script[i]!;
    if (tick <= b.tick) {
      const a = script[i - 1]!;
      const span = b.tick - a.tick;
      return span <= 0 ? b.lonDeg : a.lonDeg + ((b.lonDeg - a.lonDeg) * (tick - a.tick)) / span;
    }
  }
  return script[script.length - 1]!.lonDeg;
}

function isCollectEvent(step: ScriptStep): step is CollectEvent {
  return 'collect' in step;
}

/**
 * Bölümü render olmadan baştan sona oynatır. Tek (ilk) Ay script'le sürülür; diğer cisimler
 * (varsa) hareketsiz kalır. Script `{ tick, lonDeg }` Ay anahtar karelerini ve
 * `{ tick, collect: id }` toplama olaylarını karışık içerebilir. Bölüm kazanılınca, kaybedilince
 * veya `maxTicks` dolunca durur.
 * İlk tick'te script'in başlangıç değeri hedef olarak verilir (Ay başlangıç konumundan oraya gider).
 */
export function runLevel(
  level: Level,
  terrain: TerrainHeightFn,
  script: readonly ScriptStep[],
  maxTicks: number,
  tuning?: ShipTuning,
): RunResult {
  const world = createWorld(level, terrain, tuning);
  const keyframes: MoonKeyframe[] = [];
  const events: CollectEvent[] = [];
  for (const step of script) {
    if (isCollectEvent(step)) events.push(step);
    else keyframes.push(step);
  }
  const requests: string[] = [];
  const targets: (Vec3 | null)[] = level.bodies.map(() => null);
  let lastLon: number | null = null;

  for (let t = 0; t < maxTicks && world.status === 'playing'; t += 1) {
    const lon = scriptLonAt(keyframes, t);
    // Hedef yalnızca değiştiğinde gönderilir; `null` = değişmedi
    if (lon !== null && lon !== lastLon) {
      targets[0] = latLonToDir(0, lon);
      lastLon = lon;
    } else {
      targets[0] = null;
    }
    requests.length = 0;
    for (const e of events) {
      if (e.tick === t) requests.push(e.collect);
    }
    tickWorld(world, { moonTargets: targets, collect: requests }, RUN_DT);
  }

  return {
    status: world.status,
    wonAtTick: world.wonAtTick,
    lostAtTick: world.lostAtTick,
    lostReason: world.lostReason,
    villagersArrived: countArrived(world.villagers),
    collected: world.collectibles.filter((c) => c.collected).map((c) => c.id),
    stars: world.stars,
    moonTravelDeg: world.moonTravelDeg,
    hash: hashWorld(world),
  };
}
