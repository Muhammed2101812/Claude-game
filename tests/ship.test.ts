import { describe, expect, it } from 'vitest';
import type { Level } from '../src/levels/schema';
import { DEFAULT_SHIP_TUNING, shipDepth, type ShipTuning } from '../src/sim/ship';
import { latLonToDir, length, dot, vec3, type Vec3 } from '../src/sim/vec3';
import { createWorld, tickWorld, type World } from '../src/sim/world';
import { makeLevel, terrainOf } from './helpers';

/** Gemi fiziği testlerinde liman yok: gemiler tepede yanaşmadan fiziği görülsün. */
function seaLevel(overrides: Partial<Level> = {}): Level {
  return makeLevel({ harbors: [], ...overrides });
}

const DT = 1 / 60;
const NO_INPUT = { moonTargets: [null] } as const;

function worldOf(level: Level, tuning: ShipTuning = DEFAULT_SHIP_TUNING): World {
  return createWorld(level, terrainOf(level), tuning);
}

function run(world: World, seconds: number, each?: (w: World) => void): void {
  const n = Math.round(seconds / DT);
  for (let i = 0; i < n; i += 1) {
    tickWorld(world, NO_INPUT, DT);
    each?.(world);
  }
}

const angleDeg = (a: Vec3, b: Vec3): number =>
  (Math.acos(Math.min(1, Math.max(-1, dot(a, b)))) * 180) / Math.PI;

/** Su seviyesini ani olarak ayarlar (yaylı geçişi atlar); testlerde "su çekildi/yükseldi" için. */
function setAmp(world: World, amp: number): void {
  for (const b of world.bodies) {
    b.amp = amp;
    b.targetAmp = amp;
    b.ampVel = 0;
  }
}

describe('gemi: sürüklenme (gradient modeli)', () => {
  it('açık denizde Ay sabitken en yakın kabarma tepesine ilerler ve tepede durur', () => {
    const level = seaLevel({ ships: [{ at: [10, 30], draft: 0.6 }] });
    const world = worldOf(level);
    const peak = latLonToDir(0, 0);
    const start = angleDeg(world.ships[0]!.pos, peak);

    run(world, 3);
    const after3 = angleDeg(world.ships[0]!.pos, peak);
    expect(after3).toBeLessThan(start - 5); // birkaç saniyede belirgin yol almış
    expect(world.ships[0]!.state).toBe('floating');

    run(world, 17);
    const ship = world.ships[0]!;
    expect(angleDeg(ship.pos, peak)).toBeLessThan(0.5);
    expect(length(ship.vel)).toBeLessThan(1e-3);
  });

  it('~30° yolu birkaç saniyede (1–10 sn) katetmeli: oyun hissi sınırları', () => {
    const level = seaLevel({ ships: [{ at: [0, 30], draft: 0.6 }] });
    const world = worldOf(level);
    const peak = latLonToDir(0, 0);
    let t = 0;
    while (angleDeg(world.ships[0]!.pos, peak) > 2 && t < 60) {
      tickWorld(world, NO_INPUT, DT);
      t += DT;
    }
    expect(t).toBeGreaterThan(1);
    expect(t).toBeLessThan(10);
  });

  it("Ay'ın tam karşısındaki gemi arka kabarmaya gider", () => {
    const level = seaLevel({ ships: [{ at: [0, 160], draft: 0.6 }] });
    const world = worldOf(level);
    run(world, 20);
    const ship = world.ships[0]!;
    expect(angleDeg(ship.pos, latLonToDir(0, 180))).toBeLessThan(0.5);
    expect(angleDeg(ship.pos, latLonToDir(0, 0))).toBeGreaterThan(179);
  });
});

describe('gemi: karaya oturma', () => {
  // Taban -1.0, draft 0.6: Ay'a dik (c=0) noktada su −0.5·amp, derinlik 1.0 − 0.5·amp.
  const level = seaLevel({
    planet: { radius: 10, seed: 1, seabed: { depth: -1, noiseAmp: 0, noiseFreq: 0.0001 } },
    ships: [{ at: [0, 90], draft: 0.6 }],
  });

  it('su çekilince sığlıktaki gemi grounded olur, su yükselince floating’e döner', () => {
    const world = worldOf(level);
    setAmp(world, 0.2); // derinlik 0.9 ≥ 0.6
    run(world, 0.1);
    expect(world.ships[0]!.state).toBe('floating');

    setAmp(world, 1.0); // derinlik 0.5 < 0.6
    const posBefore = world.ships[0]!.pos;
    run(world, 0.1);
    const ship = world.ships[0]!;
    expect(ship.state).toBe('grounded');
    expect(length(ship.vel)).toBe(0);
    run(world, 1);
    expect(ship.pos).toEqual(posBefore);

    setAmp(world, 0.2);
    run(world, 0.1);
    expect(world.ships[0]!.state).toBe('floating');
  });

  it('grounded gemi yerinden oynamaz', () => {
    const world = worldOf(level);
    const start = world.ships[0]!.pos;
    run(world, 5);
    expect(world.ships[0]!.state).toBe('grounded');
    expect(world.ships[0]!.pos).toEqual(start);
  });
});

