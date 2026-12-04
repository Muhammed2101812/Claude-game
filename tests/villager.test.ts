import { describe, expect, it } from 'vitest';
import type { Level, LevelVillagers } from '../src/levels/schema';
import { createMoonBody, setBodyTarget, stepBodies } from '../src/sim/bodies';
import { createPathNetwork, nextHop, updatePassability } from '../src/sim/paths';
import { createTerrainFromLevel, type TerrainStamp } from '../src/sim/terrain';
import { latLonToDir } from '../src/sim/vec3';
import {
  countArrived,
  createVillagers,
  stepVillagers,
  VILLAGER_DEPART_GAP,
  VILLAGER_WALK_SPEED_DEG,
} from '../src/sim/villager';
import { makeLevel } from './helpers';

const DT = 1 / 60;

/** Sim ortamı: tek Ay, arazi, yol ağı ve köylüler (World'den bağımsız). */
function setup(level: Level, groups: LevelVillagers[]) {
  const terrain = createTerrainFromLevel(level);
  const net = createPathNetwork(level.paths, terrain);
  const villagers = createVillagers(groups, net);
  const moon = createMoonBody({ startLonDeg: level.bodies[0]!.start ?? 0, response: 2.8 });
  const bodies = [moon];
  return {
    net,
    villagers,
    moon,
    terrain,
    moveMoon(lon: number) {
      setBodyTarget(moon, latLonToDir(0, lon));
    },
    run(seconds: number) {
      for (let i = 0; i < Math.round(seconds / DT); i += 1) {
        stepBodies(bodies, DT);
        stepVillagers(villagers, net, bodies, terrain, DT);
      }
    },
  };
}

/** Ekvator üzerinde iki ada ve aralarında kum dili. Ay (0,125)'te iken kuru, (0,35)'te ıslak. */
const SANDBAR_PATH_NODES: [number, number][] = [
  [0, 0],
  [0, 23],
  [0, 47],
  [0, 70],
];
const sandbarStamps: TerrainStamp[] = [
  { type: 'island', at: [0, 0], radius: 5, height: 1.5 },
  { type: 'island', at: [0, 70], radius: 5, height: 1.5 },
  { type: 'sandbar', from: [0, 0], to: [0, 70], width: 6, height: 0.2, softness: 0.3 },
];

function sandbarLevel(moonStart: number): Level {
  return makeLevel({
    terrain: sandbarStamps,
    bodies: [{ kind: 'moon', amp: 1, orbit: 'equatorial', start: moonStart, response: 2.8 }],
    paths: {
      nodes: SANDBAR_PATH_NODES,
      edges: [
        [0, 1],
        [1, 2],
        [2, 3],
      ],
    },
  });
}

const group3: LevelVillagers[] = [{ from: 0, to: 3, count: 3 }];

describe('yol ağı', () => {
  it('kenarlar en fazla 1.5° aralıklı örneklenir ve uçları içerir', () => {
    const level = sandbarLevel(125);
    const net = createPathNetwork(level.paths, createTerrainFromLevel(level));
    for (const e of net.edges) {
      expect(e.samples.length).toBeGreaterThanOrEqual(Math.ceil(e.lengthDeg / 1.5) + 1);
      const first = e.samples[0]!;
      expect(first).toBe(net.nodes[e.a]);
    }
    expect(net.edges[0]!.lengthDeg).toBeCloseTo(23, 6);
  });

  it('kuru kum dilinde kenarlar geçilebilir, ıslakken değil', () => {
    for (const [moon, expected] of [
      [125, true],
      [35, false],
    ] as const) {
      const level = sandbarLevel(moon);
      const s = setup(level, group3);
      updatePassability(s.net, [s.moon]);
      expect(s.net.edges.every((e) => e.passable)).toBe(expected);
      expect(nextHop(s.net, 0, 3) >= 0).toBe(expected);
    }
  });
});

