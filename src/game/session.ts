import * as THREE from 'three';
import type { QualityPreset } from '../core/quality';
import type { Level } from '../levels/schema';
import { createDecor } from '../render/decor/decor';
import { createArchVisual } from '../render/decor/arches';
import { createLegacyVisual } from '../render/decor/legacy';
import {
  LEGACY_LEVEL_IDS,
  computeLegacy,
  legacyLatLon,
  type LegacyItem,
} from '../render/decor/legacyPlacement';
import { createBiolumParticles } from '../render/fx/biolumParticles';
import { createLighthouses } from '../render/fx/lighthouse';
import { createVillageVisuals } from '../render/village/villageVisuals';
import { createWorldVisuals } from '../render/ships/worldVisuals';
import { createOceanMesh, type OceanPalette, type OceanVisual } from '../render/ocean/oceanMesh';
import { createPlanetTerrain, type PlanetTerrainVisual } from '../render/planet/terrainMesh';
import { type ShipTuning } from '../sim/ship';
import { createTerrainFromLevel, type TerrainHeightFn } from '../sim/terrain';
import type { Vec3 } from '../sim/vec3';
import { createWorld, tickWorld, type World, type WorldInput } from '../sim/world';

export interface SessionOptions {
  readonly planetRadius: number;
  readonly quality: QualityPreset;
  readonly tideScale: number;
  readonly palette: OceanPalette;
  readonly depthFalloff: number;
  readonly biolumIntensity: number;
  /** Biyolüminesans parçacıklarının rengi (hex). */
  readonly biolumColor: string;
  /** Gemi fiziği ayarları; canlı değiştirilebilsin diye çağıranın nesnesi paylaşılır. */
  readonly shipTuning: ShipTuning;
  /** Dünyaya sabitlenmiş DOM simgelerinin (karaya oturma "!") ekleneceği kök. */
  readonly iconParent: HTMLElement;
  /** Kazanılmış bölüm kimlikleri: bölüm sonu değişiklikleri (ev, fener) bunlardan türetilir. */
  readonly cleared: ReadonlySet<string>;
}

/** Bir kare çizimi için gereken görünüm girdileri. */
export interface SessionFrame {
  readonly elapsedSec: number;
  readonly alpha: number;
  readonly frameDt: number;
  readonly moonRenderDir: THREE.Vector3;
  readonly previewAlpha: number;
  readonly camera: THREE.PerspectiveCamera;
}

/**
 * Tek bir bölümün canlı hali: sim (`World`) + o bölüme ait render kaynakları.
 * Gökyüzü, Ay görseli, renderer ve post hattı oturumlar arasında paylaşılır ve burada değildir.
 * `dispose()` oturumun yarattığı tüm GPU kaynaklarını bırakır.
 */
export interface LevelSession {
  readonly level: Level;
  readonly world: World;
  /** Sahneye eklenecek kök; oturum kaynaklarının tamamı bunun altındadır. */
  readonly group: THREE.Group;
  readonly terrainVisual: PlanetTerrainVisual;
  readonly ocean: OceanVisual;
  /**
   * Bir sabit sim adımı. `moonTarget` bu tick'te yeni Ay hedefidir (yoksa null);
   * `collect` bu tick'te dokunularak toplanmak istenen toplanabilir kimlikleridir.
   */
  tick(dt: number, moonTarget: Vec3 | null, collect?: readonly string[]): void;
  render(frame: SessionFrame): void;
  /** Aynı bölümü baştan başlatır; arazi ve okyanus kaynakları korunur, sim sıfırlanır. */
  restart(): void;
  /** Bu bölümdeki kalıcı bölüm sonu değişiklikleri (kayıttan türetilmiş). */
  readonly legacy: readonly LegacyItem[];
  /**
   * Bir bölüm yeni kazanıldı: değişikliği ekler (kısa bir belirme animasyonuyla) ve bu bölümün bu
   * sahnedeki öğesini döndürür; karası olmayan bölümde görünür değişiklik yoktur ve null döner.
   */
  applyClear(levelId: string): LegacyItem | null;
  setTideScale(scale: number): void;
  setDepthRingsVisible(visible: boolean): void;
  setQuality(quality: QualityPreset): void;
  dispose(): void;
}

