import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SETTINGS,
  LEGACY_AUDIO_KEY,
  LEGACY_PROGRESS_KEY,
  SAVE_KEY,
  SAVE_VERSION,
  createSave,
  defaultSave,
  parseSave,
  type StorageLike,
} from '../src/core/save';
import { resolveQualityTier } from '../src/core/quality';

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

describe('kayıt: kaydet ve yükle döngüsü', () => {
  it('her şey tek anahtarda, sürüm alanıyla saklanır', () => {
    const st = memoryStorage();
    const s = createSave(st);
    s.submit('1-1', 2);
    s.setLastLevel('1-2');
    s.markTutorialSeen('drag-moon');
    s.updateSettings({ music: false, quality: 'high', reducedMotion: true });
    expect(Object.keys(st.data)).toEqual([SAVE_KEY]);
    const raw = JSON.parse(st.data[SAVE_KEY]!);
    expect(raw.version).toBe(SAVE_VERSION);
    expect(raw.stars).toEqual({ '1-1': 2 });
    expect(raw.lastLevel).toBe('1-2');
    expect(raw.tutorialsSeen).toEqual(['drag-moon']);
    expect(raw.settings).toEqual({ music: false, sfx: true, quality: 'high', reducedMotion: true });

    // Yeni oturum aynı kaydı okur
    const t = createSave(st);
    expect(t.getBest('1-1')).toBe(2);
    expect(t.isCleared('1-1')).toBe(true);
    expect(t.lastLevel()).toBe('1-2');
    expect(t.tutorialSeen('drag-moon')).toBe(true);
    expect(t.settings()).toEqual({ music: false, sfx: true, quality: 'high', reducedMotion: true });
  });

  it('en iyi yıldız düşmez; 0 yıldız da bölümü kazanılmış sayar', () => {
    const s = createSave(memoryStorage());
    expect(s.isCleared('1-1')).toBe(false);
    expect(s.submit('1-1', 1)).toBe(1);
    expect(s.submit('1-1', 0)).toBe(1);
    expect(s.submit('1-1', 3)).toBe(3);
    s.submit('1-2', 0);
    expect(s.isCleared('1-2')).toBe(true);
    expect(s.getBest('1-2')).toBe(0);
  });

  it('ilerlemeyi sıfırlamak ayarları korur', () => {
    const st = memoryStorage();
    const s = createSave(st);
    s.submit('1-1', 3);
    s.setLastLevel('1-1');
    s.updateSettings({ sfx: false });
    s.resetProgress();
    expect(s.isCleared('1-1')).toBe(false);
    expect(s.lastLevel()).toBeNull();
    expect(s.settings().sfx).toBe(false);
    expect(createSave(st).isCleared('1-1')).toBe(false);
  });
});

describe('kayıt: bozuk veri', () => {
  it('bozuk JSON, yanlış biçim ve bilinmeyen sürüm varsayılana döner', () => {
    expect(parseSave('{bozuk')).toEqual(defaultSave());
    expect(parseSave('[1,2]')).toEqual(defaultSave());
    expect(parseSave('null')).toEqual(defaultSave());
    expect(parseSave(JSON.stringify({ version: 99, stars: { '1-1': 3 } }))).toEqual(defaultSave());
    expect(parseSave(null)).toEqual(defaultSave());
    const s = createSave(memoryStorage({ [SAVE_KEY]: '{bozuk' }));
    expect(s.getBest('1-1')).toBe(0);
    expect(s.settings()).toEqual(DEFAULT_SETTINGS);
  });

  it('geçersiz alanlar tek tek elenir, geçerliler korunur', () => {
    const d = parseSave(
      JSON.stringify({
        version: 1,
        stars: { '1-1': 'x', '1-2': 7, '1-3': -1, '1-4': 2 },
        lastLevel: 5,
        tutorialsSeen: ['a', 3, 'b'],
        settings: { music: 'hayır', sfx: false, quality: 'ultra', reducedMotion: 1 },
      }),
    );
    expect(d.stars).toEqual({ '1-2': 3, '1-4': 2 });
    expect(d.lastLevel).toBeNull();
    expect(d.tutorialsSeen).toEqual(['a', 'b']);
    expect(d.settings).toEqual({ ...DEFAULT_SETTINGS, sfx: false });
  });
});

describe('kayıt: depolama yok ya da hata veriyor', () => {
  it.each([
    ['erişim hata veriyor', throwing],
    ['depolama yok', null],
  ])('%s: bellek içi yedekle çalışır', (_name, storage) => {
    const s = createSave(storage);
    expect(s.getBest('1-1')).toBe(0);
    expect(() => s.submit('1-1', 2)).not.toThrow();
    expect(() => s.updateSettings({ music: false })).not.toThrow();
    expect(() => s.setLastLevel('1-1')).not.toThrow();
    expect(() => s.resetProgress()).not.toThrow();
    s.submit('1-2', 1);
    expect(s.getBest('1-2')).toBe(1);
    expect(s.settings().music).toBe(false);
  });
});

describe('kayıt: eski anahtarlardan içe aktarma', () => {
  it('ilerleme ve ses ayarı eski anahtarlardan alınıp tek kayda yazılır', () => {
    const st = memoryStorage({
      [LEGACY_PROGRESS_KEY]: JSON.stringify({ '1-1': 2, '1-2': 1 }),
      [LEGACY_AUDIO_KEY]: JSON.stringify({ music: false, sfx: true }),
    });
    const s = createSave(st);
    expect(s.getBest('1-1')).toBe(2);
    expect(s.settings().music).toBe(false);
    expect(JSON.parse(st.data[SAVE_KEY]!).stars).toEqual({ '1-1': 2, '1-2': 1 });
    // Yeni kayıt varken eski anahtarlar bir daha okunmaz
    st.data[LEGACY_PROGRESS_KEY] = JSON.stringify({ '1-1': 0, '2-1': 3 });
    expect(createSave(st).isCleared('2-1')).toBe(false);
  });

  it('bozuk eski veri varsayılana düşer', () => {
    const s = createSave(
      memoryStorage({ [LEGACY_PROGRESS_KEY]: '{bozuk', [LEGACY_AUDIO_KEY]: '[]' }),
    );
    expect(s.data()).toEqual(defaultSave());
  });
});

describe('kalite ayarı', () => {
  it('otomatik, F4.3 gelene kadar varsayılan kademeye eşlenir; diğerleri aynen', () => {
    expect(resolveQualityTier('auto')).toBe('medium');
    expect(resolveQualityTier('low')).toBe('low');
    expect(resolveQualityTier('high')).toBe('high');
  });
});
