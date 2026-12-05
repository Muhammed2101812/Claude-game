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
  | { readonly type: 'villagersArrived'; readonly count: number }
  | { readonly type: 'noFlood' }
  | { readonly type: 'collect'; readonly id: string };

export interface LevelGoals {
  readonly primary: readonly LevelGoal[];
  readonly stars?: readonly LevelGoal[];
}

/** Köy: merkez, taban yüksekliği (gelgit genliği biriminde) ve sel süresi (saniye). */
export interface LevelVillage {
  readonly at: LatLon;
  readonly base: number;
  readonly floodTime: number;
}

/** Yol ağı: düğümler [lat, lon], kenarlar düğüm indeks çiftleri. */
export interface LevelPaths {
  readonly nodes: readonly LatLon[];
  readonly edges: readonly (readonly [number, number])[];
}

/** Köylü grubu: `from` düğümünden `to` düğümüne `count` köylü. */
export interface LevelVillagers {
  readonly from: number;
  readonly to: number;
  readonly count: number;
}

export interface LevelCollectible {
  readonly type: 'pearl';
  readonly at: LatLon;
  /** `collect` yıldızının eşleştiği kimlik; varsayılanı `type`. */
  readonly id?: string;
}

/** Deniz feneri: yalnızca görsel (kule, dönen huzme); hedef mantığını etkilemez. */
export interface LevelLighthouse {
  readonly at: LatLon;
}

/**
 * Bölümün oynatacağı metinsiz öğretici (F4.2-G4):
 * - `drag-moon`: el Ay'ı tutup halka boyunca sürükler (1-1)
 * - `double-bulge`: gezegenin iki yanında kabarma okları ve hayalet ikinci kabarma (1-3)
 * - `sand-walk`: kum dilinde su çekilince yürüyen köylü hayaleti (2-1)
 * - `flood-ring`: köyün üstünde sel halkası vurgusu (2-4)
 */
export const TUTORIAL_IDS = ['drag-moon', 'double-bulge', 'sand-walk', 'flood-ring'] as const;
export type TutorialId = (typeof TUTORIAL_IDS)[number];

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
  readonly paths?: LevelPaths;
  readonly villagers?: readonly LevelVillagers[];
  readonly collectibles?: readonly LevelCollectible[];
  readonly lighthouses?: readonly LevelLighthouse[];
  readonly tutorial?: TutorialId;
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
  'lighthouses',
  'tutorial',
];
