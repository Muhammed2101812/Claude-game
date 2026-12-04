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
