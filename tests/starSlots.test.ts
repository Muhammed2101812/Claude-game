import { describe, expect, it } from 'vitest';
import { buildStarSlots, describeStarGoal, STAR_SLOT_COUNT } from '../src/game/starSlots';
import { createGoals } from '../src/sim/goals';
import { makeLevel } from './helpers';

describe('buildStarSlots', () => {
  it('her zaman üç yuva üretir; tanımsız yuvalar boş ve etkin değildir', () => {
    const goals = createGoals(
      makeLevel({
        goals: {
          primary: [{ type: 'shipsDocked', count: 1 }],
          stars: [{ type: 'moonTravelMax', deg: 120 }],
        },
      }),
    );
    const slots = buildStarSlots(goals);
    expect(slots).toHaveLength(STAR_SLOT_COUNT);
    expect(slots[0]).toEqual({ earned: false, active: true, label: 'Ay en fazla 120° yol alsın' });
    expect(slots[1]).toEqual({ earned: false, active: false, label: '' });
    expect(slots[2]).toEqual({ earned: false, active: false, label: '' });
  });

  it('kazanılan desteklenen hedef dolu yuva olur; Faz 3 hedefleri kazanılmış sayılmaz', () => {
    const goals = createGoals(
      makeLevel({
        goals: {
          primary: [{ type: 'shipsDocked', count: 1 }],
          stars: [{ type: 'moonTravelMax', deg: 120 }, { type: 'noFlood' }],
        },
      }),
    );
    goals.stars[0]!.met = true;
    goals.stars[1]!.met = true; // desteklenmiyor → sayılmaz
    const slots = buildStarSlots(goals);
    expect(slots[0]!.earned).toBe(true);
    expect(slots[1]).toMatchObject({ earned: false, active: false });
  });

  it('hedef açıklamaları Türkçe', () => {
    expect(describeStarGoal({ type: 'shipsDocked', count: 2 })).toBe('2 gemi limanda');
  });
});
