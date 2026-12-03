import { describe, expect, it } from 'vitest';
import { createRng } from '../src/core/rng';

describe('createRng', () => {
  it('aynı tohumla birebir aynı diziyi üretir (determinizm)', () => {
    const a = createRng(1337);
    const b = createRng(1337);

    const seqA = Array.from({ length: 16 }, () => a.next());
    const seqB = Array.from({ length: 16 }, () => b.next());

    expect(seqA).toEqual(seqB);
  });

  it('farklı tohumlarla farklı diziler üretir', () => {
    const a = createRng(1);
    const b = createRng(2);

    expect(a.next()).not.toBe(b.next());
  });

  it('next() [0, 1) aralığında kalır', () => {
    const rng = createRng(42);
    for (let i = 0; i < 200; i += 1) {
      const value = rng.next();
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
    }
  });

  it('range() ve int() sınırlarına uyar', () => {
    const rng = createRng(99);
    for (let i = 0; i < 100; i += 1) {
      const f = rng.range(-5, 10);
      expect(f).toBeGreaterThanOrEqual(-5);
      expect(f).toBeLessThan(10);

      const n = rng.int(1, 6);
      expect(Number.isInteger(n)).toBe(true);
      expect(n).toBeGreaterThanOrEqual(1);
      expect(n).toBeLessThanOrEqual(6);
    }
  });
});
