import { describe, expect, it } from 'vitest';
import { LOST_ANIM_TICKS, lostProgress } from '../src/render/village/villageVisuals';
import { getLevel } from '../src/levels/loader';
import { createWorld, tickWorld } from '../src/sim/world';
import { latLonToDir } from '../src/sim/vec3';
import { createTerrainFromLevel } from '../src/sim/terrain';

describe('kayıp animasyonu ilerlemesi (G2)', () => {
  it("oyun sürerken 0; kaybedildikten sonra sim tick sayısından türer ve 1'de kalır", () => {
    const level = getLevel('dev-koy')!;
    const world = createWorld(level, createTerrainFromLevel(level));
    expect(lostProgress(world, 0)).toBe(0);
    const target = latLonToDir(0, 72);
    let guard = 0;
    while (world.status === 'playing' && guard < 60 * 60) {
      tickWorld(world, { moonTargets: [guard === 0 ? target : null] }, 1 / 60);
      guard += 1;
    }
    expect(world.status).toBe('lost');
    expect(lostProgress(world, 0)).toBe(0);
    for (let i = 0; i < LOST_ANIM_TICKS / 2; i += 1) {
      tickWorld(world, { moonTargets: [null] }, 1 / 60);
    }
    expect(lostProgress(world, 0)).toBeCloseTo(0.5, 5);
    for (let i = 0; i < LOST_ANIM_TICKS; i += 1) {
      tickWorld(world, { moonTargets: [null] }, 1 / 60);
    }
    expect(lostProgress(world, 0.9)).toBe(1);
  });
});
