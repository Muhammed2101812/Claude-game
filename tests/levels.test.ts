import { describe, expect, it } from 'vitest';
import { getLevel, listLevels } from '../src/levels/loader';
import { validateLevel } from '../src/levels/validate';
import {
  runLevel,
  type MoonKeyframe,
  RUN_DT,
  scriptLonAt,
  type ScriptStep,
} from '../src/sim/runner';
import { createPathNetwork, updatePassability } from '../src/sim/paths';
import { createMoonBody } from '../src/sim/bodies';
import { isExposed } from '../src/sim/collectibles';
import type { Level } from '../src/levels/schema';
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
import level26 from '../src/levels/data/2-6.json';
import level27 from '../src/levels/data/2-7.json';
import level28 from '../src/levels/data/2-8.json';
import level29 from '../src/levels/data/2-9.json';
import level210 from '../src/levels/data/2-10.json';

const TPS = Math.round(1 / RUN_DT);
const seconds = (tick: number | null): number => (tick ?? Infinity) / TPS;

function play(id: string, script: readonly ScriptStep[], maxSeconds: number) {
  const level = getLevel(id);
  if (!level) throw new Error(`Bölüm yok: ${id}`);
  return runLevel(level, createTerrainFromLevel(level), script, maxSeconds * TPS);
}

/**
 * `runLevel` gibi oynatır ama sonunda dünyanın kendisini döndürür: kaybın/oturmanın NEDENİNİ
 * (gemi konumu ve durumu, köylü durumları) denetlemek için ("kazanamadı" tek başına yetmez).
 */
