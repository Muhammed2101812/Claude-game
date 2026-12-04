import { createAmbience, type Ambience } from './ambience';
import type { AudioEngine } from './audio';
import { createMusic, type Music } from './music';
import { createRng } from './rng';

/**
 * Ambiyans + müzik yöneticisi. Motorun ayarlarına bakar: ses kapalıyken ilgili düğümler hiç
 * başlatılmaz (efekt kapalı = ambiyans yok, müzik kapalı = müzik yok). Her render karesinde
 * `update` çağrılır; yalnızca AudioParam hedeflerini günceller (tahsis yok), müzik notaları ise
 * seyrek zamanlanır.
 */
export interface Soundscape {
  /** `activity` 0…1: gezegen genelinde gelgit hızı. */
  update(activity: number): void;
  /** Etkin bölümün numarası (müzik katmanlarını belirler). */
  setChapter(chapter: number): void;
  /** Bölüm tamamlandı: müzikal çözülme. */
  playResolve(): void;
  dispose(): void;
}

export function createSoundscape(engine: AudioEngine, seed = 0x50a9d): Soundscape {
  const rng = createRng(seed);
  let ambience: Ambience | null = null;
  let music: Music | null = null;
  let chapter = 1;
  let smoothed = 0;

  const stopAll = (): void => {
    ambience?.stop();
    ambience = null;
    music?.stop();
    music = null;
  };

  return {
    update(activity: number): void {
      const g = engine.graph();
      if (!g || !engine.isRunning()) return;
      const s = engine.settings();
      const now = g.ctx.currentTime;
      // Tek kutuplu alçak geçiren: kabarma hızlı, çekilme yavaş
      const target = activity < 0 ? 0 : activity > 1 ? 1 : activity;
      smoothed += (target - smoothed) * (target > smoothed ? 0.12 : 0.03);

      if (s.sfx) {
        if (!ambience) ambience = createAmbience(g.ctx, g.sfx);
        ambience.set(smoothed, now);
      } else if (ambience) {
        ambience.stop();
        ambience = null;
      }

      if (s.music) {
        if (!music) music = createMusic(g.ctx, g.music, rng);
        music.update(now, chapter);
      } else if (music) {
        music.stop();
        music = null;
      }
    },
    setChapter(next: number): void {
      chapter = next;
    },
    playResolve(): void {
      const g = engine.graph();
      if (!g || !engine.isRunning() || !engine.settings().music) return;
      if (!music) music = createMusic(g.ctx, g.music, rng);
      music.playResolve(g.ctx.currentTime);
    },
    dispose(): void {
      stopAll();
    },
  };
}
