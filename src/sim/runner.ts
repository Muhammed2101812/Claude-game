import type { Level } from '../levels/schema';
import type { ShipTuning } from './ship';
import type { TerrainHeightFn } from './terrain';
import { latLonToDir, type Vec3 } from './vec3';
import { createWorld, hashWorld, tickWorld, type WorldStatus } from './world';

/** Ay hedefi anahtar karesi: `tick`'ten itibaren hedef boylam (ekvator, derece). */
export interface MoonKeyframe {
  readonly tick: number;
  readonly lonDeg: number;
}

export interface RunResult {
  readonly status: WorldStatus;
  readonly wonAtTick: number | null;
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

/**
 * Bölümü render olmadan baştan sona oynatır. Tek (ilk) Ay script'le sürülür; diğer cisimler
 * (varsa) hareketsiz kalır. Bölüm kazanılınca veya `maxTicks` dolunca durur.
 * İlk tick'te script'in başlangıç değeri hedef olarak verilir (Ay başlangıç konumundan oraya gider).
 */
export function runLevel(
  level: Level,
  terrain: TerrainHeightFn,
  script: readonly MoonKeyframe[],
  maxTicks: number,
  tuning?: ShipTuning,
): RunResult {
  const world = createWorld(level, terrain, tuning);
  const targets: (Vec3 | null)[] = level.bodies.map(() => null);
  let lastLon: number | null = null;

  for (let t = 0; t < maxTicks && world.status === 'playing'; t += 1) {
    const lon = scriptLonAt(script, t);
    // Hedef yalnızca değiştiğinde gönderilir; `null` = değişmedi
    if (lon !== null && lon !== lastLon) {
      targets[0] = latLonToDir(0, lon);
      lastLon = lon;
    } else {
      targets[0] = null;
    }
    tickWorld(world, { moonTargets: targets }, RUN_DT);
  }

  return {
    status: world.status,
    wonAtTick: world.wonAtTick,
    stars: world.stars,
    moonTravelDeg: world.moonTravelDeg,
    hash: hashWorld(world),
  };
}
