import { describe, expect, it } from 'vitest';
import { getLevel, listDevLevels, listLevels } from '../src/levels/loader';
import { runLevel, RUN_DT } from '../src/sim/runner';
import { createTerrainFromLevel } from '../src/sim/terrain';

const TPS = Math.round(1 / RUN_DT);

function dev() {
  const level = getLevel('dev-koy');
  if (!level) throw new Error('dev-koy yok');
  return level;
}

describe('dev-koy test bölümü (F3.2)', () => {
  it('geliştirme bölümü olarak yüklenir ve oyuncu bölüm sırasına girmez', () => {
    expect(listDevLevels().map((l) => l.id)).toContain('dev-koy');
    expect(listLevels().map((l) => l.id)).not.toContain('dev-koy');
  });

  it('Ay uzakta kalırsa üç köylü de varır, inci toplanır', () => {
    const level = dev();
    const r = runLevel(
      level,
      createTerrainFromLevel(level),
      [
        { tick: 0, lonDeg: 140 },
        { tick: 120, collect: 'pearl' },
      ],
      40 * TPS,
    );
    expect(r.villagersArrived).toBe(3);
    expect(r.collected).toEqual(['pearl']);
    expect(r.status).toBe('playing'); // gemi limana ulaşmadan bölüm bitmez
  });

  it("Ay köyün üstüne çekilirse köy sular altında kalır (status 'lost')", () => {
    const level = dev();
    const r = runLevel(level, createTerrainFromLevel(level), [{ tick: 0, lonDeg: 72 }], 60 * TPS);
    expect(r.status).toBe('lost');
    expect(r.lostReason).toEqual({ type: 'flood', villageIndex: 0 });
  });
});
