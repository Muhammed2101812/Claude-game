import type { Level } from './schema';
import { LEVEL_KEYS, TUTORIAL_IDS, VILLAGER_START_CONDITIONS } from './schema';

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

/** Hedef doğrulaması için bölümün diğer alanlarından toplanan bağlam. */
interface GoalCtx {
  readonly shipCount: number;
  readonly villagerCount: number;
  /** Toplanabilirlerin (varsayılan `type` uygulanmış) kimlikleri. */
  readonly collectibleIds: readonly string[];
}

function validateGoalList(c: Collector, list: unknown[], path: string, ctx: GoalCtx): void {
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
          } else if (count > ctx.shipCount) {
            c.add(join(p, 'count'), `gemi sayısından (${ctx.shipCount}) büyük olamaz`);
          }
        }
        break;
      }
      case 'villagersArrived': {
        c.noUnknownKeys(raw, ['type', 'count'], p);
        c.num(raw, 'count', p, { min: 1 });
        const count = raw['count'];
        if (isNum(count)) {
          if (!Number.isInteger(count)) {
            c.add(join(p, 'count'), 'tam sayı olmalı');
          } else if (count > ctx.villagerCount) {
            c.add(join(p, 'count'), `köylü sayısından (${ctx.villagerCount}) büyük olamaz`);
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
        } else if (!ctx.collectibleIds.includes(raw['id'])) {
          c.add(join(p, 'id'), `bölümde '${raw['id']}' kimlikli toplanabilir yok`);
        }
        break;
      default:
        c.add(
          join(p, 'type'),
          "'shipsDocked', 'villagersArrived', 'moonTravelMax', 'noFlood' veya 'collect' olmalı",
        );
    }
  });
}

/** Düğüm indeksi: tam sayı ve [0, nodeCount) aralığında. */
function nodeIndex(c: Collector, o: Obj, key: string, path: string, nodeCount: number): number {
  const v = o[key];
  if (!isNum(v) || !Number.isInteger(v)) {
    c.add(join(path, key), 'tam sayı düğüm indeksi olmalı');
    return -1;
  }
  if (v < 0 || v >= nodeCount) {
    c.add(join(path, key), `geçersiz düğüm indeksi (0..${nodeCount - 1})`);
    return -1;
  }
  return v;
}

/** `paths`: düğümler ve kenarlar. Düğüm sayısını döndürür (yoksa 0). */
function validatePaths(c: Collector, root: Obj): number {
  const paths = root['paths'];
  if (paths === undefined) return 0;
  if (!isObj(paths)) {
    c.add('paths', 'nesne olmalı');
    return 0;
  }
  c.noUnknownKeys(paths, ['nodes', 'edges'], 'paths');
  const nodes = c.array(paths, 'nodes', 'paths');
  nodes?.forEach((n, i) => c.latLon(n, `paths.nodes[${i}]`));
  const nodeCount = nodes?.length ?? 0;
  const edges = c.array(paths, 'edges', 'paths');
  edges?.forEach((raw, i) => {
    const p = `paths.edges[${i}]`;
    if (!Array.isArray(raw) || raw.length !== 2) {
      c.add(p, '[düğüm, düğüm] çifti olmalı');
      return;
    }
    const pair: Obj = { 0: raw[0], 1: raw[1] };
    const a = nodeIndex(c, pair, '0', p, nodeCount);
    const b = nodeIndex(c, pair, '1', p, nodeCount);
    if (a >= 0 && a === b) {
      c.add(p, 'kendine bağlanan kenar olamaz');
    }
  });
  return nodeCount;
}

/** `villagers`: grup sayısı toplamını (köylü sayısı) döndürür. */
function validateVillagers(
  c: Collector,
  root: Obj,
  nodeCount: number,
  shipCount: number,
  harborCount: number,
): number {
  if (root['villagers'] === undefined) return 0;
  const list = c.array(root, 'villagers', '');
  if (!list) return 0;
  if (list.length > 0 && root['paths'] === undefined) {
    c.add('villagers', "'paths' olmadan köylü tanımlanamaz");
  }
  let total = 0;
  list.forEach((raw, i) => {
    const p = `villagers[${i}]`;
    if (!isObj(raw)) {
      c.add(p, 'nesne olmalı');
      return;
    }
    c.noUnknownKeys(raw, ['from', 'to', 'count', 'startsAfter'], p);
    const startsAfter = raw['startsAfter'];
    if (startsAfter !== undefined) {
      if (
        typeof startsAfter !== 'string' ||
        !(VILLAGER_START_CONDITIONS as readonly string[]).includes(startsAfter)
      ) {
        c.add(
          join(p, 'startsAfter'),
          `bilinmeyen koşul; geçerli: ${VILLAGER_START_CONDITIONS.join(', ')}`,
        );
      } else if (startsAfter === 'shipsDocked' && (shipCount < 1 || harborCount < 1)) {
        c.add(join(p, 'startsAfter'), "'shipsDocked' için bölümde en az bir gemi ve liman olmalı");
      } else if (startsAfter === 'previousGroup' && i === 0) {
        c.add(join(p, 'startsAfter'), "'previousGroup' ilk grupta kullanılamaz");
      }
    }
    nodeIndex(c, raw, 'from', p, nodeCount);
    nodeIndex(c, raw, 'to', p, nodeCount);
    c.num(raw, 'count', p, { min: 1 });
    const count = raw['count'];
    if (isNum(count)) {
      if (Number.isInteger(count)) total += count;
      else c.add(join(p, 'count'), 'tam sayı olmalı');
    }
  });
  return total;
}

