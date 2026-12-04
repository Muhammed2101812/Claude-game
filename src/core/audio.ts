/**
 * Ses motoru (F4.1-G2). Tüm sesler Web Audio ile prosedürel üretilir; dış ses dosyası yoktur.
 *
 * - Tek bir `AudioContext`; iOS için ilk kullanıcı dokunuşunda yaratılır ve `resume()` edilir.
 * - Kanallar: master → (müzik, efekt); her biri kendi `GainNode`'u.
 * - Sekme gizlenince ses kısılır ve bağlam askıya alınır; geri gelince açılır.
 * - Ayarlar (müzik/efekt açık-kapalı) `localStorage`'a yazılır; tüm erişim try/catch içindedir.
 * - `AudioContext` yoksa (Node, eski tarayıcı) ya da hata verirse oyun sessiz ama sorunsuz sürer.
 *
 * Bu modül sim'e ya da render'a yazmaz; yalnızca onlardan okunan değerleri (gelgit hızı, olaylar)
 * sese çevirir ve sim zamanlamasını etkilemez.
 */

export const AUDIO_SETTINGS_KEY = 'gelgit.audio.v1';

export interface AudioSettings {
  readonly music: boolean;
  readonly sfx: boolean;
}

export const DEFAULT_AUDIO_SETTINGS: AudioSettings = { music: true, sfx: true };

export interface AudioStorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** Tarayıcı depolamasını güvenle alır; erişim bile hata verirse (ya da Node'da) null. */
export function getAudioStorage(): AudioStorageLike | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

/** Kayıtlı ayarları okur; depolama yoksa, bozuksa ya da erişim hata verirse varsayılanlar. */
export function loadAudioSettings(storage: AudioStorageLike | null): AudioSettings {
  try {
    const text = storage?.getItem(AUDIO_SETTINGS_KEY);
    if (!text) return DEFAULT_AUDIO_SETTINGS;
    const raw: unknown = JSON.parse(text);
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
      return DEFAULT_AUDIO_SETTINGS;
    }
    const r = raw as Record<string, unknown>;
    return {
      music: typeof r['music'] === 'boolean' ? r['music'] : DEFAULT_AUDIO_SETTINGS.music,
      sfx: typeof r['sfx'] === 'boolean' ? r['sfx'] : DEFAULT_AUDIO_SETTINGS.sfx,
    };
  } catch {
    return DEFAULT_AUDIO_SETTINGS;
  }
}

