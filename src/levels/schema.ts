import type { BodyKind, BodyOrbit } from '../sim/bodies';
import type { SeabedConfig, TerrainStamp } from '../sim/terrain';

/**
 * Bölüm JSON şeması (docs/03-bolum-tasarimi.md §5).
 * Konumlar [enlemDeg, boylamDeg] biçimindedir.
 */

export type LatLon = readonly [number, number];

export interface LevelPlanet {
  readonly radius: number;
  readonly seed: number;
  readonly seabed: SeabedConfig;
}

export interface LevelBody {
  readonly kind: BodyKind;
  readonly amp: number;
  readonly orbit: BodyOrbit;
  /** Başlangıç boylamı (derece) */
  readonly start?: number;
  /** Suyun Ay'ı takip etme hızı (rad/s) */
  readonly response?: number;
}

export interface LevelShip {
  readonly at: LatLon;
  /** Geminin yüzmek için ihtiyaç duyduğu minimum su derinliği */
  readonly draft: number;
  /** Çarpışma yarıçapı (derece), varsayılan 1.5 */
  readonly radius?: number;
}

export interface LevelHarbor {
  readonly at: LatLon;
  /** Açısal yarıçap (derece) */
  readonly radius: number;
}

export type LevelGoal =
  | { readonly type: 'shipsDocked'; readonly count: number }
  | { readonly type: 'moonTravelMax'; readonly deg: number }
  | { readonly type: 'noFlood' }
  | { readonly type: 'collect'; readonly id: string };

export interface LevelGoals {
  readonly primary: readonly LevelGoal[];
  readonly stars?: readonly LevelGoal[];
}

/** Faz 3 alanları: yalnızca "dizi/nesne mi" diye doğrulanır, içerik tipi gevşektir. */
export interface LevelVillage {
  readonly at: LatLon;
  readonly base: number;
  readonly floodTime: number;
}

export interface Level {
  readonly id: string;
  readonly name: string;
  readonly chapter: number;
  readonly planet: LevelPlanet;
  readonly terrain: readonly TerrainStamp[];
  readonly bodies: readonly LevelBody[];
  readonly ships: readonly LevelShip[];
  readonly harbors: readonly LevelHarbor[];
  readonly goals: LevelGoals;

  // Sonraki fazlar (isteğe bağlı)
  readonly villages?: readonly LevelVillage[];
  readonly paths?: Readonly<Record<string, unknown>>;
  readonly villagers?: readonly Readonly<Record<string, unknown>>[];
  readonly collectibles?: readonly Readonly<Record<string, unknown>>[];
  readonly tutorial?: string;
}

export const LEVEL_KEYS: readonly string[] = [
  'id',
  'name',
  'chapter',
  'planet',
  'terrain',
  'bodies',
  'ships',
  'harbors',
  'goals',
  'villages',
  'paths',
  'villagers',
  'collectibles',
  'tutorial',
];
