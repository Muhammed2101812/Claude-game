import type { AudioEngine } from './audio';
import { envelopeGain, playBell, playGong } from './audioSynth';

/** Oyun olaylarına karşılık gelen geri bildirim sesleri (docs/01 §7). */
export type SfxEvent =
  | 'shipDock'
  | 'villagerArrive'
  | 'pearl'
  | 'floodWarning'
  | 'villageLost'
  | 'moonGrab'
  | 'moonRelease';

/** Aynı sesin art arda çalmasını engelleyen en kısa aralık (ses saati, sn). */
export const SFX_MIN_INTERVAL = 0.08;

export interface Sfx {
  /** Ses açık ve bağlam çalışıyorsa sesi çalar; aksi halde hiçbir düğüm kurulmaz. */
  play(event: SfxEvent): void;
}

/** Yumuşak gemi düdüğü: alçak, basit FM tonu (taşıyıcı + yarı frekanslı modülatör). */
function playHorn(ctx: AudioContext, dest: AudioNode, t0: number): void {
  const dur = 1.25;
  const env = envelopeGain(ctx, dest, t0, 0.22, 0.18, dur);
  const carrier = ctx.createOscillator();
  carrier.type = 'sine';
  carrier.frequency.setValueAtTime(185, t0);
  carrier.frequency.linearRampToValueAtTime(172, t0 + dur);
  const mod = ctx.createOscillator();
  mod.type = 'sine';
  mod.frequency.setValueAtTime(92.5, t0);
  const modDepth = ctx.createGain();
  modDepth.gain.setValueAtTime(55, t0);
  mod.connect(modDepth);
  modDepth.connect(carrier.frequency);
  carrier.connect(env);
  carrier.start(t0);
  mod.start(t0);
  carrier.stop(t0 + dur + 0.3);
  mod.stop(t0 + dur + 0.3);
}

/** Çok hafif tık: kısa, alçalan sine. */
function playTick(ctx: AudioContext, dest: AudioNode, t0: number, from: number, to: number): void {
  const env = envelopeGain(ctx, dest, t0, 0.07, 0.002, 0.05);
  const o = ctx.createOscillator();
  o.type = 'sine';
  o.frequency.setValueAtTime(from, t0);
  o.frequency.exponentialRampToValueAtTime(to, t0 + 0.05);
  o.connect(env);
  o.start(t0);
  o.stop(t0 + 0.09);
}

export function createSfx(engine: AudioEngine): Sfx {
  const last = new Map<SfxEvent, number>();

  return {
    play(event: SfxEvent): void {
      const g = engine.graph();
      if (!g || !engine.isRunning() || !engine.settings().sfx) return;
      const { ctx, sfx: dest } = g;
      const t = ctx.currentTime;
      const prev = last.get(event);
      if (prev !== undefined && t - prev < SFX_MIN_INTERVAL) return;
      last.set(event, t);
      try {
        switch (event) {
          case 'shipDock':
            playHorn(ctx, dest, t);
            break;
          case 'villagerArrive':
            playBell(ctx, dest, t, 880, 0.16, 1.4);
            break;
          case 'pearl':
            // Kristal tını: yüksek, parlak kısmi tonlar ve beşli üstünde ikinci tını
            playBell(ctx, dest, t, 1568, 0.11, 1.2, [1, 2.0, 3.01, 4.2]);
            playBell(ctx, dest, t + 0.07, 2349, 0.08, 1.0, [1, 2.0, 3.01]);
            break;
          case 'floodWarning':
            playGong(ctx, dest, t, 110, 0.24, 2.6);
            break;
          case 'villageLost':
            playGong(ctx, dest, t, 62, 0.4, 4.4);
            playGong(ctx, dest, t + 0.28, 78, 0.28, 3.4);
            break;
          case 'moonGrab':
            playTick(ctx, dest, t, 720, 430);
            break;
          case 'moonRelease':
            playTick(ctx, dest, t, 480, 290);
            break;
        }
      } catch {
        // Ses kurulamazsa oyun sessiz sürer.
      }
    },
  };
}
