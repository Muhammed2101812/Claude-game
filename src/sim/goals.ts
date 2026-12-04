import type { Level, LevelGoal } from '../levels/schema';

/** Tek bir hedefin çalışma anı durumu. */
export interface GoalProgress {
  readonly goal: LevelGoal;
  /** Faz 2'de değerlendirilebiliyor mu? (`noFlood`, `collect` → Faz 3, false). */
  readonly supported: boolean;
  met: boolean;
}

export interface GoalsState {
  readonly primary: GoalProgress[];
  readonly stars: GoalProgress[];
}

/** Faz 2'de değerlendirilen hedef türleri. */
export function isGoalSupported(goal: LevelGoal): boolean {
  return goal.type === 'shipsDocked' || goal.type === 'moonTravelMax';
}

function toProgress(goal: LevelGoal): GoalProgress {
  return { goal, supported: isGoalSupported(goal), met: false };
}

export function createGoals(level: Level): GoalsState {
  return {
    primary: level.goals.primary.map(toProgress),
    stars: (level.goals.stars ?? []).map(toProgress),
  };
}

/** Hedef değerlendirmesinin ihtiyaç duyduğu dünya görünümü. */
export interface GoalContext {
  readonly ships: readonly { readonly state: string }[];
  readonly moonTravelDeg: number;
}

function isMet(goal: LevelGoal, ctx: GoalContext): boolean {
  switch (goal.type) {
    case 'shipsDocked': {
      let docked = 0;
      for (const s of ctx.ships) {
        if (s.state === 'docked') docked += 1;
      }
      return docked >= goal.count;
    }
    case 'moonTravelMax':
      return ctx.moonTravelDeg <= goal.deg;
    default:
      return false; // noFlood, collect: Faz 3
  }
}

/** Her tick: desteklenen hedeflerin `met` durumunu günceller. */
export function evaluateGoals(goals: GoalsState, ctx: GoalContext): void {
  for (const list of [goals.primary, goals.stars]) {
    for (const g of list) {
      if (g.supported) g.met = isMet(g.goal, ctx);
    }
  }
}

/**
 * Tüm (desteklenen) ana hedefler tamam mı? Desteklenen ana hedef yoksa kazanılamaz.
 * `noFlood`/`collect` ana hedef olarak gelirse Faz 3'e kadar değerlendirme dışıdır.
 */
export function allPrimaryMet(goals: GoalsState): boolean {
  let any = false;
  for (const g of goals.primary) {
    if (!g.supported) continue;
    any = true;
    if (!g.met) return false;
  }
  return any;
}

/** Kazanılan yıldız sayısı: tamamlanmış (desteklenen) yıldız hedefleri. */
export function countStars(goals: GoalsState): number {
  let n = 0;
  for (const g of goals.stars) {
    if (g.supported && g.met) n += 1;
  }
  return n;
}
