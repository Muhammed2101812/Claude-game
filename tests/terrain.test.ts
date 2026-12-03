import { describe, expect, it } from 'vitest';
import { createTerrainSampler, PROTOTYPE_TERRAIN } from '../src/sim/terrain';
import { dirToEquirectUV, dot, equirectUVToDir, latLonToDir } from '../src/sim/vec3';

describe('terrainHeight', () => {
  it('aynı yapılandırmayla deterministik sonuç üretir', () => {
    const a = createTerrainSampler(PROTOTYPE_TERRAIN);
    const b = createTerrainSampler(PROTOTYPE_TERRAIN);

    const samples = [
      latLonToDir(8, 25),
      latLonToDir(0, 0),
      latLonToDir(-30, 140),
      latLonToDir(45, -90),
    ];

    for (const p of samples) {
      expect(a(p)).toBe(b(p));
    }
  });

  it('prototip adasının merkezi deniz seviyesinin üzerinde, karşı okyanus derinlerdedir', () => {
    const sample = createTerrainSampler(PROTOTYPE_TERRAIN);
    const islandCenter = latLonToDir(8, 25);
    const oppositeOcean = latLonToDir(-8, -155);

    expect(sample(islandCenter)).toBeGreaterThan(1.0);
    expect(sample(oppositeOcean)).toBeLessThan(-1.0);
  });

  it('dirToEquirectUV ve equirectUVToDir geri dönüşümü tutarlıdır', () => {
    const dirs = [
      latLonToDir(0, 0),
      latLonToDir(25, 70),
      latLonToDir(-40, -120),
      latLonToDir(60, 170),
    ];

    for (const d of dirs) {
      const { u, v } = dirToEquirectUV(d);
      const back = equirectUVToDir(u, v);
      expect(dot(d, back)).toBeCloseTo(1, 6);
    }
  });
});
