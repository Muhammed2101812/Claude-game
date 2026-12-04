import { midiToHz, playPadChord, playPianoNote } from './audioSynth';
import type { SeededRng } from './rng';

/**
 * Prosedürel müzik: La minör pentatonik/modal bir dizide yavaş pad akorları ve seyrek piyano notaları.
 * Katmanlar bölümle birlikte eklenir: Bölüm 1 = pad, Bölüm 2+ = pad + seyrek melodi.
 * Zamanlama yalnızca ses saatine (`ctx.currentTime`) bağlıdır; sim'e dokunmaz.
 */

/** Pad akor dizisi (MIDI): Am – F – C – G, alçak ve açık dizilim. */
export const PAD_CHORDS: readonly (readonly number[])[] = [
  [45, 52, 57, 60],
  [41, 48, 57, 60],
  [48, 55, 60, 64],
  [43, 50, 59, 62],
];

/** La minör pentatonik (A C D E G) üzerinde melodi notaları (MIDI), 4. ve 5. oktav. */
export const MELODY_NOTES: readonly number[] = [69, 72, 74, 76, 79, 81, 84];

/** Çözülme arpeji (MIDI): La minör pentatonik, yükselen. */
export const RESOLVE_ARPEGGIO: readonly number[] = [57, 64, 69, 72, 76, 81];

/** Akor süresi ve ardışık akor başlangıçları arasındaki aralık (sn); akorlar üst üste biner. */
export const PAD_DURATION = 13;
export const PAD_INTERVAL = 10;
const PAD_LEVEL = 0.1;
/** Bu süre kadar önceden zamanlanır. */
const LOOKAHEAD = 0.5;

/** Bölüm numarasına göre melodi katmanı açık mı? */
export function hasMelodyLayer(chapter: number): boolean {
  return chapter >= 2;
}

/** Melodi notaları arasındaki bekleme aralığı (sn); bölüm ilerledikçe biraz sıklaşır. */
export function melodyGapRange(chapter: number): readonly [number, number] {
  const k = Math.min(3, Math.max(2, chapter)) - 2;
  return [4.5 - k * 0.8, 9 - k * 1.5];
}

export interface Music {
  /** Ses saatiyle `now` anında çağrılır; gerekirse yeni akor/nota zamanlar. */
  update(now: number, chapter: number): void;
  /** Bölüm tamamlanınca kısa çözülme arpeji. */
  playResolve(now: number): void;
  stop(): void;
}

export function createMusic(ctx: AudioContext, dest: AudioNode, rng: SeededRng): Music {
  let stopped = false;
  let nextPadAt = -1;
  let padIndex = 0;
  let nextNoteAt = -1;

  return {
    update(now: number, chapter: number): void {
      if (stopped) return;
      // İlk çağrı ya da askıdan dönüş: geçmişte kalan zamanları şimdiye çek
      if (nextPadAt < now) nextPadAt = now + 0.2;
      while (nextPadAt < now + LOOKAHEAD) {
        playPadChord(
          ctx,
          dest,
          nextPadAt,
          PAD_CHORDS[padIndex % PAD_CHORDS.length]!,
          PAD_DURATION,
          PAD_LEVEL,
        );
        padIndex += 1;
        nextPadAt += PAD_INTERVAL;
      }
      if (hasMelodyLayer(chapter)) {
        const [lo, hi] = melodyGapRange(chapter);
        if (nextNoteAt < 0) nextNoteAt = now + rng.range(lo, hi);
        if (nextNoteAt < now) nextNoteAt = now + 0.1;
        if (nextNoteAt < now + LOOKAHEAD) {
          const note = MELODY_NOTES[rng.int(0, MELODY_NOTES.length - 1)]!;
          playPianoNote(ctx, dest, nextNoteAt, midiToHz(note), rng.range(0.35, 0.65));
          nextNoteAt += rng.range(lo, hi);
        }
      } else {
        nextNoteAt = -1;
      }
    },
    playResolve(now: number): void {
      if (stopped) return;
      for (let i = 0; i < RESOLVE_ARPEGGIO.length; i += 1) {
        playPianoNote(
          ctx,
          dest,
          now + 0.05 + i * 0.17,
          midiToHz(RESOLVE_ARPEGGIO[i]!),
          0.55 + i * 0.04,
        );
      }
    },
    stop(): void {
      stopped = true;
    },
  };
}
