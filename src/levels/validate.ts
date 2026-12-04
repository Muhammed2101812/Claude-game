import type { Level } from './schema';
import { LEVEL_KEYS } from './schema';

export type ValidationResult =
  | { readonly ok: true; readonly level: Level }
  | { readonly ok: false; readonly errors: readonly string[] };

type Obj = Record<string, unknown>;

function isObj(v: unknown): v is Obj {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function isNum(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

/** Alan yolu ekleme yardımcısı: `join('ships[1]', 'draft')` → `ships[1].draft`. */
function join(path: string, key: string): string {
  return path === '' ? key : `${path}.${key}`;
}

class Collector {
  readonly errors: string[] = [];

  add(path: string, message: string): void {
    this.errors.push(`${path}: ${message}`);
  }

  /** Bilinmeyen anahtarları (yazım hatası yakalamak için) raporlar. */
  noUnknownKeys(o: Obj, allowed: readonly string[], path: string): void {
    for (const key of Object.keys(o)) {
      if (!allowed.includes(key)) {
        this.add(join(path, key), 'bilinmeyen anahtar');
      }
    }
  }

  num(o: Obj, key: string, path: string, rule?: { min?: number; gt?: number; max?: number }): void {
    const p = join(path, key);
    const v = o[key];
    if (!isNum(v)) {
      this.add(p, 'sayı olmalı');
      return;
    }
    if (rule?.gt !== undefined && !(v > rule.gt)) {
      this.add(p, `sayı olmalı, ${rule.gt}'dan büyük`);
    } else if (rule?.min !== undefined && v < rule.min) {
      this.add(p, `sayı olmalı, en az ${rule.min}`);
    } else if (rule?.max !== undefined && v > rule.max) {
      this.add(p, `sayı olmalı, en çok ${rule.max}`);
    }
  }

  optNum(o: Obj, key: string, path: string, rule?: { gt?: number; min?: number; max?: number }) {
    if (o[key] !== undefined) {
      this.num(o, key, path, rule);
    }
  }

  latLon(v: unknown, path: string): void {
    if (!Array.isArray(v) || v.length !== 2 || !isNum(v[0]) || !isNum(v[1])) {
      this.add(path, '[enlem, boylam] çifti olmalı');
      return;
    }
    if (v[0] < -90 || v[0] > 90) {
      this.add(`${path}[0]`, 'enlem [-90, 90] aralığında olmalı');
    }
    if (v[1] < -180 || v[1] > 180) {
      this.add(`${path}[1]`, 'boylam [-180, 180] aralığında olmalı');
    }
  }

  /** Dizi alanı: dizi değilse hata verir, değilse elemanlarını döndürür. */
  array(o: Obj, key: string, path: string): unknown[] | null {
    const v = o[key];
    if (!Array.isArray(v)) {
      this.add(join(path, key), 'dizi olmalı');
      return null;
    }
    return v;
  }
}

function validateTerrain(c: Collector, root: Obj): void {
  const list = c.array(root, 'terrain', '');
  if (!list) return;
  list.forEach((raw, i) => {
    const path = `terrain[${i}]`;
    if (!isObj(raw)) {
      c.add(path, 'nesne olmalı');
      return;
    }
    const type = raw['type'];
    if (type === 'island' || type === 'reef') {
      c.noUnknownKeys(raw, ['type', 'at', 'radius', 'height', 'softness'], path);
      c.latLon(raw['at'], join(path, 'at'));
      c.num(raw, 'radius', path, { gt: 0 });
      c.num(raw, 'height', path);
      c.optNum(raw, 'softness', path, { min: 0.05, max: 1 });
    } else if (type === 'sandbar') {
      c.noUnknownKeys(raw, ['type', 'from', 'to', 'width', 'height', 'softness'], path);
      c.latLon(raw['from'], join(path, 'from'));
      c.latLon(raw['to'], join(path, 'to'));
      c.num(raw, 'width', path, { gt: 0 });
      c.num(raw, 'height', path);
      c.optNum(raw, 'softness', path, { min: 0.05, max: 1 });
    } else {
      c.add(join(path, 'type'), "'island', 'reef' veya 'sandbar' olmalı");
    }
  });
}

function validateBodies(c: Collector, root: Obj): void {
  const list = c.array(root, 'bodies', '');
  if (!list) return;
  if (list.length < 1 || list.length > 3) {
    c.add('bodies', '1 ile 3 arasında eleman olmalı');
  }
  list.forEach((raw, i) => {
    const path = `bodies[${i}]`;
    if (!isObj(raw)) {
      c.add(path, 'nesne olmalı');
      return;
    }
    c.noUnknownKeys(raw, ['kind', 'amp', 'orbit', 'start', 'response'], path);
    const kind = raw['kind'];
    if (kind === 'moon') {
      // geçerli
    } else if (kind === 'sun') {
      c.add(join(path, 'kind'), "'sun' henüz desteklenmiyor (Faz 2'de yalnızca 'moon')");
    } else {
      c.add(join(path, 'kind'), "'moon' olmalı");
    }
    const orbit = raw['orbit'];
    if (orbit === 'equatorial') {
      // geçerli
    } else if (orbit === 'free') {
      c.add(join(path, 'orbit'), "'free' henüz desteklenmiyor (Faz 2'de yalnızca 'equatorial')");
    } else {
      c.add(join(path, 'orbit'), "'equatorial' olmalı");
    }
    c.num(raw, 'amp', path, { gt: 0 });
    c.optNum(raw, 'start', path, { min: -180, max: 180 });
    c.optNum(raw, 'response', path, { gt: 0 });
  });
}

function validateGoalList(c: Collector, list: unknown[], path: string, shipCount: number): void {
  list.forEach((raw, i) => {
    const p = `${path}[${i}]`;
    if (!isObj(raw)) {
      c.add(p, 'nesne olmalı');
      return;
    }
    switch (raw['type']) {
      case 'shipsDocked': {
        c.noUnknownKeys(raw, ['type', 'count'], p);
        c.num(raw, 'count', p, { min: 1 });
        const count = raw['count'];
        if (isNum(count)) {
          if (!Number.isInteger(count)) {
            c.add(join(p, 'count'), 'tam sayı olmalı');
          } else if (count > shipCount) {
            c.add(join(p, 'count'), `gemi sayısından (${shipCount}) büyük olamaz`);
          }
        }
        break;
      }
      case 'moonTravelMax':
        c.noUnknownKeys(raw, ['type', 'deg'], p);
        c.num(raw, 'deg', p, { gt: 0 });
        break;
      case 'noFlood':
        c.noUnknownKeys(raw, ['type'], p);
        break;
      case 'collect':
        c.noUnknownKeys(raw, ['type', 'id'], p);
        if (typeof raw['id'] !== 'string' || raw['id'] === '') {
          c.add(join(p, 'id'), 'boş olmayan metin olmalı');
        }
        break;
      default:
        c.add(join(p, 'type'), "'shipsDocked', 'moonTravelMax', 'noFlood' veya 'collect' olmalı");
    }
  });
}

/**
 * Ham JSON verisini şemaya göre doğrular. İlk hatada durmaz, tüm hataları toplar.
 * Hata mesajları alan yolunu içerir: `ships[1].draft: sayı olmalı, 0'dan büyük`.
 */
export function validateLevel(data: unknown): ValidationResult {
  const c = new Collector();
  if (!isObj(data)) {
    return { ok: false, errors: ['(kök): nesne olmalı'] };
  }

  c.noUnknownKeys(data, LEVEL_KEYS, '');

  if (typeof data['id'] !== 'string' || data['id'] === '') {
    c.add('id', 'boş olmayan metin olmalı');
  }
  if (typeof data['name'] !== 'string' || data['name'] === '') {
    c.add('name', 'boş olmayan metin olmalı');
  }
  c.num(data, 'chapter', '', { min: 1 });
  if (isNum(data['chapter']) && !Number.isInteger(data['chapter'])) {
    c.add('chapter', 'tam sayı olmalı');
  }

  // planet
  const planet = data['planet'];
  if (!isObj(planet)) {
    c.add('planet', 'nesne olmalı');
  } else {
    c.noUnknownKeys(planet, ['radius', 'seed', 'seabed'], 'planet');
    c.num(planet, 'radius', 'planet', { gt: 0 });
    c.num(planet, 'seed', 'planet');
    const seabed = planet['seabed'];
    if (!isObj(seabed)) {
      c.add('planet.seabed', 'nesne olmalı');
    } else {
      c.noUnknownKeys(seabed, ['depth', 'noiseAmp', 'noiseFreq'], 'planet.seabed');
      c.num(seabed, 'depth', 'planet.seabed');
      c.num(seabed, 'noiseAmp', 'planet.seabed', { min: 0 });
      c.num(seabed, 'noiseFreq', 'planet.seabed', { gt: 0 });
    }
  }

  validateTerrain(c, data);
  validateBodies(c, data);

  // ships
  let shipCount = 0;
  const ships = c.array(data, 'ships', '');
  if (ships) {
    shipCount = ships.length;
    ships.forEach((raw, i) => {
      const path = `ships[${i}]`;
      if (!isObj(raw)) {
        c.add(path, 'nesne olmalı');
        return;
      }
      c.noUnknownKeys(raw, ['at', 'draft', 'radius'], path);
      c.latLon(raw['at'], join(path, 'at'));
      c.num(raw, 'draft', path, { gt: 0 });
      c.optNum(raw, 'radius', path, { gt: 0 });
    });
  }

  // harbors
  const harbors = c.array(data, 'harbors', '');
  if (harbors) {
    harbors.forEach((raw, i) => {
      const path = `harbors[${i}]`;
      if (!isObj(raw)) {
        c.add(path, 'nesne olmalı');
        return;
      }
      c.noUnknownKeys(raw, ['at', 'radius'], path);
      c.latLon(raw['at'], join(path, 'at'));
      c.num(raw, 'radius', path, { gt: 0 });
    });
  }

  // goals
  const goals = data['goals'];
  if (!isObj(goals)) {
    c.add('goals', 'nesne olmalı');
  } else {
    c.noUnknownKeys(goals, ['primary', 'stars'], 'goals');
    const primary = c.array(goals, 'primary', 'goals');
    if (primary) {
      if (primary.length < 1) {
        c.add('goals.primary', 'en az 1 eleman olmalı');
      }
      validateGoalList(c, primary, 'goals.primary', shipCount);
    }
    if (goals['stars'] !== undefined) {
      const stars = c.array(goals, 'stars', 'goals');
      if (stars) {
        validateGoalList(c, stars, 'goals.stars', shipCount);
      }
    }
  }

  // Sonraki fazların isteğe bağlı alanları: yalnızca tür kontrolü
  for (const key of ['villages', 'villagers', 'collectibles'] as const) {
    if (data[key] !== undefined) c.array(data, key, '');
  }
  if (data['paths'] !== undefined && !isObj(data['paths'])) {
    c.add('paths', 'nesne olmalı');
  }
  if (data['tutorial'] !== undefined && typeof data['tutorial'] !== 'string') {
    c.add('tutorial', 'metin olmalı');
  }

  if (c.errors.length > 0) {
    return { ok: false, errors: c.errors };
  }
  return { ok: true, level: data as unknown as Level };
}

/** Doğrulayıp bölümü döndürür; hata varsa tüm mesajlarla birlikte fırlatır. */
export function parseLevel(data: unknown, source = 'bölüm'): Level {
  const result = validateLevel(data);
  if (!result.ok) {
    throw new Error(`${source} geçersiz:\n- ${result.errors.join('\n- ')}`);
  }
  return result.level;
}
