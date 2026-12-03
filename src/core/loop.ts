export const SIM_DT = 1 / 60;
export const MAX_FRAME_DT = 0.1;

export interface FixedStepResult {
  readonly steps: number;
  readonly alpha: number;
}

/**
 * Sabit adımlı simülasyon akümülatörü.
 * Sekme arka planda kaldığında patlamayı önlemek için frameDt değerini kırpar.
 */
export class FixedStepClock {
  private accumulator = 0;

  constructor(
    readonly simDt: number = SIM_DT,
    readonly maxFrameDt: number = MAX_FRAME_DT,
  ) {}

  advance(rawFrameDt: number, onTick: (dt: number) => void): FixedStepResult {
    const clampedDt = rawFrameDt > 0 ? Math.min(rawFrameDt, this.maxFrameDt) : 0;
    this.accumulator += clampedDt;

    let steps = 0;
    while (this.accumulator >= this.simDt) {
      onTick(this.simDt);
      this.accumulator -= this.simDt;
      steps += 1;
    }

    return {
      steps,
      alpha: this.accumulator / this.simDt,
    };
  }

  reset(): void {
    this.accumulator = 0;
  }
}

export interface GameLoopCallbacks {
  onTick: (dt: number) => void;
  onRender: (alpha: number, frameDt: number) => void;
  onFps?: (fps: number) => void;
}

export interface GameLoop {
  start(): void;
  stop(): void;
  readonly isRunning: boolean;
}

/**
 * requestAnimationFrame tabanlı sabit adımlı oyun döngüsü.
 * Sekme gizlenince (visibilitychange) döngüyü durdurur, dönünce kaldığı yerden başlatır.
 */
export function createGameLoop(callbacks: GameLoopCallbacks): GameLoop {
  const clock = new FixedStepClock();
  let rafId: number | null = null;
  let running = false;
  let pausedByVisibility = false;
  let lastTimeMs = 0;

  let fpsFrames = 0;
  let fpsAccumMs = 0;

  const frame = (nowMs: number): void => {
    if (!running) {
      return;
    }

    const frameMs = lastTimeMs > 0 ? nowMs - lastTimeMs : SIM_DT * 1000;
    lastTimeMs = nowMs;

    const frameDt = Math.max(0, frameMs / 1000);
    const { alpha } = clock.advance(frameDt, callbacks.onTick);
    callbacks.onRender(alpha, frameDt);

    if (callbacks.onFps && frameMs > 0) {
      fpsFrames += 1;
      fpsAccumMs += frameMs;
      if (fpsAccumMs >= 250) {
        callbacks.onFps(Math.round((fpsFrames * 1000) / fpsAccumMs));
        fpsFrames = 0;
        fpsAccumMs = 0;
      }
    }

    rafId = window.requestAnimationFrame(frame);
  };

  const handleVisibilityChange = (): void => {
    if (document.hidden) {
      if (running) {
        pausedByVisibility = true;
        stopInternal();
      }
    } else if (pausedByVisibility) {
      pausedByVisibility = false;
      startInternal();
    }
  };

  const startInternal = (): void => {
    if (running) {
      return;
    }
    running = true;
    lastTimeMs = 0;
    fpsFrames = 0;
    fpsAccumMs = 0;
    clock.reset();
    rafId = window.requestAnimationFrame(frame);
  };

  const stopInternal = (): void => {
    running = false;
    if (rafId !== null) {
      window.cancelAnimationFrame(rafId);
      rafId = null;
    }
  };

  return {
    start(): void {
      pausedByVisibility = false;
      document.addEventListener('visibilitychange', handleVisibilityChange);
      if (!document.hidden) {
        startInternal();
      } else {
        pausedByVisibility = true;
      }
    },
    stop(): void {
      pausedByVisibility = false;
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      stopInternal();
    },
    get isRunning(): boolean {
      return running;
    },
  };
}
