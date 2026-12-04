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