function playWorld(
  id: string,
  script: readonly ScriptStep[],
  maxSeconds: number,
  tweak?: (level: Level) => Level,
): World {
  const base = getLevel(id);
  if (!base) throw new Error(`Bölüm yok: ${id}`);
  const level = tweak ? tweak(base) : base;
  const keyframes = script.filter((s): s is MoonKeyframe => 'lonDeg' in s);
  const taps = script.filter((s) => 'collect' in s);
  const world = createWorld(level, createTerrainFromLevel(level));
  let lastLon: number | null = null;
  for (let t = 0; t < maxSeconds * TPS && world.status === 'playing'; t += 1) {
    const lon = scriptLonAt(keyframes, t);
    const target = lon !== null && lon !== lastLon ? latLonToDir(0, lon) : null;
    if (lon !== null) lastLon = lon;
    const collect = taps.flatMap((e) => ('collect' in e && e.tick === t ? [e.collect] : []));
    tickWorld(world, { moonTargets: [target], collect }, RUN_DT);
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
    ['2-6', level26],
    ['2-7', level27],
    ['2-8', level28],
    ['2-9', level29],
    ['2-10', level210],
  ])('%s JSON doğrulayıcıdan geçer', (id, data) => {
    const r = validateLevel(data);
    expect(r.ok, r.ok ? '' : r.errors.join('\n')).toBe(true);
    expect(getLevel(id)?.id).toBe(id);
  });

  it('oyun sırası 1-1…1-8, 2-1…2-10', () => {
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
      '2-6',
      '2-7',
      '2-8',
      '2-9',
      '2-10',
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

// ---------------------------------------------------------------------------------------------
// F4.3-G4: Bölüm 2-6…2-10
// ---------------------------------------------------------------------------------------------

/** Ay `lon` boylamında sabitken bölümün yol kenarlarının geçilebilirliği (tek cisim, anlık). */
function passableAt(id: string, lon: number): boolean[] {
  const level = getLevel(id)!;
  const net = createPathNetwork(level.paths, createTerrainFromLevel(level));
  updatePassability(net, [createMoonBody({ startLonDeg: lon, response: 2.6 })]);
  return net.edges.map((e) => e.passable);
}

/** Ay `lon` boylamında sabitken toplanabilirlerin açıkta olup olmadığı. */
function pearlExposedAt(id: string, lon: number): boolean {
  const level = getLevel(id)!;
  const world = createWorld(level, createTerrainFromLevel(level));
  const moon = createMoonBody({ startLonDeg: lon, response: 2.6 });
  return isExposed(world.collectibles[0]!, [moon]);
}

/** Kaç köylü yürümüyor/bekliyor/varmış (teşhis). */
const arrivedOf = (w: World): number => w.villagers.filter((v) => v.state === 'arrived').length;

describe('2-6 Batık', () => {
  // Ay başta -5°: inci alçak suda yalnızca Ay ≈ −50…−20° (ya da karşıtı 130…160°) iken açıkta.
  // Önce Ay'ı −30°'ye çek, suyun çekilmesini bekle, incinin üstüne dokun; sonra gemiyi limana taşı.
  const solution: ScriptStep[] = [
    { tick: 0, lonDeg: -5 },
    { tick: 40, lonDeg: -30 },
    { tick: 300, lonDeg: -30 },
    { tick: 700, lonDeg: 104 },
    { tick: 240, collect: 'pearl' },
  ];

  it('inciyi toplayıp gemiyi yanaştırır: iki yıldız', () => {
    const r = play('2-6', solution, 90);
    expect(r.status).toBe('won');
    expect(r.collected).toEqual(['pearl']);
    expect(r.stars).toBe(2);
    expect(seconds(r.wonAtTick)).toBeLessThan(40);
    expect(r.moonTravelDeg).toBeLessThanOrEqual(200);
  });

  it('inci isteğe bağlı: Ay’ı doğrudan limana atmak da kazandırır ama inci yıldızı gelmez', () => {
    const r = play('2-6', [{ tick: 0, lonDeg: 104 }], 60);
    expect(r.status).toBe('won');
    expect(r.collected).toEqual([]);
    expect(r.stars).toBe(1); // yalnızca Ay yolu yıldızı
  });

  it('inci yalnızca alçak suda açıkta: pencere ≈ −50…−20° ve 130…160°; liman konumunda ıslak', () => {
    expect(pearlExposedAt('2-6', -30)).toBe(true);
    expect(pearlExposedAt('2-6', 145)).toBe(true);
    expect(pearlExposedAt('2-6', -5)).toBe(false); // başlangıç
    expect(pearlExposedAt('2-6', 55)).toBe(false); // Ay incinin üstünde
    expect(pearlExposedAt('2-6', 104)).toBe(false); // gemi yanaşırken
  });

  it('su altındaki inciye dokunmak işe yaramaz', () => {
    const early: ScriptStep[] = [
      { tick: 0, lonDeg: -5 },
      { tick: 60, collect: 'pearl' },
      { tick: 120, collect: 'pearl' },
    ];
    expect(play('2-6', early, 5).collected).toEqual([]);
  });
});

describe('2-7 Gelgit Mağarası', () => {
  // Ay başta 70°. Mağara geçidi çok alçak: yalnızca Ay ≈ 105…115° (ya da karşıtı −75…−65°) iken
  // kuru. Aynı Ay konumu uzaktaki köyü (110°) sel altına alır: hızlı ol.
  const fast: MoonKeyframe[] = [
    { tick: 0, lonDeg: 70 },
    { tick: 20, lonDeg: 110 },
  ];

  it('hızlı sürükleme: köylüler mağaradan geçer, köy kurtulur (iki yıldız)', () => {
    const r = play('2-7', fast, 60);
    expect(r.status).toBe('won');
    expect(r.villagersArrived).toBe(4);
    expect(r.stars).toBe(2);
    expect(r.moonTravelDeg).toBeLessThanOrEqual(50);
    expect(seconds(r.wonAtTick)).toBeLessThan(15);
  });

  it('mağara yalnızca dar bir pencerede kuru; karşı kabarma simetrisiyle −70° de açar', () => {
    for (const lon of [105, 110, 115, -70]) expect(passableAt('2-7', lon)).toEqual([true]);
    for (const lon of [70, 95, 100, 120, 125, 0, 150]) {
      expect(passableAt('2-7', lon), `Ay ${lon}°`).toEqual([false]);
    }
  });

  it('Ay hiç oynamazsa kimse yola çıkmaz', () => {
    const w = playWorld('2-7', [], 40);
    expect(w.status).toBe('playing');
    expect(arrivedOf(w)).toBe(0);
    expect(w.villagers.every((v) => v.state === 'waiting' && v.edge === -1)).toBe(true);
  });

  it('Ay yola yakın (95°) tutulursa mağara ıslak kalır', () => {
    const w = playWorld('2-7', [{ tick: 0, lonDeg: 95 }], 40);
    expect(arrivedOf(w)).toBe(0);
    expect(w.villagers.every((v) => v.edge === -1)).toBe(true);
  });

  it('pencere erken kapanırsa köylüler geri döner ve bekler', () => {
    // 2.5 sn sonra Ay geri alınır: köylüler mağaraya ulaşamadan ıslanan zemine geri kaçar
    const early: MoonKeyframe[] = [
      { tick: 0, lonDeg: 70 },
      { tick: 20, lonDeg: 110 },
      { tick: 150, lonDeg: 110 },
      { tick: 170, lonDeg: 70 },
    ];
    const w = playWorld('2-7', early, 40);
    expect(w.status).toBe('playing');
    expect(arrivedOf(w)).toBe(0);
    expect(w.villagers.every((v) => v.state === 'waiting')).toBe(true);
  });

  it('yavaş kalınırsa bölüm yine kazanılır ama köyün sel yıldızı gider', () => {
    const slow: MoonKeyframe[] = [
      { tick: 0, lonDeg: 70 },
      { tick: 60, lonDeg: 70 },
      { tick: 330, lonDeg: 110 },
    ];
    const r = play('2-7', slow, 90);
    expect(r.status).toBe('won');
    expect(r.stars).toBe(1); // yalnızca Ay yolu; noFlood yok
  });

  it('kemer dekoru mağara kenarının üstünde (yalnızca görsel)', () => {
    const level = getLevel('2-7')!;
    expect(level.arches).toHaveLength(1);
    const arch = level.arches![0]!;
    const [a, b] = level.paths!.nodes;
    // Kemer iki düğümün arasındaki boylamda ve yola yakın
    expect(arch.at[1]).toBeGreaterThan(a![1]);
    expect(arch.at[1]).toBeLessThan(b![1]);
    expect(Math.abs(arch.at[0] - a![0])).toBeLessThan(5);
  });
});

describe('2-8 Köprüsüz', () => {
  // Üç ada, iki yol: A→B yolu Ay ≈ 85…110° iken, B→C yolu ≈ 135…160° iken kuru. Pencereler ayrık;
  // ikinci grup birinciyi bekler. Önce AB açılır, köylüler B'ye varınca Ay BC'ye kaydırılır.
  const solution: MoonKeyframe[] = [
    { tick: 0, lonDeg: 40 },
    { tick: 60, lonDeg: 40 },
    { tick: 180, lonDeg: 98 },
    { tick: 780, lonDeg: 98 },
    { tick: 900, lonDeg: 148 },
  ];

  it('sırayla açma: önce AB, sonra BC; bölüm kazanılır ve yıldız alınır', () => {
    const r = play('2-8', solution, 90);
    expect(r.status).toBe('won');
    expect(r.villagersArrived).toBe(6);
    expect(seconds(r.wonAtTick)).toBeLessThan(40);
    expect(r.stars).toBe(1);
    expect(r.moonTravelDeg).toBeLessThanOrEqual(135);
  });

  it('iki yol hiçbir Ay konumunda birlikte kuru değil (pencereler ayrık)', () => {
    let abOpen = 0;
    let bcOpen = 0;
    for (let lon = -180; lon < 180; lon += 1) {
      const [ab, bc] = passableAt('2-8', lon);
      expect(ab && bc, `Ay ${lon}°`).toBe(false);
      if (ab) abOpen += 1;
      if (bc) bcOpen += 1;
    }
    // Pencereler yeterince geniş (her biri ≥ 40° toplam, karşıt kabarma dahil)
    expect(abOpen).toBeGreaterThanOrEqual(40);
    expect(bcOpen).toBeGreaterThanOrEqual(40);
    expect(passableAt('2-8', 98)).toEqual([true, false]);
    expect(passableAt('2-8', 148)).toEqual([false, true]);
  });

  it('Ay yalnızca BC penceresinde (148°) tutulursa: yol açık ama ikinci grup birinciyi bekler', () => {
    const w = playWorld('2-8', [{ tick: 0, lonDeg: 148 }], 60);
    expect(w.status).toBe('playing');
    expect(arrivedOf(w)).toBe(0);
    expect(w.groupReleased[1]).toBe(0);
    const g1 = w.villagers.filter((v) => v.group === 1);
    expect(g1).toHaveLength(3);
    expect(g1.every((v) => v.state === 'waiting' && v.edge === -1)).toBe(true);
  });

  it('Ay yalnızca AB penceresinde (98°) tutulursa: birinci grup varır, bölüm bitmez (3/6)', () => {
    const w = playWorld('2-8', [{ tick: 0, lonDeg: 98 }], 60);
    expect(w.status).toBe('playing');
    expect(arrivedOf(w)).toBe(3);
    expect(w.groupReleased[1]).toBe(1);
  });

  it('AB açıkken köylüler yürürken Ay hemen BC’ye kaydırılırsa geri dönüp A’da kalırlar', () => {
    const early: MoonKeyframe[] = [
      { tick: 0, lonDeg: 40 },
      { tick: 60, lonDeg: 40 },
      { tick: 180, lonDeg: 98 },
      { tick: 300, lonDeg: 98 },
      { tick: 360, lonDeg: 148 },
    ];
    const w = playWorld('2-8', early, 60);
    expect(w.status).toBe('playing');
    expect(arrivedOf(w)).toBe(0);
    expect(w.groupReleased[1]).toBe(0);
  });
});

describe('2-9 Liman Pazarı', () => {
  // Ay başta 10°. Önce Ay'ı limana (90°) getir: gemi yanaşır. Yalnızca ondan sonra köylüler yola
  // çıkabilir; yol Ay ≈ 135…170° iken kuru. Sonra Ay'ı 152°'ye kaydır.
  const solution: MoonKeyframe[] = [
    { tick: 0, lonDeg: 10 },
    { tick: 60, lonDeg: 10 },
    { tick: 360, lonDeg: 90 },
    { tick: 480, lonDeg: 90 },
    { tick: 600, lonDeg: 152 },
  ];

  /** Gemi yanaşma tick'i ve ilk köylünün yürümeye başladığı tick (teşhis). */
  function timeline(script: readonly MoonKeyframe[], seconds: number, tweak?: (l: Level) => Level) {
    const base = getLevel('2-9')!;
    const level = tweak ? tweak(base) : base;
    const world = createWorld(level, createTerrainFromLevel(level));
    let lastLon: number | null = null;
    let dockedTick: number | null = null;
    let walkTick: number | null = null;
    for (let t = 0; t < seconds * TPS && world.status === 'playing'; t += 1) {
      const lon = scriptLonAt(script, t);
      const target = lon !== null && lon !== lastLon ? latLonToDir(0, lon) : null;
      if (lon !== null) lastLon = lon;
      tickWorld(world, { moonTargets: [target] }, RUN_DT);
      if (dockedTick === null && world.ships[0]!.state === 'docked') dockedTick = world.tick;
      if (walkTick === null && world.villagers.some((v) => v.state === 'walking')) {
        walkTick = world.tick;
      }
    }
    return { world, dockedTick, walkTick };
  }

  it('önce gemi yanaşır, sonra köylüler yürür; bölüm kazanılır', () => {
    const { world, dockedTick, walkTick } = timeline(solution, 90);
    expect(world.status).toBe('won');
    expect(arrivedOf(world)).toBe(3);
    expect(dockedTick).not.toBeNull();
    expect(walkTick).not.toBeNull();
    expect(walkTick!).toBeGreaterThan(dockedTick!);
    expect(seconds(world.wonAtTick)).toBeLessThan(40);
    expect(world.stars).toBe(1);
    expect(world.moonTravelDeg).toBeLessThanOrEqual(178);
  });

  it('yol Ay ≈ 135…170° iken kuru; limana yanaşırken (90°) ıslak', () => {
    expect(passableAt('2-9', 152)).toEqual([true, true]);
    expect(passableAt('2-9', 90)[0] && passableAt('2-9', 90)[1]).toBe(false);
    expect(passableAt('2-9', 10)).toEqual([false, false]);
  });

  it('Ay’ı doğrudan yol penceresine (152°) atmak işe yaramaz: yol kuru ama köylüler bekler, gemi yanaşmaz', () => {
    const { world, dockedTick } = timeline([{ tick: 0, lonDeg: 152 }], 60);
    expect(world.status).toBe('playing');
    expect(dockedTick).toBeNull();
    expect(world.ships[0]!.state).not.toBe('docked');
    expect(arrivedOf(world)).toBe(0);
    expect(world.villagers.every((v) => v.state === 'waiting' && v.edge === -1)).toBe(true);
    // Yol gerçekten kuru: köylüleri tutan şey su değil, startsAfter koşulu
    expect(passableAt('2-9', 152)).toEqual([true, true]);
  });

  it('koşul olmasaydı köylüler gemiden önce yürürdü (startsAfter işe yarıyor)', () => {
    const noGate = (l: Level): Level => ({
      ...l,
      villagers: l.villagers!.map((g) => ({ from: g.from, to: g.to, count: g.count })),
    });
    const { world } = timeline([{ tick: 0, lonDeg: 152 }], 60, noGate);
    expect(world.ships[0]!.state).not.toBe('docked');
    expect(arrivedOf(world)).toBe(3);
    expect(world.status).toBe('playing');
  });

  it('acele: limana uğramadan hemen yol penceresine geçmek gemiyi yanaştırmaz', () => {
    const rush: MoonKeyframe[] = [
      { tick: 0, lonDeg: 10 },
      { tick: 120, lonDeg: 90 },
      { tick: 130, lonDeg: 152 },
    ];
    const { world, dockedTick } = timeline(rush, 60);
    expect(dockedTick).toBeNull();
    expect(world.status).toBe('playing');
    expect(arrivedOf(world)).toBe(0);
  });
});

describe('2-10 Festival', () => {
  // 2-9'un düzeni + köy (Ay limandayken sel tehdidi) + inci (yolda, Ay ≈ 50…80° iken açıkta).
  // Ay: başlangıç 10° → 55° (inciyi toplamak için bekle) → 90° (gemiyi yanaştır) → 150° (yol).
  const solution: ScriptStep[] = [
    { tick: 0, lonDeg: 10 },
    { tick: 30, lonDeg: 55 },
    { tick: 170, lonDeg: 55 },
    { tick: 230, lonDeg: 90 },
    { tick: 480, lonDeg: 90 },
    { tick: 540, lonDeg: 150 },
    { tick: 190, collect: 'pearl' },
  ];

  it('inciyi toplar, gemiyi yanaştırır, köyü kurtarır, hepsini geçirir: üç yıldız', () => {
    const r = play('2-10', solution, 120);
    expect(r.status).toBe('won');
    expect(r.villagersArrived).toBe(6);
    expect(r.collected).toEqual(['pearl']);
    expect(r.stars).toBe(3);
    expect(seconds(r.wonAtTick)).toBeLessThan(50);
    expect(r.moonTravelDeg).toBeLessThanOrEqual(175);
  });

  it('incisiz ve beklemeden de kazanılır, ama yıldızlar eksik kalır', () => {
    const quick: ScriptStep[] = [
      { tick: 0, lonDeg: 10 },
      { tick: 20, lonDeg: 90 },
      { tick: 330, lonDeg: 90 },
      { tick: 390, lonDeg: 150 },
    ];
    const r = play('2-10', quick, 120);
    expect(r.status).toBe('won');
    expect(r.collected).toEqual([]);
    expect(r.stars).toBeLessThan(3);
  });

  it('Ay limanda (90°) bırakılırsa köy sel altında kalır: kayıp', () => {
    const w = playWorld('2-10', [{ tick: 0, lonDeg: 90 }], 60);
    expect(w.status).toBe('lost');
    expect(w.lostReason?.type).toBe('flood');
  });

  it('köylüler gemi yanaşmadan yürümez: yol penceresine (150°) atılırsa bekler', () => {
    const w = playWorld('2-10', [{ tick: 0, lonDeg: 150 }], 40);
    expect(w.status).toBe('playing');
    expect(w.ships[0]!.state).not.toBe('docked');
    expect(arrivedOf(w)).toBe(0);
    expect(w.villagers.every((v) => v.state === 'waiting' && v.edge === -1)).toBe(true);
  });

  it('inci penceresi gemiyi yanaştırma konumundan (90°) ve yol penceresinden (150°) ayrık', () => {
    expect(pearlExposedAt('2-10', 55)).toBe(true);
    expect(pearlExposedAt('2-10', 90)).toBe(false);
    expect(pearlExposedAt('2-10', 150)).toBe(false);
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
    ['2-6', 159],
    ['2-7', 40],
    ['2-8', 108],
    ['2-9', 142],
    ['2-10', 140],
  ])('%s bütçesi çözümün %i° yolunun 1.2–1.3 katı', (id, best) => {
    const level = getLevel(id)!;
    const star = level.goals.stars?.find((g) => g.type === 'moonTravelMax');
    expect(star, `${id}: moonTravelMax yok`).toBeDefined();
    const deg = (star as { deg: number }).deg;
    expect(deg).toBeGreaterThanOrEqual(best * 1.2);
    expect(deg).toBeLessThanOrEqual(best * 1.3);
  });
});
