/**
 * Oyuncu kaydı (F4.2-G3): tek bir sürümlü JSON anahtarı (`gelgit.save.v1`). Bölüm başına en iyi
 * yıldızlar, son oynanan bölüm, görülen öğreticiler ve ayarlar burada; ses ayarı da dahil, ayrı bir
 * kayıt yoktur. Açılan bölümler ayrıca saklanmaz: yıldız kaydından türetilir (`buildLevelMap`),
 * böylece tek doğruluk kaynağı kalır.
 *
 * Tüm `localStorage` erişimi try/catch içindedir. Depolama yoksa/engelliyse (gizli sekme, kota) oyun
 * bellekteki kayıtla çalışmaya devam eder; bozuk veri gelirse varsayılana dönülür.
 */

export const SAVE_KEY = 'gelgit.save.v1';
export const SAVE_VERSION = 1;

/** F4.1 ve F4.2 öncesi anahtarlar: yalnızca ilk açılışta içe aktarılır. */
export const LEGACY_PROGRESS_KEY = 'gelgit.progress.v1';
export const LEGACY_AUDIO_KEY = 'gelgit.audio.v1';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** `auto`, F4.3'teki otomatik kalite ayarlayıcı gelene kadar varsayılan kademeye eşlenir. */
export type QualitySetting = 'auto' | 'low' | 'medium' | 'high';
export const QUALITY_SETTINGS: readonly QualitySetting[] = ['auto', 'low', 'medium', 'high'];

export interface SaveSettings {
  readonly music: boolean;
  readonly sfx: boolean;
  readonly quality: QualitySetting;
  /** Azaltılmış hareket; `null` = oyuncu hiç seçmedi, sistem tercihi (`prefers-reduced-motion`) geçerli. */
  readonly reducedMotion: boolean | null;
}

export interface SaveData {
  readonly version: number;
  /** Bölüm kimliği → en iyi yıldız sayısı (0–3). Anahtarın varlığı "kazanıldı" demektir. */
  readonly stars: Readonly<Record<string, number>>;
  readonly lastLevel: string | null;
  readonly tutorialsSeen: readonly string[];
  readonly settings: SaveSettings;
}

export const DEFAULT_SETTINGS: SaveSettings = {
  music: true,
  sfx: true,
  quality: 'auto',
  reducedMotion: null,
};

export function defaultSave(): SaveData {
  return {
    version: SAVE_VERSION,
    stars: {},
    lastLevel: null,
    tutorialsSeen: [],
    settings: { ...DEFAULT_SETTINGS },
  };
}

/** Tarayıcı depolamasını güvenle alır; erişim bile hata verirse (ya da Node'da) null. */
export function getBrowserStorage(): StorageLike | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

function isRecord(raw: unknown): raw is Record<string, unknown> {
  return typeof raw === 'object' && raw !== null && !Array.isArray(raw);
}

function sanitizeStars(raw: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (!isRecord(raw)) return out;
  for (const [k, v] of Object.entries(raw)) {
    if (typeof v === 'number' && Number.isFinite(v) && v >= 0) {
      out[k] = Math.min(3, Math.floor(v));
    }
  }
  return out;
}

function sanitizeSettings(raw: unknown): SaveSettings {
  const r = isRecord(raw) ? raw : {};
  const q = r['quality'];
  return {
    music: typeof r['music'] === 'boolean' ? r['music'] : DEFAULT_SETTINGS.music,
    sfx: typeof r['sfx'] === 'boolean' ? r['sfx'] : DEFAULT_SETTINGS.sfx,
    quality: QUALITY_SETTINGS.includes(q as QualitySetting)
      ? (q as QualitySetting)
      : DEFAULT_SETTINGS.quality,
    reducedMotion:
      typeof r['reducedMotion'] === 'boolean' ? r['reducedMotion'] : DEFAULT_SETTINGS.reducedMotion,
  };
}

