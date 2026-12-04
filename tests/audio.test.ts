import { describe, expect, it } from 'vitest';
import {
  AUDIO_SETTINGS_KEY,
  DEFAULT_AUDIO_SETTINGS,
  createAudioEngine,
  defaultCreateContext,
  loadAudioSettings,
  saveAudioSettings,
} from '../src/core/audio';
import { FakeAudioContext, FakeDoc, MemoryStorage } from './fakeAudio';

function makeEngine(opts: { storage?: MemoryStorage | null } = {}) {
  const doc = new FakeDoc();
  const contexts: FakeAudioContext[] = [];
  const engine = createAudioEngine({
    createContext: () => {
      const c = new FakeAudioContext();
      contexts.push(c);
      return c as unknown as AudioContext;
    },
    storage: opts.storage === undefined ? new MemoryStorage() : opts.storage,
    doc,
  });
  return { engine, doc, contexts };
}

describe('ses ayarları (kalıcılık)', () => {
  it('varsayılan: müzik ve efekt açık', () => {
    expect(loadAudioSettings(new MemoryStorage())).toEqual(DEFAULT_AUDIO_SETTINGS);
    expect(DEFAULT_AUDIO_SETTINGS).toEqual({ music: true, sfx: true });
  });

  it('kaydedilen ayarlar geri okunur', () => {
    const s = new MemoryStorage();
    saveAudioSettings({ music: false, sfx: true }, s);
    expect(s.getItem(AUDIO_SETTINGS_KEY)).toBe('{"music":false,"sfx":true}');
    expect(loadAudioSettings(s)).toEqual({ music: false, sfx: true });
  });

  it('bozuk veya eksik veri varsayılana düşer, tipi yanlış alan atlanır', () => {
    const s = new MemoryStorage();
    s.setItem(AUDIO_SETTINGS_KEY, '{bozuk');
    expect(loadAudioSettings(s)).toEqual(DEFAULT_AUDIO_SETTINGS);
    s.setItem(AUDIO_SETTINGS_KEY, '[1,2]');
    expect(loadAudioSettings(s)).toEqual(DEFAULT_AUDIO_SETTINGS);
    s.setItem(AUDIO_SETTINGS_KEY, '{"music":"hayır","sfx":false}');
    expect(loadAudioSettings(s)).toEqual({ music: true, sfx: false });
  });

  it('depolama yok ya da erişim hata veriyorsa çökmez', () => {
    expect(loadAudioSettings(null)).toEqual(DEFAULT_AUDIO_SETTINGS);
    const throwing = {
      getItem(): string | null {
        throw new Error('SecurityError');
      },
      setItem(): void {
        throw new Error('QuotaExceededError');
      },
    };
    expect(loadAudioSettings(throwing)).toEqual(DEFAULT_AUDIO_SETTINGS);
    expect(() => saveAudioSettings({ music: false, sfx: false }, throwing)).not.toThrow();
    expect(() => saveAudioSettings({ music: false, sfx: false }, null)).not.toThrow();
  });

  it('motor ayar değişimini kaydeder ve yeni motor aynı ayarı okur', () => {
    const storage = new MemoryStorage();
    const a = makeEngine({ storage });
    a.engine.setMusicEnabled(false);
    expect(a.engine.settings()).toEqual({ music: false, sfx: true });
    const b = makeEngine({ storage });
    expect(b.engine.settings()).toEqual({ music: false, sfx: true });
  });
});

describe('ses motoru (G2)', () => {
  it('AudioContext olmayan ortamda (Node) modül yüklenir ve motor sessiz çalışır', () => {
    expect(defaultCreateContext()).toBeNull();
    const engine = createAudioEngine({ doc: null, storage: null });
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
      storage: null,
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
