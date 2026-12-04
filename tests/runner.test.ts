import { describe, expect, it } from 'vitest';
import { runLevel, scriptLonAt, type MoonKeyframe } from '../src/sim/runner';
import type { Level } from '../src/levels/schema';
import { makeLevel, terrainOf } from './helpers';

/** Tek gemi, açık deniz, tek liman: gemi (0,-40)'ta, liman (0,40)'ta. */
const level = makeLevel({
  ships: [{ at: [0, -40], draft: 0.6 }],
  harbors: [{ at: [0, 40], radius: 4 }],
  goals: { primary: [{ type: 'shipsDocked', count: 1 }] },
});

/** Ay'ı önce gemiye getir, sonra yavaşça limana sürükle. */
const winScript: MoonKeyframe[] = [
  { tick: 0, lonDeg: -40 },
  { tick: 180, lonDeg: -40 },
  { tick: 480, lonDeg: 40 },
];

describe('runLevel', () => {
  it('küçük bölüm script ile kazanılır', () => {
    const r = runLevel(level, terrainOf(level), winScript, 1800);
    expect(r.status).toBe('won');
    expect(r.wonAtTick).not.toBeNull();
    expect(r.wonAtTick!).toBeGreaterThan(180);
    expect(r.wonAtTick!).toBeLessThan(1800);
    expect(r.stars).toBe(0);
    expect(r.moonTravelDeg).toBeGreaterThan(110); // 40 (ilk sıçrama) + 80 (sürükleme)
  });

  it('script olmadan (Ay sabit) bölüm kazanılmaz ve maxTicks’te biter', () => {
    const r = runLevel(level, terrainOf(level), [], 600);
    expect(r.status).toBe('playing');
    expect(r.wonAtTick).toBeNull();
    expect(r.moonTravelDeg).toBe(0);
  });

  it('aynı script iki kez aynı hash’i verir', () => {
    const a = runLevel(level, terrainOf(level), winScript, 1800);
    const b = runLevel(level, terrainOf(level), winScript, 1800);
    expect(a.hash).toBe(b.hash);
    expect(a).toEqual(b);
  });

  it('farklı script farklı hash verir', () => {
    const a = runLevel(level, terrainOf(level), winScript, 300);
    const b = runLevel(level, terrainOf(level), [{ tick: 0, lonDeg: 100 }], 300);
    expect(a.hash).not.toBe(b.hash);
  });
});

describe('scriptLonAt', () => {
  const script: MoonKeyframe[] = [
    { tick: 0, lonDeg: 35 },
    { tick: 240, lonDeg: 120 },
  ];

  it('anahtar kareler arasında lineer interpolasyon yapar', () => {
    expect(scriptLonAt(script, 0)).toBe(35);
    expect(scriptLonAt(script, 120)).toBeCloseTo(77.5, 9);
    expect(scriptLonAt(script, 240)).toBe(120);
  });

  it('uçların dışında en yakın değeri tutar; boş script null verir', () => {
    expect(scriptLonAt(script, -5)).toBe(35);
    expect(scriptLonAt(script, 9999)).toBe(120);
    expect(scriptLonAt([], 10)).toBeNull();
  });
});

/**
 * İki ada + aralarında kum dili (ekvator, 0°–70°). Köy (0,0)'da, 3 köylü (0,0)'dan (0,70)'e yürür.
 * Ay (0,125)'te iken kum dili kuru ve köy güvende; Ay (0,0)'a gelirse kum dili ve köy su altında.
 * (45,0)'da bir resif üstünde inci: Ay (0,125)'teyken açıkta.
 */
