import { describe, expect, it } from 'vitest';
import { createProgress, PROGRESS_KEY, type StorageLike } from '../src/game/progress';

function memoryStorage(initial: Record<string, string> = {}): StorageLike & {
  data: Record<string, string>;
} {
  const data = { ...initial };
  return {
    data,
    getItem: (k) => data[k] ?? null,
    setItem: (k, v) => {
      data[k] = v;
    },
  };
}

const throwing: StorageLike = {
  getItem: () => {
    throw new Error('SecurityError');
  },
  setItem: () => {
    throw new Error('QuotaExceededError');
  },
};

describe('createProgress', () => {
  it('en iyi yıldızı saklar ve düşürmez', () => {
    const st = memoryStorage();
    const p = createProgress(st);
    expect(p.getBest('1-1')).toBe(0);
    expect(p.isCleared('1-1')).toBe(false);
    expect(p.submit('1-1', 1)).toBe(1);
    expect(p.submit('1-1', 0)).toBe(1);
    expect(p.submit('1-1', 2)).toBe(2);
    expect(p.isCleared('1-1')).toBe(true);
    expect(JSON.parse(st.data[PROGRESS_KEY]!)).toEqual({ '1-1': 2 });
  });

  it('yeni oturumda kayıt geri yüklenir', () => {
    const st = memoryStorage();
    createProgress(st).submit('1-2', 3);
    expect(createProgress(st).getBest('1-2')).toBe(3);
  });

  it('0 yıldızla kazanmak bölümü tamamlanmış sayar', () => {
    const p = createProgress(memoryStorage());
    p.submit('1-3', 0);
    expect(p.isCleared('1-3')).toBe(true);
    expect(p.getBest('1-3')).toBe(0);
  });

  it('bozuk JSON ve geçersiz değerler yok sayılır', () => {
    expect(createProgress(memoryStorage({ [PROGRESS_KEY]: '{bozuk' })).getBest('1-1')).toBe(0);
    const p = createProgress(
      memoryStorage({ [PROGRESS_KEY]: JSON.stringify({ '1-1': 'x', '1-2': 7, '1-3': -1 }) }),
    );
    expect(p.getBest('1-1')).toBe(0);
    expect(p.getBest('1-2')).toBe(3);
    expect(p.getBest('1-3')).toBe(0);
  });

  it('localStorage hata verirse (gizli sekme) oyun bellekte çalışmaya devam eder', () => {
    const p = createProgress(throwing);
    expect(p.getBest('1-1')).toBe(0);
    expect(() => p.submit('1-1', 2)).not.toThrow();
    expect(p.getBest('1-1')).toBe(2);
  });

  it('depolama hiç yoksa (null) da çalışır', () => {
    const p = createProgress(null);
    expect(p.submit('1-1', 1)).toBe(1);
    expect(p.getBest('1-1')).toBe(1);
  });
});
