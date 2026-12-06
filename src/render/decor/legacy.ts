import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { SurfaceFrame } from '../frame';
import type { LegacyItem } from './legacyPlacement';

/**
 * Bölüm sonu değişikliklerinin görseli (F4.2-G5): küçük evler (pencereleri yanabilir) ve köy
 * meydanı fenerleri. Deniz fenerleri mevcut `render/fx/lighthouse` ile çizilir. Her tür tek bir
 * `InstancedMesh`'tir (ev, direk, ışık = en çok 3 draw call; hiç öğe yoksa 0). Kalite kademelerinde
 * fark yoktur: öğe sayısı azdır ve ışıklar yalnızca MeshBasicMaterial'dir (düşük kademede de ucuz).
 */
export interface LegacyVisual {
  readonly group: THREE.Group;
  /** Öğeleri yazar; `popSource` verilirse o bölümün öğeleri kısa bir "belirme" animasyonuyla açılır. */
  setItems(items: readonly LegacyItem[], popSource?: string): void;
  /** Belirme animasyonunu ilerletir (kare süresi, sn). */
  update(frameDt: number): void;
  setTideScale(scale: number): void;
  dispose(): void;
}

const MAX_HOUSES = 16;
const MAX_POSTS = 24;
const MAX_LIGHTS = 64;
/** Meydan fenerlerinin halka yarıçapı ve sayısı (dünya birimi / adet). */
const LANTERN_RING_RADIUS = 0.5;
const LANTERNS_PER_SQUARE = 5;
/** Fener festivali (2-10): daha geniş halka, daha çok direk ve havada süzülen fenerler. */
const FESTIVAL_RING_RADIUS = 0.95;
const FESTIVAL_POSTS = 10;
const FESTIVAL_FLOATERS = 8;
const POP_SECONDS = 0.9;
/** Okunabilirlik için tüm öğelerin ölçeği (telefonda gezegen ~370 px yarıçaplı görünür). */
const LEGACY_SCALE = 1.8;

const WALL = new THREE.Color('#CDBBA0');
const ROOF = new THREE.Color('#8E4E3E');
const WINDOW_DARK = new THREE.Color('#2B2F3A');
const POST = new THREE.Color('#3A3F4B');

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
  if (!merged) throw new Error('Bölüm sonu geometrisi birleştirilemedi.');
  return merged;
}

/** Duvar + piramit çatı + koyu pencere (ön yüz +Z). Zemin y = 0, ~30 üçgen. */
export function createHouseGeometry(): THREE.BufferGeometry {
  const walls = new THREE.BoxGeometry(0.34, 0.22, 0.28);
  walls.translate(0, 0.11, 0);
  const roof = new THREE.ConeGeometry(0.27, 0.18, 4);
  roof.rotateY(Math.PI / 4);
  roof.translate(0, 0.31, 0);
  const win = new THREE.BoxGeometry(0.09, 0.09, 0.02);
  win.translate(0, 0.12, 0.14);
  return merge([colored(walls, WALL), colored(roof, ROOF), colored(win, WINDOW_DARK)]);
}

/** İnce direk (meydan feneri), boy ~0.26. */
export function createPostGeometry(): THREE.BufferGeometry {
  const post = new THREE.CylinderGeometry(0.012, 0.016, 0.26, 5);
  post.translate(0, 0.13, 0);
  return merge([colored(post, POST)]);
}

/** Küçük ışık küresi (pencere ışığı ve fener lambası); `MeshBasicMaterial` ile parlar. */
export function createLightGeometry(): THREE.BufferGeometry {
  return new THREE.IcosahedronGeometry(0.055, 0);
}

