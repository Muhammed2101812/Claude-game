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
    lighthouses: [{ at: [14, 40] }],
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

  it('Faz 3 alanlarının türü bozuksa hata verir', () => {
    const lvl = validLevel();
    lvl['villages'] = 'x';
    lvl['paths'] = [];
    expect(errorsOf(lvl)).toEqual(['paths: nesne olmalı', 'villages: dizi olmalı']);
  });
});

/** Faz 3 alanlarının tamamını içeren geçerli bölüm. */
function phase3Level(): Record<string, unknown> {
  const lvl = validLevel();
  lvl['paths'] = {
    nodes: [
      [12, 45],
      [0, 60],
      [0, 90],
    ],
    edges: [
      [0, 1],
      [1, 2],
    ],
  };
  lvl['villagers'] = [{ from: 0, to: 2, count: 3 }];
  lvl['collectibles'] = [{ type: 'pearl', at: [-5, 75] }];
  lvl['goals'] = {
    primary: [
      { type: 'shipsDocked', count: 1 },
      { type: 'villagersArrived', count: 3 },
    ],
    stars: [{ type: 'collect', id: 'pearl' }, { type: 'noFlood' }],
  };
  return lvl;
}

describe('validateLevel (Faz 3 alanları)', () => {
  it('köylü, yol, inci ve yeni hedefler içeren bölüm geçerli', () => {
    expect(errorsOf(phase3Level())).toEqual([]);
  });

  it('isteğe bağlı id ile özel kimlikli inci eşleşir', () => {
    const lvl = phase3Level();
    lvl['collectibles'] = [{ type: 'pearl', at: [0, 0], id: 'p-gizli' }];
    lvl['goals'] = {
      primary: [{ type: 'shipsDocked', count: 1 }],
      stars: [{ type: 'collect', id: 'p-gizli' }],
    };
    expect(errorsOf(lvl)).toEqual([]);
  });

  it('geçersiz kenar indeksi raporlanır', () => {
    const lvl = phase3Level();
    (lvl['paths'] as { edges: unknown }).edges = [[0, 7]];
    expect(errorsOf(lvl)).toEqual(['paths.edges[0].1: geçersiz düğüm indeksi (0..2)']);
  });

  it('kendine bağlanan kenar reddedilir', () => {
    const lvl = phase3Level();
    (lvl['paths'] as { edges: unknown }).edges = [[1, 1]];
    expect(errorsOf(lvl)).toEqual(['paths.edges[0]: kendine bağlanan kenar olamaz']);
  });

  it('geçersiz köylü from/to indeksi raporlanır', () => {
    const lvl = phase3Level();
    lvl['villagers'] = [{ from: -1, to: 5, count: 1 }];
    lvl['goals'] = { primary: [{ type: 'shipsDocked', count: 1 }] };
    expect(errorsOf(lvl)).toEqual([
      'villagers[0].from: geçersiz düğüm indeksi (0..2)',
      'villagers[0].to: geçersiz düğüm indeksi (0..2)',
    ]);
  });

  it('yol ağı olmadan köylü tanımlanamaz', () => {
    const lvl = phase3Level();
    delete lvl['paths'];
    lvl['goals'] = { primary: [{ type: 'shipsDocked', count: 1 }] };
    expect(errorsOf(lvl)).toEqual(
      expect.arrayContaining(["villagers: 'paths' olmadan köylü tanımlanamaz"]),
    );
  });

  it('olmayan collect.id raporlanır', () => {
    const lvl = phase3Level();
    lvl['goals'] = {
      primary: [{ type: 'shipsDocked', count: 1 }],
      stars: [{ type: 'collect', id: 'elmas' }],
    };
    expect(errorsOf(lvl)).toEqual(["goals.stars[0].id: bölümde 'elmas' kimlikli toplanabilir yok"]);
  });

  it('negatif veya sıfır floodTime reddedilir', () => {
    const lvl = phase3Level();
    lvl['villages'] = [{ at: [12, 45], base: 0.9, floodTime: -4 }];
    expect(errorsOf(lvl)).toEqual(["villages[0].floodTime: sayı olmalı, 0'dan büyük"]);
    lvl['villages'] = [{ at: [12, 45], base: 0.9, floodTime: 0 }];
    expect(errorsOf(lvl)).toEqual(["villages[0].floodTime: sayı olmalı, 0'dan büyük"]);
  });

  it('base sayı olmalı', () => {
    const lvl = phase3Level();
    lvl['villages'] = [{ at: [12, 45], base: 'yüksek', floodTime: 4 }];
    expect(errorsOf(lvl)).toEqual(['villages[0].base: sayı olmalı']);
  });

  it('lighthouses isteğe bağlıdır; yoksa geçerli', () => {
    const lvl = validLevel();
    delete lvl['lighthouses'];
    expect(errorsOf(lvl)).toEqual([]);
  });

  it('lighthouses: dizi, nesne, konum ve bilinmeyen anahtar doğrulanır', () => {
    const lvl = validLevel();
    lvl['lighthouses'] = 'x';
    expect(errorsOf(lvl)).toEqual(['lighthouses: dizi olmalı']);
    lvl['lighthouses'] = [5];
    expect(errorsOf(lvl)).toEqual(['lighthouses[0]: nesne olmalı']);
    lvl['lighthouses'] = [{ at: [95, 10] }];
    expect(errorsOf(lvl)).toEqual(['lighthouses[0].at[0]: enlem [-90, 90] aralığında olmalı']);
    lvl['lighthouses'] = [{ at: [10, 10], height: 2 }];
    expect(errorsOf(lvl)).toEqual(['lighthouses[0].height: bilinmeyen anahtar']);
    lvl['lighthouses'] = [{}];
    expect(errorsOf(lvl)).toEqual(['lighthouses[0].at: [enlem, boylam] çifti olmalı']);
  });

  it("collectibles.type yalnızca 'pearl'", () => {
    const lvl = phase3Level();
    lvl['collectibles'] = [{ type: 'gem', at: [0, 0] }];
    lvl['goals'] = { primary: [{ type: 'shipsDocked', count: 1 }] };
    expect(errorsOf(lvl)).toEqual(["collectibles[0].type: 'pearl' olmalı"]);
  });

  it('tekrarlanan toplanabilir kimliği reddedilir', () => {
    const lvl = phase3Level();
    lvl['collectibles'] = [
      { type: 'pearl', at: [0, 0] },
      { type: 'pearl', at: [1, 1] },
    ];
    expect(errorsOf(lvl)).toEqual(["collectibles[1].id: 'pearl' kimliği tekrarlanıyor"]);
  });

  it('villagersArrived sayısı köylü sayısını aşamaz', () => {
    const lvl = phase3Level();
    lvl['goals'] = { primary: [{ type: 'villagersArrived', count: 4 }] };
    expect(errorsOf(lvl)).toEqual(['goals.primary[0].count: köylü sayısından (3) büyük olamaz']);
  });
});

