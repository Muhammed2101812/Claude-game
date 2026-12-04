import { describe, expect, it } from 'vitest';
import type { Level } from '../src/levels/schema';
import { createCollectible, isExposed, stepCollectibles } from '../src/sim/collectibles';
import type { TerrainStamp } from '../src/sim/terrain';
import { latLonToDir } from '../src/sim/vec3';
import { createWorld, tickWorld, type World, type WorldInput } from '../src/sim/world';
import { makeLevel, terrainOf } from './helpers';

const DT = 1 / 60;

/**
 * İnci (0,0)'da, sığ bir sırtın (yükseklik 0.3) üstünde. Ay (0,0)'a başlarsa su +1 → inci su altında;
 * Ay (0,90)'a gidince su −0.5 → inci açıkta.
 */
const ridge: TerrainStamp[] = [{ type: 'reef', at: [0, 0], radius: 8, height: 0.3, softness: 0.5 }];

function pearlLevel(moonStart: number, extra: Partial<Level> = {}): Level {
  return makeLevel({
    ships: [],
    terrain: ridge,
    bodies: [{ kind: 'moon', amp: 1, orbit: 'equatorial', start: moonStart, response: 6 }],
    collectibles: [{ type: 'pearl', at: [0, 0] }],
    goals: {
      primary: [{ type: 'shipsDocked', count: 1 }],
      stars: [{ type: 'collect', id: 'pearl' }],
    },
    ...extra,
  });
}

function worldOf(level: Level): World {
  return createWorld(level, terrainOf(level));
}

const tick = (w: World, input: WorldInput): void => tickWorld(w, input, DT);

describe('toplanabilirler', () => {
  it('id verilmezse type olur; envanter tabandaki yüksekliği saklar', () => {
    const level = pearlLevel(0);
    const c = createCollectible({ type: 'pearl', at: [0, 0] }, terrainOf(level));
    expect(c.id).toBe('pearl');
    expect(c.collected).toBe(false);
    const named = createCollectible({ type: 'pearl', at: [0, 0], id: 'p2' }, terrainOf(level));
    expect(named.id).toBe('p2');
  });

  it('su altındayken toplama isteği yok sayılır', () => {
    const w = worldOf(pearlLevel(0));
    expect(isExposed(w.collectibles[0]!, w.bodies)).toBe(false);
    for (let i = 0; i < 30; i += 1) tick(w, { moonTargets: [null], collect: ['pearl'] });
    expect(w.collectibles[0]!.collected).toBe(false);
    expect(w.goals.stars[0]!.met).toBe(false);
  });

  it('açıktayken toplanır; başka kimlikli istek etkisizdir', () => {
    const w = worldOf(pearlLevel(90));
    expect(isExposed(w.collectibles[0]!, w.bodies)).toBe(true);
    tick(w, { moonTargets: [null], collect: ['elmas'] });
    expect(w.collectibles[0]!.collected).toBe(false);
    tick(w, { moonTargets: [null] }); // istek yok
    expect(w.collectibles[0]!.collected).toBe(false);
    tick(w, { moonTargets: [null], collect: ['pearl'] });
    expect(w.collectibles[0]!.collected).toBe(true);
  });

  it('su sonradan çekilince istek işe yarar', () => {
    const w = worldOf(pearlLevel(0));
    for (let i = 0; i < 10; i += 1) tick(w, { moonTargets: [null], collect: ['pearl'] });
    expect(w.collectibles[0]!.collected).toBe(false);
    for (let i = 0; i < 120; i += 1) {
      tick(w, { moonTargets: [i === 0 ? latLonToDir(0, 90) : null] });
    }
    tick(w, { moonTargets: [null], collect: ['pearl'] });
    expect(w.collectibles[0]!.collected).toBe(true);
  });

  it('collect yıldızı yalnızca ilgili inci toplanınca verilir', () => {
    const w = worldOf(pearlLevel(90));
    for (let i = 0; i < 5; i += 1) tick(w, { moonTargets: [null] });
    expect(w.goals.stars[0]!.met).toBe(false);
    tick(w, { moonTargets: [null], collect: ['pearl'] });
    expect(w.goals.stars[0]!.met).toBe(true);
  });

  it('iki inciden yalnızca istenen toplanır, yıldız kimliğe bağlıdır', () => {
    const level = pearlLevel(90, {
      collectibles: [
        { type: 'pearl', at: [0, 0] },
        { type: 'pearl', at: [0, 5], id: 'gizli' },
      ],
      goals: {
        primary: [{ type: 'shipsDocked', count: 1 }],
        stars: [{ type: 'collect', id: 'gizli' }],
      },
    });
    const w = worldOf(level);
    tick(w, { moonTargets: [null], collect: ['pearl'] });
    expect(w.goals.stars[0]!.met).toBe(false);
    expect(stepCollectibles(w.collectibles, w.bodies, ['gizli'])).toBe(1);
    tick(w, { moonTargets: [null] });
    expect(w.goals.stars[0]!.met).toBe(true);
  });

  it('inci toplanmadan da bölüm kazanılır; yıldız o zaman verilmez', () => {
    const level = pearlLevel(90, {
      ships: [{ at: [0, 31], draft: 0.6 }],
      harbors: [{ at: [0, 30], radius: 4 }],
    });
    const w = worldOf(level);
    tick(w, { moonTargets: [null] });
    expect(w.status).toBe('won');
    expect(w.stars).toBe(0);
  });
});
