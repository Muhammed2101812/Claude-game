import * as THREE from 'three';
import depthRingFrag from '../../shaders/depthRing.frag?raw';
import beaconFrag from '../../shaders/beacon.frag?raw';
import beaconVert from '../../shaders/beacon.vert?raw';
import harborDiscFrag from '../../shaders/harborDisc.frag?raw';
import harborDiscVert from '../../shaders/harborDisc.vert?raw';
import markerVert from '../../shaders/marker.vert?raw';
import shipFrag from '../../shaders/ship.frag?raw';
import shipVert from '../../shaders/ship.vert?raw';
import { tideGradientInto, tideHeight } from '../../sim/tide';
import type { World } from '../../sim/world';
import { createWorldIcons, type WorldIcons } from '../../ui/worldIcons';
import {
  createBeaconGeometry,
  createDiscGeometry,
  createPierGeometry,
  createShipGeometry,
  LANTERN_COLOR_HEX,
} from './shipGeometry';
import {
  dangerOfMargin,
  GROUNDED_ROLL_RAD,
  harborSlotOffset,
  harborVisualRadius,
  shortestAngleDelta,
  type SlotOffset,
} from './shipPlacement';

/** Okyanus dalgacık sinüslerinin üstünde kalmak için işaretçilerin su yüzeyinden yüksekliği. */
const MARKER_LIFT = 0.05;
/** Derinlik halkasının dünya yarıçapı (gemi boyundan biraz büyük). */
const RING_RADIUS = 1.6;
/**
 * Telefonda okunabilirlik için gemi modeli gerçek çarpışma boyunun üstünde büyütülür
 * (390 px genişlikte gemi ≥ 28 px). Yalnızca görsel; sim çarpışma yarıçapı değişmez.
 */
export const SHIP_SCALE = 2.2;
/** Beacon (liman ışık sütunu) yüksekliği ve kalınlığı (dünya birimi). */
const BEACON_HEIGHT = 7;
const BEACON_WIDTH = 1.0;
const PIER_ANGLE_BASE = -Math.PI / 2;
const DOCK_FLASH_SECONDS = 1.3;

/** Kare başı yeniden kullanılan geçici nesneler: kare döngüsünde tahsis yok. */
interface Scratch {
  readonly pos: { x: number; y: number; z: number };
  readonly grad: { x: number; y: number; z: number };
  readonly slot: SlotOffset;
  readonly up: THREE.Vector3;
  readonly east: THREE.Vector3;
  readonly north: THREE.Vector3;
  readonly normal: THREE.Vector3;
  readonly fwd: THREE.Vector3;
  readonly right: THREE.Vector3;
  readonly position: THREE.Vector3;
  readonly matrix: THREE.Matrix4;
  readonly roll: THREE.Matrix4;
  readonly pitch: THREE.Matrix4;
  readonly scale: THREE.Vector3;
}

function createScratch(): Scratch {
  return {
    pos: { x: 0, y: 0, z: 0 },
    grad: { x: 0, y: 0, z: 0 },
    slot: { east: 0, north: 0 },
    up: new THREE.Vector3(),
    east: new THREE.Vector3(),
    north: new THREE.Vector3(),
    normal: new THREE.Vector3(),
    fwd: new THREE.Vector3(),
    right: new THREE.Vector3(),
    position: new THREE.Vector3(),
    matrix: new THREE.Matrix4(),
    roll: new THREE.Matrix4(),
    pitch: new THREE.Matrix4(),
    scale: new THREE.Vector3(),
  };
}

export interface WorldVisuals {
  readonly group: THREE.Group;
  /** Sim tick'inden hemen önce çağrılır: interpolasyon için önceki konumları saklar. */
  beforeTick(world: World): void;
  setDepthRingsVisible(visible: boolean): void;
  /** Başlangıç durumuna döner (yeniden başlatma). */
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

export interface WorldVisualsOptions {
  readonly planetRadius: number;
  readonly shipCount: number;
  readonly harborCount: number;
  readonly iconParent: HTMLElement;
}

function instanced(
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  count: number,
  name: string,
): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geometry, material, Math.max(1, count));
  mesh.count = count;
  mesh.name = name;
  mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  return mesh;
}

function addFloatAttribute(
  geometry: THREE.BufferGeometry,
  name: string,
  count: number,
  fill: number,
): THREE.InstancedBufferAttribute {
  const data = new Float32Array(Math.max(1, count)).fill(fill);
  const attr = new THREE.InstancedBufferAttribute(data, 1);
  attr.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute(name, attr);
  return attr;
}

