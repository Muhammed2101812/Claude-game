import { describe, expect, it } from 'vitest';
import {
  AMBIENCE_CUTOFF_MAX,
  AMBIENCE_CUTOFF_MIN,
  AMBIENCE_GAIN_MAX,
  AMBIENCE_GAIN_MIN,
  ambienceCutoffFor,
  ambienceGainFor,
} from '../src/core/ambience';
import { createAudioEngine } from '../src/core/audio';
import { hasMelodyLayer, melodyGapRange } from '../src/core/music';
import { createSoundscape } from '../src/core/soundscape';
import { tideActivity } from '../src/game/audioDirector';
import { createMoonBody } from '../src/sim/bodies';
import { FakeAudioContext, FakeDoc, MemoryStorage } from './fakeAudio';

function setup(settings: { music: boolean; sfx: boolean }) {
  const storage = new MemoryStorage();
  storage.setItem('gelgit.audio.v1', JSON.stringify(settings));
  const doc = new FakeDoc();
  let ctx!: FakeAudioContext;
  const engine = createAudioEngine({
    createContext: () => {
      ctx = new FakeAudioContext();
      return ctx as unknown as AudioContext;
    },
    storage,
    doc,
  });
  const soundscape = createSoundscape(engine);
  return { engine, soundscape, doc, ctx: () => ctx };
}

describe('ambiyans eğrileri', () => {
  it('etkinlik arttıkça ses seviyesi ve filtre frekansı artar, aralık sınırlı', () => {
    expect(ambienceGainFor(0)).toBeCloseTo(AMBIENCE_GAIN_MIN);
    expect(ambienceGainFor(1)).toBeCloseTo(AMBIENCE_GAIN_MAX);
    expect(ambienceGainFor(0.5)).toBeGreaterThan(ambienceGainFor(0.2));
    expect(ambienceCutoffFor(0)).toBeCloseTo(AMBIENCE_CUTOFF_MIN);
    expect(ambienceCutoffFor(1)).toBeCloseTo(AMBIENCE_CUTOFF_MAX);
    expect(ambienceGainFor(5)).toBeCloseTo(AMBIENCE_GAIN_MAX);
    expect(ambienceGainFor(-3)).toBeCloseTo(AMBIENCE_GAIN_MIN);
  });

  it('tideActivity: duran cisim 0, hızlı cisim yüksek, en çok 1', () => {
    const moon = createMoonBody({ amp: 1 });
    expect(tideActivity([moon])).toBe(0);
    moon.vel = { x: 0, y: 0, z: 0.8 };
    expect(tideActivity([moon])).toBeCloseTo(0.5);
    moon.vel = { x: 0, y: 0, z: 9 };
    expect(tideActivity([moon])).toBe(1);
    expect(tideActivity([])).toBe(0);
  });
});

describe('müzik katmanları', () => {
  it('Bölüm 1 yalnızca pad; Bölüm 2 pad + seyrek melodi', () => {
    expect(hasMelodyLayer(1)).toBe(false);
    expect(hasMelodyLayer(2)).toBe(true);
    const [lo, hi] = melodyGapRange(2);
    expect(lo).toBeGreaterThan(1);
    expect(hi).toBeGreaterThan(lo);
  });

  it("Bölüm 2 melodi katmanı zamanla Bölüm 1'den daha çok ses düğümü kurar", () => {
    const count = (chapter: number): number => {
      const t = setup({ music: true, sfx: false });
      t.soundscape.setChapter(chapter);
      t.engine.unlock();
      const ctx = t.ctx();
      for (let i = 0; i < 400; i += 1) {
        ctx.currentTime = i * 0.25;
        t.soundscape.update(0);
      }
      return ctx.startedSources();
    };
    expect(count(2)).toBeGreaterThan(count(1));
  });
});

describe('soundscape: ses kapalıyken düğüm başlatılmaz', () => {
  it('müzik ve efekt kapalıyken hiçbir kaynak düğümü başlatılmaz', () => {
    const t = setup({ music: false, sfx: false });
    t.engine.unlock();
    for (let i = 0; i < 200; i += 1) {
      t.ctx().currentTime = i * 0.5;
      t.soundscape.update(0.7);
    }
    t.soundscape.playResolve();
    expect(t.ctx().startedSources()).toBe(0);
  });

  it('yalnızca efekt açıkken ambiyans kurulur, müzik kurulmaz', () => {
    const t = setup({ music: false, sfx: true });
    t.engine.unlock();
    t.soundscape.update(0.3);
    // ambiyans: gürültü kaynağı + 2 LFO
    expect(t.ctx().startedSources()).toBe(3);
    t.ctx().currentTime = 30;
    t.soundscape.update(0.3);
    expect(t.ctx().startedSources()).toBe(3);
  });

  it('yalnızca müzik açıkken pad kurulur, ambiyans kurulmaz', () => {
    const t = setup({ music: true, sfx: false });
    t.engine.unlock();
    t.soundscape.update(0.3);
    // 4 notalı pad akoru, nota başına 2 osilatör
    expect(t.ctx().startedSources()).toBe(8);
  });

  it('ambiyansı ayar kapanınca durdurur', () => {
    const t = setup({ music: false, sfx: true });
    t.engine.unlock();
    t.soundscape.update(0.3);
    t.engine.setSfxEnabled(false);
    t.soundscape.update(0.3);
    expect(t.ctx().sources.every((s) => s.stopped > 0)).toBe(true);
  });

  it('sekme gizliyken (bağlam askıda) hiçbir şey kurulmaz', () => {
    const t = setup({ music: true, sfx: true });
    t.engine.unlock();
    t.doc.hidden = true;
    t.doc.fire('visibilitychange');
    t.soundscape.update(0.5);
    expect(t.ctx().startedSources()).toBe(0);
  });

  it('bağlam kurulmadan (kullanıcı dokunuşu yok) update sessizce atlanır', () => {
    const t = setup({ music: true, sfx: true });
    expect(() => t.soundscape.update(0.5)).not.toThrow();
    expect(() => t.soundscape.playResolve()).not.toThrow();
  });

  it('bölüm çözülmesi müzik açıkken arpej notaları kurar', () => {
    const t = setup({ music: true, sfx: false });
    t.engine.unlock();
    t.soundscape.update(0);
    const before = t.ctx().startedSources();
    t.soundscape.playResolve();
    expect(t.ctx().startedSources()).toBeGreaterThan(before);
  });
});
