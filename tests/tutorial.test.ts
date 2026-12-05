import { describe, expect, it } from 'vitest';
import {
  DOUBLE_BULGE_SECONDS,
  FLOOD_RING_SECONDS,
  bulgeAnchors,
  handPhase,
  isTutorialDone,
  planetScreenRadius,
  pointAlongPath,
  tutorialOf,
} from '../src/game/tutorial';
import { getLevel, listLevels } from '../src/levels/loader';
import { latLonToDir } from '../src/sim/vec3';

const none = { dragged: false, villagerWalked: false };

describe('öğretici kaybolma kuralları', () => {
  it('drag-moon: yalnızca ilk sürüklemeyle kaybolur', () => {
    expect(isTutorialDone('drag-moon', 999, none)).toBe(false);
    expect(isTutorialDone('drag-moon', 0, { ...none, dragged: true })).toBe(true);
  });

  it('double-bulge: 6 sn sonra ya da ilk sürüklemede', () => {
    expect(isTutorialDone('double-bulge', DOUBLE_BULGE_SECONDS - 0.1, none)).toBe(false);
    expect(isTutorialDone('double-bulge', DOUBLE_BULGE_SECONDS, none)).toBe(true);
    expect(isTutorialDone('double-bulge', 1, { ...none, dragged: true })).toBe(true);
  });

  it('sand-walk: köylüler ilk yürüyünce; zamanla değil', () => {
    expect(isTutorialDone('sand-walk', 999, none)).toBe(false);
    expect(isTutorialDone('sand-walk', 0, { ...none, villagerWalked: true })).toBe(true);
  });

  it('flood-ring: kısa süre sonra', () => {
    expect(isTutorialDone('flood-ring', FLOOD_RING_SECONDS - 0.1, none)).toBe(false);
    expect(isTutorialDone('flood-ring', FLOOD_RING_SECONDS, none)).toBe(true);
  });

  it('bölüm verisi doğru öğreticiyi seçer; yalnızca bu dördünde öğretici var', () => {
    expect(tutorialOf(getLevel('1-1')!)).toBe('drag-moon');
    expect(tutorialOf(getLevel('1-3')!)).toBe('double-bulge');
    expect(tutorialOf(getLevel('2-1')!)).toBe('sand-walk');
    expect(tutorialOf(getLevel('2-4')!)).toBe('flood-ring');
    const withTut = listLevels().filter((l) => tutorialOf(l) !== null);
    expect(withTut.map((l) => l.id)).toEqual(['1-1', '1-3', '2-1', '2-4']);
  });
});

describe('el animasyonu', () => {
  it('döngü: belirir (grip artar), sürükler (0→1), bırakır (kaybolur), tekrar eder', () => {
    expect(handPhase(0).alpha).toBe(0);
    const mid = handPhase(0.5 * 3.2);
    expect(mid.alpha).toBe(1);
    expect(mid.grip).toBe(1);
    expect(mid.progress).toBeGreaterThan(0.4);
    expect(mid.progress).toBeLessThan(0.6);
    expect(handPhase(0.3 * 3.2).progress).toBeLessThan(handPhase(0.7 * 3.2).progress);
    expect(handPhase(0.999 * 3.2).alpha).toBeLessThan(0.05);
    expect(handPhase(3.2 + 1).progress).toBeCloseTo(handPhase(1).progress, 10);
  });
});

describe('yerleşim yardımcıları', () => {
  it('bulgeAnchors: iki ok merkezin zıt yanlarında, aynı uzaklıkta', () => {
    const [a, b] = bulgeAnchors({ x: 200, y: 400 }, 100, { x: 300, y: 400 });
    expect(a.x).toBeCloseTo(316);
    expect(a.y).toBeCloseTo(400);
    expect(b.x).toBeCloseTo(84);
    expect(Math.abs(b.angle - a.angle)).toBeCloseTo(Math.PI);
    // Ay merkezdeyse yatay eksene döner
    const [c, d] = bulgeAnchors({ x: 0, y: 0 }, 50, { x: 0, y: 0 });
    expect(c.x).toBeGreaterThan(0);
    expect(d.x).toBeLessThan(0);
  });

  it('planetScreenRadius: uzaklaştıkça küçülür ve görüş alanıyla ölçeklenir', () => {
    const near = planetScreenRadius(30, 10, 45, 800);
    const far = planetScreenRadius(60, 10, 45, 800);
    expect(near).toBeGreaterThan(far);
    expect(near).toBeLessThan(800);
    expect(planetScreenRadius(30, 10, 45, 1600)).toBeCloseTo(near * 2, 6);
  });

  it('pointAlongPath: uçlar düğümlerdir, ortası birim yönde ve yol üzerinde', () => {
    const nodes = [latLonToDir(0, 28), latLonToDir(0, 55), latLonToDir(0, 82)];
    const s = pointAlongPath(nodes, 0);
    const e = pointAlongPath(nodes, 1);
    expect(s.z).toBeCloseTo(nodes[0]!.z, 9);
    expect(e.z).toBeCloseTo(nodes[2]!.z, 9);
    const m = pointAlongPath(nodes, 0.5);
    expect(Math.hypot(m.x, m.y, m.z)).toBeCloseTo(1, 9);
    expect(Math.atan2(m.z, m.x) * (180 / Math.PI)).toBeCloseTo(55, 4);
    expect(pointAlongPath([], 0.5)).toEqual({ x: 1, y: 0, z: 0 });
  });
});