/** Ayarları yazar; yazılamazsa (gizli sekme, kota) sessizce yok sayar. */
export function saveAudioSettings(settings: AudioSettings, storage: AudioStorageLike | null): void {
  try {
    storage?.setItem(AUDIO_SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Kayıt yazılamadı: ayar bellekte geçerli kalır.
  }
}

/** Bu ortamda bir `AudioContext` kurucusu var mı? Yoksa null. */
export function defaultCreateContext(): AudioContext | null {
  try {
    const g = globalThis as unknown as {
      AudioContext?: new () => AudioContext;
      webkitAudioContext?: new () => AudioContext;
    };
    const Ctor = g.AudioContext ?? g.webkitAudioContext;
    return Ctor ? new Ctor() : null;
  } catch {
    return null;
  }
}

/** Motorun dinlediği, belge benzeri minimal arayüz (testte taklit edilir). */
export interface AudioDocLike {
  readonly hidden: boolean;
  addEventListener(type: string, listener: () => void, options?: boolean): void;
  removeEventListener(type: string, listener: () => void, options?: boolean): void;
}

export interface AudioEngineOptions {
  /** Bağlam kurucusu; testte taklit verilir. Varsayılan: gerçek `AudioContext`. */
  readonly createContext?: () => AudioContext | null;
  readonly storage?: AudioStorageLike | null;
  /** Kullanıcı dokunuşu ve `visibilitychange` için belge; Node'da null/undefined. */
  readonly doc?: AudioDocLike | null;
}

/** Kanal ses seviyeleri (doğrusal kazanç). */
const MASTER_GAIN = 0.8;
const MUSIC_GAIN = 0.55;
const SFX_GAIN = 0.9;
/** Sekme gizlenince/gelince master geçişinin zaman sabiti (sn). */
const MASTER_FADE = 0.06;

/** Modüllerin (ambiyans, müzik, efekt) bağlandığı canlı ses grafiği. */
export interface AudioGraph {
  readonly ctx: AudioContext;
  readonly music: GainNode;
  readonly sfx: GainNode;
}

export interface AudioEngine {
  /** Bu ortamda ses kurulabilir mi (AudioContext var ve hata vermedi)? */
  readonly available: boolean;
  settings(): AudioSettings;
  setMusicEnabled(on: boolean): void;
  setSfxEnabled(on: boolean): void;
  /** Kullanıcı etkileşiminde bağlamı yaratır/devam ettirir (iOS). Birden çok kez çağrılabilir. */
  unlock(): void;
  /** Bağlam kuruldu ve çalışıyor mu? */
  isRunning(): boolean;
  /** Yalnızca altyapı için: bağlam kuruluysa ses grafiği, aksi halde null. */
  graph(): AudioGraph | null;
  /** Ayarlar ya da bağlam durumu değişince çağrılacak kanca (müzik/ambiyans başlat-durdur). */
  onStateChange(listener: () => void): void;
  dispose(): void;
}

export function createAudioEngine(options: AudioEngineOptions = {}): AudioEngine {
  const createContext = options.createContext ?? defaultCreateContext;
  const storage = options.storage === undefined ? getAudioStorage() : options.storage;
  const doc = options.doc === undefined ? defaultDoc() : options.doc;

  let current: AudioSettings = loadAudioSettings(storage);
  let ctx: AudioContext | null = null;
  let masterGain: GainNode | null = null;
  let musicGain: GainNode | null = null;
  let sfxGain: GainNode | null = null;
  let failed = false;
  let disposed = false;
  let stateListener: (() => void) | null = null;

  const notify = (): void => {
    try {
      stateListener?.();
    } catch {
      // Dinleyici hatası motoru bozmamalı.
    }
  };

  const applyChannelGains = (): void => {
    if (!ctx || !musicGain || !sfxGain) return;
    const t = ctx.currentTime;
    musicGain.gain.setTargetAtTime(current.music ? MUSIC_GAIN : 0, t, 0.05);
    sfxGain.gain.setTargetAtTime(current.sfx ? SFX_GAIN : 0, t, 0.05);
  };

  const ensureContext = (): boolean => {
    if (ctx) return true;
    if (failed || disposed) return false;
    try {
      const created = createContext();
      if (!created) {
        failed = true;
        return false;
      }
      ctx = created;
      masterGain = ctx.createGain();
      masterGain.gain.value = doc?.hidden ? 0 : MASTER_GAIN;
      masterGain.connect(ctx.destination);
      musicGain = ctx.createGain();
      musicGain.gain.value = current.music ? MUSIC_GAIN : 0;
      musicGain.connect(masterGain);
      sfxGain = ctx.createGain();
      sfxGain.gain.value = current.sfx ? SFX_GAIN : 0;
      sfxGain.connect(masterGain);
      return true;
    } catch {
      failed = true;
      ctx = null;
      return false;
    }
  };

  const resume = (): void => {
    if (!ctx) return;
    try {
      if (ctx.state !== 'running') {
        const p = ctx.resume();
        // Tarayıcı reddederse (etkileşim yok) sessizce yok say.
        if (p && typeof p.catch === 'function') p.catch(() => {});
      }
    } catch {
      // yok say
    }
  };

  const unlock = (): void => {
    if (!ensureContext()) return;
    if (!doc?.hidden) resume();
    notify();
  };

  const onVisibility = (): void => {
    if (!ctx || !masterGain) return;
    try {
      const t = ctx.currentTime;
      if (doc?.hidden) {
        masterGain.gain.setTargetAtTime(0, t, MASTER_FADE);
        const p = ctx.suspend();
        if (p && typeof p.catch === 'function') p.catch(() => {});
      } else {
        masterGain.gain.setTargetAtTime(MASTER_GAIN, t, MASTER_FADE);
        resume();
      }
      notify();
    } catch {
      // yok say
    }
  };

  // İlk dokunuşta bağlamı kur; kurulduktan sonra dinleyiciler kaldırılır.
  const gestureEvents = ['pointerdown', 'touchend', 'keydown'];
  const onGesture = (): void => {
    unlock();
    if (ctx || failed) detachGesture();
  };
  const detachGesture = (): void => {
    if (!doc) return;
    for (const type of gestureEvents) doc.removeEventListener(type, onGesture, true);
  };
  if (doc) {
    for (const type of gestureEvents) doc.addEventListener(type, onGesture, true);
    doc.addEventListener('visibilitychange', onVisibility);
  }

  const setSettings = (next: AudioSettings): void => {
    if (next.music === current.music && next.sfx === current.sfx) return;
    current = next;
    saveAudioSettings(current, storage);
    applyChannelGains();
    notify();
  };

  return {
    get available(): boolean {
      return !failed && !disposed;
    },
    settings: () => current,
    setMusicEnabled: (on) => setSettings({ ...current, music: on }),
    setSfxEnabled: (on) => setSettings({ ...current, sfx: on }),
    unlock,
    isRunning: () => ctx !== null && ctx.state === 'running' && !doc?.hidden,
    graph: () => (ctx && musicGain && sfxGain ? { ctx, music: musicGain, sfx: sfxGain } : null),
    onStateChange(listener: () => void): void {
      stateListener = listener;
    },
    dispose(): void {
      if (disposed) return;
      disposed = true;
      detachGesture();
      doc?.removeEventListener('visibilitychange', onVisibility);
      try {
        void ctx?.close();
      } catch {
        // yok say
      }
      ctx = null;
    },
  };
}

function defaultDoc(): AudioDocLike | null {
  return typeof document !== 'undefined' ? document : null;
}
