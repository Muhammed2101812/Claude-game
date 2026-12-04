import { describe, expect, it } from 'vitest';
import { QUALITY_PRESETS } from '../src/core/quality';
import {
  CLEAR_PATH_DEG,
  CLEAR_VILLAGE_DEG,
  computeDecor,
  DECOR_TIDE_MARGIN,
  MAX_TREES,
  ROCK_COUNT,
  TREE_SPACING_DEG,
} from '../src/render/decor/decorPlacement';
import { getLevel } from '../src/levels/loader';
import { createPathNetwork } from '../src/sim/paths';
import { createWorld, hashWorld, tickWorld } from '../src/sim/world';
import { DEG_TO_RAD, dot, latLonToDir } from '../src/sim/vec3';
import { makeLevel, terrainOf } from './helpers';

const angleDeg = (a: ReturnType<typeof latLonToDir>, b: ReturnType<typeof latLonToDir>) =>
  Math.acos(Math.min(1, Math.max(-1, dot(a, b)))) / DEG_TO_RAD;

/** Geniş, yüksek tek ada + köy + yol + liman: dekor kurallarını sınamak için. */
function bigIslandLevel(seed = 99) {
  return makeLevel({
    planet: { radius: 10, seed, seabed: { depth: -2, noiseAmp: 0.3, noiseFreq: 1.6 } },
    terrain: [{ type: 'island', at: [0, 0], radius: 40, height: 2.0, softness: 0.4 }],
    ships: [],
    harbors: [{ at: [0, 30], radius: 5 }],
    villages: [{ at: [10, 0], base: 0.6, floodTime: 10 }],
    paths: {
      nodes: [
        [10, 0],
        [10, 20],
      ],
      edges: [[0, 1]],
    },
    villagers: [{ from: 0, to: 1, count: 2 }],
    goals: { primary: [{ type: 'villagersArrived', count: 2 }] },
  });
}

describe('dekor yerleşimi (G3)', () => {
  it('aynı tohum her seferinde aynı yerleşimi verir; farklı tohum farklı verir', () => {
    const a = bigIslandLevel(99);
    const p1 = computeDecor(a, terrainOf(a));
    const p2 = computeDecor(a, terrainOf(a));
    expect(p2).toEqual(p1);
    const b = bigIslandLevel(100);
    const p3 = computeDecor(b, terrainOf(b));
    expect(p3.trees[0]!.dir).not.toEqual(p1.trees[0]!.dir);
  });

  it('geniş adada 250 ağaç ve 14 kaya yerleşir; kademeler baştan önek alır', () => {
    const level = bigIslandLevel();
    const p = computeDecor(level, terrainOf(level));
    expect(p.trees.length).toBe(MAX_TREES);
    expect(p.rocks.length).toBe(ROCK_COUNT);
    expect(QUALITY_PRESETS.low.treeCount).toBe(40);
    expect(QUALITY_PRESETS.medium.treeCount).toBe(120);
    expect(QUALITY_PRESETS.high.treeCount).toBe(250);
    // Önek özelliği: düşük kademenin ağaçları yüksek kademenin ilk 40'ıdır (konum kaymaz)
    const low = p.trees.slice(0, QUALITY_PRESETS.low.treeCount);
    expect(low).toEqual(p.trees.slice(0, 40));
  });

  it('her öğe kara üzerinde ve gelgitin ulaşamayacağı yükseklikte', () => {
    const level = bigIslandLevel();
    const terrain = terrainOf(level);
    const maxTide = level.bodies.reduce((s, b) => s + b.amp, 0);
    const p = computeDecor(level, terrain);
    for (const item of [...p.trees, ...p.rocks]) {
      expect(terrain(item.dir)).toBeGreaterThan(maxTide + DECOR_TIDE_MARGIN);
      expect(item.ground).toBeCloseTo(terrain(item.dir), 9);
    }
  });

  it('yollara, köylere ve limanlara mesafe bırakır; ağaçlar arası aralık korunur', () => {
    const level = bigIslandLevel();
    const terrain = terrainOf(level);
    const p = computeDecor(level, terrain);
    const net = createPathNetwork(level.paths, terrain);
    const pathPts = [...net.nodes, ...net.edges.flatMap((e) => e.samples)];
    const village = latLonToDir(10, 0);
    const harbor = latLonToDir(0, 30);
    for (const item of [...p.trees, ...p.rocks]) {
      for (const q of pathPts) expect(angleDeg(item.dir, q)).toBeGreaterThanOrEqual(CLEAR_PATH_DEG);
      expect(angleDeg(item.dir, village)).toBeGreaterThanOrEqual(CLEAR_VILLAGE_DEG);
      expect(angleDeg(item.dir, harbor)).toBeGreaterThanOrEqual(5);
    }
    for (let i = 0; i < p.trees.length; i += 1) {
      for (let j = i + 1; j < p.trees.length; j += 1) {
        expect(angleDeg(p.trees[i]!.dir, p.trees[j]!.dir)).toBeGreaterThanOrEqual(
          TREE_SPACING_DEG - 1e-6,
        );
      }
    }
  });

  it('adası olmayan bölümde dekor yoktur', () => {
    const level = makeLevel();
    const p = computeDecor(level, terrainOf(level));
    expect(p.trees).toHaveLength(0);
    expect(p.rocks).toHaveLength(0);
  });

  it('dekor üretimi simülasyonu etkilemez (hash aynı)', () => {
    const level = getLevel('dev-koy')!;
    const run = (withDecor: boolean): string => {
      const terrain = terrainOf(level);
      if (withDecor) computeDecor(level, terrain);
      const w = createWorld(level, terrain);
      for (let i = 0; i < 600; i += 1) tickWorld(w, { moonTargets: [null] }, 1 / 60);
      return hashWorld(w);
    };
    expect(run(true)).toBe(run(false));
  });
});
