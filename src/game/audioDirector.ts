import type { SfxEvent } from '../core/sfx';
import type { CelestialBody } from '../sim/bodies';
import { countArrived } from '../sim/villager';
import type { World } from '../sim/world';

/** Cisimlerin açısal hızının (rad/s) 1.0 etkinliğe karşılık geldiği değer. */
export const ACTIVITY_FULL_SPEED = 1.6;

/**
 * Ambiyans için 0…1 "gelgit etkinliği": cisimlerin teğet hızı × genliği (|dh/dt|'nin gezegen genelindeki
 * ölçeğiyle orantılı). Sim durumundan yalnızca okur.
 */
export function tideActivity(bodies: readonly CelestialBody[]): number {
  let a = 0;
  for (let i = 0; i < bodies.length; i += 1) {
    const b = bodies[i]!;
    const speed = Math.hypot(b.vel.x, b.vel.y, b.vel.z);
    const rate = speed * Math.abs(b.amp) + Math.abs(b.ampVel);
    if (rate > a) a = rate;
  }
  const v = a / ACTIVITY_FULL_SPEED;
  return v > 1 ? 1 : v;
}

/** Sel uyarısı eşiği ve yeniden silahlanma (histerezis) eşiği. */
export const FLOOD_WARN_LEVEL = 0.5;
export const FLOOD_REARM_LEVEL = 0.3;

/** Sim olaylarından türetilen ses olayları (render/sim zamanlamasını etkilemez). */
export type DirectorEvent = SfxEvent;

export interface AudioDirector {
  /** Yeni (ya da yeniden başlatılan) dünyanın mevcut durumunu taban alır; o ana kadarki olaylar çalmaz. */
  reset(world: World): void;
  /** Her sim tick'inden sonra çağrılır; önceki tick'e göre değişen olayları `sink`'e verir. */
  observe(world: World): void;
}

/**
 * Sim durumunu her tick'te salt-okunur izler ve ses olayı üretir:
 * gemi yanaşma, köylü varış, inci toplama, sel uyarısı (köy başına bir kez; sayaç düşünce yeniden
 * silahlanır) ve köy kaybı. Tahsis yoktur (diziler `reset`te ayrılır).
 */
export function createAudioDirector(sink: (event: DirectorEvent) => void): AudioDirector {
  let docked = 0;
  let arrived = 0;
  let collected = 0;
  let lostHandled = false;
  let armed: boolean[] = [];

  const count = (world: World): void => {
    docked = 0;
    for (let i = 0; i < world.ships.length; i += 1) {
      if (world.ships[i]!.state === 'docked') docked += 1;
    }
    arrived = countArrived(world.villagers);
    collected = 0;
    for (let i = 0; i < world.collectibles.length; i += 1) {
      if (world.collectibles[i]!.collected) collected += 1;
    }
  };

  return {
    reset(world: World): void {
      count(world);
      lostHandled = world.status === 'lost';
      armed = world.villages.map((v) => v.floodLevel < FLOOD_WARN_LEVEL);
    },
    observe(world: World): void {
      const prevDocked = docked;
      const prevArrived = arrived;
      const prevCollected = collected;
      count(world);
      if (docked > prevDocked) sink('shipDock');
      if (arrived > prevArrived) sink('villagerArrive');
      if (collected > prevCollected) sink('pearl');

      for (let i = 0; i < world.villages.length; i += 1) {
        const level = world.villages[i]!.floodLevel;
        if (level >= FLOOD_WARN_LEVEL) {
          if (armed[i] !== false && world.status === 'playing') {
            armed[i] = false;
            sink('floodWarning');
          }
        } else if (level < FLOOD_REARM_LEVEL) {
          armed[i] = true;
        }
      }

      if (world.status === 'lost' && !lostHandled) {
        lostHandled = true;
        sink('villageLost');
      }
    },
  };
}
