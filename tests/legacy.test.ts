import { describe, expect, it } from 'vitest';
import {
  LEGACY_LEVEL_IDS,
  FESTIVAL_SPACING_DEG,
  LEGACY_SPACING_DEG,
  computeLegacy,
  rewardOf,
} from '../src/render/decor/legacyPlacement';
import { angleDeg, computeDecor } from '../src/render/decor/decorPlacement';
import { getLevel, listLevels } from '../src/levels/loader';
import { createTerrainFromLevel } from '../src/sim/terrain';

const ALL = new Set(LEGACY_LEVEL_IDS);
const level = (id: string) => getLevel(id)!;
const legacyOf = (id: string, cleared: ReadonlySet<string>) =>
  computeLegacy(level(id), createTerrainFromLevel(level(id)), cleared);

describe('bölüm sonu ödülleri', () => {
  it('1-8 fener, 2-5 köy meydanında fenerler; tekler ev, çiftler yanan pencere', () => {
    expect(rewardOf('1-8')).toBe('lighthouse');
    expect(rewardOf('2-5')).toBe('lanterns');
    expect(rewardOf('1-1')).toBe('house');
    expect(rewardOf('1-2')).toBe('window');
    expect(rewardOf('2-1')).toBe('house');
    expect(rewardOf('2-4')).toBe('window');
    expect(rewardOf('2-10')).toBe('festival');
    expect(rewardOf('2-7')).toBe('house');
    expect(rewardOf('2-8')).toBe('window');
  });
});

describe('2-10 fener festivali', () => {
  it('bölüm kazanılınca gezegende fener festivali kurulur; öncesinde yoktur', () => {
    for (const id of ['2-8', '2-10']) {
      const l = level(id);
      const terrain = createTerrainFromLevel(l);
      const before = new Set(ALL);
      before.delete('2-10');
      expect(computeLegacy(l, terrain, before).some((i) => i.kind === 'festival')).toBe(false);
      const items = computeLegacy(l, terrain, ALL);
      const festival = items.find((i) => i.source === '2-10');
      expect(festival?.kind).toBe('festival');
      expect(festival?.lit).toBe(true);
    }
  });

  it('festival alanı diğer öğelerden en az FESTIVAL_SPACING_DEG uzakta', () => {
    for (const l of listLevels()) {
      const items = computeLegacy(l, createTerrainFromLevel(l), ALL);
      const fest = items.find((i) => i.kind === 'festival');
      if (!fest) continue;
      for (const other of items) {
        if (other === fest) continue;
        expect(angleDeg(fest.dir, other.dir)).toBeGreaterThanOrEqual(FESTIVAL_SPACING_DEG - 1e-6);
      }
    }
  });
});

describe('computeLegacy', () => {
  it('hiçbir bölüm kazanılmadıysa değişiklik yok', () => {
    for (const l of listLevels()) expect(legacyOf(l.id, new Set())).toEqual([]);
  });

  it('karası olmayan bölümde (1-1) değişiklik yok', () => {
    expect(level('1-1').terrain.some((s) => s.type === 'island')).toBe(false);
    expect(legacyOf('1-1', ALL)).toEqual([]);
  });

  it('adası olan bölümlerde öğeler karada, birbirinden ve yapılardan uzak', () => {
    let total = 0;
    for (const l of listLevels()) {
      const terrain = createTerrainFromLevel(l);
      const items = computeLegacy(l, terrain, ALL);
      const maxTide = l.bodies.reduce((s, b) => s + b.amp, 0);
      total += items.length;
      for (const it of items) {
        expect(terrain(it.dir), `${l.id}: gelgit altında`).toBeGreaterThan(maxTide * 0.9);
        expect(it.ground).toBeCloseTo(terrain(it.dir), 9);
      }
      for (let i = 0; i < items.length; i += 1) {
        for (let j = i + 1; j < items.length; j += 1) {
          expect(angleDeg(items[i]!.dir, items[j]!.dir)).toBeGreaterThanOrEqual(
            LEGACY_SPACING_DEG - 1e-6,
          );
        }
      }
    }
    expect(total).toBeGreaterThan(0);
  });

  it('belirleyicidir: aynı girdi aynı sonucu verir', () => {
    const a = legacyOf('1-3', ALL);
    const b = legacyOf('1-3', ALL);
    expect(a).toEqual(b);
  });

  it('bir bölümün konumu, diğerlerinin kazanılıp kazanılmadığından etkilenmez', () => {
    const all = legacyOf('1-3', ALL);
    const house13 = all.find((i) => i.source === '1-3');
    const only = legacyOf('1-3', new Set(['1-3']));
    expect(only).toHaveLength(1);
    if (house13) expect(only[0]!.dir).toEqual(house13.dir);
    const house11 = legacyOf('1-3', new Set(['1-1']));
    expect(house11).toEqual(legacyOf('1-3', new Set(['1-1', '1-1'])));
  });

  it('yanan pencere, önceki evi yakar; yeni ev eklemez', () => {
    const lvl = '1-3';
    const house = legacyOf(lvl, new Set(['1-1']));
    expect(house).toHaveLength(1);
    expect(house[0]).toMatchObject({ kind: 'house', lit: false, source: '1-1' });
    const lit = legacyOf(lvl, new Set(['1-1', '1-2']));
    expect(lit).toHaveLength(1);
    expect(lit[0]).toMatchObject({ kind: 'house', lit: true, source: '1-2' });
    expect(lit[0]!.dir).toEqual(house[0]!.dir);
  });

  it('1-8 sonunda fener, 2-5 sonunda köy meydanı fenerleri eklenir (köyün yakınında)', () => {
    const l = level('2-3');
    const terrain = createTerrainFromLevel(l);
    const items = computeLegacy(l, terrain, ALL);
    expect(items.some((i) => i.kind === 'lighthouse')).toBe(true);
    expect(items.find((i) => i.source === '1-8')?.kind).toBe('lighthouse');
    expect(items.find((i) => i.source === '2-5')?.kind).toBe('lanterns');
    // 2-5 henüz kazanılmadıysa meydan fenerleri yok
    const before = new Set(ALL);
    before.delete('2-5');
    expect(computeLegacy(l, terrain, before).some((i) => i.kind === 'lanterns')).toBe(false);
  });

  it('ağaç ve kayalar öğelerden uzak durur', () => {
    const l = level('2-3');
    const terrain = createTerrainFromLevel(l);
    const items = computeLegacy(l, terrain, ALL);
    const dirs = items.map((i) => i.dir);
    const d = computeDecor(l, terrain, dirs);
    for (const t of [...d.trees, ...d.rocks]) {
      for (const p of dirs) expect(angleDeg(t.dir, p)).toBeGreaterThanOrEqual(2.4 - 1e-6);
    }
    // Öğe yoksa yerleşim değişmez
    expect(computeDecor(l, terrain, []).trees.length).toBe(computeDecor(l, terrain).trees.length);
  });
});
