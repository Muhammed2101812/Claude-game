import { describe, expect, it } from 'vitest';
import { runLevel, scriptLonAt, type MoonKeyframe } from '../src/sim/runner';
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