export function createLevelSession(level: Level, options: SessionOptions): LevelSession {
  const terrain: TerrainHeightFn = createTerrainFromLevel(level);
  const group = new THREE.Group();
  group.name = `level-${level.id}`;

  const terrainVisual = createPlanetTerrain(terrain, options.planetRadius, options.tideScale, 40);
  group.add(terrainVisual.mesh);

  const ocean = createOceanMesh(
    options.planetRadius,
    options.tideScale,
    terrainVisual.depthTexture,
    options.quality,
    options.palette,
  );
  ocean.setDepthFalloff(options.depthFalloff);
  ocean.setBiolumIntensity(options.biolumIntensity);
  group.add(ocean.mesh);

  let world = createWorld(level, terrain, options.shipTuning);
  let tideScale = options.tideScale;

  const visuals = createWorldVisuals(world, {
    planetRadius: options.planetRadius,
    shipCount: level.ships.length,
    harborCount: level.harbors.length,
    iconParent: options.iconParent,
  });
  group.add(visuals.group);

  // Bölüm sonu değişiklikleri: kayıttan türetilir (bölüm verisinde tutulmaz). Konumlar sabittir;
  // ağaç ve kaya, ileride kazanılacak olanlar dahil tüm konumlardan uzak durur.
  const cleared = new Set(options.cleared);
  let legacyItems = computeLegacy(level, terrain, cleared);
  const futureSpots = computeLegacy(level, terrain, new Set(LEGACY_LEVEL_IDS)).map((i) => i.dir);

  // Dekor (ağaç + kaya): yalnızca render, sim'i etkilemez
  const decor = createDecor(
    level,
    terrain,
    options.planetRadius,
    options.tideScale,
    options.quality,
    futureSpots,
  );
  group.add(decor.group);

  const villageVisuals = createVillageVisuals(world, {
    planetRadius: options.planetRadius,
    iconParent: options.iconParent,
  });
  group.add(villageVisuals.group);

  // Deniz fenerleri (yalnızca görsel) ve biyolüminesans parçacıkları
  // Bölümün kendi fenerleri + kazanılan 1-8 fener değişikliği (aynı görsel, ek draw call yok)
  const buildLighthouses = (): ReturnType<typeof createLighthouses> => {
    const extra = legacyItems
      .filter((i) => i.kind === 'lighthouse')
      .map((i) => ({ at: legacyLatLon(i.dir) }));
    const lv =
      extra.length > 0
        ? { ...level, lighthouses: [...(level.lighthouses ?? []), ...extra] }
        : level;
    return createLighthouses(lv, terrain, options.planetRadius, tideScale);
  };
  let lighthouses = buildLighthouses();
  group.add(lighthouses.group);

  const legacyVisual = createLegacyVisual(options.planetRadius, options.tideScale);
  legacyVisual.setItems(legacyItems);
  group.add(legacyVisual.group);
  // Kemer dekorları (2-7 Gelgit Mağarası): yalnızca görsel
  const arches = createArchVisual(
    level.arches ?? [],
    terrain,
    options.planetRadius,
    options.tideScale,
  );
  group.add(arches.group);
  const particles = createBiolumParticles(
    options.quality,
    options.biolumColor,
    level.planet.seed ^ 0xb10c,
  );
  group.add(particles.points);

  // Tick başına yeniden tahsis yapmamak için tek girdi nesnesi.
  const moonTargets: (Vec3 | null)[] = level.bodies.map(() => null);
  const collectRequests: string[] = [];
  const input: WorldInput = { moonTargets, collect: collectRequests };

  return {
    level,
    get world(): World {
      return world;
    },
    group,
    terrainVisual,
    ocean,
    tick(dt: number, moonTarget: Vec3 | null, collect?: readonly string[]): void {
      moonTargets[0] = moonTarget;
      collectRequests.length = 0;
      if (collect) for (const id of collect) collectRequests.push(id);
      visuals.beforeTick(world);
      villageVisuals.beforeTick(world);
      tickWorld(world, input, dt);
    },
    render(frame: SessionFrame): void {
      ocean.sync(world.bodies, frame.elapsedSec, frame.moonRenderDir, frame.previewAlpha);
      visuals.update(
        world,
        frame.alpha,
        frame.frameDt,
        frame.elapsedSec,
        tideScale,
        frame.moonRenderDir,
        frame.camera,
      );
      villageVisuals.update(
        world,
        frame.alpha,
        frame.frameDt,
        frame.elapsedSec,
        tideScale,
        frame.moonRenderDir,
        frame.camera,
      );
      lighthouses.update(frame.elapsedSec);
      legacyVisual.update(frame.frameDt);
      particles.update(world, frame.camera, frame.frameDt, options.planetRadius, tideScale);
    },
    restart(): void {
      world = createWorld(level, terrain, options.shipTuning);
      visuals.reset(world);
      villageVisuals.reset(world);
      particles.reset();
    },
    get legacy(): readonly LegacyItem[] {
      return legacyItems;
    },
    applyClear(levelId: string): LegacyItem | null {
      if (!cleared.has(levelId)) {
        cleared.add(levelId);
        const hadLighthouses = legacyItems.some((i) => i.kind === 'lighthouse');
        legacyItems = computeLegacy(level, terrain, cleared);
        legacyVisual.setItems(legacyItems, levelId);
        if (hadLighthouses !== legacyItems.some((i) => i.kind === 'lighthouse')) {
          lighthouses.dispose();
          lighthouses = buildLighthouses();
          group.add(lighthouses.group);
        }
      }
      return legacyItems.find((i) => i.source === levelId) ?? null;
    },
    setDepthRingsVisible(visible: boolean): void {
      visuals.setDepthRingsVisible(visible);
    },
    setTideScale(scale: number): void {
      tideScale = scale;
      terrainVisual.updateTideScale(scale);
      ocean.setTideScale(scale);
      decor.setTideScale(scale);
      lighthouses.setTideScale(scale);
      legacyVisual.setTideScale(scale);
      arches.setTideScale(scale);
    },
    setQuality(quality: QualityPreset): void {
      ocean.setQuality(quality);
      decor.setQuality(quality);
      particles.setQuality(quality);
    },
    dispose(): void {
      group.removeFromParent();
      visuals.dispose();
      villageVisuals.dispose();
      decor.dispose();
      lighthouses.dispose();
      legacyVisual.dispose();
      arches.dispose();
      particles.dispose();
      ocean.dispose();
      terrainVisual.dispose();
    },
  };
}
