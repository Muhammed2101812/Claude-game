import type { Level, TutorialId, VillagerStartCondition } from '../levels/schema';
import { validateLevel, type ValidationResult } from '../levels/validate';

/**
 * Bölüm editörünün saf (DOM'suz, three.js'siz) veri katmanı: değiştirilebilir taslak, öğe ekleme /
 * silme / taşıma, otomatik hedefler ve JSON üretimi. Testlenebilir olması için UI'dan ayrıdır.
 */

export type LL = [number, number];

export interface DraftRound {
  type: 'island' | 'reef';
  at: LL;
  radius: number;
  height: number;
  softness: number;
}
export interface DraftSandbar {
  type: 'sandbar';
  from: LL;
  to: LL;
  width: number;
  height: number;
  softness: number;
}
export type DraftStamp = DraftRound | DraftSandbar;

export interface Draft {
  id: string;
  name: string;
  chapter: number;
  seed: number;
  seabed: { depth: number; noiseAmp: number; noiseFreq: number };
  stamps: DraftStamp[];
  moon: { amp: number; start: number; response: number };
  ships: { at: LL; draft: number; radius: number }[];
  harbors: { at: LL; radius: number }[];
  villages: { at: LL; base: number; floodTime: number }[];
  nodes: LL[];
  edges: [number, number][];
  villagers: { from: number; to: number; count: number; startsAfter?: VillagerStartCondition }[];
  pearls: { at: LL; id: string }[];
  /** Deniz fenerleri (yalnızca görsel); editörde eklenmez ama dışa aktarımda kaybolmaz. */
  lighthouses: { at: LL }[];
  /** Kemer dekorları (yalnızca görsel); editörde eklenmez ama dışa aktarımda kaybolmaz. */
  arches: { at: LL; heading: number }[];
  /** Yıldız hedefi anahtarları (ana hedefler öğelerden otomatik türetilir). */
  stars: { noFlood: boolean; collect: boolean; moonTravelMax: number };
  tutorial?: TutorialId;
}

export type ToolId =
  | 'select'
  | 'island'
  | 'reef'
  | 'sandbar'
  | 'ship'
  | 'harbor'
  | 'village'
  | 'node'
  | 'edge'
  | 'pearl'
  | 'move'
  | 'delete';

export const TOOLS: readonly { id: ToolId; label: string; hint: string }[] = [
  { id: 'select', label: 'Seç', hint: 'Bir işarete dokun: parametreleri sağ panelde düzenle.' },
  { id: 'island', label: 'Ada', hint: 'Gezegene dokun: ada yerleştir.' },
  { id: 'reef', label: 'Resif', hint: 'Gezegene dokun: resif yerleştir.' },
  { id: 'sandbar', label: 'Kum dili', hint: 'İki kez dokun: başlangıç ve bitiş.' },
  { id: 'ship', label: 'Gemi', hint: 'Gezegene dokun: gemi yerleştir.' },
  { id: 'harbor', label: 'Liman', hint: 'Gezegene dokun: liman yerleştir.' },
  { id: 'village', label: 'Köy', hint: 'Gezegene dokun: köy yerleştir.' },
  { id: 'node', label: 'Düğüm', hint: 'Gezegene dokun: yol düğümü yerleştir.' },
  { id: 'edge', label: 'Kenar', hint: 'İki yol düğümüne sırayla dokun: aralarına kenar çek.' },
  { id: 'pearl', label: 'İnci', hint: 'Gezegene dokun: inci yerleştir.' },
  { id: 'move', label: 'Taşı', hint: 'Önce bir işaret seç, sonra gezegene dokunup taşı.' },
  { id: 'delete', label: 'Sil', hint: 'Silinecek işarete dokun.' },
];

export type ItemKind = 'stamp' | 'ship' | 'harbor' | 'village' | 'node' | 'pearl';

/** Bir taslak öğesine işaret. Kum dilinin iki ucu ayrı işaretlenir (`end`). */
export interface ItemRef {
  readonly kind: ItemKind;
  readonly index: number;
  readonly end?: 'from' | 'to';
}

export function sameRef(a: ItemRef | null, b: ItemRef | null): boolean {
  return !!a && !!b && a.kind === b.kind && a.index === b.index && a.end === b.end;
}

export function createBlankDraft(): Draft {
  return {
    id: 'yeni-bolum',
    name: 'Yeni Bölüm',
    chapter: 1,
    seed: 1337,
    seabed: { depth: -2, noiseAmp: 0.3, noiseFreq: 1.6 },
    stamps: [],
    moon: { amp: 1, start: 0, response: 2.6 },
    ships: [],
    harbors: [],
    villages: [],
    nodes: [],
    edges: [],
    villagers: [],
    pearls: [],
    lighthouses: [],
    arches: [],
    stars: { noFlood: false, collect: false, moonTravelMax: 0 },
  };
}

