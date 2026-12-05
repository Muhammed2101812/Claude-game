import type { QualityTier } from './quality';

/**
 * Otomatik kalite ayarlayıcı (docs/02 §8). Saf mantık: duvar saati ya da DOM okumaz, yalnızca
 * kare süreleri verilir; böylece sahte kare dizileriyle test edilir.
 *
 * Kurallar:
 *  1. Açılışta (ilk `MEASURE_SECONDS`) ortalama kare süresi ölçülür; ortalama fps `MEASURE_MIN_FPS`
 *     altındaysa bir kademe düşülür.
 *  2. Sonrasında `SUSTAINED_SECONDS` boyunca fps `SUSTAINED_MIN_FPS` altında kalırsa bir kademe daha
 *     düşülür. Kısa takılmalar sayılmaz: fps `BLOCK_SECONDS`'lık bloklarla ortalanır ve bir bloğun
 *     iyi çıkması sayacı sıfırlar.
 *  3. Kademe yükseltme yoktur. Her düşüşten sonra `GRACE_SECONDS` boyunca ölçüm yapılmaz (shader
 *     yeniden derlemesi ve yeni geometri takılmaları).
 *  4. `enabled` kapalıysa (elle seçilmiş kademe) hiçbir şey yapılmaz.
 */

export const MEASURE_SECONDS = 3;
export const MEASURE_MIN_FPS = 50;
export const SUSTAINED_SECONDS = 5;
export const SUSTAINED_MIN_FPS = 45;
export const BLOCK_SECONDS = 0.5;
export const GRACE_SECONDS = 2;
/** Tek karenin ölçüme katkısı en çok bu kadar sayılır (tek seferlik shader derleme takılması). */
export const MAX_FRAME_SECONDS = 0.1;

const ORDER: readonly QualityTier[] = ['high', 'medium', 'low'];

/** Bir alt kademe; en altta (`low`) aynı kademe döner. */
export function lowerTier(tier: QualityTier): QualityTier {
  const i = ORDER.indexOf(tier);
  return ORDER[Math.min(ORDER.length - 1, i + 1)] ?? 'low';
}

type Phase = 'measure' | 'watch';

export interface QualityGovernor {
  readonly tier: QualityTier;
  readonly enabled: boolean;
  /** Bir kare süresi (sn) bildirir; kademe düştüyse yeni kademeyi, yoksa null döndürür. */
  update(frameSeconds: number): QualityTier | null;
  /** Kademe ve etkinliği baştan kurar (ölçüm yeniden başlar). Ayarlardan "otomatik" seçilince. */
  reset(tier: QualityTier, enabled: boolean): void;
  /** Elle seçim: kademeyi sabitler ve ayarlayıcıyı kapatır. */
  setManual(tier: QualityTier): void;
  /** Geçici bozulma (örn. WebGL bağlam kaybı): sonraki `GRACE_SECONDS` ölçülmez. */
  grace(): void;
}

export function createQualityGovernor(startTier: QualityTier, enabled: boolean): QualityGovernor {
  let tier = startTier;
  let on = enabled;
  let phase: Phase = 'measure';
  let graceLeft = 0;
  // Açılış ölçümü
  let measureTime = 0;
  let measureFrames = 0;
  // Sürekli izleme
  let blockTime = 0;
  let blockFrames = 0;
  let lowSeconds = 0;

  const clearCounters = (): void => {
    measureTime = 0;
    measureFrames = 0;
    blockTime = 0;
    blockFrames = 0;
    lowSeconds = 0;
  };

  const drop = (): QualityTier | null => {
    const next = lowerTier(tier);
    clearCounters();
    graceLeft = GRACE_SECONDS;
    phase = 'watch';
    if (next === tier) return null;
    tier = next;
    return next;
  };

  return {
    get tier() {
      return tier;
    },
    get enabled() {
      return on;
    },
    update(frameSeconds: number): QualityTier | null {
      if (!on || !(frameSeconds > 0)) return null;
      const dt = Math.min(frameSeconds, MAX_FRAME_SECONDS);
      if (graceLeft > 0) {
        graceLeft -= frameSeconds;
        return null;
      }
      if (phase === 'measure') {
        measureTime += dt;
        measureFrames += 1;
        if (measureTime < MEASURE_SECONDS) return null;
        const avgFps = measureFrames / measureTime;
        if (avgFps < MEASURE_MIN_FPS) return drop();
        clearCounters();
        phase = 'watch';
        return null;
      }
      blockTime += dt;
      blockFrames += 1;
      if (blockTime < BLOCK_SECONDS) return null;
      const blockFps = blockFrames / blockTime;
      if (blockFps < SUSTAINED_MIN_FPS) lowSeconds += blockTime;
      else lowSeconds = 0;
      blockTime = 0;
      blockFrames = 0;
      if (lowSeconds >= SUSTAINED_SECONDS) return drop();
      return null;
    },
    reset(nextTier: QualityTier, nextEnabled: boolean): void {
      tier = nextTier;
      on = nextEnabled;
      phase = 'measure';
      graceLeft = 0;
      clearCounters();
    },
    setManual(nextTier: QualityTier): void {
      tier = nextTier;
      on = false;
      clearCounters();
    },
    grace(): void {
      graceLeft = GRACE_SECONDS;
      clearCounters();
    },
  };
}
