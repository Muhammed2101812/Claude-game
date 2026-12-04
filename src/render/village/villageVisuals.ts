import * as THREE from 'three';
import floodRingFrag from '../../shaders/floodRing.frag?raw';
import floodRingVert from '../../shaders/floodRing.vert?raw';
import glowFrag from '../../shaders/glowBillboard.frag?raw';
import glowVert from '../../shaders/glowBillboard.vert?raw';
import markerVert from '../../shaders/marker.vert?raw';
import pathDotFrag from '../../shaders/pathDot.frag?raw';
import shipFrag from '../../shaders/ship.frag?raw';
import shipVert from '../../shaders/ship.vert?raw';
import { createRng } from '../../core/rng';
import { isExposed } from '../../sim/collectibles';
import { tideHeight } from '../../sim/tide';
import type { World } from '../../sim/world';
import { createWorldIcons, type WorldIcons } from '../../ui/worldIcons';
import { SurfaceFrame } from '../frame';
import {
  createBillboardQuad,
  createFlatDisc,
  createHouseGeometry,
  createPearlGeometry,
  createVillagerGeometry,
  LAMP_COLOR_HEX,
  LAMP_OFFSET,
} from './villageGeometry';

/** Köylü figürünün görsel ölçeği: 1.0 birimlik figür telefonda ~10 px'in altında kalıyordu. */
export const VILLAGER_SCALE = 1.45;
/** Köylünün ekrandaki boyu için dünya birimi (lamba halosu dahil). */
export const VILLAGER_VISUAL_HEIGHT = 1.0 * VILLAGER_SCALE;
/** Sel halkasının dünya yarıçapı. */
export const VILLAGE_RING_RADIUS = 2.1;
/** Kayıp animasyonunun süresi (sim tick'i): ~0.8 sn. */
export const LOST_ANIM_TICKS = 48;
/** İnci küresinin dünya yarıçapı. */
export const PEARL_RADIUS = 0.34;

const PATH_DOT_STRIDE = 2;
const PATH_DOT_RADIUS = 0.13;
const PATH_LIFT = 0.04;
const RING_LIFT = 0.06;
const HOUSES_PER_VILLAGE = 5;
const WALK_BOB = 0.07;
const COLLECT_SECONDS = 0.5;
const SAND_COLOR_HEX = '#D8C9A6';
const PEARL_GLOW_HEX = '#C9F4FF';

const WAVE_SVG =
  '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false"><path d="M2 9c2.5-3 4.5-3 7 0s4.5 3 7 0 3-2.5 6-1M2 15c2.5-3 4.5-3 7 0s4.5 3 7 0 3-2.5 6-1" fill="none" stroke="#0b1026" stroke-width="2.4" stroke-linecap="round"/></svg>';

export interface VillageVisualsOptions {
  readonly planetRadius: number;
  readonly iconParent: HTMLElement;
}

export interface VillageVisuals {
  readonly group: THREE.Group;
  beforeTick(world: World): void;
  reset(world: World): void;
  update(
    world: World,
    alpha: number,
    frameDt: number,
    elapsedSec: number,
    tideScale: number,
    moonDir: THREE.Vector3,
    camera: THREE.Camera,
  ): void;
  dispose(): void;
}

function instanced(
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  count: number,
  name: string,
): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geometry, material, Math.max(1, count));
  mesh.count = count;
  mesh.visible = count > 0;
  mesh.name = name;
  mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  return mesh;
}

function floatAttr(
  geometry: THREE.BufferGeometry,
  name: string,
  count: number,
  fill: number,
): THREE.InstancedBufferAttribute {
  const attr = new THREE.InstancedBufferAttribute(
    new Float32Array(Math.max(1, count)).fill(fill),
    1,
  );
  attr.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute(name, attr);
  return attr;
}

/** Kayıp animasyonu ilerlemesi [0, 1]: yalnızca sim durumundan (tick) türetilir. */
export function lostProgress(world: World, alpha: number): number {
  if (world.status !== 'lost' || world.lostAtTick === null) return 0;
  return Math.min(1, Math.max(0, (world.tick - world.lostAtTick + alpha) / LOST_ANIM_TICKS));
}

