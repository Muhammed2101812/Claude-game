import { describe, expect, it } from 'vitest';
import {
  dangerOfMargin,
  DEPTH_WARN_MARGIN,
  harborSlotOffset,
  HARBOR_MIN_VISUAL_RADIUS,
  harborVisualRadius,
  shortestAngleDelta,
  type SlotOffset,
} from '../src/render/ships/shipPlacement';

describe('dangerOfMargin', () => {
  it('geniş payda 0, eşikte 0, karada 1', () => {
    expect(dangerOfMargin(1.2)).toBe(0);
    expect(dangerOfMargin(DEPTH_WARN_MARGIN)).toBe(0);
    expect(dangerOfMargin(0)).toBe(1);
    expect(dangerOfMargin(-0.5)).toBe(1);
  });

  it('eşikle sıfır arasında monoton artar', () => {
    const a = dangerOfMargin(0.25);
    const b = dangerOfMargin(0.15);
    const c = dangerOfMargin(0.05);
    expect(a).toBeGreaterThan(0);
    expect(b).toBeGreaterThan(a);
    expect(c).toBeGreaterThan(b);
    expect(c).toBeLessThan(1);
  });
});

describe('shortestAngleDelta', () => {
  it('±π sınırında kısa yolu seçer', () => {
    expect(shortestAngleDelta(3, -3)).toBeCloseTo(2 * Math.PI - 6, 9);
    expect(shortestAngleDelta(-3, 3)).toBeCloseTo(6 - 2 * Math.PI, 9);
    expect(shortestAngleDelta(0.2, 0.5)).toBeCloseTo(0.3, 9);
  });
});

describe('harborSlotOffset', () => {
  const slot = (rank: number, count: number): SlotOffset =>
    harborSlotOffset(rank, count, 0.1, { east: 0, north: 0 });

  it('tek gemi merkeze oturur', () => {
    expect(slot(0, 1)).toEqual({ east: 0, north: 0 });
  });

  it('birden fazla gemi yuvalara dağılır; hiçbiri merkezde üst üste binmez', () => {
    for (const count of [2, 3, 4]) {
      const pts = Array.from({ length: count }, (_, i) => ({ ...slot(i, count) }));
      for (const p of pts) {
        expect(Math.hypot(p.east, p.north)).toBeCloseTo(0.05, 9);
      }
      for (let i = 0; i < count; i += 1) {
        for (let j = i + 1; j < count; j += 1) {
          const d = Math.hypot(pts[i]!.east - pts[j]!.east, pts[i]!.north - pts[j]!.north);
          expect(d).toBeGreaterThan(0.05);
        }
      }
    }
  });
});

describe('harborVisualRadius (G4b okunabilirlik)', () => {
  const R = 10;
  it('küçük limanın görsel halkası en küçük okunabilir yarıçapa büyütülür', () => {
    expect(harborVisualRadius((4 * Math.PI) / 180, R)).toBe(HARBOR_MIN_VISUAL_RADIUS);
  });
  it('büyük liman gerçek yarıçapında kalır (görsel, çarpışmadan küçük olamaz)', () => {
    const rad = (14 * Math.PI) / 180;
    expect(harborVisualRadius(rad, R)).toBeCloseTo(rad * R, 9);
  });
  it('en küçük yarıçap ~13 px/birimde ≥ 36 px halka çapı verir', () => {
    expect(2 * HARBOR_MIN_VISUAL_RADIUS * 12.5).toBeGreaterThanOrEqual(36);
  });
});
