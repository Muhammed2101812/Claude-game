import type { LevelVillage } from '../levels/schema';
import { tideHeight, type TideBody } from './tide';
import { latLonToDir, type Vec3 } from './vec3';

/** `noFlood` yıldızı: hiçbir köyün sel sayacı bu eşiği aşmamalı. */
export const NO_FLOOD_THRESHOLD = 0.5;

/** Kuruyken sayaç, dolma hızının bu katıyla (yani yarısı) boşalır. */
export const FLOOD_DRAIN_FACTOR = 0.5;

export interface Village {
  readonly pos: Vec3;
  /** Taban yüksekliği (gelgit genliği biriminde); su bunu aşınca sayaç dolar. */
  readonly base: number;
  /** Su sürekli `base` üstündeyken sayacın dolması için gereken süre (sn). */
  readonly floodTime: number;
  /** Sel sayacı [0, 1]; 1 = köy kaybedildi. */
  floodLevel: number;
  /** Bölüm boyunca ulaşılan en yüksek sayaç değeri (`noFlood` için). */
  peakFlood: number;
}

export function createVillage(spec: LevelVillage): Village {
  return {
    pos: latLonToDir(spec.at[0], spec.at[1]),
    base: spec.base,
    floodTime: spec.floodTime,
    floodLevel: 0,
    peakFlood: 0,
  };
}

/**
 * Köylerin sel sayaçlarını bir adım ilerletir: `water = tideHeight(merkez)`;
 * `water > base` iken saniyede `1/floodTime` dolar, kuruyken `1/(2·floodTime)` boşalır.
 * İlk kaybedilen köyün indeksini döndürür (yoksa -1).
 */
export function stepFloods(
  villages: readonly Village[],
  bodies: readonly TideBody[],
  dt: number,
): number {
  let lost = -1;
  for (let i = 0; i < villages.length; i += 1) {
    const v = villages[i]!;
    const water = tideHeight(v.pos, bodies);
    const rate = water > v.base ? 1 / v.floodTime : -FLOOD_DRAIN_FACTOR / v.floodTime;
    v.floodLevel = Math.min(1, Math.max(0, v.floodLevel + rate * dt));
    if (v.floodLevel > v.peakFlood) v.peakFlood = v.floodLevel;
    if (v.floodLevel >= 1 && lost < 0) lost = i;
  }
  return lost;
}

/** Tüm köyler içindeki en yüksek geçmiş sayaç değeri (köy yoksa 0). */
export function maxPeakFlood(villages: readonly Village[]): number {
  let m = 0;
  for (let i = 0; i < villages.length; i += 1) {
    if (villages[i]!.peakFlood > m) m = villages[i]!.peakFlood;
  }
  return m;
}