const villagerLevel: Level = makeLevel({
  ships: [],
  harbors: [],
  terrain: [
    { type: 'island', at: [0, 0], radius: 5, height: 1.5 },
    { type: 'island', at: [0, 70], radius: 5, height: 1.5 },
    { type: 'sandbar', from: [0, 0], to: [0, 70], width: 6, height: 0.2, softness: 0.3 },
    { type: 'reef', at: [45, 0], radius: 6, height: 0.3, softness: 0.5 },
  ],
  bodies: [{ kind: 'moon', amp: 1, orbit: 'equatorial', start: 125, response: 2.8 }],
  villages: [{ at: [0, 0], base: 0.5, floodTime: 4 }],
  paths: {
    nodes: [
      [0, 0],
      [0, 23],
      [0, 47],
      [0, 70],
    ],
    edges: [
      [0, 1],
      [1, 2],
      [2, 3],
    ],
  },
  villagers: [{ from: 0, to: 3, count: 3 }],
  collectibles: [{ type: 'pearl', at: [45, 0] }],
  goals: {
    primary: [{ type: 'villagersArrived', count: 3 }],
    stars: [{ type: 'noFlood' }, { type: 'collect', id: 'pearl' }],
  },
});

describe('runLevel (köylüler, sel, toplanabilirler)', () => {
  it('Ay kum dilini kuru tutarken köylüler varır ve bölüm kazanılır; toplama yıldızı da gelir', () => {
    const script = [
      { tick: 0, lonDeg: 125 },
      { tick: 10, collect: 'pearl' },
    ];
    const r = runLevel(villagerLevel, terrainOf(villagerLevel), script, 3600);
    expect(r.status).toBe('won');
    expect(r.villagersArrived).toBeGreaterThanOrEqual(3);
    expect(r.collected).toEqual(['pearl']);
    expect(r.stars).toBe(2); // noFlood + collect
    // 70° / (6 °/sn) ≈ 11.7 sn + 0.8 sn sıra aralığı
    expect(r.wonAtTick!).toBeGreaterThan(11 * 60);
    expect(r.wonAtTick!).toBeLessThan(15 * 60);
  });

  it('inci toplanmazsa bölüm yine kazanılır ama yıldız eksik kalır', () => {
    const r = runLevel(villagerLevel, terrainOf(villagerLevel), [{ tick: 0, lonDeg: 125 }], 3600);
    expect(r.status).toBe('won');
    expect(r.collected).toEqual([]);
    expect(r.stars).toBe(1);
  });

  it('köyü su altında bırakan script kaybeder', () => {
    const r = runLevel(villagerLevel, terrainOf(villagerLevel), [{ tick: 0, lonDeg: 0 }], 3600);
    expect(r.status).toBe('lost');
    expect(r.lostReason).toEqual({ type: 'flood', villageIndex: 0 });
    expect(r.wonAtTick).toBeNull();
    expect(r.stars).toBeNull();
    expect(r.villagersArrived).toBe(0);
    expect(r.lostAtTick!).toBeGreaterThan(3 * 60);
    expect(r.lostAtTick!).toBeLessThan(8 * 60);
  });

  it('aynı tick’te kazanma ve kaybetme olursa kaybetme öncelikli', () => {
    const both = makeLevel({
      ships: [],
      villages: [{ at: [0, 0], base: 0.5, floodTime: 1 / 60 }],
      bodies: [{ kind: 'moon', amp: 1, orbit: 'equatorial', start: 0, response: 2.8 }],
      goals: { primary: [{ type: 'moonTravelMax', deg: 1000 }] }, // ilk tick'te sağlanır
    });
    const r = runLevel(both, terrainOf(both), [], 60);
    expect(r.status).toBe('lost');
    expect(r.wonAtTick).toBeNull();
  });

  it('köylülü bölüm aynı script ile aynı hash’i verir', () => {
    const script = [
      { tick: 0, lonDeg: 125 },
      { tick: 300, lonDeg: 30 },
      { tick: 420, lonDeg: 125 },
    ];
    const a = runLevel(villagerLevel, terrainOf(villagerLevel), script, 1800);
    const b = runLevel(villagerLevel, terrainOf(villagerLevel), script, 1800);
    expect(a).toEqual(b);
  });
});
