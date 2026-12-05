import * as THREE from 'three';
import type { QualityPreset } from '../../core/quality';
import type { CelestialBody } from '../../sim/bodies';
import { MAX_TIDE_BODIES } from '../../sim/tide';
import tideGlsl from '../../shaders/common/tide.glsl?raw';
import oceanFragRaw from '../../shaders/ocean.frag?raw';
import oceanVertRaw from '../../shaders/ocean.vert?raw';

export interface OceanPalette {
  deepColor: string;
  shallowColor: string;
  foamColor: string;
  biolumColor: string;
  skyHorizonColor: string;
  moonColor: string;
}

export interface OceanVisual {
  readonly mesh: THREE.Mesh;
  sync(
    bodies: readonly CelestialBody[],
    time: number,
    moonRenderDir: THREE.Vector3,
    previewAlpha: number,
  ): void;
  setTideScale(scale: number): void;
  setBiolumIntensity(intensity: number): void;
  setDepthFalloff(falloff: number): void;
  setPalette(palette: Partial<OceanPalette>): void;
  setQuality(quality: QualityPreset): void;
  dispose(): void;
}

function injectTideChunk(source: string): string {
  return source.replace('// @include tide', tideGlsl);
}

export function createOceanMesh(
  planetRadius: number,
  tideScale: number,
  terrainTexture: THREE.DataTexture,
  quality: QualityPreset,
  palette: OceanPalette,
): OceanVisual {
  const uBodies = Array.from({ length: MAX_TIDE_BODIES }, () => new THREE.Vector4(1, 0, 0, 0));
  const uBodyVel = Array.from({ length: MAX_TIDE_BODIES }, () => new THREE.Vector4(0, 0, 0, 0));
  const uTargetBodies = Array.from(
    { length: MAX_TIDE_BODIES },
    () => new THREE.Vector4(1, 0, 0, 0),
  );

  const uniforms = {
    uBodyCount: { value: 0 },
    uBodies: { value: uBodies },
    uBodyVel: { value: uBodyVel },
    uTargetBodies: { value: uTargetBodies },
    uTerrainTex: { value: terrainTexture },
    uPlanetRadius: { value: planetRadius },
    uTideScale: { value: tideScale },
    uTime: { value: 0 },
    uWaveSines: { value: quality.waveSines },
    uDepthFalloff: { value: 1.45 },
    uBiolumIntensity: { value: 0.72 },
    uPreviewAlpha: { value: 0 },
    uDeepColor: { value: new THREE.Color(palette.deepColor) },
    uShallowColor: { value: new THREE.Color(palette.shallowColor) },
    uFoamColor: { value: new THREE.Color(palette.foamColor) },
    uBiolumColor: { value: new THREE.Color(palette.biolumColor) },
    uSkyHorizonColor: { value: new THREE.Color(palette.skyHorizonColor) },
    uMoonColor: { value: new THREE.Color(palette.moonColor) },
    uMoonDir: { value: new THREE.Vector3(1, 0, 0) },
  };

  let currentDetail = quality.oceanDetail;
  // Düşük kademe ucuz varyant kullanır: ikinci dalgacık gürültüsü ve plankton gürültüsü yok.
  const variantDefines = (q: QualityPreset): Record<string, string> =>
    q.tier === 'low' ? { OCEAN_LOW: '1' } : {};
  const material = new THREE.ShaderMaterial({
    vertexShader: injectTideChunk(oceanVertRaw),
    fragmentShader: injectTideChunk(oceanFragRaw),
    uniforms,
    defines: variantDefines(quality),
  });

  const geometry = new THREE.IcosahedronGeometry(1, currentDetail);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'planet-ocean';

  return {
    mesh,
    sync(
      bodies: readonly CelestialBody[],
      time: number,
      moonRenderDir: THREE.Vector3,
      previewAlpha: number,
    ): void {
      const count = Math.min(bodies.length, MAX_TIDE_BODIES);
      uniforms.uBodyCount.value = count;
      uniforms.uTime.value = time;
      uniforms.uPreviewAlpha.value = previewAlpha;
      uniforms.uMoonDir.value.copy(moonRenderDir);

      for (let i = 0; i < count; i += 1) {
        const b = bodies[i]!;
        uBodies[i]!.set(b.dir.x, b.dir.y, b.dir.z, b.amp);
        uBodyVel[i]!.set(b.vel.x, b.vel.y, b.vel.z, b.ampVel);
        uTargetBodies[i]!.set(b.target.x, b.target.y, b.target.z, b.targetAmp);
      }
    },
    setTideScale(scale: number): void {
      uniforms.uTideScale.value = scale;
    },
    setBiolumIntensity(intensity: number): void {
      uniforms.uBiolumIntensity.value = intensity;
    },
    setDepthFalloff(falloff: number): void {
      uniforms.uDepthFalloff.value = falloff;
    },
    setPalette(next: Partial<OceanPalette>): void {
      if (next.deepColor) uniforms.uDeepColor.value.set(next.deepColor);
      if (next.shallowColor) uniforms.uShallowColor.value.set(next.shallowColor);
      if (next.foamColor) uniforms.uFoamColor.value.set(next.foamColor);
      if (next.biolumColor) uniforms.uBiolumColor.value.set(next.biolumColor);
      if (next.skyHorizonColor) uniforms.uSkyHorizonColor.value.set(next.skyHorizonColor);
      if (next.moonColor) uniforms.uMoonColor.value.set(next.moonColor);
    },
    setQuality(nextQuality: QualityPreset): void {
      uniforms.uWaveSines.value = nextQuality.waveSines;
      const wasLow = material.defines?.['OCEAN_LOW'] !== undefined;
      if (wasLow !== (nextQuality.tier === 'low')) {
        material.defines = variantDefines(nextQuality);
        material.needsUpdate = true; // shader varyantı değişti: yeniden derle
      }
      if (nextQuality.oceanDetail !== currentDetail) {
        currentDetail = nextQuality.oceanDetail;
        const oldGeo = mesh.geometry;
        mesh.geometry = new THREE.IcosahedronGeometry(1, currentDetail);
        oldGeo.dispose();
      }
    },
    dispose(): void {
      mesh.geometry.dispose();
      material.dispose();
    },
  };
}