const round2 = (n: number): number => Math.round(n * 100) / 100;
const roundLL = (p: LL): LL => [round2(p[0]), round2(p[1])];

/** Yeni bir pearl kimliği: ilk inci `pearl`, sonrakiler `pearl2`, `pearl3`… */
function nextPearlId(d: Draft): string {
  const used = new Set(d.pearls.map((p) => p.id));
  if (!used.has('pearl')) return 'pearl';
  for (let i = 2; ; i += 1) {
    if (!used.has(`pearl${i}`)) return `pearl${i}`;
  }
}

/** Taslağa bir öğe ekler (kum dili ve kenar ayrı fonksiyonlarla). Eklenen öğenin işaretini döndürür. */
export function addItem(d: Draft, tool: ToolId, at: LL): ItemRef | null {
  const p = roundLL(at);
  switch (tool) {
    case 'island':
      d.stamps.push({ type: 'island', at: p, radius: 12, height: 1.4, softness: 0.5 });
      return { kind: 'stamp', index: d.stamps.length - 1 };
    case 'reef':
      d.stamps.push({ type: 'reef', at: p, radius: 8, height: 0.2, softness: 0.5 });
      return { kind: 'stamp', index: d.stamps.length - 1 };
    case 'ship':
      d.ships.push({ at: p, draft: 0.6, radius: 1.5 });
      return { kind: 'ship', index: d.ships.length - 1 };
    case 'harbor':
      d.harbors.push({ at: p, radius: 5 });
      return { kind: 'harbor', index: d.harbors.length - 1 };
    case 'village':
      d.villages.push({ at: p, base: 0.6, floodTime: 10 });
      return { kind: 'village', index: d.villages.length - 1 };
    case 'node':
      d.nodes.push(p);
      return { kind: 'node', index: d.nodes.length - 1 };
    case 'pearl':
      d.pearls.push({ at: p, id: nextPearlId(d) });
      return { kind: 'pearl', index: d.pearls.length - 1 };
    default:
      return null;
  }
}

export function addSandbar(d: Draft, from: LL, to: LL): ItemRef {
  d.stamps.push({
    type: 'sandbar',
    from: roundLL(from),
    to: roundLL(to),
    width: 6,
    height: 0.15,
    softness: 0.5,
  });
  return { kind: 'stamp', index: d.stamps.length - 1 };
}

/** İki düğüm arasına kenar ekler; kendine, var olana veya geçersiz indekse izin vermez. */
export function addEdge(d: Draft, a: number, b: number): boolean {
  if (a === b || a < 0 || b < 0 || a >= d.nodes.length || b >= d.nodes.length) return false;
  if (d.edges.some(([x, y]) => (x === a && y === b) || (x === b && y === a))) return false;
  d.edges.push([a, b]);
  return true;
}

/** Düğüm silinince ona bağlı kenarlar ve köylü grupları da silinir, kalan indeksler kayar. */
function removeNode(d: Draft, index: number): void {
  d.nodes.splice(index, 1);
  const shift = (i: number): number => (i > index ? i - 1 : i);
  d.edges = d.edges
    .filter(([a, b]) => a !== index && b !== index)
    .map(([a, b]) => [shift(a), shift(b)] as [number, number]);
  d.villagers = d.villagers
    .filter((g) => g.from !== index && g.to !== index)
    .map((g) => ({ ...g, from: shift(g.from), to: shift(g.to) }));
}

export function removeItem(d: Draft, ref: ItemRef): void {
  switch (ref.kind) {
    case 'stamp':
      d.stamps.splice(ref.index, 1);
      break;
    case 'ship':
      d.ships.splice(ref.index, 1);
      break;
    case 'harbor':
      d.harbors.splice(ref.index, 1);
      break;
    case 'village':
      d.villages.splice(ref.index, 1);
      break;
    case 'node':
      removeNode(d, ref.index);
      break;
    case 'pearl':
      d.pearls.splice(ref.index, 1);
      break;
  }
}

/** Seçili öğeyi (kum dilinde seçili ucu) yeni konuma taşır. */
export function moveItem(d: Draft, ref: ItemRef, to: LL): void {
  const p = roundLL(to);
  switch (ref.kind) {
    case 'stamp': {
      const s = d.stamps[ref.index];
      if (!s) return;
      if (s.type === 'sandbar') {
        if (ref.end === 'to') s.to = p;
        else s.from = p;
      } else s.at = p;
      break;
    }
    case 'ship':
      if (d.ships[ref.index]) d.ships[ref.index]!.at = p;
      break;
    case 'harbor':
      if (d.harbors[ref.index]) d.harbors[ref.index]!.at = p;
      break;
    case 'village':
      if (d.villages[ref.index]) d.villages[ref.index]!.at = p;
      break;
    case 'node':
      if (d.nodes[ref.index]) d.nodes[ref.index] = p;
      break;
    case 'pearl':
      if (d.pearls[ref.index]) d.pearls[ref.index]!.at = p;
      break;
  }
}