/**
 * Gemiler, derinlik halkaları, limanlar ve iskeleler: dört `InstancedMesh` (4 draw call) ve
 * karaya oturmuş gemiler için DOM "!" simgeleri.
 */
export function createWorldVisuals(world: World, options: WorldVisualsOptions): WorldVisuals {
  const { planetRadius: R, shipCount, harborCount } = options;
  const s = createScratch();

  const group = new THREE.Group();
  group.name = 'world-visuals';

  const timeUniform = { value: 0 };
  const moonUniform = { value: new THREE.Vector3(1, 0, 0) };

  // --- Gemiler ve iskeleler: aynı malzeme ---
  const litMaterial = new THREE.ShaderMaterial({
    vertexShader: shipVert,
    fragmentShader: shipFrag,
    uniforms: {
      uMoonDir: moonUniform,
      uLanternColor: { value: new THREE.Color(LANTERN_COLOR_HEX) },
    },
    side: THREE.DoubleSide,
  });

  const shipGeometry = createShipGeometry();
  const flashAttr = addFloatAttribute(shipGeometry, 'aFlash', shipCount, 0);
  const shipMesh = instanced(shipGeometry, litMaterial, shipCount, 'ships');
  group.add(shipMesh);

  const pierGeometry = createPierGeometry();
  addFloatAttribute(pierGeometry, 'aFlash', harborCount, 0);
  const pierMesh = instanced(pierGeometry, litMaterial, harborCount, 'harbor-piers');
  group.add(pierMesh);

  // --- Derinlik halkaları ---
  const ringMaterial = new THREE.ShaderMaterial({
    vertexShader: markerVert,
    fragmentShader: depthRingFrag,
    uniforms: { uTime: timeUniform },
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const ringGeometry = createDiscGeometry();
  const ringDangerAttr = addFloatAttribute(ringGeometry, 'aParam', shipCount, 0);
  const ringOpacityAttr = addFloatAttribute(ringGeometry, 'aOpacity', shipCount, 1);
  const ringMesh = instanced(ringGeometry, ringMaterial, shipCount, 'depth-rings');
  ringMesh.renderOrder = 2;
  group.add(ringMesh);

  // --- Liman daireleri ---
  const discMaterial = new THREE.ShaderMaterial({
    vertexShader: harborDiscVert,
    fragmentShader: harborDiscFrag,
    uniforms: { uTime: timeUniform },
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const discGeometry = createDiscGeometry();
  const discFillAttr = addFloatAttribute(discGeometry, 'aParam', harborCount, 0);
  addFloatAttribute(discGeometry, 'aOpacity', harborCount, 1);
  const discInnerAttr = addFloatAttribute(discGeometry, 'aInner', harborCount, 1);
  const discMesh = instanced(discGeometry, discMaterial, harborCount, 'harbor-discs');
  discMesh.renderOrder = 1;
  group.add(discMesh);

  // --- Beacon: limandan gökyüzüne uzanan ince, soluk ışık sütunu (gezegen kenarında da bulunur) ---
  const beaconMaterial = new THREE.ShaderMaterial({
    vertexShader: beaconVert,
    fragmentShader: beaconFrag,
    uniforms: { uTime: timeUniform },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const beaconGeometry = createBeaconGeometry();
  const beaconFillAttr = addFloatAttribute(beaconGeometry, 'aParam', harborCount, 0);
  const beaconMesh = instanced(beaconGeometry, beaconMaterial, harborCount, 'harbor-beacons');
  beaconMesh.renderOrder = 4;
  group.add(beaconMesh);
  const beaconScale = new THREE.Matrix4();

  const icons: WorldIcons = createWorldIcons({
    parent: options.iconParent,
    count: shipCount,
    label: 'Gemi karaya oturdu',
    glyph: '!',
  });

  // --- Gemi başına görsel durum ---
  const prevPos = new Float32Array(Math.max(1, shipCount) * 3);
  const visHeading = new Float32Array(Math.max(1, shipCount));
  const initialBearing = new Float32Array(Math.max(1, shipCount));
  const tilt = new Float32Array(Math.max(1, shipCount));
  const slotEast = new Float32Array(Math.max(1, shipCount));
  const slotNorth = new Float32Array(Math.max(1, shipCount));
  const flashT = new Float32Array(Math.max(1, shipCount)).fill(-1);
  const wasDocked: boolean[] = new Array<boolean>(shipCount).fill(false);
  const harborFill = new Float32Array(Math.max(1, harborCount));

  /** `s.up`'ı birim konumdan kurar, `s.east/north` yerel eksenleri. */
  const localAxes = (x: number, y: number, z: number): void => {
    s.up.set(x, y, z).normalize();
    s.east.set(0, 1, 0).cross(s.up);
    if (s.east.lengthSq() < 1e-8) s.east.set(0, 0, 1);
    s.east.normalize();
    s.north.crossVectors(s.up, s.east);
  };

  /** Su yüzeyi normali: `up − ∇h · tideScale / R` (okyanus kabarmasının eğimi). */
  const surfaceNormal = (x: number, y: number, z: number, tideScale: number): void => {
    s.pos.x = x;
    s.pos.y = y;
    s.pos.z = z;
    tideGradientInto(s.pos, world.bodies, s.grad);
    const k = tideScale / R;
    s.normal.set(s.up.x - s.grad.x * k, s.up.y - s.grad.y * k, s.up.z - s.grad.z * k).normalize();
  };

  /**
   * Yüzeye oturan çerçeve: Y = normal, Z = (yerel) `heading` yönü (kuzeyden doğuya), X = Y × Z.
   * Ardından isteğe bağlı yatış (roll, Z ekseni) ve baş-kıç (pitch, X ekseni) uygulanır.
   */
  const composeFrame = (
    heading: number,
    rollRad: number,
    pitchRad: number,
    scaleXYZ: number,
    radius: number,
  ): THREE.Matrix4 => {
    const ch = Math.cos(heading);
    const sh = Math.sin(heading);
    s.fwd.copy(s.north).multiplyScalar(ch).addScaledVector(s.east, sh);
    // Z'yi normale dik düzleme izdüşür
    s.fwd.addScaledVector(s.normal, -s.fwd.dot(s.normal)).normalize();
    s.right.crossVectors(s.normal, s.fwd);
    s.matrix.makeBasis(s.right, s.normal, s.fwd);
    if (rollRad !== 0) s.matrix.multiply(s.roll.makeRotationZ(rollRad));
    if (pitchRad !== 0) s.matrix.multiply(s.pitch.makeRotationX(pitchRad));
    s.matrix.scale(s.scale.setScalar(scaleXYZ));
    s.matrix.setPosition(s.position.copy(s.up).multiplyScalar(radius));
    return s.matrix;
  };

  const bearingTo = (ship: World['ships'][number], hx: number, hy: number, hz: number): number => {
    localAxes(ship.pos.x, ship.pos.y, ship.pos.z);
    s.fwd.set(hx, hy, hz);
    return Math.atan2(s.fwd.dot(s.east), s.fwd.dot(s.north));
  };

  const reset = (w: World): void => {
    for (let i = 0; i < shipCount; i += 1) {
      const ship = w.ships[i]!;
      prevPos[i * 3] = ship.pos.x;
      prevPos[i * 3 + 1] = ship.pos.y;
      prevPos[i * 3 + 2] = ship.pos.z;
      // Sim başlangıç baş yönü 0 (kuzey); duran gemi görsel olarak en yakın limana baksın.
      let best = Infinity;
      let bearing = ship.heading;
      for (const h of w.harbors) {
        const d = ship.pos.x * h.pos.x + ship.pos.y * h.pos.y + ship.pos.z * h.pos.z;
        if (1 - d < best) {
          best = 1 - d;
          bearing = bearingTo(ship, h.pos.x, h.pos.y, h.pos.z);
        }
      }
      initialBearing[i] = bearing;
      visHeading[i] = bearing;
      tilt[i] = 0;
      slotEast[i] = 0;
      slotNorth[i] = 0;
      flashT[i] = -1;
      wasDocked[i] = ship.state === 'docked';
      flashAttr.setX(i, 0);
      icons.hide(i);
    }
    harborFill.fill(0);
    flashAttr.needsUpdate = true;
  };
  reset(world);

  // Liman daireleri/iskeleleri konumdan yalnızca gelgit yüksekliği nedeniyle değişir; her karede yazılır.
  const writeHarbors = (w: World, tideScale: number, dt: number): void => {
    for (let h = 0; h < harborCount; h += 1) {
      const harbor = w.harbors[h]!;
      const p = harbor.pos;
      localAxes(p.x, p.y, p.z);
      const tideH = tideHeight(p, w.bodies);
      surfaceNormal(p.x, p.y, p.z, tideScale);

      let occupied = 0;
      for (const ship of w.ships) {
        if (ship.state === 'docked' && ship.dockedAt === h) occupied = 1;
      }
      harborFill[h] = harborFill[h]! + (occupied - harborFill[h]!) * (1 - Math.exp(-4 * dt));
      discFillAttr.setX(h, harborFill[h]!);

      const surfaceRadius = R + tideH * tideScale;
      const discRadius = harborVisualRadius(harbor.radiusRad, R);
      discMesh.setMatrixAt(h, composeFrame(0, 0, 0, discRadius, surfaceRadius + MARKER_LIFT));
      // Gerçek yanaşma yarıçapı görsel halkadan küçükse içte ince bir halka gösterilir
      discInnerAttr.setX(h, Math.min(1, (harbor.radiusRad * R) / discRadius));

      // Beacon: halkanın ortasında, yerel yukarı yönünde
      beaconFillAttr.setX(h, harborFill[h]!);
      beaconMesh.setMatrixAt(
        h,
        composeFrame(0, 0, 0, 1, surfaceRadius).multiply(
          beaconScale.makeScale(BEACON_WIDTH, BEACON_HEIGHT, BEACON_WIDTH),
        ),
      );

      // İskele: dairenin kenarında, merkezden dışa doğru uzanır (harbor çerçevesinde yön hesabı)
      const pierHeading = PIER_ANGLE_BASE + h * 1.3;
      const off = (discRadius / R) * 1.1;
      s.fwd
        .copy(s.north)
        .multiplyScalar(Math.cos(pierHeading))
        .addScaledVector(s.east, Math.sin(pierHeading));
      const px = p.x + s.fwd.x * off;
      const py = p.y + s.fwd.y * off;
      const pz = p.z + s.fwd.z * off;
      // İskele konumunda yerel eksenler ve yüzey normali yeniden kurulur
      localAxes(px, py, pz);
      surfaceNormal(px, py, pz, tideScale);
      pierMesh.setMatrixAt(h, composeFrame(pierHeading, 0, 0, 1, surfaceRadius));
    }
    discMesh.instanceMatrix.needsUpdate = true;
    pierMesh.instanceMatrix.needsUpdate = true;
    beaconMesh.instanceMatrix.needsUpdate = true;
    discFillAttr.needsUpdate = true;
    discInnerAttr.needsUpdate = true;
    beaconFillAttr.needsUpdate = true;
  };

  return {
    group,
    beforeTick(w: World): void {
      for (let i = 0; i < shipCount; i += 1) {
        const p = w.ships[i]!.pos;
        prevPos[i * 3] = p.x;
        prevPos[i * 3 + 1] = p.y;
        prevPos[i * 3 + 2] = p.z;
      }
    },
    reset,
    setDepthRingsVisible(visible: boolean): void {
      ringMesh.visible = visible;
    },
    update(w, alpha, frameDt, elapsedSec, tideScale, moonDir, camera): void {
      timeUniform.value = elapsedSec;
      moonUniform.value.copy(moonDir);
      const dt = Math.min(frameDt, 0.05);
      const turnK = 1 - Math.exp(-10 * dt);
      const tiltK = 1 - Math.exp(-8 * dt);
      const slotK = 1 - Math.exp(-6 * dt);

      writeHarbors(w, tideScale, dt);

      for (let i = 0; i < shipCount; i += 1) {
        const ship = w.ships[i]!;
        // Önceki/sonraki tick arasında interpolasyon (birim küre üzerinde normalize edilmiş lerp)
        let x = prevPos[i * 3]! + (ship.pos.x - prevPos[i * 3]!) * alpha;
        let y = prevPos[i * 3 + 1]! + (ship.pos.y - prevPos[i * 3 + 1]!) * alpha;
        let z = prevPos[i * 3 + 2]! + (ship.pos.z - prevPos[i * 3 + 2]!) * alpha;

        // Liman yuvası (yalnızca görsel): yanaşan gemiler liman çevresinde dağılır
        let tEast = 0;
        let tNorth = 0;
        if (ship.state === 'docked') {
          const harbor = w.harbors[ship.dockedAt]!;
          let rank = 0;
          let count = 0;
          for (let j = 0; j < shipCount; j += 1) {
            const other = w.ships[j]!;
            if (other.state === 'docked' && other.dockedAt === ship.dockedAt) {
              if (j < i) rank += 1;
              count += 1;
            }
          }
          harborSlotOffset(rank, count, harborVisualRadius(harbor.radiusRad, R) / R, s.slot);
          tEast = s.slot.east;
          tNorth = s.slot.north;
        }
        slotEast[i] = slotEast[i]! + (tEast - slotEast[i]!) * slotK;
        slotNorth[i] = slotNorth[i]! + (tNorth - slotNorth[i]!) * slotK;
        if (ship.state === 'docked' || Math.abs(slotEast[i]!) + Math.abs(slotNorth[i]!) > 1e-5) {
          const harborIdx = ship.dockedAt >= 0 ? ship.dockedAt : 0;
          const hp = w.harbors[harborIdx]!.pos;
          localAxes(hp.x, hp.y, hp.z);
          x += s.east.x * slotEast[i]! + s.north.x * slotNorth[i]!;
          y += s.east.y * slotEast[i]! + s.north.y * slotNorth[i]!;
          z += s.east.z * slotEast[i]! + s.north.z * slotNorth[i]!;
        }

        const len = Math.hypot(x, y, z) || 1;
        x /= len;
        y /= len;
        z /= len;
        localAxes(x, y, z);
        s.pos.x = x;
        s.pos.y = y;
        s.pos.z = z;

        const tideH = tideHeight(s.pos, w.bodies);
        const terrainH = w.terrain(s.pos);
        const grounded = ship.state === 'grounded';
        const depth = tideH - terrainH;
        const margin = depth - ship.draft;

        // Karaya oturmuş gemi arazinin üstünde durur; yüzen gemi su çizgisinde
        const baseH = grounded ? Math.max(tideH, terrainH) : tideH;
        const bob = grounded ? 0 : Math.sin(elapsedSec * 1.7 + i * 2.1) * 0.012;
        const radius = R + baseH * tideScale + bob;

        // Görsel baş yönü: gemi hiç hareket etmediyse limana bakar; sonra sim yönünü yumuşakça izler
        const targetHeading = ship.heading !== 0 ? ship.heading : initialBearing[i]!;
        visHeading[i] = visHeading[i]! + shortestAngleDelta(visHeading[i]!, targetHeading) * turnK;
        tilt[i] = tilt[i]! + ((grounded ? 1 : 0) - tilt[i]!) * tiltK;

        const sway = grounded ? 0.01 : 0.035;
        const roll = tilt[i]! * GROUNDED_ROLL_RAD + Math.sin(elapsedSec * 1.5 + i * 1.7) * sway;
        const pitch = grounded ? 0 : Math.sin(elapsedSec * 1.1 + i * 0.9) * 0.025;

        surfaceNormal(x, y, z, tideScale);
        shipMesh.setMatrixAt(i, composeFrame(visHeading[i]!, roll, pitch, SHIP_SCALE, radius));

        // Yanaşma: fener bir kez parlar
        const docked = ship.state === 'docked';
        if (docked && !wasDocked[i]) flashT[i] = 0;
        wasDocked[i] = docked;
        let flash = 0;
        if (flashT[i]! >= 0) {
          flashT[i] = flashT[i]! + dt / DOCK_FLASH_SECONDS;
          if (flashT[i]! >= 1) flashT[i] = -1;
          else flash = Math.sin(Math.PI * flashT[i]!);
        }
        flashAttr.setX(i, flash);

        // Derinlik halkası (su yüzeyinde, geminin altında). Yanaşınca gizlenir.
        surfaceNormal(x, y, z, tideScale);
        ringMesh.setMatrixAt(
          i,
          composeFrame(0, 0, 0, RING_RADIUS, R + tideH * tideScale + MARKER_LIFT),
        );
        ringDangerAttr.setX(i, dangerOfMargin(margin));
        ringOpacityAttr.setX(i, docked ? 0 : 1);

        // "!" simgesi: yalnızca karaya oturmuşken, geminin üstünde
        if (grounded) {
          s.position.set(x, y, z).multiplyScalar(radius + 1.25);
          icons.show(i, s.position, camera, R * 0.99);
        } else {
          icons.hide(i);
        }
      }

      shipMesh.instanceMatrix.needsUpdate = true;
      ringMesh.instanceMatrix.needsUpdate = true;
      flashAttr.needsUpdate = true;
      ringDangerAttr.needsUpdate = true;
      ringOpacityAttr.needsUpdate = true;
    },
    dispose(): void {
      group.removeFromParent();
      icons.dispose();
      shipGeometry.dispose();
      pierGeometry.dispose();
      ringGeometry.dispose();
      discGeometry.dispose();
      beaconGeometry.dispose();
      beaconMaterial.dispose();
      beaconMesh.dispose();
      litMaterial.dispose();
      ringMaterial.dispose();
      discMaterial.dispose();
      shipMesh.dispose();
      pierMesh.dispose();
      ringMesh.dispose();
      discMesh.dispose();
    },
  };
}
