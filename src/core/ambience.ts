import { getBrownNoise } from './audioSynth';

/**
 * Okyanus ambiyansı: kahverengi gürültü → alçak geçiren filtre → kazanç, yavaş LFO'larla dalgalanır.
 * Ses seviyesi ve filtre frekansı gelgit hızına (0…1 etkinlik) bağlıdır: Ay sürüklenince deniz "kabarır".
 */
export interface Ambience {
  /** `activity` 0…1; hedefe yumuşak geçiş yapılır. */
  set(activity: number, now: number): void;
  stop(): void;
}

/** Sakin deniz ve kabaran deniz için kazanç ve filtre kesim aralığı. */
export const AMBIENCE_GAIN_MIN = 0.07;
export const AMBIENCE_GAIN_MAX = 0.4;
export const AMBIENCE_CUTOFF_MIN = 260;
export const AMBIENCE_CUTOFF_MAX = 1500;

export function ambienceGainFor(activity: number): number {
  const a = Math.min(1, Math.max(0, activity));
  return AMBIENCE_GAIN_MIN + (AMBIENCE_GAIN_MAX - AMBIENCE_GAIN_MIN) * a;
}

export function ambienceCutoffFor(activity: number): number {
  const a = Math.min(1, Math.max(0, activity));
  return AMBIENCE_CUTOFF_MIN + (AMBIENCE_CUTOFF_MAX - AMBIENCE_CUTOFF_MIN) * a;
}

export function createAmbience(ctx: AudioContext, dest: AudioNode): Ambience {
  const now = ctx.currentTime;
  const src = ctx.createBufferSource();
  src.buffer = getBrownNoise(ctx);
  src.loop = true;

  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.Q.setValueAtTime(0.7, now);
  lp.frequency.setValueAtTime(AMBIENCE_CUTOFF_MIN, now);

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(AMBIENCE_GAIN_MIN, now);

  src.connect(lp);
  lp.connect(gain);
  gain.connect(dest);

  // Yavaş dalga nefesi: kazançta ve kesim frekansında küçük LFO'lar
  const lfoA = ctx.createOscillator();
  lfoA.type = 'sine';
  lfoA.frequency.setValueAtTime(0.11, now);
  const lfoAGain = ctx.createGain();
  lfoAGain.gain.setValueAtTime(0.025, now);
  lfoA.connect(lfoAGain);
  lfoAGain.connect(gain.gain);

  const lfoB = ctx.createOscillator();
  lfoB.type = 'sine';
  lfoB.frequency.setValueAtTime(0.07, now);
  const lfoBGain = ctx.createGain();
  lfoBGain.gain.setValueAtTime(130, now);
  lfoB.connect(lfoBGain);
  lfoBGain.connect(lp.frequency);

  src.start(now);
  lfoA.start(now);
  lfoB.start(now);

  let stopped = false;
  return {
    set(activity: number, t: number): void {
      if (stopped) return;
      gain.gain.setTargetAtTime(ambienceGainFor(activity), t, 0.35);
      lp.frequency.setTargetAtTime(ambienceCutoffFor(activity), t, 0.35);
    },
    stop(): void {
      if (stopped) return;
      stopped = true;
      const t = ctx.currentTime;
      gain.gain.setTargetAtTime(0, t, 0.1);
      src.stop(t + 0.6);
      lfoA.stop(t + 0.6);
      lfoB.stop(t + 0.6);
    },
  };
}