/** Haritada gösterilecek işaretler (kum dilinin iki ucu dahil). */
export interface Pin {
  readonly ref: ItemRef;
  readonly at: LL;
  readonly label: string;
}

export function listPins(d: Draft): Pin[] {
  const pins: Pin[] = [];
  d.stamps.forEach((s, index) => {
    if (s.type === 'sandbar') {
      pins.push({ ref: { kind: 'stamp', index, end: 'from' }, at: s.from, label: 'K' });
      pins.push({ ref: { kind: 'stamp', index, end: 'to' }, at: s.to, label: 'K' });
    } else {
      pins.push({
        ref: { kind: 'stamp', index },
        at: s.at,
        label: s.type === 'island' ? 'A' : 'R',
      });
    }
  });
  d.ships.forEach((s, index) => pins.push({ ref: { kind: 'ship', index }, at: s.at, label: 'G' }));
  d.harbors.forEach((h, index) =>
    pins.push({ ref: { kind: 'harbor', index }, at: h.at, label: 'L' }),
  );
  d.villages.forEach((v, index) =>
    pins.push({ ref: { kind: 'village', index }, at: v.at, label: 'Y' }),
  );
  d.nodes.forEach((n, index) =>
    pins.push({ ref: { kind: 'node', index }, at: n, label: String(index) }),
  );
  d.pearls.forEach((p, index) =>
    pins.push({ ref: { kind: 'pearl', index }, at: p.at, label: 'İ' }),
  );
  return pins;
}

/** Hedefler: ana hedefler öğelerden türetilir; yıldızlar anahtarlardan. */
export function autoGoals(d: Draft): {
  primary: Record<string, unknown>[];
  stars: Record<string, unknown>[];
} {
  const primary: Record<string, unknown>[] = [];
  if (d.ships.length > 0) primary.push({ type: 'shipsDocked', count: d.ships.length });
  const villagerTotal = d.villagers.reduce((n, g) => n + g.count, 0);
  if (villagerTotal > 0) primary.push({ type: 'villagersArrived', count: villagerTotal });
  if (primary.length === 0 && d.pearls.length > 0) {
    primary.push({ type: 'collect', id: d.pearls[0]!.id });
  }
  const stars: Record<string, unknown>[] = [];
  if (d.stars.noFlood && d.villages.length > 0) stars.push({ type: 'noFlood' });
  if (d.stars.collect && d.pearls.length > 0) {
    const id = d.pearls[d.pearls.length - 1]!.id;
    const isPrimary = primary.some((g) => g['type'] === 'collect' && g['id'] === id);
    if (!isPrimary) stars.push({ type: 'collect', id });
  }
  if (d.stars.moonTravelMax > 0) stars.push({ type: 'moonTravelMax', deg: d.stars.moonTravelMax });
  return { primary, stars };
}

/** Taslaktan şemaya uygun bölüm JSON nesnesi (isteğe bağlı boş bölümler atlanır). */
export function draftToJson(d: Draft): Record<string, unknown> {
  const goals = autoGoals(d);
  const out: Record<string, unknown> = {
    id: d.id,
    name: d.name,
    chapter: d.chapter,
    planet: { radius: 10, seed: d.seed, seabed: { ...d.seabed } },
    terrain: d.stamps.map((s) =>
      s.type === 'sandbar'
        ? {
            type: 'sandbar',
            from: roundLL(s.from),
            to: roundLL(s.to),
            width: s.width,
            height: s.height,
            softness: s.softness,
          }
        : {
            type: s.type,
            at: roundLL(s.at),
            radius: s.radius,
            height: s.height,
            softness: s.softness,
          },
    ),
    bodies: [
      {
        kind: 'moon',
        amp: d.moon.amp,
        orbit: 'equatorial',
        start: d.moon.start,
        response: d.moon.response,
      },
    ],
    ships: d.ships.map((s) => ({ at: roundLL(s.at), draft: s.draft, radius: s.radius })),
    harbors: d.harbors.map((h) => ({ at: roundLL(h.at), radius: h.radius })),
  };
  if (d.villages.length > 0) {
    out['villages'] = d.villages.map((v) => ({
      at: roundLL(v.at),
      base: v.base,
      floodTime: v.floodTime,
    }));
  }
  if (d.nodes.length > 0) {
    out['paths'] = { nodes: d.nodes.map(roundLL), edges: d.edges.map(([a, b]) => [a, b]) };
  }
  if (d.villagers.length > 0) out['villagers'] = d.villagers.map((g) => ({ ...g }));
  if (d.pearls.length > 0) {
    out['collectibles'] = d.pearls.map((p) => ({ type: 'pearl', at: roundLL(p.at), id: p.id }));
  }
  if (d.lighthouses.length > 0) {
    out['lighthouses'] = d.lighthouses.map((l) => ({ at: roundLL(l.at) }));
  }
  if (d.arches.length > 0) {
    out['arches'] = d.arches.map((a) => ({ at: roundLL(a.at), heading: a.heading }));
  }
  out['goals'] =
    goals.stars.length > 0
      ? { primary: goals.primary, stars: goals.stars }
      : { primary: goals.primary };
  if (d.tutorial !== undefined) out['tutorial'] = d.tutorial;
  return out;
}