describe('gemi: kıyı', () => {
  // Gemi tepeye (0,0) giderken adanın kıyısına çapraz gelir; kıyıyı sıyırıp tepeye ulaşmalı.
  const level = seaLevel({
    terrain: [{ type: 'island', at: [0, 16], radius: 9, height: 1.5, softness: 0.4 }],
    ships: [{ at: [-14, 34], draft: 0.6 }],
  });

  it('kıyıya çapraz gelen gemi kıyı boyunca kayar, karaya girmez', () => {
    const world = worldOf(level);
    const ship = world.ships[0]!;
    let touchedCoast = 0;
    let slidTicks = 0;
    let prev = ship.pos;
    run(world, 40, (w) => {
      const s = w.ships[0]!;
      const depth = shipDepth(s.pos, w.bodies, w.terrain);
      // Hiçbir tick'te depth < draft iken (yani karada) gemi konumda olmamalı
      expect(depth).toBeGreaterThanOrEqual(s.draft - 1e-9);
      if (depth < s.draft + 0.15) {
        touchedCoast += 1;
        if (angleDeg(prev, s.pos) > 1e-6) slidTicks += 1;
      }
      prev = s.pos;
    });
    expect(touchedCoast).toBeGreaterThanOrEqual(5); // senaryo gerçekten kıyıya değiyor
    expect(slidTicks).toBeGreaterThanOrEqual(5); // kıyıda donup kalmıyor, kayıyor
    expect(ship.state).toBe('floating');
    expect(angleDeg(ship.pos, latLonToDir(0, 0))).toBeLessThan(1); // kıyıyı dolaşıp tepeye vardı
  });
});

describe('gemi: gemi–gemi çarpışması', () => {
  it('iki gemi aynı tepeye giderken üst üste binmez', () => {
    const level = seaLevel({
      ships: [
        { at: [0, 20], draft: 0.6 },
        { at: [0, -20], draft: 0.6 },
      ],
    });
    const world = worldOf(level);
    const minDist = (world.ships[0]!.radius + world.ships[1]!.radius) * (Math.PI / 180);
    let closest = Infinity;
    run(world, 20, (w) => {
      const d = Math.acos(Math.min(1, dot(w.ships[0]!.pos, w.ships[1]!.pos)));
      closest = Math.min(closest, d);
      expect(d).toBeGreaterThanOrEqual(minDist - 1e-6);
    });
    // gerçekten birbirine değecek kadar yaklaştılar
    expect(closest).toBeLessThan(minDist + 1e-3);
  });

  it('tam üst üste doğan iki gemi deterministik olarak ayrılır', () => {
    const level = seaLevel({
      ships: [
        { at: [0, 0], draft: 0.6 },
        { at: [0, 0], draft: 0.6 },
      ],
    });
    const world = worldOf(level);
    run(world, 1);
    const d = Math.acos(Math.min(1, dot(world.ships[0]!.pos, world.ships[1]!.pos)));
    expect(d).toBeGreaterThan(0);
  });
});

describe("gemi: 'current' modeli", () => {
  const current: ShipTuning = { ...DEFAULT_SHIP_TUNING, model: 'current' };

  it('Ay sabitken (yerleşmiş su) gemi hızı → 0 ve gemi yerinde kalır', () => {
    const level = seaLevel({ ships: [{ at: [10, 30], draft: 0.6 }] });
    const world = worldOf(level, current);
    const ship = world.ships[0]!;
    const start = ship.pos;
    // Yüzeye teğet bir başlangıç hızı ver (y ekseni etrafında dönüş); sönmeli
    ship.vel = vec3(-ship.pos.z * 0.2, 0, ship.pos.x * 0.2);
    run(world, 10);
    expect(length(ship.vel)).toBeLessThan(1e-4);
    expect(angleDeg(ship.pos, start)).toBeLessThan(15); // gradient modelinde ~10° kayardı
  });

  it('Ay hareket edince gemi sürüklenir', () => {
    const level = seaLevel({ ships: [{ at: [0, 30], draft: 0.6 }] });
    const world = worldOf(level, current);
    const start = world.ships[0]!.pos;
    let maxSpeed = 0;
    for (let i = 0; i < 120; i += 1) {
      tickWorld(world, { moonTargets: [latLonToDir(0, 60 + i * 0.5)] }, DT);
      maxSpeed = Math.max(maxSpeed, length(world.ships[0]!.vel));
    }
    expect(maxSpeed).toBeGreaterThan(1e-3);
    expect(angleDeg(world.ships[0]!.pos, start)).toBeGreaterThan(0.1);
  });

  it("'current' modelinde gradient modeline göre Ay sabitken gemi tepeye gitmez", () => {
    const level = seaLevel({ ships: [{ at: [0, 30], draft: 0.6 }] });
    const world = worldOf(level, current);
    run(world, 10);
    expect(angleDeg(world.ships[0]!.pos, latLonToDir(0, 30))).toBeLessThan(1e-6);
  });
});
