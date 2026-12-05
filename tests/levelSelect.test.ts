import { describe, expect, it } from 'vitest';
import { buildLevelMap, chooseLevel, nextLevelInOrder, nextLevelOf } from '../src/game/levelSelect';
import { getLevel, listLevels } from '../src/levels/loader';

const levels = listLevels();

describe('chooseLevel', () => {
  it('parametre yoksa 1-1 açılır, uyarı yoktur', () => {
    const c = chooseLevel('', levels);
    expect(c.level.id).toBe('1-1');
    expect(c.warning).toBeNull();
  });

  it.each(['1-1', '1-2', '1-3', '1-8', '2-1', '2-5'])('?level=%s o bölümü açar', (id) => {
    const c = chooseLevel(`?level=${id}`, levels);
    expect(c.level.id).toBe(id);
    expect(c.warning).toBeNull();
  });

  it('geçersiz id’de 1-1 açılır ve uyarı metni döner', () => {
    const c = chooseLevel('?debug&level=9-9', levels);
    expect(c.level.id).toBe('1-1');
    expect(c.warning).toContain('9-9');
  });

  it('bölüm listesi boşsa hata fırlatır', () => {
    expect(() => chooseLevel('', [])).toThrow();
  });
});

describe('nextLevelOf', () => {
  it('sıradaki bölümü verir; sonuncudan sonra 1-1’e döner', () => {
    levels.forEach((level, i) => {
      const expected = levels[(i + 1) % levels.length]!;
      expect(nextLevelOf(levels, level).id).toBe(expected.id);
    });
    expect(nextLevelOf(levels, levels[levels.length - 1]!).id).toBe('1-1');
  });

  it('oyun sırası 1-1…1-8, 2-1…2-5; geliştirme bölümleri sıraya girmez', () => {
    expect(levels.map((l) => l.id)).toEqual([
      '1-1',
      '1-2',
      '1-3',
      '1-4',
      '1-5',
      '1-6',
      '1-7',
      '1-8',
      '2-1',
      '2-2',
      '2-3',
      '2-4',
      '2-5',
    ]);
    expect(getLevel('dev-koy')).toBeDefined();
    expect(levels.some((l) => l.id.startsWith('dev'))).toBe(false);
  });
});

describe('buildLevelMap (bölüm seçimi)', () => {
  const none = (): number => 0;
  const never = (): boolean => false;

  it('iki bölüm: 8 ve 10 yuva; 2-6…2-10 henüz yok ("yakında")', () => {
    const map = buildLevelMap(levels, none, never);
    expect(map.map((c) => c.slots.length)).toEqual([8, 10]);
    const ch2 = map[1]!.slots;
    expect(ch2.slice(0, 5).every((s) => s.level !== null)).toBe(true);
    expect(ch2.slice(5).map((s) => s.status)).toEqual(Array(5).fill('soon'));
  });

  it('hiç kazanılmadıysa yalnızca 1-1 açık, gerisi kilitli', () => {
    const slots = buildLevelMap(levels, none, never).flatMap((c) => c.slots);
    expect(slots[0]!.status).toBe('open');
    expect(slots[1]!.status).toBe('locked');
    expect(slots.find((s) => s.id === '2-1')!.status).toBe('locked');
  });

  it('bir bölüm, önceki kazanılınca açılır; bölüm 2, 1-8 kazanılınca açılır', () => {
    const cleared = new Set(['1-1', '1-2', '1-3', '1-4', '1-5', '1-6', '1-7']);
    let slots = buildLevelMap(levels, none, (id) => cleared.has(id)).flatMap((c) => c.slots);
    expect(slots.find((s) => s.id === '1-8')!.status).toBe('open');
    expect(slots.find((s) => s.id === '2-1')!.status).toBe('locked');
    cleared.add('1-8');
    slots = buildLevelMap(levels, none, (id) => cleared.has(id)).flatMap((c) => c.slots);
    expect(slots.find((s) => s.id === '2-1')!.status).toBe('open');
    expect(slots.find((s) => s.id === '2-2')!.status).toBe('locked');
  });

  it('yıldızlar yansır; yakında yuvaları debug ile bile açılmaz, kilitliler açılır', () => {
    const slots = buildLevelMap(levels, (id) => (id === '1-1' ? 2 : 0), never, true).flatMap(
      (c) => c.slots,
    );
    expect(slots[0]!.stars).toBe(2);
    expect(slots.find((s) => s.id === '2-5')!.status).toBe('open');
    expect(slots.find((s) => s.id === '2-6')!.status).toBe('soon');
  });
});

describe('nextLevelInOrder', () => {
  it('sıradakini verir; sonuncudan ve listede olmayandan sonra null', () => {
    expect(nextLevelInOrder(levels, levels[0]!)?.id).toBe(levels[1]!.id);
    expect(nextLevelInOrder(levels, levels[levels.length - 1]!)).toBeNull();
    expect(nextLevelInOrder(levels, getLevel('dev-koy')!)).toBeNull();
  });
});