/** Taslağı şema doğrulayıcısından geçirir. */
export function validateDraft(d: Draft): ValidationResult {
  return validateLevel(draftToJson(d));
}

/**
 * Mevcut bir bölümü taslağa çevirir. Ana hedefler öğelerden yeniden türetilir; yıldız hedefleri
 * anahtarlara indirgenir (`noFlood`, `collect`, `moonTravelMax`).
 */
export function levelToDraft(level: Level): Draft {
  const d = createBlankDraft();
  d.id = level.id;
  d.name = level.name;
  d.chapter = level.chapter;
  d.seed = level.planet.seed;
  d.seabed = { ...level.planet.seabed };
  d.stamps = level.terrain.map((s): DraftStamp => {
    if (s.type === 'sandbar') {
      return {
        type: 'sandbar',
        from: [s.from[0], s.from[1]],
        to: [s.to[0], s.to[1]],
        width: s.width,
        height: s.height,
        softness: s.softness ?? 0.45,
      };
    }
    return {
      type: s.type,
      at: [s.at[0], s.at[1]],
      radius: s.radius,
      height: s.height,
      softness: s.softness ?? 0.45,
    };
  });
  const moon = level.bodies[0];
  if (moon) {
    d.moon = { amp: moon.amp, start: moon.start ?? 0, response: moon.response ?? 2.6 };
  }
  d.ships = level.ships.map((s) => ({
    at: [s.at[0], s.at[1]],
    draft: s.draft,
    radius: s.radius ?? 1.5,
  }));
  d.harbors = level.harbors.map((h) => ({ at: [h.at[0], h.at[1]], radius: h.radius }));
  d.villages = (level.villages ?? []).map((v) => ({
    at: [v.at[0], v.at[1]],
    base: v.base,
    floodTime: v.floodTime,
  }));
  d.nodes = (level.paths?.nodes ?? []).map((n): LL => [n[0], n[1]]);
  d.edges = (level.paths?.edges ?? []).map((e): [number, number] => [e[0], e[1]]);
  d.villagers = (level.villagers ?? []).map((g) => ({ ...g }));
  d.pearls = (level.collectibles ?? []).map((c) => ({
    at: [c.at[0], c.at[1]],
    id: c.id ?? c.type,
  }));
  d.lighthouses = (level.lighthouses ?? []).map((l) => ({ at: [l.at[0], l.at[1]] }));
  d.arches = (level.arches ?? []).map((a) => ({ at: [a.at[0], a.at[1]], heading: a.heading }));
  for (const g of level.goals.stars ?? []) {
    if (g.type === 'noFlood') d.stars.noFlood = true;
    else if (g.type === 'collect') d.stars.collect = true;
    else if (g.type === 'moonTravelMax') d.stars.moonTravelMax = g.deg;
  }
  if (level.tutorial !== undefined) d.tutorial = level.tutorial;
  return d;
}

/** Enlem/boylam (derece) → birim yön; sim/vec3 ile aynı kural, editör tıklama dönüşümü içindir. */
export function dirToLatLon(x: number, y: number, z: number): LL {
  const len = Math.hypot(x, y, z) || 1;
  return [
    (Math.asin(Math.max(-1, Math.min(1, y / len))) * 180) / Math.PI,
    (Math.atan2(z, x) * 180) / Math.PI,
  ];
}

/** `at`'a en yakın düğüm (derece cinsinden büyük çember uzaklığı); düğüm yoksa -1. */
export function nearestNode(d: Draft, at: LL): number {
  let best = -1;
  let bestDot = -2;
  const r = Math.PI / 180;
  const ax = Math.cos(at[0] * r) * Math.cos(at[1] * r);
  const ay = Math.sin(at[0] * r);
  const az = Math.cos(at[0] * r) * Math.sin(at[1] * r);
  d.nodes.forEach((n, i) => {
    const dot =
      ax * Math.cos(n[0] * r) * Math.cos(n[1] * r) +
      ay * Math.sin(n[0] * r) +
      az * Math.cos(n[0] * r) * Math.sin(n[1] * r);
    if (dot > bestDot) {
      bestDot = dot;
      best = i;
    }
  });
  return best;
}
