export interface SeededRng {
  /** [0, 1) aralığında deterministik rastgele sayı döndürür. */
  next(): number;
  /** [min, max) aralığında deterministik ondalıklı sayı döndürür. */
  range(min: number, max: number): number;
  /** [min, max] (dahil) aralığında deterministik tam sayı döndürür. */
  int(min: number, max: number): number;
}

/**
 * Mulberry32 tohumlu rastgele sayı üreteci.
 * Simülasyonda Math.random() yerine determinizm için kullanılır.
 */
export function createRng(seed: number): SeededRng {
  let state = seed >>> 0;

  const next = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  return {
    next,
    range(min: number, max: number): number {
      return min + next() * (max - min);
    },
    int(min: number, max: number): number {
      const lo = Math.ceil(min);
      const hi = Math.floor(max);
      return lo + Math.floor(next() * (hi - lo + 1));
    },
  };
}
