import type { LevelCollectible } from '../levels/schema';
import type { TerrainHeightFn } from './terrain';
import { tideHeight, type TideBody } from './tide';
import { latLonToDir, type Vec3 } from './vec3';

export interface Collectible {
  /** Toplama isteği ve `collect` hedefi bu kimlikle eşleşir (varsayılan: `type`). */
  readonly id: string;
  readonly type: LevelCollectible['type'];
  readonly pos: Vec3;
  /** Deniz tabanının (arazinin) burada yüksekliği; inci tabanda durur. */
  readonly seabed: number;
  collected: boolean;
}

export function createCollectible(spec: LevelCollectible, terrain: TerrainHeightFn): Collectible {
  const pos = latLonToDir(spec.at[0], spec.at[1]);
  return {
    id: spec.id ?? spec.type,
    type: spec.type,
    pos,
    seabed: terrain(pos),
    collected: false,
  };
}

/** Açıkta mı: su yüzeyi tabanın altına indi (`tideHeight − terrain < 0`). */
export function isExposed(item: Collectible, bodies: readonly TideBody[]): boolean {
  return tideHeight(item.pos, bodies) - item.seabed < 0;
}

/**
 * Toplama isteklerini işler: istenen kimlikteki, henüz toplanmamış ve AÇIKTA olan toplanabilir
 * toplanır. Su altındakine gelen istek yok sayılır. Toplanan sayısını döndürür.
 */
export function stepCollectibles(
  items: readonly Collectible[],
  bodies: readonly TideBody[],
  requests: readonly string[] | undefined,
): number {
  if (!requests || requests.length === 0) return 0;
  let n = 0;
  for (let i = 0; i < items.length; i += 1) {
    const item = items[i]!;
    if (item.collected || !requests.includes(item.id)) continue;
    if (isExposed(item, bodies)) {
      item.collected = true;
      n += 1;
    }
  }
  return n;
}
