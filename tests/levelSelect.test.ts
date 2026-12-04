import { describe, expect, it } from 'vitest';
import { chooseLevel, nextLevelOf } from '../src/game/levelSelect';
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
