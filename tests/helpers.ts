import type { Level } from '../src/levels/schema';
import { createTerrainFromLevel } from '../src/sim/terrain';

/** Testler için düz, gürültüsüz açık deniz bölümü; ihtiyaç duyulan alanlar override edilir. */
export function makeLevel(overrides: Partial<Level> = {}): Level {
  return {
    id: 'test',
    name: 'Test',
    chapter: 1,
    planet: { radius: 10, seed: 1, seabed: { depth: -3, noiseAmp: 0, noiseFreq: 0.0001 } },
    terrain: [],
    bodies: [{ kind: 'moon', amp: 1, orbit: 'equatorial', start: 0, response: 2.8 }],
    ships: [{ at: [0, 30], draft: 0.6 }],
    harbors: [{ at: [0, 0], radius: 4 }],
    goals: { primary: [{ type: 'shipsDocked', count: 1 }] },
    ...overrides,
  };
}

export function terrainOf(level: Level): ReturnType<typeof createTerrainFromLevel> {
  return createTerrainFromLevel(level);
}
