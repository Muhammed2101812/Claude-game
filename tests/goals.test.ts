import { describe, expect, it } from 'vitest';
import { DEFAULT_SHIP_TUNING } from '../src/sim/ship';
import { latLonToDir, length } from '../src/sim/vec3';
import { createWorld, tickWorld, type World, type WorldInput } from '../src/sim/world';
import { makeLevel, terrainOf } from './helpers';
import type { Level } from '../src/levels/schema';

const DT = 1 / 60;
const IDLE: WorldInput = { moonTargets: [null] };

function worldOf(level: Level): World {
  return createWorld(level, terrainOf(level), DEFAULT_SHIP_TUNING);
}

function run(world: World, seconds: number, input: WorldInput = IDLE): void {
  for (let i = 0; i < Math.round(seconds / DT); i += 1) tickWorld(world, input, DT);
}

const angleDeg = (a: ReturnType<typeof latLonToDir>, b: ReturnType<typeof latLonToDir>): number =>
  (Math.acos(Math.min(1, a.x * b.x + a.y * b.y + a.z * b.z)) * 180) / Math.PI;

describe('liman', () => {
  it('liman yarıçapına giren gemi docked olur, merkeze çekilir, artık sürüklenmez', () => {
    const level = makeLevel({
      harbors: [{ at: [0, 0], radius: 4 }],
      ships: [{ at: [0, 3], draft: 0.6 }],
    });
    const world = worldOf(level);
    tickWorld(world, IDLE, DT);
    const ship = world.ships[0]!;
    expect(ship.state).toBe('docked');
    expect(ship.dockedAt).toBe(0);
    expect(length(ship.vel)).toBe(0);

    // Ay'ı uzağa çek: gemi yine de limanda kalır, merkeze yerleşir
    run(world, 3, { moonTargets: [latLonToDir(0, 120)] });
    expect(ship.state).toBe('docked');
    expect(angleDeg(ship.pos, latLonToDir(0, 0))).toBeLessThan(0.05);
  });

  it('liman dışındaki gemi docked olmaz', () => {
    const level = makeLevel({
      harbors: [{ at: [0, 0], radius: 4 }],
      ships: [{ at: [30, 90], draft: 0.6 }],
    });
    const world = worldOf(level);
    run(world, 0.2);
    expect(world.ships[0]!.state).not.toBe('docked');
  });

  it('sürüklenen gemi tepedeki limana kendiliğinden yanaşır', () => {
    const level = makeLevel({ ships: [{ at: [0, 25], draft: 0.6 }] });
    const world = worldOf(level);
    run(world, 10);
    expect(world.ships[0]!.state).toBe('docked');
    expect(world.status).toBe('won');
  });

  it('docked gemi çarpışmaya katılmaz', () => {
    const level = makeLevel({
      harbors: [{ at: [0, 0], radius: 4 }],
      ships: [
        { at: [0, 0], draft: 0.6 },
        { at: [0, 0.5], draft: 0.6 },
      ],
    });
    const world = worldOf(level);
    run(world, 2);
    expect(world.ships.every((s) => s.state === 'docked')).toBe(true);
    expect(angleDeg(world.ships[0]!.pos, world.ships[1]!.pos)).toBeLessThan(0.01);
  });
});

describe('hedefler', () => {
  it('count kadar gemi yanaşınca status won olur; öncesinde playing', () => {
    const level = makeLevel({
      ships: [
        { at: [0, 2], draft: 0.6 },
        { at: [0, 30], draft: 0.6 },
      ],
      goals: { primary: [{ type: 'shipsDocked', count: 2 }] },
    });
    const world = worldOf(level);
    run(world, 0.1);
    expect(world.ships[0]!.state).toBe('docked');
    expect(world.status).toBe('playing');
    expect(world.wonAtTick).toBeNull();

    let wonTick = -1;
    for (let i = 0; i < 60 * 30 && world.status === 'playing'; i += 1) {
      tickWorld(world, IDLE, DT);
      wonTick = world.tick;
    }
    expect(world.status).toBe('won');
    expect(world.wonAtTick).toBe(wonTick);
    expect(world.ships.filter((s) => s.state === 'docked')).toHaveLength(2);
  });

  it('kazanıldığı tick sonucu dondurur (wonAtTick, stars sonradan değişmez)', () => {
    const level = makeLevel({
      ships: [{ at: [0, 2], draft: 0.6 }],
      goals: {
        primary: [{ type: 'shipsDocked', count: 1 }],
        stars: [{ type: 'moonTravelMax', deg: 100 }],
      },
    });
    const world = worldOf(level);
    tickWorld(world, { moonTargets: [latLonToDir(0, 60)] }, DT);
    expect(world.status).toBe('won');
    expect(world.stars).toBe(1);
    const at = world.wonAtTick;
    run(world, 2, { moonTargets: [latLonToDir(0, -170)] }); // bütçe sonradan aşılır
    expect(world.moonTravelDeg).toBeGreaterThan(100);
    expect(world.wonAtTick).toBe(at);
    expect(world.stars).toBe(1);
  });

  it('moonTravelMax yıldızı bütçe altında kazanılır', () => {
    const level = makeLevel({
      ships: [{ at: [0, 2], draft: 0.6 }],
      goals: {
        primary: [{ type: 'shipsDocked', count: 1 }],
        stars: [{ type: 'moonTravelMax', deg: 100 }],
      },
    });
    const world = worldOf(level);
    tickWorld(world, { moonTargets: [latLonToDir(0, 90)] }, DT);
    expect(world.moonTravelDeg).toBeCloseTo(90, 6);
    expect(world.status).toBe('won');
    expect(world.stars).toBe(1);
  });

  it('moonTravelMax yıldızı bütçe üstünde kazanılmaz', () => {
    const level = makeLevel({
      ships: [{ at: [0, 2], draft: 0.6 }],
      goals: {
        primary: [{ type: 'shipsDocked', count: 1 }],
        stars: [{ type: 'moonTravelMax', deg: 100 }],
      },
    });
    const world = worldOf(level);
    tickWorld(world, { moonTargets: [latLonToDir(0, 150)] }, DT);
    expect(world.moonTravelDeg).toBeCloseTo(150, 6);
    expect(world.status).toBe('won');
    expect(world.stars).toBe(0);
  });

  it('köysüz bölümde noFlood hemen sağlanır; olmayan inciyi toplama yıldızı sağlanmaz', () => {
    const level = makeLevel({
      ships: [{ at: [0, 2], draft: 0.6 }],
      goals: {
        primary: [{ type: 'shipsDocked', count: 1 }, { type: 'noFlood' }],
        stars: [{ type: 'noFlood' }, { type: 'collect', id: 'pearl' }],
      },
    });
    const world = worldOf(level);
    tickWorld(world, IDLE, DT);
    expect(world.status).toBe('won');
    expect(world.stars).toBe(1);
  });
});
