import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { QualityPreset } from '../../core/quality';
import type { Level } from '../../levels/schema';
import type { TerrainHeightFn } from '../../sim/terrain';
import type { Vec3 } from '../../sim/vec3';
import { SurfaceFrame } from '../frame';
import { computeDecor, type DecorItem, type DecorPlacement } from './decorPlacement';

export interface DecorVisual {
  readonly group: THREE.Group;
  readonly placement: DecorPlacement;
  setTideScale(scale: number): void;
  setQuality(quality: QualityPreset): void;
  dispose(): void;
}

/** Palet (docs/01 §6.2): soğuk yeşil-gri kara ile uyumlu koyu çam yeşili, gri-mavi kaya, koyu gövde. */
const FOLIAGE_COLOR = new THREE.Color('#3F6B52');
const FOLIAGE_LIGHT = new THREE.Color('#5C8A66');
const TRUNK_COLOR = new THREE.Color('#5B4632');
const ROCK_COLOR = new THREE.Color('#7C8794');

function colored(g: THREE.BufferGeometry, color: THREE.Color): THREE.BufferGeometry {
  const out = g.index ? g.toNonIndexed() : g;
  out.deleteAttribute('uv');
  const count = out.getAttribute('position').count;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i += 1) {
    colors[i * 3] = color.r;
    colors[i * 3 + 1] = color.g;
    colors[i * 3 + 2] = color.b;
  }
  out.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return out;
}

function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  if (!merged) throw new Error('Dekor geometrisi birleştirilemedi.');
  return merged;
}

/** Düşük poligonlu çam: gövde + iki üst üste koni (~34 üçgen). Zemin y = 0, boy ≈ 0.95. */
export function createTreeGeometry(): THREE.BufferGeometry {
  const trunk = new THREE.CylinderGeometry(0.05, 0.07, 0.22, 5, 1, true);
  trunk.translate(0, 0.11, 0);
  const lower = new THREE.ConeGeometry(0.3, 0.5, 6);
  lower.translate(0, 0.45, 0);
  const upper = new THREE.ConeGeometry(0.22, 0.42, 6);
  upper.translate(0, 0.72, 0);
  return merge([
    colored(trunk, TRUNK_COLOR),
    colored(lower, FOLIAGE_COLOR),
    colored(upper, FOLIAGE_LIGHT),
  ]);
}

/** Basık, köşeli kaya (20 üçgen). */
export function createRockGeometry(): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(0.26, 0);
  g.scale(1, 0.7, 1.15);
  g.translate(0, 0.1, 0);
  return merge([colored(g, ROCK_COLOR)]);
}

function createMesh(
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  items: readonly DecorItem[],
  name: string,
): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geometry, material, Math.max(1, items.length));
  mesh.name = name;
  mesh.count = items.length;
  mesh.visible = items.length > 0;
  mesh.frustumCulled = false;
  const c = new THREE.Color();
  items.forEach((item, i) => {
    // Renk değişkeni: hafif aydınlık/koyu oynama
    const k = 0.82 + item.tint * 0.36;
    mesh.setColorAt(i, c.setRGB(k, k, k));
  });
  return mesh;
}

/**
 * Adalara prosedürel ağaç ve kaya dekoru: tür başına tek `InstancedMesh` (2 draw call).
 * Yalnızca render'dadır; sim'i etkilemez. Ağaç sayısı kalite kademesine göre ilk `treeCount`
 * yerleşimdir (kademeler arasında konumlar aynı kalır).
 */
export function createDecor(
  level: Level,
  terrain: TerrainHeightFn,
  planetRadius: number,
  initialTideScale: number,
  quality: QualityPreset,
  /** Bölüm sonu değişikliklerinin (ev, fener) konumları; ağaç ve kaya bunlardan uzak durur. */
  avoid: readonly Vec3[] = [],
): DecorVisual {
  const placement = computeDecor(level, terrain, avoid);
  const group = new THREE.Group();
  group.name = 'decor';

  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    flatShading: true,
    roughness: 0.92,
    metalness: 0.02,
  });
  const treeGeometry = createTreeGeometry();
  const rockGeometry = createRockGeometry();
  const treeMesh = createMesh(treeGeometry, material, placement.trees, 'decor-trees');
  const rockMesh = createMesh(rockGeometry, material, placement.rocks, 'decor-rocks');
  group.add(treeMesh);
  group.add(rockMesh);

  const f = new SurfaceFrame();
  const m = new THREE.Matrix4();

  const write = (
    mesh: THREE.InstancedMesh,
    items: readonly DecorItem[],
    tideScale: number,
  ): void => {
    items.forEach((item, i) => {
      f.setUp(item.dir.x, item.dir.y, item.dir.z).setHeadingFromEastNorth(
        Math.sin(item.yaw),
        Math.cos(item.yaw),
      );
      mesh.setMatrixAt(i, f.compose(m, item.scale, planetRadius + item.ground * tideScale, -0.02));
    });
    mesh.instanceMatrix.needsUpdate = true;
  };

  const applyQuality = (q: QualityPreset): void => {
    const n = Math.min(q.treeCount, placement.trees.length);
    treeMesh.count = n;
    treeMesh.visible = n > 0;
  };

  write(treeMesh, placement.trees, initialTideScale);
  write(rockMesh, placement.rocks, initialTideScale);
  applyQuality(quality);

  return {
    group,
    placement,
    setTideScale(scale: number): void {
      write(treeMesh, placement.trees, scale);
      write(rockMesh, placement.rocks, scale);
    },
    setQuality: applyQuality,
    dispose(): void {
      group.removeFromParent();
      treeGeometry.dispose();
      rockGeometry.dispose();
      material.dispose();
      treeMesh.dispose();
      rockMesh.dispose();
    },
  };
}
