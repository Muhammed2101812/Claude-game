import { describe, expect, it } from 'vitest';
import {
  BLOCK_SECONDS,
  createQualityGovernor,
  GRACE_SECONDS,
  lowerTier,
  MEASURE_SECONDS,
  SUSTAINED_SECONDS,
  type QualityGovernor,
} from '../src/core/qualityGovernor';
import type { QualityTier } from '../src/core/quality';

/** Sabit kare süresiyle `seconds` saniye besler; ilk düşüşü (varsa) döndürür. */
function feed(g: QualityGovernor, frameMs: number, seconds: number): QualityTier | null {
  let drop: QualityTier | null = null;
  const n = Math.round((seconds * 1000) / frameMs);
  for (let i = 0; i < n; i += 1) {
    const r = g.update(frameMs / 1000);
    if (r !== null && drop === null) drop = r;
  }
  return drop;
}

describe('lowerTier', () => {
  it('high → medium → low; low aynı kalır, yükselme yok', () => {
    expect(lowerTier('high')).toBe('medium');
    expect(lowerTier('medium')).toBe('low');
    expect(lowerTier('low')).toBe('low');
  });
});

describe('açılış ölçümü (ilk 3 sn)', () => {
  it('60 fps ile kademe düşmez', () => {
    const g = createQualityGovernor('medium', true);
    expect(feed(g, 1000 / 60, MEASURE_SECONDS + 1)).toBeNull();
    expect(g.tier).toBe('medium');
  });

  it('ortalama 40 fps ise (3 sn dolunca) bir kademe düşer', () => {
    const g = createQualityGovernor('medium', true);
    expect(feed(g, 25, MEASURE_SECONDS - 0.2)).toBeNull(); // henüz karar yok
    expect(feed(g, 25, 0.4)).toBe('low');
    expect(g.tier).toBe('low');
  });

  it('50 fps sınırında düşmez; hemen altında düşer', () => {
    const ok = createQualityGovernor('high', true);
    expect(feed(ok, 19.5, 3.5)).toBeNull(); // ≈ 51 fps
    const slow = createQualityGovernor('high', true);
    expect(feed(slow, 21, 3.5)).toBe('medium'); // ≈ 47.6 fps
  });

  it('tek seferlik uzun takılma (shader derleme) ortalamayı bozmaz', () => {
    const g = createQualityGovernor('medium', true);
    g.update(1.2); // 1.2 sn'lik takılma yalnızca 0.1 sn sayılır
    expect(feed(g, 1000 / 60, MEASURE_SECONDS + 0.5)).toBeNull();
    expect(g.tier).toBe('medium');
  });

  it('çok yavaş cihazda (5 fps) ölçüm yine biter ve düşer', () => {
    const g = createQualityGovernor('medium', true);
    expect(feed(g, 200, 6)).toBe('low');
  });
});

describe('oyun sırasında sürekli düşük fps', () => {
  function warmed(tier: QualityTier = 'high'): QualityGovernor {
    const g = createQualityGovernor(tier, true);
    expect(feed(g, 1000 / 60, MEASURE_SECONDS + 0.2)).toBeNull();
    return g;
  }

  it('5 sn boyunca 45 fps altında kalınca bir kademe düşer (yaklaşık 5. saniyede)', () => {
    const g = warmed('high');
    expect(feed(g, 25, SUSTAINED_SECONDS - 1)).toBeNull(); // 40 fps, henüz 4 sn
    expect(feed(g, 25, 1.5)).toBe('medium');
  });

  it('46 fps (eşiğin üstü) uzun sürse de düşmez', () => {
    const g = warmed('high');
    expect(feed(g, 21.5, 30)).toBeNull();
    expect(g.tier).toBe('high');
  });

  it('kısa takılmalara tepki vermez: ara sıra yarım saniyelik donmalar sayacı biriktirmez', () => {
    const g = warmed('high');
    for (let i = 0; i < 10; i += 1) {
      expect(feed(g, 1000 / 60, 3)).toBeNull();
      // 0.5 sn boyunca 10 fps (bir blok kötü), ardından iyi bloklar sayacı sıfırlar
      expect(feed(g, 100, BLOCK_SECONDS)).toBeNull();
    }
    expect(g.tier).toBe('high');
  });

  it('düşüşten sonra bekleme süresi: shader yeniden derleme takılması ikinci düşüşe yol açmaz', () => {
    const g = warmed('high');
    expect(feed(g, 25, 6)).toBe('medium');
    // Bekleme süresinde çok kötü kareler (derleme) sayılmaz
    expect(feed(g, 100, GRACE_SECONDS - 0.2)).toBeNull();
    expect(g.tier).toBe('medium');
  });

  it('düşüş sonrası hâlâ yavaşsa tekrar düşer; low’da durur ve asla yükselmez', () => {
    const g = warmed('high');
    const seen: QualityTier[] = [];
    for (let i = 0; i < 6; i += 1) {
      const r = feed(g, 40, GRACE_SECONDS + SUSTAINED_SECONDS + 1);
      if (r) seen.push(r);
    }
    expect(seen).toEqual(['medium', 'low']);
    expect(g.tier).toBe('low');
    expect(feed(g, 1000 / 60, 60)).toBeNull(); // hızlanınca da yükselmez
    expect(g.tier).toBe('low');
  });
});

describe('elle seçim ve otomatik', () => {
  it('etkin değilken (elle kademe) hiçbir kare düşürmez', () => {
    const g = createQualityGovernor('high', false);
    expect(feed(g, 100, 30)).toBeNull();
    expect(g.tier).toBe('high');
  });

  it('setManual kademeyi sabitler ve ayarlayıcıyı kapatır', () => {
    const g = createQualityGovernor('medium', true);
    g.setManual('high');
    expect(g.enabled).toBe(false);
    expect(feed(g, 100, 30)).toBeNull();
    expect(g.tier).toBe('high');
  });

  it('reset ile "otomatik" tekrar seçilince ölçüm baştan başlar', () => {
    const g = createQualityGovernor('medium', true);
    expect(feed(g, 40, 4)).toBe('low');
    g.reset('medium', true);
    expect(g.tier).toBe('medium');
    expect(feed(g, 1000 / 60, 4)).toBeNull();
    expect(g.tier).toBe('medium');
  });

  it('geçersiz kare süreleri (0, NaN, negatif) yok sayılır', () => {
    const g = createQualityGovernor('medium', true);
    for (const bad of [0, -1, Number.NaN]) expect(g.update(bad)).toBeNull();
  });
});
