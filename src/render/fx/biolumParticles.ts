import * as THREE from 'three';
import type { QualityPreset } from '../../core/quality';
import { createRng, type SeededRng } from '../../core/rng';
import fragmentShader from '../../shaders/biolumParticles.frag?raw';
import vertexShader from '../../shaders/biolumParticles.vert?raw';
import { tideHeight, tideRate } from '../../sim/tide';
import type { World } from '../../sim/world';

/** Havuz üst sınırı (high kademesi); düşük kademeler `drawRange` ile daha azını kullanır. */
export const MAX_BIOLUM_PARTICLES = 800;

/** Kare başına en çok bu kadar doğuş denemesi yapılır. */
const SPAWN_ATTEMPTS = 14;
/** |dh/dt| → doğuş olasılığı çarpanı. */
const SPAWN_GAIN = 0.9;
const MIN_LIFE = 0.8;
const MAX_LIFE = 1.7;
/** Sudan bu kadar (genlik birimi) derin olmayan yerde doğmaz. */
const MIN_WATER_DEPTH = 0.08;
const LIFT = 0.05;

export interface BiolumParticles {
  readonly points: THREE.Points;
  /** Canlı parçacık sayısı (test ve teşhis). */
  aliveCount(): number;
  update(
    world: World,
    camera: THREE.PerspectiveCamera,
    frameDt: number,
    planetRadius: number,
    tideScale: number,
  ): void;
  setQuality(quality: QualityPreset): void;
  reset(): void;
  dispose(): void;
}

/**
 * Su hızlı hareket ederken (|dh/dt| büyük) yüzeyde doğan kısa ömürlü turkuaz parçacıklar.
 * Tek `Points` (1 draw call), önceden ayrılmış havuz; kare döngüsünde tahsis yoktur.
 * Yalnızca render'dadır: sim'den okur, sim'i etkilemez. Düşük kademede (0 parçacık) çizilmez.
 */
export function createBiolumParticles(
  quality: QualityPreset,
  colorHex: string,
  seed: number,
): BiolumParticles {
  const n = MAX_BIOLUM_PARTICLES;
  const dirs = new Float32Array(n * 3);
  const age = new Float32Array(n);
  const maxLife = new Float32Array(n);
  const positions = new Float32Array(n * 3);
  const lifeData = new Float32Array(n).fill(-1);
  const alive = new Uint8Array(n);

  const geometry = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(positions, 3);
  posAttr.setUsage(THREE.DynamicDrawUsage);
  const lifeAttr = new THREE.BufferAttribute(lifeData, 1);
  lifeAttr.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position', posAttr);
  geometry.setAttribute('aLife', lifeAttr);

  const uniforms = {
    uColor: { value: new THREE.Color(colorHex) },
    uSize: { value: 0.1 },
    uScale: { value: 1000 },
  };
  const material = new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const points = new THREE.Points(geometry, material);
  points.name = 'biolum-particles';
  points.frustumCulled = false;
  points.renderOrder = 6;

  let rng: SeededRng = createRng(seed);
  let count = Math.min(n, quality.particleCount);
  let cursor = 0;
  let live = 0;
  const scratch = { x: 0, y: 0, z: 0 };

  const apply = (): void => {
    geometry.setDrawRange(0, count);
    points.visible = count > 0;
  };
  apply();

  const kill = (i: number): void => {
    alive[i] = 0;
    lifeData[i] = -1;
    live -= 1;
  };

  return {
    points,
    aliveCount: () => live,
    update(world, camera, frameDt, planetRadius, tideScale): void {
      if (count === 0) return;
      const bodies = world.bodies;

      // Yaşlandır
      for (let i = 0; i < count; i += 1) {
        if (alive[i] === 0) continue;
        age[i]! += frameDt / maxLife[i]!;
        if (age[i]! >= 1) kill(i);
      }

      // Doğur: kameraya bakan yarıdan rastgele nokta; olasılık |dh/dt| ile orantılı, yalnızca suda
      const cam = camera.position;
      const camLen = Math.hypot(cam.x, cam.y, cam.z) || 1;
      const cx = cam.x / camLen;
      const cy = cam.y / camLen;
      const cz = cam.z / camLen;
      for (let a = 0; a < SPAWN_ATTEMPTS; a += 1) {
        const z = rng.range(-1, 1);
        const phi = rng.range(0, Math.PI * 2);
        const r = Math.sqrt(1 - z * z);
        scratch.x = r * Math.cos(phi);
        scratch.y = z;
        scratch.z = r * Math.sin(phi);
        if (scratch.x * cx + scratch.y * cy + scratch.z * cz < 0.1) continue;
        const rate = Math.abs(tideRate(scratch, bodies));
        if (rng.next() > rate * SPAWN_GAIN) continue;
        if (tideHeight(scratch, bodies) - world.terrain(scratch) < MIN_WATER_DEPTH) continue;
        // Boş yuva bul (en çok 6 deneme); yoksa bu denemeyi bırak
        let slot = -1;
        for (let k = 0; k < 6; k += 1) {
          cursor = (cursor + 1) % count;
          if (alive[cursor] === 0) {
            slot = cursor;
            break;
          }
        }
        if (slot < 0) break;
        alive[slot] = 1;
        live += 1;
        age[slot] = 0;
        maxLife[slot] = rng.range(MIN_LIFE, MAX_LIFE);
        dirs[slot * 3] = scratch.x;
        dirs[slot * 3 + 1] = scratch.y;
        dirs[slot * 3 + 2] = scratch.z;
      }

      // Konum ve ömür öznitelikleri (parçacık suyun yüzeyiyle birlikte hareket eder)
      for (let i = 0; i < count; i += 1) {
        if (alive[i] === 0) {
          lifeData[i] = -1;
          continue;
        }
        scratch.x = dirs[i * 3]!;
        scratch.y = dirs[i * 3 + 1]!;
        scratch.z = dirs[i * 3 + 2]!;
        const rad = planetRadius + tideHeight(scratch, bodies) * tideScale + LIFT;
        positions[i * 3] = scratch.x * rad;
        positions[i * 3 + 1] = scratch.y * rad;
        positions[i * 3 + 2] = scratch.z * rad;
        lifeData[i] = age[i]!;
      }
      posAttr.needsUpdate = true;
      lifeAttr.needsUpdate = true;

      // Nokta boyutu: piksel/dünya birimi ölçeği
      const pxHeight =
        window.innerHeight * Math.min(window.devicePixelRatio || 1, quality.maxPixelRatio);
      uniforms.uScale.value = pxHeight / (2 * Math.tan((camera.fov * Math.PI) / 360));
    },
    setQuality(next: QualityPreset): void {
      quality = next;
      count = Math.min(n, next.particleCount);
      for (let i = count; i < n; i += 1) {
        if (alive[i] === 1) kill(i);
        lifeData[i] = -1;
      }
      lifeAttr.needsUpdate = true;
      apply();
    },
    reset(): void {
      for (let i = 0; i < n; i += 1) {
        alive[i] = 0;
        lifeData[i] = -1;
      }
      live = 0;
      cursor = 0;
      rng = createRng(seed);
      lifeAttr.needsUpdate = true;
    },
    dispose(): void {
      points.removeFromParent();
      geometry.dispose();
      material.dispose();
    },
  };
}
