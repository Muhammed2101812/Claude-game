/**
 * İlerleme kaydı: bölüm başına en iyi yıldız sayısı. Tüm `localStorage` erişimi try/catch içindedir;
 * depolama yoksa/engelliyse (gizli sekme, kota) oyun bellekteki kayıtla çalışmaya devam eder.
 */

export const PROGRESS_KEY = 'gelgit.progress.v1';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface Progress {
  /** Bölümün en iyi yıldız sayısı; hiç kazanılmadıysa 0. */
  getBest(levelId: string): number;
  /** Bölüm kazanıldığında çağrılır; en iyi değeri (gerekirse) günceller ve döndürür. */
  submit(levelId: string, stars: number): number;
  /** Bölüm en az bir kez kazanıldı mı? */
  isCleared(levelId: string): boolean;
}

/** Tarayıcı depolamasını güvenle alır; erişim bile hata verirse null. */
export function getBrowserStorage(): StorageLike | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function sanitize(raw: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return out;
  for (const [k, v] of Object.entries(raw)) {
    if (typeof v === 'number' && Number.isFinite(v) && v >= 0) {
      out[k] = Math.min(3, Math.floor(v));
    }
  }
  return out;
}

export function createProgress(storage: StorageLike | null = getBrowserStorage()): Progress {
  let best: Record<string, number> = {};

  try {
    const text = storage?.getItem(PROGRESS_KEY);
    if (text) best = sanitize(JSON.parse(text));
  } catch {
    best = {}; // bozuk JSON veya erişim hatası: sıfırdan başla
  }

  const persist = (): void => {
    try {
      storage?.setItem(PROGRESS_KEY, JSON.stringify(best));
    } catch {
      // Kayıt yazılamadı (gizli sekme/kota): bellekteki değer geçerli kalır.
    }
  };

  return {
    getBest(levelId: string): number {
      return best[levelId] ?? 0;
    },
    submit(levelId: string, stars: number): number {
      const clamped = Math.max(0, Math.min(3, Math.floor(stars)));
      const prev = best[levelId];
      if (prev === undefined || clamped > prev) {
        best[levelId] = clamped;
        persist();
      }
      return best[levelId] ?? clamped;
    },
    isCleared(levelId: string): boolean {
      return best[levelId] !== undefined;
    },
  };
}
