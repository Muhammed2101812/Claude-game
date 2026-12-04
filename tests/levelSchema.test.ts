import { describe, expect, it } from 'vitest';
import { loadLevelsFromModules } from '../src/levels/loader';
import { validateLevel } from '../src/levels/validate';

function validLevel(): Record<string, unknown> {
  return {
    id: 't-1',
    name: 'Test',
    chapter: 1,
    planet: { radius: 10, seed: 1337, seabed: { depth: -2, noiseAmp: 0.4, noiseFreq: 1.6 } },
    terrain: [
      { type: 'island', at: [10, 40], radius: 18, height: 1.8, softness: 0.4 },
      { type: 'reef', at: [5, -10], radius: 8, height: -0.3 },
      { type: 'sandbar', from: [0, 60], to: [0, 90], width: 4, height: 0.2 },
    ],
    bodies: [{ kind: 'moon', amp: 1, orbit: 'equatorial', start: 0, response: 2.5 }],
    ships: [{ at: [0, -40], draft: 0.6 }],
    harbors: [{ at: [8, 30], radius: 4 }],
    goals: {
      primary: [{ type: 'shipsDocked', count: 1 }],
      stars: [{ type: 'moonTravelMax', deg: 270 }, { type: 'noFlood' }],
    },
    villages: [{ at: [12, 45], base: 0.9, floodTime: 4 }],
    tutorial: 'drag-moon',
  };
}

function errorsOf(data: unknown): readonly string[] {
  const r = validateLevel(data);
  return r.ok ? [] : r.errors;
}

describe('validateLevel', () => {
  it('geçerli örnek bölüm hatasız geçer', () => {
    const r = validateLevel(validLevel());
    expect(r.ok).toBe(true);
  });

  it('eksik id alan yoluyla raporlanır', () => {
    const lvl = validLevel();
    delete lvl['id'];
    expect(errorsOf(lvl)).toEqual(['id: boş olmayan metin olmalı']);
  });

  it('negatif draft: ships[1].draft yoluyla raporlanır', () => {
    const lvl = validLevel();
    lvl['ships'] = [
      { at: [0, 0], draft: 0.5 },
      { at: [0, 10], draft: -1 },
    ];
    expect(errorsOf(lvl)).toEqual(["ships[1].draft: sayı olmalı, 0'dan büyük"]);
  });

  it('enlem 95 hata verir', () => {
    const lvl = validLevel();
    lvl['harbors'] = [{ at: [95, 30], radius: 4 }];
    expect(errorsOf(lvl)).toEqual(['harbors[0].at[0]: enlem [-90, 90] aralığında olmalı']);
  });

  it('bilinmeyen anahtar hata verir', () => {
    const lvl = validLevel();
    lvl['shipz'] = [];
    expect(errorsOf(lvl)).toEqual(['shipz: bilinmeyen anahtar']);
  });

  it("orbit: 'free' henüz desteklenmiyor hatası verir", () => {
    const lvl = validLevel();
    lvl['bodies'] = [{ kind: 'moon', amp: 1, orbit: 'free' }];
    const errors = errorsOf(lvl);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatch(/^bodies\[0\]\.orbit: 'free' henüz desteklenmiyor/);
  });

  it('shipsDocked count gemi sayısından büyükse hata verir', () => {
    const lvl = validLevel();
    lvl['goals'] = { primary: [{ type: 'shipsDocked', count: 2 }] };
    expect(errorsOf(lvl)).toEqual(['goals.primary[0].count: gemi sayısından (1) büyük olamaz']);
  });

  it('birden fazla hata tek seferde raporlanır', () => {
    const lvl = validLevel();
    delete lvl['id'];
    lvl['ships'] = [{ at: [95, 0], draft: -1 }];
    lvl['typo'] = 1;
    lvl['goals'] = { primary: [] };
    const errors = errorsOf(lvl);
    expect(errors).toEqual(
      expect.arrayContaining([
        'id: boş olmayan metin olmalı',
        'typo: bilinmeyen anahtar',
        'ships[0].at[0]: enlem [-90, 90] aralığında olmalı',
        "ships[0].draft: sayı olmalı, 0'dan büyük",
        'goals.primary: en az 1 eleman olmalı',
      ]),
    );
    expect(errors.length).toBe(5);
  });

  it('bodies 1-3 eleman olmalı', () => {
    const lvl = validLevel();
    lvl['bodies'] = [];
    expect(errorsOf(lvl)).toEqual(['bodies: 1 ile 3 arasında eleman olmalı']);
  });

  it('Faz 3 alanları yalnızca tür olarak denetlenir', () => {
    const lvl = validLevel();
    lvl['villages'] = 'x';
    lvl['paths'] = [];
    expect(errorsOf(lvl)).toEqual(['villages: dizi olmalı', 'paths: nesne olmalı']);
  });
});

describe('loadLevelsFromModules', () => {
  it('dosya adı ile id uyuşmazsa hata verir', () => {
    expect(() => loadLevelsFromModules({ './data/x-9.json': validLevel() })).toThrow(/uyuşmuyor/);
  });

  it('geçerli modülleri sıralı yükler', () => {
    const levels = loadLevelsFromModules({ './data/t-1.json': validLevel() });
    expect(levels.map((l) => l.id)).toEqual(['t-1']);
  });

  it('geçersiz bölüm hata mesajında dosya yolu ve alan yolu bulunur', () => {
    const bad = validLevel();
    delete bad['name'];
    expect(() => loadLevelsFromModules({ './data/t-1.json': bad })).toThrow(
      /t-1\.json[\s\S]*name:/,
    );
  });
});