/**
 * Köylüler, yollar, köyler (evler + sel halkası) ve inciler.
 * Draw call'lar: köylü gövdeleri (1), lamba halosu (1), yol noktaları (1), evler (1),
 * sel halkaları (1), inci kürecikleri (1), inci parıltısı (1) = 7; boş türler çizilmez.
 */
export function createVillageVisuals(world: World, options: VillageVisualsOptions): VillageVisuals {
  const R = options.planetRadius;
  const villagerCount = world.villagers.length;
  const villageCount = world.villages.length;
  const pearlCount = world.collectibles.length;
  const f = new SurfaceFrame();
  const m = new THREE.Matrix4();
  const rollM = new THREE.Matrix4();
  const tmpV = new THREE.Vector3();
  const tmpS = new THREE.Vector3();
  const tmpQ = new THREE.Quaternion();
  const posScratch = { x: 0, y: 0, z: 0 };

  const group = new THREE.Group();
  group.name = 'village-visuals';
  const timeUniform = { value: 0 };
  const moonUniform = { value: new THREE.Vector3(1, 0, 0) };

  const litMaterial = (glowHex: string): THREE.ShaderMaterial =>
    new THREE.ShaderMaterial({
      vertexShader: shipVert,
      fragmentShader: shipFrag,
      uniforms: { uMoonDir: moonUniform, uLanternColor: { value: new THREE.Color(glowHex) } },
      side: THREE.DoubleSide,
    });
  const bodyMaterial = litMaterial(LAMP_COLOR_HEX);
  const pearlMaterial = litMaterial(PEARL_GLOW_HEX);

  const glowMaterial = (hex: string, boost: number): THREE.ShaderMaterial =>
    new THREE.ShaderMaterial({
      vertexShader: glowVert,
      fragmentShader: glowFrag,
      uniforms: { uColor: { value: new THREE.Color(hex) }, uBoost: { value: boost } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
  const lampGlowMaterial = glowMaterial(LAMP_COLOR_HEX, 2.2);
  const pearlGlowMaterial = glowMaterial(PEARL_GLOW_HEX, 1.3);

  // --- Köylüler ---
  const villagerGeometry = createVillagerGeometry();
  floatAttr(villagerGeometry, 'aFlash', villagerCount, 0);
  const villagerMesh = instanced(villagerGeometry, bodyMaterial, villagerCount, 'villagers');
  group.add(villagerMesh);

  const quad = createBillboardQuad();
  const lampQuad = quad.clone();
  const lampOpacity = floatAttr(lampQuad, 'aOpacity', villagerCount, 1);
  const lampMesh = instanced(lampQuad, lampGlowMaterial, villagerCount, 'villager-lamps');
  lampMesh.renderOrder = 3;
  group.add(lampMesh);

  const bangIcons: WorldIcons = createWorldIcons({
    parent: options.iconParent,
    count: villagerCount,
    label: 'Köylü geri çekiliyor',
    glyph: '!',
    className: 'is-small',
  });

  const vPrev = new Float32Array(Math.max(1, villagerCount) * 3);
  const vHeading = new Float32Array(Math.max(1, villagerCount) * 3);
  const vPhase = new Float32Array(Math.max(1, villagerCount));

  // --- Yol noktaları (statik konum, yalnızca geçilebilirlik değişir) ---
  interface Dot {
    readonly edge: number;
    readonly ordinal: number;
    readonly x: number;
    readonly y: number;
    readonly z: number;
    readonly ground: number;
  }
  const dots: Dot[] = [];
  /** Kenar başına [ilk, son+1) nokta indeksi. */
  const edgeDotRange: [number, number][] = [];
  world.paths.edges.forEach((edge, ei) => {
    const first = dots.length;
    const last = edge.samples.length - 1;
    let ordinal = 0;
    for (let i = 0; i <= last; i += PATH_DOT_STRIDE) {
      const p = edge.samples[i]!;
      dots.push({ edge: ei, ordinal, x: p.x, y: p.y, z: p.z, ground: edge.terrain[i]! });
      ordinal += 1;
    }
    edgeDotRange.push([first, dots.length]);
  });
  const dotGeometry = createFlatDisc();
  const dotOpen = floatAttr(dotGeometry, 'aParam', dots.length, 1);
  const dotOpacity = floatAttr(dotGeometry, 'aOpacity', dots.length, 1);
  const dotMaterial = new THREE.ShaderMaterial({
    vertexShader: markerVert,
    fragmentShader: pathDotFrag,
    uniforms: { uSandColor: { value: new THREE.Color(SAND_COLOR_HEX) } },
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const dotMesh = instanced(dotGeometry, dotMaterial, dots.length, 'path-dots');
  dotMesh.renderOrder = 1;
  group.add(dotMesh);
  const edgeWasOpen: number[] = world.paths.edges.map(() => -1);
  let dotsTideScale = Number.NaN;

  // --- Köyler: evler + sel halkası ---
  interface House {
    readonly village: number;
    readonly x: number;
    readonly y: number;
    readonly z: number;
    readonly heading: number;
    readonly scale: number;
    readonly ground: number;
  }
  const houses: House[] = [];
  world.villages.forEach((village, vi) => {
    const rng = createRng(world.level.planet.seed * 31 + vi * 7 + 5);
    f.setUp(village.pos.x, village.pos.y, village.pos.z);
    for (let i = 0; i < HOUSES_PER_VILLAGE; i += 1) {
      const ang = i * 2.399 + rng.range(0, 0.6);
      const dist = (i === 0 ? 0 : 0.45 + 0.26 * Math.sqrt(i)) * (0.9 + rng.range(0, 0.2));
      const e = Math.cos(ang) * dist;
      const n = Math.sin(ang) * dist;
      tmpV
        .set(village.pos.x, village.pos.y, village.pos.z)
        .addScaledVector(f.east, e / R)
        .addScaledVector(f.north, n / R)
        .normalize();
      posScratch.x = tmpV.x;
      posScratch.y = tmpV.y;
      posScratch.z = tmpV.z;
      houses.push({
        village: vi,
        x: tmpV.x,
        y: tmpV.y,
        z: tmpV.z,
        heading: rng.range(0, Math.PI * 2),
        scale: 0.8 + rng.range(0, 0.2),
        ground: world.terrain(posScratch),
      });
    }
  });
  const houseGeometry = createHouseGeometry();
  floatAttr(houseGeometry, 'aFlash', houses.length, 0);
  const houseMesh = instanced(houseGeometry, bodyMaterial, houses.length, 'houses');
  group.add(houseMesh);
  let housesLostKey = -1;
  let housesTideScale = Number.NaN;

  const ringGeometry = createFlatDisc();
  const ringFill = floatAttr(ringGeometry, 'aParam', villageCount, 0);
  const ringLost = floatAttr(ringGeometry, 'aAux', villageCount, 0);
  const ringMaterial = new THREE.ShaderMaterial({
    vertexShader: floodRingVert,
    fragmentShader: floodRingFrag,
    uniforms: { uTime: timeUniform },
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const ringMesh = instanced(ringGeometry, ringMaterial, villageCount, 'flood-rings');
  ringMesh.renderOrder = 2;
  group.add(ringMesh);

  const waveIcons: WorldIcons = createWorldIcons({
    parent: options.iconParent,
    count: villageCount,
    label: 'Köy sular altında kalmak üzere',
    glyph: '~',
    className: 'is-wave',
    html: WAVE_SVG,
  });
  const villageGround = world.villages.map((v) => world.terrain(v.pos));

  // --- İnciler ---
  const pearlGeometry = createPearlGeometry();
  floatAttr(pearlGeometry, 'aFlash', pearlCount, 0.4);
  const pearlMesh = instanced(pearlGeometry, pearlMaterial, pearlCount, 'pearls');
  group.add(pearlMesh);
  const pearlQuad = quad.clone();
  const pearlGlowOpacity = floatAttr(pearlQuad, 'aOpacity', pearlCount, 0.3);
  const pearlGlowMesh = instanced(pearlQuad, pearlGlowMaterial, pearlCount, 'pearl-glow');
  pearlGlowMesh.renderOrder = 3;
  group.add(pearlGlowMesh);
  const pearlExposed = new Float32Array(Math.max(1, pearlCount));
  const pearlCollectT = new Float32Array(Math.max(1, pearlCount)).fill(-1);
  const pearlWasCollected: boolean[] = new Array<boolean>(pearlCount).fill(false);

  // ---------------------------------------------------------------

  const writeDots = (tideScale: number): void => {
    for (let i = 0; i < dots.length; i += 1) {
      const d = dots[i]!;
      f.setUp(d.x, d.y, d.z).setHeadingFromEastNorth(0, 1);
      dotMesh.setMatrixAt(i, f.compose(m, PATH_DOT_RADIUS, R + d.ground * tideScale, PATH_LIFT));
    }
    dotMesh.instanceMatrix.needsUpdate = true;
    dotsTideScale = tideScale;
  };

  const writeHouses = (w: World, tideScale: number, alpha: number): void => {
    const lost = lostProgress(w, alpha);
    const lostVillage = w.lostReason?.villageIndex ?? -1;
    for (let i = 0; i < houses.length; i += 1) {
      const h = houses[i]!;
      const sink = h.village === lostVillage ? lost : 0;
      f.setUp(h.x, h.y, h.z).setHeadingFromEastNorth(Math.sin(h.heading), Math.cos(h.heading));
      // Kayıpta evler suya gömülür
      houseMesh.setMatrixAt(
        i,
        f.compose(m, h.scale * (1 - 0.15 * sink), R + h.ground * tideScale - sink * 0.45),
      );
    }
    houseMesh.instanceMatrix.needsUpdate = true;
    housesTideScale = tideScale;
  };

  const reset = (w: World): void => {
    for (let i = 0; i < villagerCount; i += 1) {
      const p = w.villagers[i]!.pos;
      vPrev[i * 3] = p.x;
      vPrev[i * 3 + 1] = p.y;
      vPrev[i * 3 + 2] = p.z;
      vHeading[i * 3] = 0;
      vHeading[i * 3 + 1] = 0;
      vHeading[i * 3 + 2] = 0;
      vPhase[i] = i * 1.3;
      bangIcons.hide(i);
    }
    for (let i = 0; i < pearlCount; i += 1) {
      pearlExposed[i] = isExposed(w.collectibles[i]!, w.bodies) ? 1 : 0;
      pearlCollectT[i] = -1;
      pearlWasCollected[i] = w.collectibles[i]!.collected;
    }
    for (let i = 0; i < villageCount; i += 1) {
      waveIcons.hide(i);
    }
    edgeWasOpen.fill(-1);
    dotsTideScale = Number.NaN;
    housesTideScale = Number.NaN;
    housesLostKey = -1;
  };
  reset(world);

  return {
    group,
    beforeTick(w: World): void {
      for (let i = 0; i < villagerCount; i += 1) {
        const p = w.villagers[i]!.pos;
        vPrev[i * 3] = p.x;
        vPrev[i * 3 + 1] = p.y;
        vPrev[i * 3 + 2] = p.z;
      }
    },
    reset,
    update(w, alpha, frameDt, elapsedSec, tideScale, moonDir, camera): void {
      timeUniform.value = elapsedSec;
      moonUniform.value.copy(moonDir);
      const dt = Math.min(frameDt, 0.05);

      // --- Yol noktaları ---
      if (dots.length > 0) {
        if (tideScale !== dotsTideScale) writeDots(tideScale);
        let dirty = false;
        for (let e = 0; e < edgeDotRange.length; e += 1) {
          const open = w.paths.edges[e]!.passable ? 1 : 0;
          if (edgeWasOpen[e] === open) continue;
          edgeWasOpen[e] = open;
          dirty = true;
          const [first, end] = edgeDotRange[e]!;
          for (let i = first; i < end; i += 1) {
            dotOpen.setX(i, open);
            // Islak kenarda noktaların yarısı gizlenir (seyrelme): bilgi renk dışında da okunur
            dotOpacity.setX(i, open === 1 || dots[i]!.ordinal % 2 === 0 ? 1 : 0);
          }
        }
        if (dirty) {
          dotOpen.needsUpdate = true;
          dotOpacity.needsUpdate = true;
        }
      }

      // --- Evler ---
      if (houses.length > 0) {
        const progress = lostProgress(w, alpha);
        if (tideScale !== housesTideScale || progress !== housesLostKey) {
          writeHouses(w, tideScale, alpha);
          housesLostKey = progress;
        }
      }

      // --- Sel halkaları ve dalga simgesi ---
      const lostIdx = w.lostReason?.villageIndex ?? -1;
      for (let i = 0; i < villageCount; i += 1) {
        const village = w.villages[i]!;
        const tideH = tideHeight(village.pos, w.bodies);
        const level = Math.max(tideH, villageGround[i]!);
        const radius = R + level * tideScale;
        f.setUp(village.pos.x, village.pos.y, village.pos.z).setHeadingFromEastNorth(0, 1);
        ringMesh.setMatrixAt(i, f.compose(m, VILLAGE_RING_RADIUS, radius, RING_LIFT));
        ringFill.setX(i, village.floodLevel);
        ringLost.setX(i, i === lostIdx ? lostProgress(w, alpha) : 0);
        if (village.floodLevel > 0.5 && w.status !== 'lost') {
          tmpV.copy(f.up).multiplyScalar(radius + 3.0);
          waveIcons.show(i, tmpV, camera, R * 0.99);
        } else {
          waveIcons.hide(i);
        }
      }
      ringMesh.instanceMatrix.needsUpdate = true;
      ringFill.needsUpdate = true;
      ringLost.needsUpdate = true;

      // --- Köylüler ---
      for (let i = 0; i < villagerCount; i += 1) {
        const v = w.villagers[i]!;
        const px = vPrev[i * 3]! + (v.pos.x - vPrev[i * 3]!) * alpha;
        const py = vPrev[i * 3 + 1]! + (v.pos.y - vPrev[i * 3 + 1]!) * alpha;
        const pz = vPrev[i * 3 + 2]! + (v.pos.z - vPrev[i * 3 + 2]!) * alpha;
        const len = Math.hypot(px, py, pz) || 1;
        const ux = px / len;
        const uy = py / len;
        const uz = pz / len;

        // Yürüme yönü: tick başına konum farkı; durunca son yön korunur
        const dx = v.pos.x - vPrev[i * 3]!;
        const dy = v.pos.y - vPrev[i * 3 + 1]!;
        const dz = v.pos.z - vPrev[i * 3 + 2]!;
        const moving = v.state === 'walking' || v.state === 'retreating';
        if (moving && dx * dx + dy * dy + dz * dz > 1e-14) {
          const k = 1 - Math.exp(-12 * dt);
          const hl = Math.hypot(dx, dy, dz);
          vHeading[i * 3] = vHeading[i * 3]! + (dx / hl - vHeading[i * 3]!) * k;
          vHeading[i * 3 + 1] = vHeading[i * 3 + 1]! + (dy / hl - vHeading[i * 3 + 1]!) * k;
          vHeading[i * 3 + 2] = vHeading[i * 3 + 2]! + (dz / hl - vHeading[i * 3 + 2]!) * k;
        }
        const speedMul = v.state === 'retreating' ? 1.5 : 1;
        if (moving) vPhase[i] = vPhase[i]! + dt * 9 * speedMul;
        const phase = vPhase[i]!;
        const bob = moving ? Math.abs(Math.sin(phase)) * WALK_BOB : 0;
        const roll = moving ? Math.sin(phase) * 0.14 : 0;

        posScratch.x = ux;
        posScratch.y = uy;
        posScratch.z = uz;
        const ground = w.terrain(posScratch);
        const radius = R + ground * tideScale;

        f.setUp(ux, uy, uz);
        if (vHeading[i * 3]! === 0 && vHeading[i * 3 + 1]! === 0 && vHeading[i * 3 + 2]! === 0) {
          f.setHeadingFromEastNorth(0, 1);
        } else {
          f.setHeadingFromVector(vHeading[i * 3]!, vHeading[i * 3 + 1]!, vHeading[i * 3 + 2]!);
        }
        f.right.crossVectors(f.up, f.fwd);
        m.makeBasis(f.right, f.up, f.fwd);
        if (roll !== 0) m.multiply(rollM.makeRotationZ(roll));
        m.scale(tmpS.setScalar(VILLAGER_SCALE));
        m.setPosition(tmpV.copy(f.up).multiplyScalar(radius + bob));
        villagerMesh.setMatrixAt(i, m);

        // Lamba halosu: lambanın dünya konumunda
        tmpV.set(LAMP_OFFSET.x, LAMP_OFFSET.y, LAMP_OFFSET.z).applyMatrix4(m);
        const lampPulse = 0.85 + 0.15 * Math.sin(elapsedSec * 3 + i * 1.7);
        const lampSize = v.state === 'arrived' ? 1.1 : 1.45;
        tmpQ.identity();
        m.compose(tmpV, tmpQ, tmpS.setScalar(lampSize));
        lampMesh.setMatrixAt(i, m);
        lampOpacity.setX(i, (v.state === 'waiting' ? 0.6 : 0.95) * lampPulse);

        // "!" yalnızca geri kaçarken
        if (v.state === 'retreating') {
          tmpV.set(ux, uy, uz).multiplyScalar(radius + VILLAGER_VISUAL_HEIGHT + 0.9);
          bangIcons.show(i, tmpV, camera, R * 0.99);
        } else {
          bangIcons.hide(i);
        }
      }
      villagerMesh.instanceMatrix.needsUpdate = true;
      lampMesh.instanceMatrix.needsUpdate = true;
      lampOpacity.needsUpdate = true;

      // --- İnciler ---
      for (let i = 0; i < pearlCount; i += 1) {
        const c = w.collectibles[i]!;
        const exposedNow = !c.collected && isExposed(c, w.bodies);
        pearlExposed[i] =
          pearlExposed[i]! + ((exposedNow ? 1 : 0) - pearlExposed[i]!) * (1 - Math.exp(-9 * dt));
        if (c.collected && !pearlWasCollected[i]) pearlCollectT[i] = 0;
        pearlWasCollected[i] = c.collected;

        posScratch.x = c.pos.x;
        posScratch.y = c.pos.y;
        posScratch.z = c.pos.z;
        const tideH = tideHeight(posScratch, w.bodies);
        const groundR = R + c.seabed * tideScale + PEARL_RADIUS;
        const waterR = R + tideH * tideScale + 0.12;
        const amt = pearlExposed[i]!;
        const hop = Math.max(0, Math.sin(elapsedSec * 3.2 + i * 2.0)) * 0.14 * amt;

        let sphereScale = PEARL_RADIUS * amt;
        let glowSize = 0.9 + 0.5 * amt;
        let glowAlpha = 0.28 + 0.72 * amt;
        let rise = 0;
        if (pearlCollectT[i]! >= 0) {
          const t = Math.min(1, pearlCollectT[i]!);
          pearlCollectT[i] = pearlCollectT[i]! + dt / COLLECT_SECONDS;
          if (pearlCollectT[i]! >= 1) pearlCollectT[i] = 2;
          rise = t * 1.2;
          sphereScale = PEARL_RADIUS * (1 - t) * Math.max(amt, 0.001) * (1 + 0.8 * t);
          glowSize = 1.8 + 2.2 * t;
          glowAlpha = 1 - t;
          if (pearlCollectT[i]! >= 2) {
            sphereScale = 0;
            glowAlpha = 0;
          }
        } else if (c.collected) {
          sphereScale = 0;
          glowAlpha = 0;
        }

        f.setUp(c.pos.x, c.pos.y, c.pos.z).setHeadingFromEastNorth(0, 1);
        pearlMesh.setMatrixAt(i, f.compose(m, Math.max(sphereScale, 1e-4), groundR + hop + rise));
        const glowR = waterR + (groundR + hop + rise - waterR) * amt;
        tmpV.copy(f.up).multiplyScalar(glowR);
        tmpQ.identity();
        m.compose(tmpV, tmpQ, tmpS.setScalar(glowSize));
        pearlGlowMesh.setMatrixAt(i, m);
        const pulse = 0.8 + 0.2 * Math.sin(elapsedSec * 2.0 + i);
        pearlGlowOpacity.setX(i, glowAlpha * pulse);
      }
      pearlMesh.instanceMatrix.needsUpdate = true;
      pearlGlowMesh.instanceMatrix.needsUpdate = true;
      pearlGlowOpacity.needsUpdate = true;
    },
    dispose(): void {
      group.removeFromParent();
      bangIcons.dispose();
      waveIcons.dispose();
      for (const g of [
        villagerGeometry,
        lampQuad,
        dotGeometry,
        houseGeometry,
        ringGeometry,
        pearlGeometry,
        pearlQuad,
        quad,
      ]) {
        g.dispose();
      }
      for (const mat of [
        bodyMaterial,
        pearlMaterial,
        lampGlowMaterial,
        pearlGlowMaterial,
        dotMaterial,
        ringMaterial,
      ]) {
        mat.dispose();
      }
      for (const mesh of [
        villagerMesh,
        lampMesh,
        dotMesh,
        houseMesh,
        ringMesh,
        pearlMesh,
        pearlGlowMesh,
      ]) {
        mesh.dispose();
      }
    },
  };
}
