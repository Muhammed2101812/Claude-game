import * as THREE from 'three';
import type { TerrainHeightFn } from '../../sim/terrain';
import { equirectUVToDir } from '../../sim/vec3';

export interface PlanetTerrainVisual {
  readonly mesh: THREE.Mesh;
  readonly depthTexture: THREE.DataTexture;
  updateTideScale(tideScale: number): void;
  dispose(): void;
}

const COLOR_SEABED = new THREE.Color(0x162534);
const COLOR_SAND = new THREE.Color(0xc9b99a);
const COLOR_LAND = new THREE.Color(0x4f6d5a);
const COLOR_PEAK = new THREE.Color(0x66806e);

/**
 * Arazi yüksekliğini R16F (HalfFloat) equirectangular texture'a bake eder.
 * Mobilde 32-bit float linear filtreleme garanti olmadığı için HalfFloat kullanılır.
 */
export function bakeTerrainDepthTexture(
  terrainHeight: TerrainHeightFn,
  width = 1024,
  height = 512,
): THREE.DataTexture {
  const data = new Uint16Array(width * height);

  for (let y = 0; y < height; y += 1) {
    const v = (y + 0.5) / height;
    const rowOffset = y * width;
    for (let x = 0; x < width; x += 1) {
      const u = (x + 0.5) / width;
      const dir = equirectUVToDir(u, v);
      const h = terrainHeight(dir);
      data[rowOffset + x] = THREE.DataUtils.toHalfFloat(h);
    }
  }

  const texture = new THREE.DataTexture(data, width, height, THREE.RedFormat, THREE.HalfFloatType);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;

  return texture;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

export function createPlanetTerrain(
  terrainHeight: TerrainHeightFn,
  planetRadius: number,
  initialTideScale: number,
  detail = 32,
): PlanetTerrainVisual {
  const geometry = new THREE.IcosahedronGeometry(1, detail);
  const posAttr = geometry.getAttribute('position');
  const vertexCount = posAttr.count;

  // Birim yönler ve ham arazi yükseklikleri saklanır -> tideScale değişince hızlıca güncellenir.
  const unitDirs = new Float32Array(vertexCount * 3);
  const heights = new Float32Array(vertexCount);
  const colors = new Float32Array(vertexCount * 3);
  const tmpColor = new THREE.Color();

  for (let i = 0; i < vertexCount; i += 1) {
    const x = posAttr.getX(i);
    const y = posAttr.getY(i);
    const z = posAttr.getZ(i);
    const len = Math.hypot(x, y, z) || 1;
    const nx = x / len;
    const ny = y / len;
    const nz = z / len;

    unitDirs[i * 3] = nx;
    unitDirs[i * 3 + 1] = ny;
    unitDirs[i * 3 + 2] = nz;

    const h = terrainHeight({ x: nx, y: ny, z: nz });
    heights[i] = h;

    // Yükseklik bazlı stilize maket paleti (deniz tabanı -> kum -> ada yeşili -> zirve)
    if (h < -0.35) {
      const t = smoothstep(-1.4, -0.35, h);
      tmpColor.lerpColors(COLOR_SEABED, COLOR_SAND, t * 0.45);
    } else if (h < 0.35) {
      const t = smoothstep(-0.35, 0.35, h);
      tmpColor.lerpColors(COLOR_SEABED, COLOR_SAND, 0.45 + t * 0.55);
    } else if (h < 0.85) {
      const t = smoothstep(0.35, 0.85, h);
      tmpColor.lerpColors(COLOR_SAND, COLOR_LAND, t);
    } else {
      const t = smoothstep(0.85, 1.7, h);
      tmpColor.lerpColors(COLOR_LAND, COLOR_PEAK, t);
    }

    colors[i * 3] = tmpColor.r;
    colors[i * 3 + 1] = tmpColor.g;
    colors[i * 3 + 2] = tmpColor.b;
  }

  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const applyDisplacement = (tideScale: number): void => {
    for (let i = 0; i < vertexCount; i += 1) {
      const r = planetRadius + heights[i]! * tideScale;
      posAttr.setXYZ(i, unitDirs[i * 3]! * r, unitDirs[i * 3 + 1]! * r, unitDirs[i * 3 + 2]! * r);
    }
    posAttr.needsUpdate = true;
    geometry.computeVertexNormals();
  };

  applyDisplacement(initialTideScale);

  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.92,
    metalness: 0.02,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'planet-land';

  const depthTexture = bakeTerrainDepthTexture(terrainHeight);

  return {
    mesh,
    depthTexture,
    updateTideScale(tideScale: number): void {
      applyDisplacement(tideScale);
    },
    dispose(): void {
      geometry.dispose();
      material.dispose();
      depthTexture.dispose();
    },
  };
}