describe('tutorial alanı (F4.2-G4)', () => {
  it.each(['drag-moon', 'double-bulge', 'sand-walk', 'flood-ring'])('%s geçerlidir', (id) => {
    const lvl = validLevel();
    lvl['tutorial'] = id;
    expect(errorsOf(lvl)).toEqual([]);
  });

  it('bilinmeyen öğretici adı ve metin olmayan değer reddedilir', () => {
    const lvl = validLevel();
    lvl['tutorial'] = 'el-sallama';
    expect(errorsOf(lvl).join('\n')).toContain('tutorial: bilinmeyen öğretici "el-sallama"');
    lvl['tutorial'] = 3;
    expect(errorsOf(lvl)).toEqual(['tutorial: metin olmalı']);
  });

  it('1-1, 1-3, 2-1 ve 2-4 beklenen öğreticiyi taşır', async () => {
    const { getLevel } = await import('../src/levels/loader');
    expect(getLevel('1-1')?.tutorial).toBe('drag-moon');
    expect(getLevel('1-3')?.tutorial).toBe('double-bulge');
    expect(getLevel('2-1')?.tutorial).toBe('sand-walk');
    expect(getLevel('2-4')?.tutorial).toBe('flood-ring');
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

describe('validateLevel (F4.3: arches ve startsAfter)', () => {
  function withPaths(): Record<string, unknown> {
    const lvl = validLevel();
    lvl['paths'] = {
      nodes: [
        [0, 60],
        [0, 90],
      ],
      edges: [[0, 1]],
    };
    lvl['villagers'] = [{ from: 0, to: 1, count: 2, startsAfter: 'shipsDocked' }];
    lvl['arches'] = [{ at: [0, 75], heading: 90 }];
    return lvl;
  }

  it('geçerli arches ve startsAfter kabul edilir', () => {
    expect(errorsOf(withPaths())).toEqual([]);
  });

  it('arches: enlem aralığı, eksik heading ve bilinmeyen anahtar raporlanır', () => {
    const lvl = withPaths();
    lvl['arches'] = [
      { at: [95, 75], heading: 90 },
      { at: [0, 75] },
      { at: [0, 0], heading: 1, x: 1 },
    ];
    expect(errorsOf(lvl)).toEqual([
      'arches[0].at[0]: enlem [-90, 90] aralığında olmalı',
      'arches[1].heading: sayı olmalı',
      'arches[2].x: bilinmeyen anahtar',
    ]);
  });

  it('startsAfter: bilinmeyen koşul reddedilir', () => {
    const lvl = withPaths();
    lvl['villagers'] = [{ from: 0, to: 1, count: 2, startsAfter: 'sonra' }];
    expect(errorsOf(lvl)).toEqual([
      'villagers[0].startsAfter: bilinmeyen koşul; geçerli: shipsDocked, previousGroup',
    ]);
  });

  it("startsAfter 'previousGroup' ilk grupta kullanılamaz, sonraki gruplarda geçerlidir", () => {
    const lvl = withPaths();
    lvl['villagers'] = [{ from: 0, to: 1, count: 2, startsAfter: 'previousGroup' }];
    expect(errorsOf(lvl)).toEqual([
      "villagers[0].startsAfter: 'previousGroup' ilk grupta kullanılamaz",
    ]);
    lvl['villagers'] = [
      { from: 0, to: 1, count: 2 },
      { from: 1, to: 0, count: 1, startsAfter: 'previousGroup' },
    ];
    lvl['goals'] = { primary: [{ type: 'villagersArrived', count: 3 }] };
    expect(errorsOf(lvl)).toEqual([]);
  });

  it("startsAfter 'shipsDocked' gemi ve liman gerektirir", () => {
    const lvl = withPaths();
    lvl['ships'] = [];
    lvl['harbors'] = [];
    lvl['goals'] = { primary: [{ type: 'villagersArrived', count: 2 }] };
    expect(errorsOf(lvl)).toEqual([
      "villagers[0].startsAfter: 'shipsDocked' için bölümde en az bir gemi ve liman olmalı",
    ]);
  });
});
