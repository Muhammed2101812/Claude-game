import { describe, expect, it } from 'vitest';
import { QUALITY_PRESETS } from '../src/core/quality';
import level18 from '../src/levels/data/1-8.json';
import { parseLevel } from '../src/levels/validate';
import { computeDecor } from '../src/render/decor/decorPlacement';
import {
  createLighthouseBeamGeometry,
  createLighthouseTowerGeometry,
} from '../src/render/fx/lighthouse';
import { createTerrainFromLevel } from '../src/sim/terrain';
import { dot, latLonToDir } from '../src/sim/vec3';

describe('F4.1-G1: ışık efektleri', () => {
  it('parçacık sayısı kademeye göre 0 / 300 / 800', () => {
    expect(QUALITY_PRESETS.low.particleCount).toBe(0);
    expect(QUALITY_PRESETS.medium.particleCount).toBe(300);
    expect(QUALITY_PRESETS.high.particleCount).toBe(800);
  });

  it('1-8 bölümünde bir deniz feneri var ve bölüm geçerli', () => {
    const level = parseLevel(level18, '1-8');
    expect(level.lighthouses).toEqual([{ at: [14, 40] }]);
  });

  it('fener geometrileri küçük ve beklenen öznitelikleri taşır', () => {
    const tower = createLighthouseTowerGeometry();
    expect(tower.getAttribute('position').count / 3).toBeLessThan(200);
    expect(tower.getAttribute('color')).toBeDefined();
    const beam = createLighthouseBeamGeometry();
    for (const name of ['position', 'aKind', 'aSide', 'aAlong']) {
      expect(beam.getAttribute(name)).toBeDefined();
    }
  });

  it('dekor fener çevresinde ağaç/kaya bırakmaz', () => {
    const level = parseLevel(level18, '1-8');
    const placement = computeDecor(level, createTerrainFromLevel(level));
    const ref = latLonToDir(14, 40);
    for (const item of [...placement.trees, ...placement.rocks]) {
      const deg = (Math.acos(Math.min(1, dot(item.dir, ref))) * 180) / Math.PI;
      expect(deg).toBeGreaterThanOrEqual(2);
    }
  });
});