/** Metni kayda çevirir; bozuk JSON, yanlış biçim ya da bilinmeyen sürümde varsayılan kayıt. */
export function parseSave(text: string | null): SaveData {
  if (!text) return defaultSave();
  try {
    const raw: unknown = JSON.parse(text);
    if (!isRecord(raw) || raw['version'] !== SAVE_VERSION) return defaultSave();
    const last = raw['lastLevel'];
    const seen = raw['tutorialsSeen'];
    return {
      version: SAVE_VERSION,
      stars: sanitizeStars(raw['stars']),
      lastLevel: typeof last === 'string' ? last : null,
      tutorialsSeen: Array.isArray(seen)
        ? seen.filter((s): s is string => typeof s === 'string')
        : [],
      settings: sanitizeSettings(raw['settings']),
    };
  } catch {
    return defaultSave();
  }
}

function readItem(storage: StorageLike | null, key: string): string | null {
  try {
    return storage?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

/** Eski ayrı anahtarlardan (ilerleme, ses) ilk kayıt oluşturur; yoksa varsayılan. */
function importLegacy(storage: StorageLike | null): SaveData {
  const base = defaultSave();
  let stars: Record<string, number> = {};
  let audio: unknown = null;
  try {
    const p = readItem(storage, LEGACY_PROGRESS_KEY);
    if (p) stars = sanitizeStars(JSON.parse(p));
  } catch {
    stars = {};
  }
  try {
    const a = readItem(storage, LEGACY_AUDIO_KEY);
    if (a) audio = JSON.parse(a);
  } catch {
    audio = null;
  }
  return { ...base, stars, settings: sanitizeSettings(audio) };
}

export interface Save {
  /** Anlık kayıt görüntüsü (salt okunur). */
  data(): SaveData;
  /** Bölümün en iyi yıldız sayısı; hiç kazanılmadıysa 0. */
  getBest(levelId: string): number;
  /** Bölüm en az bir kez kazanıldı mı? */
  isCleared(levelId: string): boolean;
  /** Bölüm kazanıldığında çağrılır; en iyi değeri (gerekirse) günceller ve döndürür. */
  submit(levelId: string, stars: number): number;
  lastLevel(): string | null;
  setLastLevel(levelId: string): void;
  settings(): SaveSettings;
  updateSettings(patch: Partial<SaveSettings>): void;
  tutorialSeen(id: string): boolean;
  markTutorialSeen(id: string): void;
  /** İlerlemeyi (yıldızlar, son bölüm, öğreticiler) siler; ayarlar korunur. */
  resetProgress(): void;
}

export function createSave(storage: StorageLike | null = getBrowserStorage()): Save {
  const stored = readItem(storage, SAVE_KEY);
  let current: SaveData = stored === null ? importLegacy(storage) : parseSave(stored);

  const persist = (): void => {
    try {
      storage?.setItem(SAVE_KEY, JSON.stringify(current));
    } catch {
      // Kayıt yazılamadı (gizli sekme/kota): bellekteki değer geçerli kalır.
    }
  };
  if (stored === null && Object.keys(current.stars).length > 0) persist();

  return {
    data: () => current,
    getBest: (levelId) => current.stars[levelId] ?? 0,
    isCleared: (levelId) => current.stars[levelId] !== undefined,
    submit(levelId, stars) {
      const clamped = Math.max(0, Math.min(3, Math.floor(stars)));
      const prev = current.stars[levelId];
      if (prev === undefined || clamped > prev) {
        current = { ...current, stars: { ...current.stars, [levelId]: clamped } };
        persist();
      }
      return current.stars[levelId] ?? clamped;
    },
    lastLevel: () => current.lastLevel,
    setLastLevel(levelId) {
      if (current.lastLevel === levelId) return;
      current = { ...current, lastLevel: levelId };
      persist();
    },
    settings: () => current.settings,
    updateSettings(patch) {
      current = { ...current, settings: sanitizeSettings({ ...current.settings, ...patch }) };
      persist();
    },
    tutorialSeen: (id) => current.tutorialsSeen.includes(id),
    markTutorialSeen(id) {
      if (current.tutorialsSeen.includes(id)) return;
      current = { ...current, tutorialsSeen: [...current.tutorialsSeen, id] };
      persist();
    },
    resetProgress() {
      current = { ...defaultSave(), settings: current.settings };
      persist();
    },
  };
}
