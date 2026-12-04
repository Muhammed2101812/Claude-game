import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Level } from '../../levels/schema';
import type { TerrainHeightFn } from '../../sim/terrain';
import { latLonToDir } from '../../sim/vec3';
import lighthouseFrag from '../../shaders/lighthouse.frag?raw';
import lighthouseVert from '../../shaders/lighthouse.vert?raw';
import { SurfaceFrame } from '../frame';

export interface LighthouseVisual {
  readonly group: THREE.Group;
  update(elapsedSec: number): void;
  setTideScale(scale: number): void;
  dispose(): void;
}

/** Tüm fener görselinin ölçeği (okunabilirlik için). */
const TOWER_SCALE = 1.3;

/** Kule boyu ve lamba yüksekliği (dünya birimi). */
const TOWER_HEIGHT = 1.45;
const LAMP_Y = TOWER_HEIGHT + 0.14;
/** Huzmenin uzunluğu ve uçtaki yarı genişliği. */
const BEAM_LENGTH = 6;
const BEAM_HALF_WIDTH = 0.85;

const WHITE = new THREE.Color('#E9EEF2');
const RED = new THREE.Color('#C8453F');
const DARK = new THREE.Color('#2A3340');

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

/** Düşük poligonlu beyaz-kırmızı şeritli kule, galeri, fener odası ve çatı (~100 üçgen). Zemin y = 0. */
export function createLighthouseTowerGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const bands = 4;
  const bandH = TOWER_HEIGHT / bands;
  const radiusAt = (y: number): number => 0.21 - (0.21 - 0.13) * (y / TOWER_HEIGHT);
  for (let i = 0; i < bands; i += 1) {
    const y0 = i * bandH;
    const y1 = y0 + bandH;
    const g = new THREE.CylinderGeometry(radiusAt(y1), radiusAt(y0), bandH, 8, 1, true);
    g.translate(0, y0 + bandH / 2, 0);
    parts.push(colored(g, i % 2 === 0 ? WHITE : RED));
  }
  const gallery = new THREE.CylinderGeometry(0.19, 0.19, 0.04, 8);
  gallery.translate(0, TOWER_HEIGHT + 0.02, 0);
  parts.push(colored(gallery, DARK));
  const room = new THREE.CylinderGeometry(0.09, 0.09, 0.2, 8, 1, true);
  room.translate(0, TOWER_HEIGHT + 0.14, 0);
  parts.push(colored(room, DARK));
  const roof = new THREE.ConeGeometry(0.14, 0.14, 8);
  roof.translate(0, TOWER_HEIGHT + 0.3, 0);
  parts.push(colored(roof, RED));
  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  if (!merged) throw new Error('Deniz feneri geometrisi birleştirilemedi.');
  return merged;
}

/** Lamba küresi + iki zıt yönde yatay/dikey çapraz huzme yelpazesi. */
export function createLighthouseBeamGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const kinds: number[] = [];
  const sides: number[] = [];
  const alongs: number[] = [];

  const lamp = new THREE.IcosahedronGeometry(0.075, 1).toNonIndexed();
  const lp = lamp.getAttribute('position');
  for (let i = 0; i < lp.count; i += 1) {
    positions.push(lp.getX(i), lp.getY(i) + LAMP_Y, lp.getZ(i));
    kinds.push(0);
    sides.push(0);
    alongs.push(0);
  }
  lamp.dispose();

  // Her yelpaze: lambadan uca üçgen (yarım genişlik uca doğru büyür). dir = ±1 (zıt huzme),
  // vertical = true ise yelpaze dikeydir (yatay yelpazeyle çaprazlanarak her açıdan görünür).
  const fan = (dir: number, vertical: boolean): void => {
    const w = BEAM_HALF_WIDTH;
    const apex = [0, LAMP_Y, 0];
    const left = vertical
      ? [0, LAMP_Y - w * 0.6, dir * BEAM_LENGTH]
      : [-w, LAMP_Y, dir * BEAM_LENGTH];
    const right = vertical
      ? [0, LAMP_Y + w * 0.6, dir * BEAM_LENGTH]
      : [w, LAMP_Y, dir * BEAM_LENGTH];
    positions.push(...apex, ...left, ...right);
    kinds.push(1, 1, 1);
    sides.push(0, -1, 1);
    alongs.push(0, 1, 1);
  };
  fan(1, false);
  fan(1, true);
  fan(-1, false);
  fan(-1, true);

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('aKind', new THREE.Float32BufferAttribute(kinds, 1));
  g.setAttribute('aSide', new THREE.Float32BufferAttribute(sides, 1));
  g.setAttribute('aAlong', new THREE.Float32BufferAttribute(alongs, 1));
  return g;
}

/**
 * Deniz fenerleri (yalnızca görsel): kule (`InstancedMesh`, 1 draw call) ve lamba + dönen huzme
 * (`InstancedMesh`, 1 draw call). Fener yoksa hiçbir mesh eklenmez. Hedef mantığını etkilemez.
 */
export function createLighthouses(
  level: Level,
  terrain: TerrainHeightFn,
  planetRadius: number,
  initialTideScale: number,
): LighthouseVisual {
  const group = new THREE.Group();
  group.name = 'lighthouses';
  const specs = level.lighthouses ?? [];
  if (specs.length === 0) {
    return { group, update: () => {}, setTideScale: () => {}, dispose: () => {} };
  }

  const dirs = specs.map((s) => latLonToDir(s.at[0], s.at[1]));
  const grounds = dirs.map((d) => terrain(d));

  const towerMaterial = new THREE.MeshStandardMaterial({
    vertexColors: true,
    flatShading: true,
    roughness: 0.8,
    metalness: 0.02,
  });
  const towerGeometry = createLighthouseTowerGeometry();
  const towerMesh = new THREE.InstancedMesh(towerGeometry, towerMaterial, specs.length);
  towerMesh.name = 'lighthouse-towers';
  towerMesh.frustumCulled = false;
  group.add(towerMesh);

  const timeUniform = { value: 0 };
  const beamMaterial = new THREE.ShaderMaterial({
    vertexShader: lighthouseVert,
    fragmentShader: lighthouseFrag,
    uniforms: { uTime: timeUniform },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const beamGeometry = createLighthouseBeamGeometry();
  const beamMesh = new THREE.InstancedMesh(beamGeometry, beamMaterial, specs.length);
  beamMesh.name = 'lighthouse-beams';
  beamMesh.frustumCulled = false;
  beamMesh.renderOrder = 5;
  group.add(beamMesh);

  const frame = new SurfaceFrame();
  const m = new THREE.Matrix4();
  const write = (tideScale: number): void => {
    for (let i = 0; i < specs.length; i += 1) {
      const d = dirs[i]!;
      frame.setUp(d.x, d.y, d.z).setHeadingFromEastNorth(1, 0);
      const mat = frame.compose(m, TOWER_SCALE, planetRadius + grounds[i]! * tideScale, -0.03);
      towerMesh.setMatrixAt(i, mat);
      beamMesh.setMatrixAt(i, mat);
    }
    towerMesh.instanceMatrix.needsUpdate = true;
    beamMesh.instanceMatrix.needsUpdate = true;
  };
  write(initialTideScale);

  return {
    group,
    update(elapsedSec: number): void {
      timeUniform.value = elapsedSec;
    },
    setTideScale: write,
    dispose(): void {
      group.removeFromParent();
      towerGeometry.dispose();
      towerMaterial.dispose();
      towerMesh.dispose();
      beamGeometry.dispose();
      beamMaterial.dispose();
      beamMesh.dispose();
    },
  };
}
