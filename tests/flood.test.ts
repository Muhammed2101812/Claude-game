import { describe, expect, it } from 'vitest';
import type { Level } from '../src/levels/schema';
import { createVillage, FLOOD_DRAIN_FACTOR, stepFloods } from '../src/sim/flood';
import { latLonToDir } from '../src/sim/vec3';
import { createWorld, tickWorld, type World, type WorldInput } from '../src/sim/world';
import { makeLevel, terrainOf } from './helpers';

const DT = 1 / 60;
const IDLE: WorldInput = { moonTargets: [null] };

/**
 * Köy (0,0)'da, taban 0.5, floodTime 4 sn. Ay (0,0)'a başlarsa su +1 (taşar),
 * (0,90)'a gidince −0.5 (kurur). Gemisiz bölüm: ana hedef sağlanamaz, oyun sürer.
 */
function floodLevel(moonStart: number, extra: Partial<Level> = {}): Level {
  return makeLevel({
    ships: [],
    bodies: [{ kind: 'moon', amp: 1, orbit: 'equatorial', start: moonStart, response: 6 }],
    villages: [{ at: [0, 0], base: 0.5, floodTime: 4 }],
    goals: { primary: [{ type: 'shipsDocked', count: 1 }] },
    ...extra,
  });
}

function worldOf(level: Level): World {
  return createWorld(level, terrainOf(level));
}

function run(world: World, seconds: number, input: WorldInput = IDLE): void {
  for (let i = 0; i < Math.round(seconds / DT); i += 1) tickWorld(world, input, DT);
}

describe('stepFloods', () => {
  it('su base üstündeyken 1/floodTime hızla dolar, kuruyken yarı hızla boşalır', () => {
    const level = floodLevel(0);
    const w = worldOf(level);
    const village = createVillage(level.villages![0]!);
    stepFloods([village], w.bodies, 1); // su +1 > 0.5
    expect(village.floodLevel).toBeCloseTo(0.25, 9);
    expect(village.peakFlood).toBeCloseTo(0.25, 9);

    const dryLevel = floodLevel(90);
    const dryWorld = worldOf(dryLevel);
    stepFloods([village], dryWorld.bodies, 1); // su −0.5 < 0.5
    expect(village.floodLevel).toBeCloseTo(0.25 - FLOOD_DRAIN_FACTOR / 4, 9);
    expect(village.peakFlood).toBeCloseTo(0.25, 9); // tepe değeri düşmez
  });

  it('sayaç [0, 1] aralığında kalır', () => {
    const level = floodLevel(90);
    const w = worldOf(level);
    const village = createVillage(level.villages![0]!);
    for (let i = 0; i < 10; i += 1) stepFloods([village], w.bodies, 1);
    expect(village.floodLevel).toBe(0);
  });
});

describe('sel ve kaybetme', () => {
  it('su base üstünde floodTime kadar kalınca köy kaybedilir ve oyun donar', () => {
    const w = worldOf(floodLevel(0));
    run(w, 3.9);
    expect(w.status).toBe('playing');
    expect(w.villages[0]!.floodLevel).toBeGreaterThan(0.9);
    run(w, 0.2);
    expect(w.status).toBe('lost');
    expect(w.lostReason).toEqual({ type: 'flood', villageIndex: 0 });
    expect(w.lostAtTick).toBeGreaterThan(3.9 * 60);
    expect(w.lostAtTick).toBeLessThanOrEqual(w.tick);
    expect(w.villages[0]!.floodLevel).toBe(1);
    expect(w.stars).toBeNull();
    expect(w.wonAtTick).toBeNull();

    // Sonuç dondurulmuştur: Ay çekilse de durum değişmez
    const lostAt = w.lostAtTick;
    run(w, 5, { moonTargets: [latLonToDir(0, 90)] });
    expect(w.status).toBe('lost');
    expect(w.lostAtTick).toBe(lostAt);
    expect(w.villages[0]!.floodLevel).toBe(1);
  });

  it('kaybedilen köy indeksi doğru kaydedilir', () => {
    const level = floodLevel(0, {
      villages: [
        { at: [0, 90], base: 0.5, floodTime: 4 }, // su −0.5: güvende
        { at: [0, 0], base: 0.5, floodTime: 2 },
      ],
    });
    const w = worldOf(level);
    run(w, 3);
    expect(w.lostReason).toEqual({ type: 'flood', villageIndex: 1 });
  });

  it('kısa süreli taşmada sayaç dolmaz ve sonra boşalır', () => {
    const w = worldOf(floodLevel(90));
    run(w, 1); // kuru
    tickWorld(w, { moonTargets: [latLonToDir(0, 0)] }, DT);
    run(w, 1.5, IDLE); // yaklaşık 1.5 sn taşma
    expect(w.villages[0]!.floodLevel).toBeGreaterThan(0.1);
    for (let i = 0; i < 6 * 60; i += 1) {
      tickWorld(w, { moonTargets: [i === 0 ? latLonToDir(0, 90) : null] }, DT);
    }
    expect(w.status).toBe('playing');
    expect(w.villages[0]!.floodLevel).toBe(0);
    expect(w.peakFlood).toBeGreaterThan(0.2);
    expect(w.peakFlood).toBeLessThan(1);
  });
});

describe('noFlood yıldızı', () => {
  /** Ana hedef (gemi yok) sağlanamaz: oyun sürer, yıldız durumu her tick izlenir. */
  function worldWithStar(): World {
    return worldOf(
      floodLevel(0, {
        goals: { primary: [{ type: 'shipsDocked', count: 1 }], stars: [{ type: 'noFlood' }] },
      }),
    );
  }

  it('hiç taşma olmayan bölümde yıldız sağlanır', () => {
    const w = worldOf(
      floodLevel(90, {
        goals: { primary: [{ type: 'shipsDocked', count: 1 }], stars: [{ type: 'noFlood' }] },
      }),
    );
    run(w, 5);
    expect(w.goals.stars[0]!.met).toBe(true);
  });

  it('sayaç tepesi 0.5 eşiğinin altında kalırsa yıldız korunur (1.9 sn / 4 sn ≈ 0.475)', () => {
    const w = worldWithStar();
    run(w, 1.9);
    expect(w.peakFlood).toBeLessThan(0.5);
    expect(w.goals.stars[0]!.met).toBe(true);
  });

  it('sayaç 0.5 eşiğini aşınca yıldız kaybedilir ve sonradan boşalsa da geri gelmez', () => {
    const w = worldWithStar();
    run(w, 2.1); // ≈ 0.525
    expect(w.peakFlood).toBeGreaterThan(0.5);
    expect(w.goals.stars[0]!.met).toBe(false);
    run(w, 8, { moonTargets: [latLonToDir(0, 90)] });
    expect(w.villages[0]!.floodLevel).toBe(0);
    expect(w.status).toBe('playing');
    expect(w.goals.stars[0]!.met).toBe(false);
  });
});