function validateVillages(c: Collector, root: Obj): void {
  if (root['villages'] === undefined) return;
  const list = c.array(root, 'villages', '');
  list?.forEach((raw, i) => {
    const p = `villages[${i}]`;
    if (!isObj(raw)) {
      c.add(p, 'nesne olmalı');
      return;
    }
    c.noUnknownKeys(raw, ['at', 'base', 'floodTime'], p);
    c.latLon(raw['at'], join(p, 'at'));
    c.num(raw, 'base', p);
    c.num(raw, 'floodTime', p, { gt: 0 });
  });
}

function validateArches(c: Collector, root: Obj): void {
  if (root['arches'] === undefined) return;
  const list = c.array(root, 'arches', '');
  list?.forEach((raw, i) => {
    const p = `arches[${i}]`;
    if (!isObj(raw)) {
      c.add(p, 'nesne olmalı');
      return;
    }
    c.noUnknownKeys(raw, ['at', 'heading'], p);
    c.latLon(raw['at'], join(p, 'at'));
    c.num(raw, 'heading', p);
  });
}

function validateLighthouses(c: Collector, root: Obj): void {
  if (root['lighthouses'] === undefined) return;
  const list = c.array(root, 'lighthouses', '');
  list?.forEach((raw, i) => {
    const p = `lighthouses[${i}]`;
    if (!isObj(raw)) {
      c.add(p, 'nesne olmalı');
      return;
    }
    c.noUnknownKeys(raw, ['at'], p);
    c.latLon(raw['at'], join(p, 'at'));
  });
}

/** `collectibles`: etkin kimlik listesini (varsayılan `type`) döndürür. */
function validateCollectibles(c: Collector, root: Obj): string[] {
  const ids: string[] = [];
  if (root['collectibles'] === undefined) return ids;
  const list = c.array(root, 'collectibles', '');
  list?.forEach((raw, i) => {
    const p = `collectibles[${i}]`;
    if (!isObj(raw)) {
      c.add(p, 'nesne olmalı');
      return;
    }
    c.noUnknownKeys(raw, ['type', 'at', 'id'], p);
    if (raw['type'] !== 'pearl') {
      c.add(join(p, 'type'), "'pearl' olmalı");
    }
    c.latLon(raw['at'], join(p, 'at'));
    let id: string | null = typeof raw['type'] === 'string' ? raw['type'] : null;
    if (raw['id'] !== undefined) {
      if (typeof raw['id'] !== 'string' || raw['id'] === '') {
        c.add(join(p, 'id'), 'boş olmayan metin olmalı');
        id = null;
      } else {
        id = raw['id'];
      }
    }
    if (id !== null) {
      if (ids.includes(id)) c.add(join(p, 'id'), `'${id}' kimliği tekrarlanıyor`);
      else ids.push(id);
    }
  });
  return ids;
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
  const harborCount = harbors?.length ?? 0;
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

  // Faz 3 alanları (goals bunlara bağlı olduğu için önce doğrulanır)
  const nodeCount = validatePaths(c, data);
  const villagerCount = validateVillagers(c, data, nodeCount, shipCount, harborCount);
  validateVillages(c, data);
  validateLighthouses(c, data);
  validateArches(c, data);
  const collectibleIds = validateCollectibles(c, data);

  // goals
  const goalCtx: GoalCtx = { shipCount, villagerCount, collectibleIds };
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
      validateGoalList(c, primary, 'goals.primary', goalCtx);
    }
    if (goals['stars'] !== undefined) {
      const stars = c.array(goals, 'stars', 'goals');
      if (stars) {
        validateGoalList(c, stars, 'goals.stars', goalCtx);
      }
    }
  }

  const tutorial = data['tutorial'];
  if (tutorial !== undefined) {
    if (typeof tutorial !== 'string') {
      c.add('tutorial', 'metin olmalı');
    } else if (!(TUTORIAL_IDS as readonly string[]).includes(tutorial)) {
      c.add('tutorial', `bilinmeyen öğretici "${tutorial}"; geçerli: ${TUTORIAL_IDS.join(', ')}`);
    }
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
