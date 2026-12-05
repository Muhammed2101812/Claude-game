import { describe, expect, it } from 'vitest';
import {
  DEFAULT_AUDIO_SETTINGS,
  createAudioEngine,
  defaultCreateContext,
  type AudioSettings,
} from '../src/core/audio';
import { FakeAudioContext, FakeDoc } from './fakeAudio';

function makeEngine(
  opts: { settings?: AudioSettings; onChange?: (s: AudioSettings) => void } = {},
) {
  const doc = new FakeDoc();
  const contexts: FakeAudioContext[] = [];
  const engine = createAudioEngine({
    createContext: () => {
      const c = new FakeAudioContext();
      contexts.push(c);
      return c as unknown as AudioContext;
    },
    ...(opts.settings ? { settings: opts.settings } : {}),
    ...(opts.onChange ? { onSettingsChange: opts.onChange } : {}),
    doc,
  });
  return { engine, doc, contexts };
}

describe('ses ayarları (kayıtla köprü)', () => {
  it('varsayılan: müzik ve efekt açık', () => {
    expect(DEFAULT_AUDIO_SETTINGS).toEqual({ music: true, sfx: true });
    expect(makeEngine().engine.settings()).toEqual(DEFAULT_AUDIO_SETTINGS);
  });

  it('başlangıç ayarı dışarıdan verilir; değişiklik onSettingsChange ile bildirilir', () => {
    const seen: AudioSettings[] = [];
    const { engine } = makeEngine({
      settings: { music: false, sfx: true },
      onChange: (s) => seen.push(s),
    });
    expect(engine.settings()).toEqual({ music: false, sfx: true });
    engine.setMusicEnabled(false); // değişmedi: bildirim yok
    expect(seen).toHaveLength(0);
    engine.setSfxEnabled(false);
    expect(seen).toEqual([{ music: false, sfx: false }]);
  });

  it('bildirim dinleyicisi hata fırlatırsa motor çökmez', () => {
    const { engine } = makeEngine({
      onChange: () => {
        throw new Error('QuotaExceededError');
      },
    });
    expect(() => engine.setMusicEnabled(false)).not.toThrow();
    expect(engine.settings().music).toBe(false);
  });
});

describe('ses motoru (G2)', () => {
  it('AudioContext olmayan ortamda (Node) modül yüklenir ve motor sessiz çalışır', () => {
    expect(defaultCreateContext()).toBeNull();
    const engine = createAudioEngine({ doc: null });
    expect(() => engine.unlock()).not.toThrow();
    expect(engine.available).toBe(false);
    expect(engine.isRunning()).toBe(false);
    expect(engine.graph()).toBeNull();
    expect(() => engine.setMusicEnabled(false)).not.toThrow();
    expect(() => engine.dispose()).not.toThrow();
  });

  it('bağlam kurucusu hata verirse oyun sessiz sürer', () => {
    const engine = createAudioEngine({
      createContext: () => {
        throw new Error('NotSupportedError');
      },
      doc: null,
    });
    expect(() => engine.unlock()).not.toThrow();
    expect(engine.available).toBe(false);
  });

  it('bağlam ilk kullanıcı dokunuşuna kadar kurulmaz; dokunuşta bir kez kurulup resume edilir', () => {
    const { engine, doc, contexts } = makeEngine();
    expect(contexts).toHaveLength(0);
    expect(engine.graph()).toBeNull();
    doc.fire('pointerdown');
    expect(contexts).toHaveLength(1);
    expect(contexts[0]!.resumeCalls).toBe(1);
    expect(engine.isRunning()).toBe(true);
    // Dinleyiciler kaldırıldı: ikinci dokunuş yeni bağlam yaratmaz
    expect(doc.listenerCount('pointerdown')).toBe(0);
    doc.fire('pointerdown');
    engine.unlock();
    expect(contexts).toHaveLength(1);
  });

  it('master, müzik ve efekt kanalları ayrı GainNode ve ayarı yansıtır', () => {
    const { engine, doc, contexts } = makeEngine();
    engine.setSfxEnabled(false);
    doc.fire('touchend');
    const g = engine.graph()!;
    expect(g.music).not.toBe(g.sfx);
    expect(contexts[0]!.gains).toHaveLength(3);
    expect((g.sfx as unknown as { gain: { value: number } }).gain.value).toBe(0);
    expect((g.music as unknown as { gain: { value: number } }).gain.value).toBeGreaterThan(0);
    engine.setSfxEnabled(true);
    expect((g.sfx as unknown as { gain: { value: number } }).gain.value).toBeGreaterThan(0);
  });

  it('sekme gizlenince master kısılıp bağlam askıya alınır, dönünce açılır', () => {
    const { engine, doc, contexts } = makeEngine();
    engine.unlock();
    const ctx = contexts[0]!;
    const master = ctx.gains[0]!;
    doc.hidden = true;
    doc.fire('visibilitychange');
    expect(master.gain.value).toBe(0);
    expect(ctx.suspendCalls).toBe(1);
    expect(engine.isRunning()).toBe(false);
    doc.hidden = false;
    doc.fire('visibilitychange');
    expect(master.gain.value).toBeGreaterThan(0);
    expect(ctx.resumeCalls).toBe(2);
    expect(engine.isRunning()).toBe(true);
  });

  it('dispose dinleyicileri kaldırır', () => {
    const { engine, doc } = makeEngine();
    engine.dispose();
    expect(doc.listenerCount('pointerdown')).toBe(0);
    expect(doc.listenerCount('visibilitychange')).toBe(0);
  });
});