describe('köylüler', () => {
  it('kuru kum dilinden köylüler hedefe varır', () => {
    const s = setup(sandbarLevel(125), group3);
    // 70° / 6 (°/sn) ≈ 11.7 sn + son köylü için 0.8 sn aralık
    s.run(14);
    expect(s.villagers.every((v) => v.state === 'arrived')).toBe(true);
    expect(countArrived(s.villagers)).toBe(3);
  });

  it('köylüler art arda (≈0.4 sn arayla) tek sıra yürür', () => {
    const s = setup(sandbarLevel(125), group3);
    s.run(2);
    const progress = s.villagers.map((v) => v.node * 23 + v.progressDeg);
    expect(progress[0]! - progress[1]!).toBeCloseTo(
      VILLAGER_WALK_SPEED_DEG * VILLAGER_DEPART_GAP,
      0,
    );
    expect(progress[1]! - progress[2]!).toBeCloseTo(
      VILLAGER_WALK_SPEED_DEG * VILLAGER_DEPART_GAP,
      0,
    );
  });

  it('kum dili ıslakken köylüler bekler', () => {
    const s = setup(sandbarLevel(35), group3);
    s.run(10);
    for (const v of s.villagers) {
      expect(v.state).toBe('waiting');
      expect(v.node).toBe(0);
    }
    expect(countArrived(s.villagers)).toBe(0);
  });

  it('yürürken su gelince son düğüme döner, su çekilince yeniden yola çıkar', () => {
    const s = setup(sandbarLevel(125), [{ from: 0, to: 3, count: 1 }]);
    const v = s.villagers[0]!;
    s.run(5); // ≈30° yürüdü: düğüm 1'i (23°) geçti
    expect(v.state).toBe('walking');
    expect(v.node).toBe(1);

    s.moveMoon(35); // sular yükselir
    let sawRetreat = false;
    for (let i = 0; i < 60 * 6; i += 1) {
      s.run(DT);
      if (v.state === 'retreating') sawRetreat = true;
    }
    expect(sawRetreat).toBe(true);
    expect(v.state).toBe('waiting');
    expect(v.node).toBe(1); // son geçilen düğüm
    expect(v.pos).toBe(s.net.nodes[1]);

    s.moveMoon(125); // sular çekilir
    s.run(2);
    expect(v.state).toBe('walking');
    s.run(10);
    expect(v.state).toBe('arrived');
  });

  it('iki alternatif yoldan yalnızca kuru olan kullanılır', () => {
    // A(0,0) – B(0,60) doğrudan (açık deniz, ıslak) ya da A – C(30,30) – B (kuru kum dilleri)
    const detourStamps: TerrainStamp[] = [
      { type: 'island', at: [0, 0], radius: 5, height: 1.5 },
      { type: 'island', at: [0, 60], radius: 5, height: 1.5 },
      { type: 'island', at: [30, 30], radius: 4, height: 1.5 },
      { type: 'sandbar', from: [0, 0], to: [30, 30], width: 6, height: 1.5 },
      { type: 'sandbar', from: [30, 30], to: [0, 60], width: 6, height: 1.5 },
    ];
    const make = (directDry: boolean): Level =>
      makeLevel({
        terrain: directDry
          ? [...detourStamps, { type: 'sandbar', from: [0, 0], to: [0, 60], width: 6, height: 1.5 }]
          : detourStamps,
        paths: {
          nodes: [
            [0, 0],
            [0, 60],
            [30, 30],
          ],
          edges: [
            [0, 1],
            [0, 2],
            [2, 1],
          ],
        },
      });
    const maxLat = (level: Level): { arrived: boolean; maxY: number } => {
      const s = setup(level, [{ from: 0, to: 1, count: 1 }]);
      let maxY = 0;
      for (let i = 0; i < 60 * 20; i += 1) {
        s.run(DT);
        maxY = Math.max(maxY, s.villagers[0]!.pos.y);
      }
      return { arrived: s.villagers[0]!.state === 'arrived', maxY };
    };
    const wet = maxLat(make(false));
    expect(wet.arrived).toBe(true);
    expect(wet.maxY).toBeGreaterThan(0.3); // dolambaçlı yol (enlem ~30°)
    const dry = maxLat(make(true));
    expect(dry.arrived).toBe(true);
    expect(dry.maxY).toBeLessThan(0.05); // doğrudan ekvator yolu
  });

  it('tüm köylüler sırayla varınca sayı doğru artar', () => {
    const s = setup(sandbarLevel(125), group3);
    const counts = new Set<number>();
    for (let i = 0; i < 60 * 14; i += 1) {
      s.run(DT);
      counts.add(countArrived(s.villagers));
    }
    expect([...counts].sort()).toEqual([0, 1, 2, 3]);
  });

  it('başlangıç düğümü hedefse köylü hemen varır; köylü asla yok olmaz', () => {
    const s = setup(sandbarLevel(35), [{ from: 2, to: 2, count: 2 }]);
    s.run(0.1);
    expect(countArrived(s.villagers)).toBe(2);
  });
});
