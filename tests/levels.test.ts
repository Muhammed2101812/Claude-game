import { describe, expect, it } from 'vitest';
import { getLevel, listLevels } from '../src/levels/loader';
import { validateLevel } from '../src/levels/validate';
import { runLevel, type MoonKeyframe, RUN_DT } from '../src/sim/runner';
import { createTerrainFromLevel } from '../src/sim/terrain';

import level11 from '../src/levels/data/1-1.json';
import level12 from '../src/levels/data/1-2.json';
import level13 from '../src/levels/data/1-3.json';

const TPS = Math.round(1 / RUN_DT);
const seconds = (tick: number | null): number => (tick ?? Infinity) / TPS;

function play(id: string, script: readonly MoonKeyframe[], maxSeconds: number) {
  const level = getLevel(id);
  if (!level) throw new Error(`Bölüm yok: ${id}`);
  return runLevel(level, createTerrainFromLevel(level), script, maxSeconds * TPS);
}

describe('Bölüm verisi', () => {
  it.each([
    ['1-1', level11],
    ['1-2', level12],
    ['1-3', level13],
  ])('%s JSON doğrulayıcıdan geçer', (id, data) => {
    const r = validateLevel(data);
    expect(r.ok, r.ok ? '' : r.errors.join('\n')).toBe(true);
    expect(getLevel(id)?.id).toBe(id);
  });

  it('bölümler sıralı listelenir: 1-1, 1-2, 1-3', () => {
    expect(listLevels().map((l) => l.id)).toEqual(['1-1', '1-2', '1-3']);
  });
});

describe('1-1 Uyanış', () => {
  // Ay'ı gemiden limana düz bir çizgide sürükle (gemi Ay'ın tepesinde başlar).
  const solution: MoonKeyframe[] = [
    { tick: 0, lonDeg: 25 },
    { tick: 60, lonDeg: 25 },
    { tick: 360, lonDeg: 95 },
  ];

  it('çözüm script’i 30 saniyenin altında kazanır ve yıldız verir', () => {
    const r = play('1-1', solution, 60);
    expect(r.status).toBe('won');
    expect(seconds(r.wonAtTick)).toBeLessThan(30);
    expect(r.stars).toBe(1);
  });

  it('Ay hiç hareket etmezse bölüm kazanılmaz (yanlış yapacak bir şey de yok)', () => {
    expect(play('1-1', [], 60).status).toBe('playing');
  });

  it('Ay’ı aceleyle limana atmak da kazandırır (hızlı sürükleme affedilir)', () => {
    const r = play('1-1', [{ tick: 0, lonDeg: 95 }], 60);
    expect(r.status).toBe('won');
  });
});

describe('1-2 Sığlık', () => {
  // Gemiyi Ay'ın kabarma tepesinde tutarak resifin üstünden yavaşça taşı.
  const solution: MoonKeyframe[] = [
    { tick: 0, lonDeg: 10 },
    { tick: 60, lonDeg: 10 },
    { tick: 660, lonDeg: 100 },
  ];

  it('çözüm script’i 3 dakikanın altında kazanır', () => {
    const r = play('1-2', solution, 180);
    expect(r.status).toBe('won');
    expect(seconds(r.wonAtTick)).toBeLessThan(180);
  });

  it('kolay yol: Ay’ı doğrudan limana atmak kazanamaz (gemi resifte karaya oturur)', () => {
    const r = play('1-2', [{ tick: 0, lonDeg: 100 }], 120);
    expect(r.status).toBe('playing');
  });

  it('kolay yol: kısa bir bekleyişle hızlı sürüklemek de kazanamaz', () => {
    const fast: MoonKeyframe[] = [
      { tick: 0, lonDeg: 10 },
      { tick: 30, lonDeg: 10 },
      { tick: 150, lonDeg: 100 },
    ];
    expect(play('1-2', fast, 120).status).toBe('playing');
  });
});

describe('1-3 Öbür Yüz', () => {
  // Gemi Ay'ın karşı kabarmasında başlar. Karşı kabarma, Ay ekranın önünden geçerken gemiyi
  // adanın arkasından, gezegenin öbür yüzünden limana taşır.
  const solution: MoonKeyframe[] = [
    { tick: 0, lonDeg: -67 },
    { tick: 60, lonDeg: -67 },
    { tick: 1200, lonDeg: 183 },
  ];

  it('çift kabarma çözümü 3 dakikanın altında kazanır', () => {
    const r = play('1-3', solution, 180);
    expect(r.status).toBe('won');
    expect(seconds(r.wonAtTick)).toBeLessThan(180);
  });

  it('Ay’ı limana götürmek kazandırmaz: gemi karşı kabarmayı izleyip uzaklaşır', () => {
    expect(play('1-3', [{ tick: 0, lonDeg: 3 }], 120).status).toBe('playing');
  });

  it('kısa yol ada tarafından kapalı: gemi adanın kıyısında karaya oturur', () => {
    const shortcut: MoonKeyframe[] = [
      { tick: 0, lonDeg: -67 },
      { tick: 60, lonDeg: -67 },
      { tick: 660, lonDeg: -177 },
    ];
    expect(play('1-3', shortcut, 120).status).toBe('playing');
  });
});
