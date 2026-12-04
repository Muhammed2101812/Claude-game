import type { LevelGoal } from '../levels/schema';
import type { GoalsState } from '../sim/goals';

export const STAR_SLOT_COUNT = 3;

export interface StarSlot {
  /** Kazanıldı mı? (Faz 2'de yalnızca desteklenen hedefler kazanılabilir.) */
  readonly earned: boolean;
  /** Bu yuva Faz 2'de değerlendiriliyor mu? Değilse "yakında" olarak gösterilir. */
  readonly active: boolean;
  /** Yuvanın hedef açıklaması; yuva bölümde tanımlı değilse boş. */
  readonly label: string;
}

export function describeStarGoal(goal: LevelGoal): string {
  switch (goal.type) {
    case 'moonTravelMax':
      return `Ay en fazla ${goal.deg}° yol alsın`;
    case 'shipsDocked':
      return `${goal.count} gemi limanda`;
    case 'villagersArrived':
      return `${goal.count} köylü varsın`;
    case 'noFlood':
      return 'Hiç köy sular altında kalmasın';
    case 'collect':
      return 'Hazineyi topla';
  }
}

/**
 * Kazanma kartının üç yıldız yuvası. Bölümün yıldız hedefleri sırayla yuvalara dizilir; kalan
 * yuvalar boş ama görünür kalır. Bilgi yalnızca renkle verilmez: dolu ★, boş ☆ (kartta ayrıca metin).
 */
export function buildStarSlots(goals: GoalsState): StarSlot[] {
  const slots: StarSlot[] = [];
  for (let i = 0; i < STAR_SLOT_COUNT; i += 1) {
    const g = goals.stars[i];
    if (!g) {
      slots.push({ earned: false, active: false, label: '' });
      continue;
    }
    slots.push({
      earned: g.supported && g.met,
      active: g.supported,
      label: describeStarGoal(g.goal),
    });
  }
  return slots;
}
