import { describe, expect, it } from 'vitest';
import { getLevel, listLevels } from '../src/levels/loader';
import { validateLevel } from '../src/levels/validate';
import { runLevel, type MoonKeyframe, RUN_DT, scriptLonAt } from '../src/sim/runner';
import { updatePassability } from '../src/sim/paths';
import { createTerrainFromLevel } from '../src/sim/terrain';
import { latLonToDir } from '../src/sim/vec3';
import { createWorld, tickWorld, type World } from '../src/sim/world';

import level11 from '../src/levels/data/1-1.json';
import level12 from '../src/levels/data/1-2.json';
import level13 from '../src/levels/data/1-3.json';
import level14 from '../src/levels/data/1-4.json';
import level15 from '../src/levels/data/1-5.json';
import level16 from '../src/levels/data/1-6.json';
import level17 from '../src/levels/data/1-7.json';
import level18 from '../src/levels/data/1-8.json';
import level21 from '../src/levels/data/2-1.json';
import level22 from '../src/levels/data/2-2.json';
import level23 from '../src/levels/data/2-3.json';
import level24 from '../src/levels/data/2-4.json';
import level25 from '../src/levels/data/2-5.json';

const TPS = Math.round(1 / RUN_DT);
const seconds = (tick: number | null): number => (tick ?? Infinity) / TPS;

function play(id: string, script: readonly MoonKeyframe[], maxSeconds: number) {
  const level = getLevel(id);
  if (!level) throw new Error(`Bölüm yok: ${id}`);
  return runLevel(level, createTerrainFromLevel(level), script, maxSeconds * TPS);
}

/**
 * `runLevel` gibi oynatır ama sonunda dünyanın kendisini döndürür: kaybın/oturmanın NEDENİNİ
 * (gemi konumu ve durumu, köylü durumları) denetlemek için ("kazanamadı" tek başına yetmez).
 */
function playWorld(id: string, script: readonly MoonKeyframe[], maxSeconds: number): World {
  const level = getLevel(id);
  if (!level) throw new Error(`Bölüm yok: ${id}`);
  const world = createWorld(level, createTerrainFromLevel(level));
  let lastLon: number | null = null;
  for (let t = 0; t < maxSeconds * TPS && world.status === 'playing'; t += 1) {
    const lon = scriptLonAt(script, t);
    const target = lon !== null && lon !== lastLon ? latLonToDir(0, lon) : null;
    if (lon !== null) lastLon = lon;
    tickWorld(world, { moonTargets: [target] }, RUN_DT);
  }
  return world;
}

/** Geminin boylamı (derece, [-180, 180]). */
function shipLon(world: World, index: number): number {
  const p = world.ships[index]!.pos;
  return (Math.atan2(p.z, p.x) * 180) / Math.PI;
}

