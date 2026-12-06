import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { LevelArch } from '../../levels/schema';
import type { TerrainHeightFn } from '../../sim/terrain';
import { latLonToDir } from '../../sim/vec3';
import { SurfaceFrame } from '../frame';

/**
 * Kemer (arch) dekoru (F4.3-G4, 2-7 Gelgit Mağarası): yolun üstündeki alçak kayalık geçidi
 * gösteren taş kemer. Yalnızca görsel; tüm kemerler tek bir `InstancedMesh` (1 draw call) ve
 * kalite kademelerinde fark yoktur (birkaç yüz üçgen).
 */
export interface ArchVisual {
  readonly group: THREE.Group;
  setTideScale(scale: number): void;
  dispose(): void;
}

/** Okunabilirlik için ölçek (legacy görselleriyle aynı mertebe). */
const ARCH_SCALE = 1.7;
const STONE = new THREE.Color('#8A94A0');
const STONE_DARK = new THREE.Color('#6B7480');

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

/**
 * İki ayak + yarım daire kemer + üstte kaya kütlesi. Açıklık Z ekseni boyunca bakar (yürüyüş yönü),
 * zemin y = 0. Boy ≈ 0.75.
 */
export function createArchGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const legL = new THREE.BoxGeometry(0.14, 0.34, 0.26);
  legL.translate(-0.3, 0.17, 0);
  const legR = legL.clone();
  legR.translate(0.6, 0, 0);
  const ring = new THREE.TorusGeometry(0.3, 0.07, 5, 10, Math.PI);
  ring.scale(1, 1, 1.9);
  ring.translate(0, 0.34, 0);
  const cap = new THREE.IcosahedronGeometry(0.34, 0);
  cap.scale(1.15, 0.5, 0.9);
  cap.translate(0, 0.7, 0);
  parts.push(colored(legL, STONE), colored(legR, STONE), colored(ring, STONE));
  parts.push(colored(cap, STONE_DARK));
  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  if (!merged) throw new Error('Kemer geometrisi birleştirilemedi.');
  return merged;
}

export function createArchVisual(
  arches: readonly LevelArch[],
  terrain: TerrainHeightFn,
  planetRadius: number,
  initialTideScale: number,
): ArchVisual {
  const group = new THREE.Group();
  group.name = 'arches';
  const geometry = createArchGeometry();
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    flatShading: true,
    roughness: 0.95,
    metalness: 0.02,
  });
  const mesh = new THREE.InstancedMesh(geometry, material, Math.max(1, arches.length));
  mesh.name = 'arches';
  mesh.count = arches.length;
  mesh.visible = arches.length > 0;
  mesh.frustumCulled = false;
  group.add(mesh);

  const dirs = arches.map((a) => latLonToDir(a.at[0], a.at[1]));
  const ground = dirs.map((d) => terrain(d));
  const frame = new SurfaceFrame();
  const m = new THREE.Matrix4();

  const write = (tideScale: number): void => {
    arches.forEach((a, i) => {
      const d = dirs[i]!;
      const rad = (a.heading * Math.PI) / 180;
      // heading: 0 = kuzey, 90 = doğu
      frame.setUp(d.x, d.y, d.z).setHeadingFromEastNorth(Math.sin(rad), Math.cos(rad));
      mesh.setMatrixAt(
        i,
        frame.compose(m, ARCH_SCALE, planetRadius + ground[i]! * tideScale, -0.02),
      );
    });
    mesh.instanceMatrix.needsUpdate = true;
  };
  write(initialTideScale);

  return {
    group,
    setTideScale: write,
    dispose(): void {
      group.removeFromParent();
      geometry.dispose();
      material.dispose();
      mesh.dispose();
    },
  };
}
