import * as THREE from 'three';
import type { QualityPreset } from '../core/quality';
import type { Level } from '../levels/schema';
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
  /** Gemi fiziği ayarları; canlı değiştirilebilsin diye çağıranın nesnesi paylaşılır. */
  readonly shipTuning: ShipTuning;
  /** Dünyaya sabitlenmiş DOM simgelerinin (karaya oturma "!") ekleneceği kök. */
  readonly iconParent: HTMLElement;
}

/** Bir kare çizimi için gereken görünüm girdileri. */
export interface SessionFrame {
  readonly elapsedSec: number;
  readonly alpha: number;
  readonly frameDt: number;
  readonly moonRenderDir: THREE.Vector3;
  readonly previewAlpha: number;
  readonly camera: THREE.Camera;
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
  /** Bir sabit sim adımı. `moonTarget` bu tick'te yeni Ay hedefidir (yoksa null). */
  tick(dt: number, moonTarget: Vec3 | null): void;
  render(frame: SessionFrame): void;
  /** Aynı bölümü baştan başlatır; arazi ve okyanus kaynakları korunur, sim sıfırlanır. */
  restart(): void;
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

  // Tick başına yeniden tahsis yapmamak için tek girdi nesnesi.
  const moonTargets: (Vec3 | null)[] = level.bodies.map(() => null);
  const input: WorldInput = { moonTargets };

  return {
    level,
    get world(): World {
      return world;
    },
    group,
    terrainVisual,
    ocean,
    tick(dt: number, moonTarget: Vec3 | null): void {
      moonTargets[0] = moonTarget;
      visuals.beforeTick(world);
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
    },
    restart(): void {
      world = createWorld(level, terrain, options.shipTuning);
      visuals.reset(world);
    },
    setDepthRingsVisible(visible: boolean): void {
      visuals.setDepthRingsVisible(visible);
    },
    setTideScale(scale: number): void {
      tideScale = scale;
      terrainVisual.updateTideScale(scale);
      ocean.setTideScale(scale);
    },
    setQuality(quality: QualityPreset): void {
      ocean.setQuality(quality);
    },
    dispose(): void {
      group.removeFromParent();
      visuals.dispose();
      ocean.dispose();
      terrainVisual.dispose();
    },
  };
}
