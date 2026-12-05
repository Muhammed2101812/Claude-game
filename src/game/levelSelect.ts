import type { Level } from '../levels/schema';

export const DEFAULT_LEVEL_ID = '1-1';

export interface LevelChoice {
  readonly level: Level;
  /** Geçersiz id istendiyse Türkçe uyarı metni; yoksa null. */
  readonly warning: string | null;
}

/**
 * `?level=<id>` parametresinden bölümü seçer. Parametre yoksa `1-1`; bilinmeyen id'de de `1-1`
 * açılır ve çağıran `warning` metnini konsola yazar. Bölüm listesi boşsa hata fırlatır.
 */
export function chooseLevel(search: string, levels: readonly Level[]): LevelChoice {
  const fallback = levels.find((l) => l.id === DEFAULT_LEVEL_ID) ?? levels[0];
  if (!fallback) {
    throw new Error('Hiç bölüm yüklenemedi.');
  }
  const requested = new URLSearchParams(search).get('level');
  if (requested === null) {
    return { level: fallback, warning: null };
  }
  const found = levels.find((l) => l.id === requested);
  if (found) {
    return { level: found, warning: null };
  }
  return {
    level: fallback,
    warning: `Bilinmeyen bölüm "${requested}"; ${fallback.id} açılıyor.`,
  };
}

/** Bölüm listesinde sonraki bölüm; sonuncudan sonra ilkine döner. */
export function nextLevelOf(levels: readonly Level[], current: Level): Level {
  const i = levels.findIndex((l) => l.id === current.id);
  const next = levels[(i + 1) % levels.length];
  if (!next) {
    throw new Error('Hiç bölüm yüklenemedi.');
  }
  return next;
}

/** Sonraki bölüm; sonuncudan sonra (ya da bölüm listede yoksa listenin başından başlamak yerine) null. */
export function nextLevelInOrder(levels: readonly Level[], current: Level): Level | null {
  const i = levels.findIndex((l) => l.id === current.id);
  return i < 0 ? null : (levels[i + 1] ?? null);
}

/** Bölüm başına yuva sayısı (henüz yazılmamış bölümler "yakında" olarak görünür). */
export const CHAPTER_SLOT_COUNTS: Readonly<Record<number, number>> = { 1: 8, 2: 10 };

export interface MapSlot {
  readonly id: string;
  /** Bölüm verisi; henüz yazılmamış yuvada null ("yakında"). */
  readonly level: Level | null;
  readonly name: string;
  /** En iyi yıldız sayısı (0–3). */
  readonly stars: number;
  readonly cleared: boolean;
  readonly status: 'open' | 'locked' | 'soon';
}

export interface MapChapter {
  readonly chapter: number;
  readonly slots: readonly MapSlot[];
}

/**
 * Bölüm seçimi haritası. Açılma kuralı: bir bölüm, bir önceki yuvadaki bölüm kazanılınca açılır
 * (bölüm 2'nin ilk bölümü 1-8'in ardından gelir). `unlockAll` (`?debug`) hepsini açar.
 */
export function buildLevelMap(
  levels: readonly Level[],
  getBest: (id: string) => number,
  isCleared: (id: string) => boolean,
  unlockAll = false,
): MapChapter[] {
  const chapters: MapChapter[] = [];
  let previousCleared = true; // ilk bölüm her zaman açık
  for (const [key, count] of Object.entries(CHAPTER_SLOT_COUNTS)) {
    const chapter = Number(key);
    const slots: MapSlot[] = [];
    for (let n = 1; n <= count; n += 1) {
      const id = `${chapter}-${n}`;
      const level = levels.find((l) => l.id === id) ?? null;
      const cleared = level !== null && isCleared(id);
      let status: MapSlot['status'];
      if (!level) status = 'soon';
      else status = unlockAll || previousCleared ? 'open' : 'locked';
      slots.push({
        id,
        level,
        name: level?.name ?? '',
        stars: level ? getBest(id) : 0,
        cleared,
        status,
      });
      previousCleared = cleared;
    }
    chapters.push({ chapter, slots });
  }
  return chapters;
}
