import { describe, expect, it } from 'vitest';
import { createAudioEngine } from '../src/core/audio';
import { createSfx, type SfxEvent } from '../src/core/sfx';
import { createAudioDirector } from '../src/game/audioDirector';
import { createWorld } from '../src/sim/world';
import type { Villager } from '../src/sim/villager';
import { FakeAudioContext, FakeDoc, MemoryStorage } from './fakeAudio';
import { makeLevel, terrainOf } from './helpers';

const ALL_EVENTS: SfxEvent[] = [
  'shipDock',
  'villagerArrive',
  'pearl',
  'floodWarning',
  'villageLost',
  'moonGrab',
  'moonRelease',
];

function setupSfx(settings: { music: boolean; sfx: boolean }) {
  const storage = new MemoryStorage();
  storage.setItem('gelgit.audio.v1', JSON.stringify(settings));
  let ctx!: FakeAudioContext;
  const engine = createAudioEngine({
    createContext: () => {
      ctx = new FakeAudioContext();
      return ctx as unknown as AudioContext;
    },
    storage,
    doc: new FakeDoc(),
  });
  engine.unlock();
  return { sfx: createSfx(engine), ctx };
}

describe('geri bildirim sesleri', () => {
  it('her olay efekt açıkken ses düğümleri kurar ve başlatır', () => {
    for (const event of ALL_EVENTS) {
      const t = setupSfx({ music: true, sfx: true });
      t.sfx.play(event);
      expect(t.ctx.startedSources(), event).toBeGreaterThan(0);
    }
  });

  it('efekt kapalıyken hiçbir düğüm başlatılmaz', () => {
    const t = setupSfx({ music: true, sfx: false });
    for (const event of ALL_EVENTS) t.sfx.play(event);
    expect(t.ctx.startedSources()).toBe(0);
  });

  it('bağlam kurulmadan çağrı sessizce atlanır', () => {
    const engine = createAudioEngine({ doc: null, storage: null });
    expect(() => createSfx(engine).play('pearl')).not.toThrow();
  });

  it('aynı ses çok kısa aralıkta tekrar çalmaz, zaman geçince çalar', () => {
    const t = setupSfx({ music: true, sfx: true });
    t.sfx.play('villagerArrive');
    const n = t.ctx.startedSources();
    t.sfx.play('villagerArrive');
    expect(t.ctx.startedSources()).toBe(n);
    t.ctx.currentTime = 1;
    t.sfx.play('villagerArrive');
    expect(t.ctx.startedSources()).toBe(n * 2);
  });
});

function fakeVillager(): Villager {
  return {
    pos: { x: 1, y: 0, z: 0 },
    state: 'waiting',
    node: 0,
    edge: -1,
    progressDeg: 0,
    holdoff: 0,
  } as unknown as Villager;
}

describe('audioDirector: sim olaylarından ses olayları', () => {
  const build = () => {
    const level = makeLevel({
      ships: [
        { at: [0, 30], draft: 0.6 },
        { at: [0, 60], draft: 0.6 },
      ],
      villages: [
        { at: [10, 10], base: 0.5, floodTime: 4 },
        { at: [-10, 80], base: 0.5, floodTime: 4 },
      ],
      collectibles: [{ type: 'pearl', at: [0, 100] }],
    });
    const world = createWorld(level, terrainOf(level));
    world.villagers.push(fakeVillager());
    const events: SfxEvent[] = [];
    const director = createAudioDirector((e) => events.push(e));
    director.reset(world);
    return { world, events, director };
  };

  it('başlangıç durumunda olay yok; reset önceki durumu taban alır', () => {
    const { world, events, director } = build();
    director.observe(world);
    expect(events).toEqual([]);
    world.ships[0]!.state = 'docked';
    director.reset(world);
    director.observe(world);
    expect(events).toEqual([]);
  });

  it('gemi yanaşma, köylü varış ve inci toplama birer kez bildirilir', () => {
    const { world, events, director } = build();
    world.ships[0]!.state = 'docked';
    director.observe(world);
    director.observe(world);
    expect(events).toEqual(['shipDock']);
    world.villagers[0]!.state = 'arrived';
    director.observe(world);
    world.collectibles[0]!.collected = true;
    director.observe(world);
    expect(events).toEqual(['shipDock', 'villagerArrive', 'pearl']);
  });

  it('sel uyarısı köy başına bir kez; sayaç düşünce sıfırlanır', () => {
    const { world, events, director } = build();
    world.villages[0]!.floodLevel = 0.55;
    director.observe(world);
    world.villages[0]!.floodLevel = 0.8;
    director.observe(world);
    expect(events).toEqual(['floodWarning']);
    // 0.3–0.5 arası yeniden silahlandırmaz (titreşim yok)
    world.villages[0]!.floodLevel = 0.4;
    director.observe(world);
    world.villages[0]!.floodLevel = 0.6;
    director.observe(world);
    expect(events).toEqual(['floodWarning']);
    // Sayaç belirgin biçimde düşünce yeniden silahlanır
    world.villages[0]!.floodLevel = 0.1;
    director.observe(world);
    world.villages[0]!.floodLevel = 0.7;
    director.observe(world);
    expect(events).toEqual(['floodWarning', 'floodWarning']);
    // Başka köy bağımsız uyarı verir
    world.villages[1]!.floodLevel = 0.9;
    director.observe(world);
    expect(events).toEqual(['floodWarning', 'floodWarning', 'floodWarning']);
  });

  it('başlangıçta zaten yüksek sayaç (yeniden başlatma değil) bir kez uyarır, reset sonrası değil', () => {
    const { world, events, director } = build();
    world.villages[0]!.floodLevel = 0.9;
    director.reset(world);
    director.observe(world);
    expect(events).toEqual([]);
  });

  it("köy kaybı bir kez ağır gong; kayıp tick'inde sel uyarısı çalmaz", () => {
    const { world, events, director } = build();
    world.villages[0]!.floodLevel = 1;
    world.status = 'lost';
    director.observe(world);
    director.observe(world);
    expect(events).toEqual(['villageLost']);
    director.reset(world);
    director.observe(world);
    expect(events).toEqual(['villageLost']);
  });
});
