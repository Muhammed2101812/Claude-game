import { describe, expect, it } from 'vitest';
import {
  addEdge,
  addItem,
  addSandbar,
  autoGoals,
  createBlankDraft,
  dirToLatLon,
  draftToJson,
  levelToDraft,
  listPins,
  moveItem,
  nearestNode,
  removeItem,
  validateDraft,
} from '../src/editor/draft';
import { getLevel, listDevLevels, listLevels } from '../src/levels/loader';
import { validateLevel } from '../src/levels/validate';
import { latLonToDir } from '../src/sim/vec3';

/** Sıfırdan: ada + gemi + liman → doğrulayıcıdan geçen en küçük bölüm. */
function smallDraft() {
  const d = createBlankDraft();
  addItem(d, 'island', [10, 40]);
  addItem(d, 'ship', [0, 20]);
  addItem(d, 'harbor', [0, 80]);
  return d;
}

describe('editör taslağı (G4)', () => {
  it('boş taslak doğrulanmaz (ana hedef yok); gemi + liman eklenince geçer', () => {
    const blank = createBlankDraft();
    const r0 = validateDraft(blank);
    expect(r0.ok).toBe(false);
    if (!r0.ok) expect(r0.errors.join('\n')).toContain('goals.primary');

    const r = validateDraft(smallDraft());
    expect(r.ok, r.ok ? '' : r.errors.join('\n')).toBe(true);
  });

  it('sıfırdan yapılan köylülü bölüm (ada, kum dili, köy, yol, köylü, inci) doğrulanır', () => {
    const d = createBlankDraft();
    addItem(d, 'island', [12, 28]);
    addItem(d, 'island', [12, 72]);
    addSandbar(d, [12, 28], [12, 72]);
    addItem(d, 'village', [12, 72]);
    addItem(d, 'node', [12, 28]);
    addItem(d, 'node', [12.9, 50]);
    addItem(d, 'node', [12, 72]);
    expect(addEdge(d, 0, 1)).toBe(true);
    expect(addEdge(d, 1, 2)).toBe(true);
    d.villagers.push({ from: 0, to: 2, count: 3 });
    addItem(d, 'pearl', [-2, 50]);
    d.stars.noFlood = true;
    d.stars.collect = true;
    const r = validateDraft(d);
    expect(r.ok, r.ok ? '' : r.errors.join('\n')).toBe(true);
    const goals = autoGoals(d);
    expect(goals.primary).toEqual([{ type: 'villagersArrived', count: 3 }]);
    expect(goals.stars).toEqual([{ type: 'noFlood' }, { type: 'collect', id: 'pearl' }]);
  });

  it('kenar: kendine, tekrara ve geçersiz indekse izin vermez', () => {
    const d = createBlankDraft();
    addItem(d, 'node', [0, 0]);
    addItem(d, 'node', [0, 10]);
    expect(addEdge(d, 0, 0)).toBe(false);
    expect(addEdge(d, 0, 5)).toBe(false);
    expect(addEdge(d, 0, 1)).toBe(true);
    expect(addEdge(d, 1, 0)).toBe(false);
  });

  it('düğüm silinince kenarlar ve köylü grupları temizlenir, indeksler kayar', () => {
    const d = createBlankDraft();
    for (const lon of [0, 10, 20, 30]) addItem(d, 'node', [0, lon]);
    addEdge(d, 0, 1);
    addEdge(d, 1, 2);
    addEdge(d, 2, 3);
    d.villagers.push({ from: 0, to: 3, count: 2 }, { from: 1, to: 2, count: 1 });
    removeItem(d, { kind: 'node', index: 1 });
    expect(d.nodes).toHaveLength(3);
    expect(d.edges).toEqual([[1, 2]]); // eski (2,3) → (1,2); 1'e bağlı olanlar silindi
    expect(d.villagers).toEqual([{ from: 0, to: 2, count: 2 }]);
  });

  it('inci kimlikleri benzersiz üretilir', () => {
    const d = createBlankDraft();
    addItem(d, 'pearl', [0, 0]);
    addItem(d, 'pearl', [0, 5]);
    addItem(d, 'pearl', [0, 10]);
    expect(d.pearls.map((p) => p.id)).toEqual(['pearl', 'pearl2', 'pearl3']);
  });

  it('taşıma ve işaret listesi (kum dilinin iki ucu ayrı işaret)', () => {
    const d = smallDraft();
    addSandbar(d, [0, 0], [0, 30]);
    const pins = listPins(d);
    expect(pins.filter((p) => p.ref.kind === 'stamp')).toHaveLength(3); // ada + 2 uç
    moveItem(d, { kind: 'ship', index: 0 }, [5.123, 33.456]);
    expect(d.ships[0]!.at).toEqual([5.12, 33.46]);
    moveItem(d, { kind: 'stamp', index: 1, end: 'to' }, [1, 2]);
    expect(d.stamps[1]).toMatchObject({ type: 'sandbar', to: [1, 2] });
  });

  it('koordinatlar dışa aktarımda 2 ondalığa yuvarlanır', () => {
    const d = createBlankDraft();
    addItem(d, 'ship', [1.23456, 2.34567]);
    addItem(d, 'harbor', [0, 50]);
    const json = draftToJson(d) as { ships: { at: number[] }[] };
    expect(json.ships[0]!.at).toEqual([1.23, 2.35]);
  });

  it('mevcut tüm bölümler içe aktarılıp dışa aktarılınca doğrulanır ve içerik korunur', () => {
    for (const level of [...listLevels(), ...listDevLevels()]) {
      const json = draftToJson(levelToDraft(level));
      const r = validateLevel(json);
      expect(r.ok, `${level.id}: ${r.ok ? '' : r.errors.join('\n')}`).toBe(true);
      if (!r.ok) continue;
      expect(r.level.terrain).toEqual(
        level.terrain.map((s) => ({ ...s, softness: s.softness ?? 0.45 })),
      );
      expect(r.level.ships.map((s) => s.at)).toEqual(level.ships.map((s) => s.at));
      expect(r.level.harbors).toEqual(level.harbors);
      expect(r.level.villages ?? []).toEqual(level.villages ?? []);
      expect(r.level.paths).toEqual(level.paths);
      expect(r.level.lighthouses ?? []).toEqual(level.lighthouses ?? []);
      expect(r.level.tutorial).toEqual(level.tutorial);
    }
    // 1-8'in deniz fenerleri düzenleyiciden geçince kaybolmaz
    expect(draftToJson(levelToDraft(getLevel('1-8')!))).toHaveProperty('lighthouses');
    expect(getLevel('dev-koy')).toBeDefined();
  });

  it('dirToLatLon, latLonToDir ile tutarlı', () => {
    for (const [lat, lon] of [
      [0, 0],
      [30, -120],
      [-45, 170],
    ] as const) {
      const d = latLonToDir(lat, lon);
      const [la, lo] = dirToLatLon(d.x, d.y, d.z);
      expect(la).toBeCloseTo(lat, 6);
      expect(lo).toBeCloseTo(lon, 6);
    }
  });

  it('nearestNode en yakın düğümü seçer, düğüm yoksa -1', () => {
    const d = createBlankDraft();
    expect(nearestNode(d, [0, 0])).toBe(-1);
    addItem(d, 'node', [0, 0]);
    addItem(d, 'node', [0, 50]);
    expect(nearestNode(d, [2, 45])).toBe(1);
  });
});
