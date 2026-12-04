import { describe, expect, it } from 'vitest';
import {
  createTerrainFromLevel,
  createTerrainSampler,
  PROTOTYPE_TERRAIN,
  terrainGradient,
  type TerrainConfig,
} from '../src/sim/terrain';
import { dirToEquirectUV, dot, equirectUVToDir, latLonToDir, length, vec3 } from '../src/sim/vec3';

/** Gürültüsüz taban: damga şekillerini temiz ölçmek için. */
const FLAT_SEABED = { depth: -2, noiseAmp: 0, noiseFreq: 0.0001 } as const;

function flatConfig(stamps: TerrainConfig['stamps']): TerrainConfig {
  return { seed: 7, seabed: FLAT_SEABED, stamps };
}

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

describe('kum dili (sandbar)', () => {
  const sample = createTerrainSampler(
    flatConfig([{ type: 'sandbar', from: [0, 60], to: [0, 90], width: 4, height: 0.2 }]),
  );

  it('ortasında yükseklik ≈ height', () => {
    expect(sample(latLonToDir(0, 75))).toBeCloseTo(0.2, 2);
  });

  it("width'in 2 katı uzakta (yanal) deniz tabanıdır", () => {
    expect(sample(latLonToDir(8, 75))).toBeCloseTo(-2, 2);
    expect(sample(latLonToDir(-8, 75))).toBeCloseTo(-2, 2);
  });

  it('yayın uzantısında (segment dışında, aynı çember üzerinde) kum dili yoktur', () => {
    expect(sample(latLonToDir(0, 110))).toBeCloseTo(-2, 2);
    expect(sample(latLonToDir(0, 40))).toBeCloseTo(-2, 2);
  });

  it('uçları yuvarlatılmıştır: uç noktası yüksek, ucun hemen ötesi düşer', () => {
    expect(sample(latLonToDir(0, 60))).toBeGreaterThan(0.1);
    expect(sample(latLonToDir(0, 56))).toBeLessThan(sample(latLonToDir(0, 59)));
  });

  it('eğik (ekvator dışı) büyük çember yayında da çalışır', () => {
    const s = createTerrainSampler(
      flatConfig([{ type: 'sandbar', from: [30, 0], to: [30, 40], width: 6, height: 0.3 }]),
    );
    // büyük çember yayının orta noktası (küre ortası, enlem 30'dan yüksek)
    const mid = latLonToDir(30, 0);
    const end = latLonToDir(30, 40);
    const m = vec3(mid.x + end.x, mid.y + end.y, mid.z + end.z);
    const mDir = vec3(m.x / length(m), m.y / length(m), m.z / length(m));
    expect(s(mDir)).toBeCloseTo(0.3, 2);
  });
});

describe('resif', () => {
  const sample = createTerrainSampler(
    flatConfig([
      { type: 'reef', at: [0, 0], radius: 8, height: -0.3 },
      { type: 'island', at: [0, 60], radius: 10, height: 1.5 },
    ]),
  );

  it('zirvesi deniz seviyesinin altında, deniz tabanının üstündedir', () => {
    const top = sample(latLonToDir(0, 0));
    expect(top).toBeLessThan(0);
    expect(top).toBeGreaterThan(-2);
    expect(top).toBeCloseTo(-0.3, 2);
  });

  it('adadan alçaktır', () => {
    expect(sample(latLonToDir(0, 0))).toBeLessThan(sample(latLonToDir(0, 60)));
  });

  it('üst üste binen resif adayı alçaltmaz (Math.max birleşimi)', () => {
    const overlap = createTerrainSampler(
      flatConfig([
        { type: 'island', at: [0, 0], radius: 10, height: 1.5 },
        { type: 'reef', at: [0, 0], radius: 12, height: -0.3 },
      ]),
    );
    expect(overlap(latLonToDir(0, 0))).toBeCloseTo(1.5, 2);
  });
});

describe('createTerrainFromLevel', () => {
  it('planet ve terrain alanlarından createTerrainSampler ile aynı sonucu üretir', () => {
    const stamps = [{ type: 'island', at: [8, 25], radius: 20, height: 1.2 }] as const;
    const fromLevel = createTerrainFromLevel({
      planet: { seed: 5, seabed: { depth: -1.5, noiseAmp: 0.3, noiseFreq: 1.6 } },
      terrain: stamps,
    });
    const direct = createTerrainSampler({
      seed: 5,
      seabed: { depth: -1.5, noiseAmp: 0.3, noiseFreq: 1.6 },
      stamps,
    });
    for (const p of [latLonToDir(8, 25), latLonToDir(-20, 100)]) {
      expect(fromLevel(p)).toBe(direct(p));
    }
  });
});

describe('terrainGradient', () => {
  const a = vec3(0.6, 0.0, 0.8);
  const linear = (p: { x: number; y: number; z: number }): number => dot(p, a);
  const quad = (p: { x: number; y: number; z: number }): number => dot(p, a) ** 2;

  it('yüzeye teğettir', () => {
    for (const p of [latLonToDir(10, 20), latLonToDir(-50, 130), latLonToDir(89, 0)]) {
      const g = terrainGradient(quad, p);
      expect(Math.abs(dot(g, p))).toBeLessThan(1e-6);
    }
  });

  it('doğrusal ve karesel test fonksiyonlarında analitik değerle uyuşur', () => {
    for (const p of [latLonToDir(10, 20), latLonToDir(-50, 130), latLonToDir(0, 45)]) {
      const c = dot(p, a);
      const expectLin = vec3(a.x - c * p.x, a.y - c * p.y, a.z - c * p.z);
      const gl = terrainGradient(linear, p);
      expect(gl.x).toBeCloseTo(expectLin.x, 5);
      expect(gl.y).toBeCloseTo(expectLin.y, 5);
      expect(gl.z).toBeCloseTo(expectLin.z, 5);

      const gq = terrainGradient(quad, p);
      expect(gq.x).toBeCloseTo(2 * c * expectLin.x, 5);
      expect(gq.y).toBeCloseTo(2 * c * expectLin.y, 5);
      expect(gq.z).toBeCloseTo(2 * c * expectLin.z, 5);
    }
  });
});