export function createLegacyVisual(planetRadius: number, initialTideScale: number): LegacyVisual {
  const group = new THREE.Group();
  group.name = 'legacy';

  const houseMaterial = new THREE.MeshStandardMaterial({
    vertexColors: true,
    flatShading: true,
    roughness: 0.9,
    metalness: 0.02,
  });
  const lightMaterial = new THREE.MeshBasicMaterial({ color: '#FFD27A', toneMapped: false });
  const houseGeometry = createHouseGeometry();
  const postGeometry = createPostGeometry();
  const lightGeometry = createLightGeometry();

  const make = (
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    capacity: number,
    name: string,
  ): THREE.InstancedMesh => {
    const mesh = new THREE.InstancedMesh(geometry, material, capacity);
    mesh.name = name;
    mesh.count = 0;
    mesh.visible = false;
    mesh.frustumCulled = false;
    group.add(mesh);
    return mesh;
  };
  const houses = make(houseGeometry, houseMaterial, MAX_HOUSES, 'legacy-houses');
  const posts = make(postGeometry, houseMaterial, MAX_POSTS, 'legacy-posts');
  const lights = make(lightGeometry, lightMaterial, MAX_LIGHTS, 'legacy-lights');
  lights.renderOrder = 4;

  let current: readonly LegacyItem[] = [];
  let tideScale = initialTideScale;
  let popSource: string | null = null;
  let popT = 0;

  const frame = new SurfaceFrame();
  const m = new THREE.Matrix4();
  const local = new THREE.Matrix4();
  const lightMatrix = new THREE.Matrix4();

  /** Belirme eğrisi: 0 → 1, hafif aşım. */
  const popScale = (source: string): number => {
    if (popSource === null || source !== popSource || popT >= POP_SECONDS) return 1;
    const u = popT / POP_SECONDS;
    const c = 1.70158;
    const x = u - 1;
    return Math.max(0.001, 1 + (c + 1) * x * x * x + c * x * x);
  };

  const write = (): void => {
    let h = 0;
    let p = 0;
    let l = 0;
    for (const it of current) {
      if (it.kind === 'lighthouse') continue; // fener görseli ayrı (`createLighthouses`)
      const radius = planetRadius + it.ground * tideScale;
      frame
        .setUp(it.dir.x, it.dir.y, it.dir.z)
        .setHeadingFromEastNorth(Math.sin(it.yaw), Math.cos(it.yaw));
      const k = popScale(it.source) * LEGACY_SCALE;
      if (it.kind === 'house') {
        if (h >= MAX_HOUSES) continue;
        houses.setMatrixAt(h, frame.compose(m, k, radius, -0.02));
        h += 1;
        if (it.lit && l < MAX_LIGHTS) {
          // Pencere ışığı: evin ön yüzünde, yerel +Z yönünde; ev ölçeğiyle birlikte büyür
          local.makeScale(0.9, 0.9, 0.35).setPosition(0, 0.12, 0.155);
          lightMatrix.copy(m).multiply(local);
          lights.setMatrixAt(l, lightMatrix);
          l += 1;
        }
      } else if (it.kind === 'festival') {
        // Fener festivali: geniş halkada direkler + tepelerinde ışık, ortada süzülen fenerler
        for (let i = 0; i < FESTIVAL_POSTS; i += 1) {
          if (p >= MAX_POSTS || l >= MAX_LIGHTS) break;
          const a = (i / FESTIVAL_POSTS) * Math.PI * 2;
          const ox = Math.cos(a) * FESTIVAL_RING_RADIUS;
          const oz = Math.sin(a) * FESTIVAL_RING_RADIUS;
          frame.compose(m, k, radius, -0.02);
          local.makeTranslation(ox, 0, oz);
          lightMatrix.copy(m).multiply(local);
          posts.setMatrixAt(p, lightMatrix);
          p += 1;
          local.makeTranslation(ox, 0.28, oz);
          lightMatrix.copy(m).multiply(local);
          lights.setMatrixAt(l, lightMatrix);
          l += 1;
        }
        for (let i = 0; i < FESTIVAL_FLOATERS; i += 1) {
          if (l >= MAX_LIGHTS) break;
          const a = (i / FESTIVAL_FLOATERS) * Math.PI * 2 + 0.4;
          const r = 0.25 + (0.5 * ((i * 5) % 8)) / 8;
          const y = 0.5 + 0.18 * (i % 3);
          frame.compose(m, k, radius, -0.02);
          local.makeTranslation(Math.cos(a) * r, y, Math.sin(a) * r);
          lightMatrix.copy(m).multiply(local);
          lights.setMatrixAt(l, lightMatrix);
          l += 1;
        }
      } else {
        // Meydan fenerleri: halka üzerinde direkler, tepelerinde ışık
        for (let i = 0; i < LANTERNS_PER_SQUARE; i += 1) {
          if (p >= MAX_POSTS || l >= MAX_LIGHTS) break;
          const a = (i / LANTERNS_PER_SQUARE) * Math.PI * 2;
          const ox = Math.cos(a) * LANTERN_RING_RADIUS;
          const oz = Math.sin(a) * LANTERN_RING_RADIUS;
          frame.compose(m, k, radius, -0.02);
          local.makeTranslation(ox, 0, oz);
          lightMatrix.copy(m).multiply(local);
          posts.setMatrixAt(p, lightMatrix);
          p += 1;
          local.makeTranslation(ox, 0.28, oz);
          lightMatrix.copy(m).multiply(local);
          lights.setMatrixAt(l, lightMatrix);
          l += 1;
        }
      }
    }
    houses.count = h;
    posts.count = p;
    lights.count = l;
    houses.visible = h > 0;
    posts.visible = p > 0;
    lights.visible = l > 0;
    houses.instanceMatrix.needsUpdate = true;
    posts.instanceMatrix.needsUpdate = true;
    lights.instanceMatrix.needsUpdate = true;
  };

  write();

  return {
    group,
    setItems(items, pop): void {
      current = items;
      popSource = pop ?? null;
      popT = 0;
      write();
    },
    update(frameDt: number): void {
      if (popSource === null) return;
      popT += frameDt;
      write();
      if (popT >= POP_SECONDS) popSource = null;
    },
    setTideScale(scale: number): void {
      tideScale = scale;
      write();
    },
    dispose(): void {
      group.removeFromParent();
      houseGeometry.dispose();
      postGeometry.dispose();
      lightGeometry.dispose();
      houseMaterial.dispose();
      lightMaterial.dispose();
      houses.dispose();
      posts.dispose();
      lights.dispose();
    },
  };
}
