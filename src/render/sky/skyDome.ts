import * as THREE from 'three';
import type { QualityPreset } from '../../core/quality';
import skyFrag from '../../shaders/sky.frag?raw';
import skyVert from '../../shaders/sky.vert?raw';

export interface SkyDome {
  readonly mesh: THREE.Mesh;
  update(time: number, moonDir: THREE.Vector3): void;
  setColors(zenithHex: string, horizonHex: string): void;
  setQuality(quality: QualityPreset): void;
  dispose(): void;
}

function starDensityFromCount(starCount: number): number {
  return Math.max(0, Math.min(1, (starCount - 800) / (4000 - 800)));
}

export function createSkyDome(
  quality: QualityPreset,
  zenithHex = '#0B1026',
  horizonHex = '#2A2F5B',
): SkyDome {
  const geometry = new THREE.SphereGeometry(260, 32, 24);
  const uniforms = {
    uTime: { value: 0 },
    uStarDensity: { value: starDensityFromCount(quality.starCount) },
    uZenithColor: { value: new THREE.Color(zenithHex) },
    uHorizonColor: { value: new THREE.Color(horizonHex) },
    uMoonDir: { value: new THREE.Vector3(1, 0, 0) },
  };

  const material = new THREE.ShaderMaterial({
    vertexShader: skyVert,
    fragmentShader: skyFrag,
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'sky-dome';
  mesh.renderOrder = -10;

  return {
    mesh,
    update(time: number, moonDir: THREE.Vector3): void {
      uniforms.uTime.value = time;
      uniforms.uMoonDir.value.copy(moonDir);
    },
    setColors(zenith: string, horizon: string): void {
      uniforms.uZenithColor.value.set(zenith);
      uniforms.uHorizonColor.value.set(horizon);
    },
    setQuality(nextQuality: QualityPreset): void {
      uniforms.uStarDensity.value = starDensityFromCount(nextQuality.starCount);
    },
    dispose(): void {
      geometry.dispose();
      material.dispose();
    },
  };
}