describe('Bölüm verisi', () => {
  it.each([
    ['1-1', level11],
    ['1-2', level12],
    ['1-3', level13],
    ['1-4', level14],
    ['1-5', level15],
    ['1-6', level16],
    ['1-7', level17],
    ['1-8', level18],
    ['2-1', level21],
    ['2-2', level22],
    ['2-3', level23],
    ['2-4', level24],
    ['2-5', level25],
  ])('%s JSON doğrulayıcıdan geçer', (id, data) => {
    const r = validateLevel(data);
    expect(r.ok, r.ok ? '' : r.errors.join('\n')).toBe(true);
    expect(getLevel(id)?.id).toBe(id);
  });

  it('oyun sırası 1-1…1-8, 2-1…2-5', () => {
    expect(listLevels().map((l) => l.id)).toEqual([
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
  });
});

describe('1-1 Uyanış', () => {
  // Ay'ı gemiden limana düz bir çizgide sürükle (gemi Ay'ın tepesinde başlar).
  const solution: MoonKeyframe[] = [
    { tick: 0, lonDeg: 10 },
    { tick: 60, lonDeg: 10 },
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
    { tick: 0, lonDeg: 5 },
    { tick: 60, lonDeg: 5 },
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
      { tick: 0, lonDeg: 5 },
      { tick: 30, lonDeg: 5 },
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

// ---------------------------------------------------------------------------------------------
// F3.3-G1: Bölüm 1'in ikinci yarısı
// ---------------------------------------------------------------------------------------------

describe('1-4 Karaya Oturmuş', () => {
  // Gemi kumsalda (kenar kuşakta) oturuyor. Önce Ay'ı gemiye getir (su yükselir, gemi yüzer),
  // sonra limana taşı.
  const solution: MoonKeyframe[] = [
    { tick: 0, lonDeg: -65 },
    { tick: 60, lonDeg: -65 },
    { tick: 360, lonDeg: 28 },
    { tick: 540, lonDeg: 28 },
    { tick: 900, lonDeg: 98 },
  ];

  it('gemi başta karaya oturmuş durumda ve Ay hareket etmezse oturmuş kalır', () => {
    const w = playWorld('1-4', [], 30);
    expect(w.ships[0]!.state).toBe('grounded');
    expect(w.status).toBe('playing');
  });

  it('önce suyu gemiye getirip sonra limana taşıyan çözüm kazanır', () => {
    const r = play('1-4', solution, 120);
    expect(r.status).toBe('won');
    expect(seconds(r.wonAtTick)).toBeLessThan(60);
    expect(r.stars).toBe(1);
  });

  it('kolay yol: Ay’ı doğrudan limana götürmek gemiyi kumsaldan kurtarmaz', () => {
    const w = playWorld('1-4', [{ tick: 0, lonDeg: 98 }], 120);
    expect(w.status).toBe('playing');
    expect(w.ships[0]!.state).toBe('grounded');
    expect(shipLon(w, 0)).toBeGreaterThan(25);
    expect(shipLon(w, 0)).toBeLessThan(35);
  });
});

describe('1-5 İki Gemi, İki Liman', () => {
  // Tek kabarma iki gemiyi birden taşır: Ay'ı ilk limana götürürken karşı kabarma öbür gemiyi
  // zıt taraftaki limana götürür.
  const solution: MoonKeyframe[] = [
    { tick: 0, lonDeg: -70 },
    { tick: 60, lonDeg: -70 },
    { tick: 600, lonDeg: 92 },
  ];

  it('tek Ay hareketi iki gemiyi iki limana yanaştırır', () => {
    const r = play('1-5', solution, 120);
    expect(r.status).toBe('won');
    expect(seconds(r.wonAtTick)).toBeLessThan(60);
    expect(r.stars).toBe(1);
  });

  it('gemiler gezegenin zıt yüzlerinde, limanlar da öyle', () => {
    const level = getLevel('1-5')!;
    const lon = (a: readonly [number, number]) => a[1];
    const gap = Math.abs(lon(level.ships[0]!.at) - lon(level.ships[1]!.at));
    expect(Math.min(gap, 360 - gap)).toBeGreaterThan(150);
    const hgap = Math.abs(lon(level.harbors[0]!.at) - lon(level.harbors[1]!.at));
    expect(Math.min(hgap, 360 - hgap)).toBeGreaterThan(150);
  });

  it('Ay hiç hareket etmezse hiçbir gemi yanaşmaz', () => {
    const w = playWorld('1-5', [], 60);
    expect(w.ships.every((s) => s.state !== 'docked')).toBe(true);
  });
});

describe('1-6 Boğaz', () => {
  // `response` düşük (1.2): su Ay'ı geç izler. Ay'ı gemiyle birlikte, yavaşça taşı.
  const solution: MoonKeyframe[] = [
    { tick: 0, lonDeg: -12 },
    { tick: 60, lonDeg: -12 },
    { tick: 540, lonDeg: 108 },
  ];

  it('yavaş eşlik çözümü boğazı geçip limana yanaşır', () => {
    const r = play('1-6', solution, 120);
    expect(r.status).toBe('won');
    expect(seconds(r.wonAtTick)).toBeLessThan(60);
    expect(r.stars).toBe(1);
  });

  it('suyu erken çekmek (Ay’ı doğrudan limana atmak) gemiyi boğazın ORTASINDA karaya oturtur', () => {
    const w = playWorld('1-6', [{ tick: 0, lonDeg: 108 }], 120);
    expect(w.status).toBe('playing');
    expect(w.ships[0]!.state).toBe('grounded');
    // Boğaz ≈ 34°–88° boylamları; eşik (resif) ortada
    expect(shipLon(w, 0)).toBeGreaterThan(40);
    expect(shipLon(w, 0)).toBeLessThan(75);
  });

  it('acele sürükleme (4 sn) de gemiyi boğazda bırakır: su Ay’dan geride kalır', () => {
    const rushed: MoonKeyframe[] = [
      { tick: 0, lonDeg: -12 },
      { tick: 60, lonDeg: -12 },
      { tick: 300, lonDeg: 108 },
    ];
    const w = playWorld('1-6', rushed, 120);
    expect(w.status).toBe('playing');
    expect(w.ships[0]!.state).toBe('grounded');
    expect(shipLon(w, 0)).toBeGreaterThan(30);
    expect(shipLon(w, 0)).toBeLessThan(80);
  });
});

describe('1-7 Takımada', () => {
  // Üç resif: yavaş-hızlı-yavaş. Resifin üstünde Ay gemiyle birlikte, havuzlarda hızlı.
  const solution: MoonKeyframe[] = [
    { tick: 0, lonDeg: -12 },
    { tick: 60, lonDeg: -12 },
    { tick: 840, lonDeg: 112 },
  ];

  it('yavaş eşlik çözümü üç resifi geçip limana yanaşır', () => {
    const r = play('1-7', solution, 120);
    expect(r.status).toBe('won');
    expect(seconds(r.wonAtTick)).toBeLessThan(60);
    expect(r.stars).toBe(1);
  });

  it('kolay yol: Ay’ı doğrudan limana atmak ilk resifte takılır', () => {
    const w = playWorld('1-7', [{ tick: 0, lonDeg: 112 }], 120);
    expect(w.status).toBe('playing');
    expect(w.ships[0]!.state).not.toBe('docked');
    expect(shipLon(w, 0)).toBeLessThan(45);
  });

  it('acele sürükleme (5 sn) gemiyi bir resifte karaya oturtur', () => {
    const rushed: MoonKeyframe[] = [
      { tick: 0, lonDeg: -12 },
      { tick: 60, lonDeg: -12 },
      { tick: 300, lonDeg: 112 },
    ];
    const w = playWorld('1-7', rushed, 120);
    expect(w.status).toBe('playing');
    expect(w.ships[0]!.state).toBe('grounded');
  });
});

describe('1-8 Fener Gecesi', () => {
  // Önce Ay gezegenin arkasına geçer: karşı kabarma iki gemiyi limana taşır (çift kabarma).
  // Sonra Ay baştan limana süpürülürken üçüncü gemi Ay'ın kabarmasında limana gelir.
  const solution: MoonKeyframe[] = [
    { tick: 0, lonDeg: -60 },
    { tick: 180, lonDeg: -130 },
    { tick: 300, lonDeg: -130 },
    { tick: 900, lonDeg: 60 },
  ];

  it('üç gemiyi tek limana yanaştıran çözüm yıldızı da kazanır', () => {
    const r = play('1-8', solution, 120);
    expect(r.status).toBe('won');
    expect(seconds(r.wonAtTick)).toBeLessThan(90);
    expect(r.stars).toBe(1);
  });

  it('kolay yol: gemileri tek tek limana çekmek kazandırmaz', () => {
    const oneByOne: MoonKeyframe[] = [
      { tick: 0, lonDeg: -60 },
      { tick: 120, lonDeg: 15 },
      { tick: 300, lonDeg: 60 },
      { tick: 420, lonDeg: 105 },
      { tick: 600, lonDeg: 60 },
      { tick: 720, lonDeg: -120 },
      { tick: 1100, lonDeg: 60 },
    ];
    const r = play('1-8', oneByOne, 120);
    expect(r.status).toBe('playing');
  });

  it('Ay’ı doğrudan limana atmak da kazandırmaz (arka yüzdeki gemi kalır)', () => {
    const w = playWorld('1-8', [{ tick: 0, lonDeg: 60 }], 120);
    expect(w.status).toBe('playing');
    expect(w.ships.filter((s) => s.state === 'docked').length).toBeLessThan(3);
  });
});

// ---------------------------------------------------------------------------------------------
// F3.3-G2: Bölüm 2'nin ilk yarısı (köylüler)
// ---------------------------------------------------------------------------------------------

describe('2-1 Cezir', () => {
  // Ay iki ada arasındaki kum dilinin üstünde başlar (yol ıslak). Suyu 90° öteye çek: yol açılır.
  const solution: MoonKeyframe[] = [
    { tick: 0, lonDeg: 55 },
    { tick: 60, lonDeg: 55 },
    { tick: 300, lonDeg: -35 },
  ];

  it('suyu başka yere çekince köylüler geçer ve bölüm kazanılır', () => {
    const r = play('2-1', solution, 120);
    expect(r.status).toBe('won');
    expect(r.villagersArrived).toBe(3);
    expect(seconds(r.wonAtTick)).toBeLessThan(60);
    expect(r.stars).toBe(1);
  });

  it('Ay yolun üstünde kalırsa köylüler hiç yola çıkmaz', () => {
    const w = playWorld('2-1', [], 60);
    expect(w.status).toBe('playing');
    expect(w.villagers.every((v) => v.state === 'waiting')).toBe(true);
  });

  it('Ay’ı yalnızca biraz kaydırmak (45°) yolu açmaz', () => {
    const r = play('2-1', [{ tick: 0, lonDeg: 10 }], 60);
    expect(r.status).toBe('playing');
    expect(r.villagersArrived).toBe(0);
  });
});

describe('2-2 Kenar Kuşak', () => {
  // Yol kıyıya yakın, çok alçak: yalnızca Ay'a tam 90° olan kenar kuşakta kurur.
  const solution: MoonKeyframe[] = [
    { tick: 0, lonDeg: 55 },
    { tick: 60, lonDeg: 55 },
    { tick: 300, lonDeg: -36 },
  ];

  it('Ay yola 90° konumdayken köylüler geçer', () => {
    const r = play('2-2', solution, 120);
    expect(r.status).toBe('won');
    expect(r.villagersArrived).toBe(3);
    expect(seconds(r.wonAtTick)).toBeLessThan(60);
    expect(r.stars).toBe(1);
  });

  it('karşı kabarma da aynı: Ay’ın öbür ucunda (144°) 90° ise yol yine açılır', () => {
    const r = play('2-2', [{ tick: 0, lonDeg: 144 }], 60);
    expect(r.status).toBe('won');
  });

  it('kolay yol: Ay’ı yolun üstüne koymak yolu açmaz', () => {
    const w = playWorld('2-2', [{ tick: 0, lonDeg: 55 }], 60);
    expect(w.status).toBe('playing');
    expect(w.villagers.every((v) => v.state === 'waiting')).toBe(true);
    expect(w.paths.edges.some((e) => e.passable)).toBe(false);
  });

  it('kolay yol: Ay’ı “biraz uzağa” (45° ya da 125°) koymak yeterli değil', () => {
    for (const lon of [10, -70]) {
      const w = playWorld('2-2', [{ tick: 0, lonDeg: lon }], 60);
      expect(w.status, `Ay ${lon}°`).toBe('playing');
      expect(w.villagers.every((v) => v.state === 'waiting')).toBe(true);
    }
  });
});

describe('2-3 Islak Ayaklar', () => {
  // İki geçit, iki köylü grubu: A→B geçidi Ay ≈ −58°'deyken, B→C geçidi Ay ≈ −14°'deyken kurur.
  // İkisi birden kuru olamaz; Ay'ı ikinci geçide ancak birinci grup karşıya geçince götür.
  const solution: MoonKeyframe[] = [
    { tick: 0, lonDeg: 30 },
    { tick: 60, lonDeg: 30 },
    { tick: 260, lonDeg: -58 },
    { tick: 900, lonDeg: -58 },
    { tick: 1060, lonDeg: -14 },
  ];

  it('sırayla açılan geçitlerle 6 köylü de geçer (yaklaşık 25 sn)', () => {
    const r = play('2-3', solution, 120);
    expect(r.status).toBe('won');
    expect(r.villagersArrived).toBe(6);
    expect(seconds(r.wonAtTick)).toBeLessThan(60);
    expect(r.stars).toBe(1);
  });

  it('Ay’ı erken kaydırmak (birinci grup yürürken) onları geri döndürür; bölüm bitmez', () => {
    const early: MoonKeyframe[] = [
      { tick: 0, lonDeg: 30 },
      { tick: 60, lonDeg: 30 },
      { tick: 260, lonDeg: -58 },
      { tick: 420, lonDeg: -58 },
      { tick: 560, lonDeg: -14 },
    ];
    const w = playWorld('2-3', early, 60);
    expect(w.status).toBe('playing');
    // Yalnızca ikinci grup (3 köylü) varır; birinci grup geri dönüp ilk adada bekler
    expect(w.villagers.filter((v) => v.state === 'arrived').length).toBe(3);
    const first = w.villagers.filter((v) => v.group === 0);
    expect(first.every((v) => v.state === 'waiting' && v.node === 0 && v.edge < 0)).toBe(true);
  });

  it('iki geçit aynı anda açılamaz: hiçbir Ay konumunda iki kenar birlikte kuru değil', () => {
    const level = getLevel('2-3')!;
    const terrain = createTerrainFromLevel(level);
    for (let lon = -180; lon < 180; lon += 2) {
      const w = createWorld(level, terrain);
      w.bodies[0]!.dir = latLonToDir(0, lon);
      updatePassability(w.paths, w.bodies);
      const open = w.paths.edges.filter((e) => e.passable).length;
      expect(open, `Ay ${lon}°`).toBeLessThanOrEqual(1);
    }
  });
});

describe('2-4 Sel Uyarısı', () => {
  // Alçak köy (taban 0.5, sel süresi 2 sn) yolun başında. Kısa yol Ay'ı köyün üstünden geçirir.
  // Uzun yol (öbür yönden, 94°) köye hiç su vermez.
  const careful: MoonKeyframe[] = [
    { tick: 0, lonDeg: 78 },
    { tick: 60, lonDeg: 78 },
    { tick: 300, lonDeg: 172 },
  ];

  it('dikkatli çözüm köye hiç taşmadan kazanır ve iki yıldızı da alır', () => {
    const r = play('2-4', careful, 120);
    expect(r.status).toBe('won');
    expect(r.villagersArrived).toBe(3);
    expect(seconds(r.wonAtTick)).toBeLessThan(60);
    expect(r.stars).toBe(2);
  });

  it('hızlı ve dikkatsiz çözüm: Ay’ı köyün üstünden geçirmek köyü sular altında bırakır', () => {
    // 2 sn'de doğrudan kısa yoldan (86°) ve 4 sn'de rahat hızla
    for (const dragTicks of [120, 240]) {
      const careless: MoonKeyframe[] = [
        { tick: 0, lonDeg: 78 },
        { tick: 60, lonDeg: 78 },
        { tick: 60 + dragTicks, lonDeg: -8 },
      ];
      const w = playWorld('2-4', careless, 90);
      expect(w.status, `${dragTicks} tick`).toBe('lost');
      expect(w.lostReason).toEqual({ type: 'flood', villageIndex: 0 });
    }
  });

  it('Ay’ı bir anda yola atmak köyü kaybettirmez ama sel yıldızı gider (su Ay’ı geç izler)', () => {
    const r = play('2-4', [{ tick: 0, lonDeg: -8 }], 120);
    expect(r.status).toBe('won');
    expect(r.stars).toBe(1);
  });
});

describe('2-5 Gemi mi, Köylü mü?', () => {
  // Ay başta yolu açık tutuyor (≈ −35°) ve gemi kumsalda oturuyor. Önce köylüler geçsin; gemiyi
  // yüzdürmek için Ay'ı kumsala getirmek yolu ıslatır. Sonra gemiyi limana taşı.
  const solution: MoonKeyframe[] = [
    { tick: 0, lonDeg: -35 },
    { tick: 780, lonDeg: -35 },
    { tick: 960, lonDeg: 58 },
    { tick: 1200, lonDeg: 58 },
    { tick: 1500, lonDeg: 100 },
  ];

  it('doğru sıra: önce köylüler, sonra gemi; bölüm kazanılır ve yıldız alınır', () => {
    const r = play('2-5', solution, 120);
    expect(r.status).toBe('won');
    expect(r.villagersArrived).toBe(3);
    expect(seconds(r.wonAtTick)).toBeLessThan(90);
    expect(r.stars).toBe(1);
  });

  it('Ay yolu açık tutarsa köylüler geçer ama gemi karada kalır (yalnız yarısı)', () => {
    const w = playWorld('2-5', [{ tick: 0, lonDeg: -35 }], 60);
    expect(w.status).toBe('playing');
    expect(w.villagers.filter((v) => v.state === 'arrived').length).toBe(3);
    expect(w.ships[0]!.state).toBe('grounded');
  });

  it('Ay’ı doğrudan limana götürmek gemiyi kumsaldan kurtarmaz', () => {
    const w = playWorld('2-5', [{ tick: 0, lonDeg: 100 }], 60);
    expect(w.status).toBe('playing');
    expect(w.ships[0]!.state).toBe('grounded');
    expect(w.villagers.filter((v) => v.state === 'arrived').length).toBe(0);
  });

  it('ikisi aynı anda olmaz: Ay iki iş arasında (70°) bırakılırsa ikisi de bitmez', () => {
    const w = playWorld('2-5', [{ tick: 0, lonDeg: 70 }], 90);
    expect(w.status).toBe('playing');
    expect(w.ships[0]!.state).not.toBe('docked');
    expect(w.villagers.filter((v) => v.state === 'arrived').length).toBe(0);
  });

  it('ters sıra (önce gemi, sonra köylüler) işe yaramaz: aynı bölümü kazanır ama Ay bütçesini aşar, yıldız gider', () => {
    // Ay önce gemiye (58°), limana (100°), sonra geçide (145°) gider: geçit en sonda açılır.
    const reverse: MoonKeyframe[] = [
      { tick: 0, lonDeg: 58 },
      { tick: 300, lonDeg: 100 },
      { tick: 420, lonDeg: 100 },
      { tick: 600, lonDeg: 145 },
    ];
    const r = play('2-5', reverse, 120);
    expect(r.status).toBe('won');
    expect(r.moonTravelDeg).toBeGreaterThan(170);
    expect(r.stars).toBe(0);
  });
});

describe('Bölüm Ay bütçeleri', () => {
  // Her yeni bölümün moonTravelMax yıldızı, en iyi çözüm script'inin Ay yolunun ≈ 1.25 katıdır.
  it.each([
    ['1-4', 163],
    ['1-5', 162],
    ['1-6', 120],
    ['1-7', 124],
    ['1-8', 260],
    ['2-1', 90],
    ['2-2', 91],
    ['2-3', 132],
    ['2-4', 94],
    ['2-5', 135],
  ])('%s bütçesi çözümün %i° yolunun 1.2–1.3 katı', (id, best) => {
    const level = getLevel(id)!;
    const star = level.goals.stars?.find((g) => g.type === 'moonTravelMax');
    expect(star, `${id}: moonTravelMax yok`).toBeDefined();
    const deg = (star as { deg: number }).deg;
    expect(deg).toBeGreaterThanOrEqual(best * 1.2);
    expect(deg).toBeLessThanOrEqual(best * 1.3);
  });
});
