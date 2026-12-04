import { describe, expect, it } from 'vitest';
import { createRng } from '../src/core/rng';
import { createWorld, hashWorld, tickWorld, type WorldInput } from '../src/sim/world';
import { latLonToDir, type Vec3 } from '../src/sim/vec3';
import { makeLevel, terrainOf } from './helpers';

const DT = 1 / 60;

function newWorld() {
  const level = makeLevel({
    ships: [
      { at: [0, 20], draft: 0.6 },
      { at: [5, -40], draft: 0.6 },
    ],
  });
  return createWorld(level, terrainOf(level));
}

/** Tohumlu, kayıtlı girdi dizisi: bazı tick'lerde yeni Ay hedefi, çoğunda null. */
function recordInputs(seed: number, ticks: number): WorldInput[] {
  const rng = createRng(seed);
  const inputs: WorldInput[] = [];
  for (let i = 0; i < ticks; i += 1) {
    const target: Vec3 | null = rng.next() < 0.1 ? latLonToDir(0, rng.range(-180, 180)) : null;
    inputs.push({ moonTargets: [target] });
  }
  return inputs;
}

describe('world determinizmi', () => {
  it('aynı bölüm ve aynı girdi kaydı (900 tick) → birebir aynı hash', () => {
    const inputs = recordInputs(42, 900);
    const a = newWorld();
    const b = newWorld();
    for (const input of inputs) tickWorld(a, input, DT);
    for (const input of inputs) tickWorld(b, input, DT);
    expect(a.tick).toBe(900);
    expect(hashWorld(a)).toBe(hashWorld(b));
  });

  it('farklı girdi kaydı farklı hash üretir', () => {
    const a = newWorld();
    const b = newWorld();
    for (const input of recordInputs(1, 600)) tickWorld(a, input, DT);
    for (const input of recordInputs(2, 600)) tickWorld(b, input, DT);
    expect(hashWorld(a)).not.toBe(hashWorld(b));
  });
});

describe('moonTravelDeg', () => {
  it('hedefi 0°→90°→0° sürükleyen girdide ≈ 180', () => {
    const world = newWorld();
    const steps = 180;
    for (let i = 1; i <= steps; i += 1) {
      tickWorld(world, { moonTargets: [latLonToDir(0, (90 * i) / steps)] }, DT);
    }
    for (let i = steps - 1; i >= 0; i -= 1) {
      tickWorld(world, { moonTargets: [latLonToDir(0, (90 * i) / steps)] }, DT);
    }
    expect(world.moonTravelDeg).toBeCloseTo(180, 3);
  });

  it('gecikmeli yönü değil hedefi sayar; null girdi yol eklemez', () => {
    const world = newWorld();
    tickWorld(world, { moonTargets: [latLonToDir(0, 90)] }, DT);
    expect(world.moonTravelDeg).toBeCloseTo(90, 6);
    for (let i = 0; i < 120; i += 1) tickWorld(world, { moonTargets: [null] }, DT);
    expect(world.moonTravelDeg).toBeCloseTo(90, 6);
  });
});

describe('canlı gemi ayarı (lil-gui Gemi klasörü)', () => {
  it('paylaşılan tuning nesnesi değişince model yeniden başlatmadan etkili olur', () => {
    const level = makeLevel({ ships: [{ at: [5, 20], draft: 0.6 }] });
    const run = (switchAt: number | null) => {
      const tuning = { model: 'gradient' as const, kDrift: 0.5, kDamp: 2.5, maxSpeed: 0.5 } as {
        model: 'gradient' | 'current';
        kDrift: number;
        kDamp: number;
        maxSpeed: number;
      };
      const world = createWorld(level, terrainOf(level), tuning);
      for (let i = 0; i < 300; i += 1) {
        if (switchAt !== null && i === switchAt) tuning.model = 'current';
        tickWorld(world, { moonTargets: [i === 0 ? latLonToDir(0, 60) : null] }, DT);
      }
      return hashWorld(world);
    };
    expect(run(100)).not.toBe(run(null));
  });
});
