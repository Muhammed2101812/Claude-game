/**
 * Prosedürel ses yapı taşları (Web Audio): gürültü, zarflı osilatörler, çan/gong/piyano benzeri tınılar.
 * Hepsi dış ses dosyası olmadan, osilatör + zarf + filtre ile üretilir. Kare döngüsünde çağrılmaz;
 * yalnızca seyrek olaylarda (nota, geri bildirim sesi) düğüm kurar, düğümler `stop()` ile kendiliğinden biter.
 */
import { createRng } from './rng';

const noiseCache = new WeakMap<BaseAudioContext, AudioBuffer>();

/** Kahverengi (integre edilmiş) gürültü, ~4 sn, döngüye uygun; bağlam başına bir kez üretilir. */
export function getBrownNoise(ctx: BaseAudioContext): AudioBuffer {
  const cached = noiseCache.get(ctx);
  if (cached) return cached;
  const length = Math.max(1, Math.floor(ctx.sampleRate * 4));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  const rng = createRng(0x0cea17);
  let last = 0;
  for (let i = 0; i < length; i += 1) {
    last = (last + 0.02 * (rng.next() * 2 - 1)) / 1.02;
    data[i] = last * 3.5;
  }
  // Döngü dikişini yumuşat: son 256 örneği başa doğru karıştır
  const fade = Math.min(256, length >> 1);
  for (let i = 0; i < fade; i += 1) {
    const k = i / fade;
    data[length - fade + i] = data[length - fade + i]! * (1 - k) + data[i]! * k;
  }
  noiseCache.set(ctx, buffer);
  return buffer;
}

/** MIDI nota numarasından frekans (A4 = 69 = 440 Hz). */
export function midiToHz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/**
 * Zarflı tek ses: `gain` değeri 0'dan `peak`'e `attack` sürede çıkar, `decay` süre boyunca
 * üstel olarak söner. `dest`'e bağlanan çıkış düğümünü döndürür.
 */
export function envelopeGain(
  ctx: AudioContext,
  dest: AudioNode,
  t0: number,
  peak: number,
  attack: number,
  decay: number,
): GainNode {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.linearRampToValueAtTime(peak, t0 + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + attack + decay);
  g.connect(dest);
  return g;
}

function osc(
  ctx: AudioContext,
  type: OscillatorType,
  freq: number,
  out: AudioNode,
  t0: number,
  t1: number,
): OscillatorNode {
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(freq, t0);
  o.connect(out);
  o.start(t0);
  o.stop(t1);
  return o;
}

/** Piyano benzeri nota: hızlı atak, uzun üstel sönüm; sine + yumuşak üst harmonikler. */
export function playPianoNote(
  ctx: AudioContext,
  dest: AudioNode,
  t0: number,
  freq: number,
  velocity = 0.5,
): void {
  const decay = 2.6;
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(Math.min(5000, freq * 6), t0);
  lp.frequency.exponentialRampToValueAtTime(Math.max(400, freq * 1.5), t0 + decay);
  lp.connect(dest);
  const env = envelopeGain(ctx, lp, t0, 0.22 * velocity, 0.008, decay);
  const end = t0 + decay + 0.1;
  osc(ctx, 'sine', freq, env, t0, end);
  const h2 = ctx.createGain();
  h2.gain.value = 0.32;
  h2.connect(env);
  osc(ctx, 'triangle', freq * 2, h2, t0, end);
  const h3 = ctx.createGain();
  h3.gain.value = 0.1;
  h3.connect(env);
  osc(ctx, 'sine', freq * 3.01, h3, t0, end);
}

/** Pad akoru: her nota iki hafif akortsuz üçgen/sine osilatör; yavaş atak ve sönüm, yumuşak alçak geçiren. */
export function playPadChord(
  ctx: AudioContext,
  dest: AudioNode,
  t0: number,
  midiNotes: readonly number[],
  duration: number,
  level: number,
): void {
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(900, t0);
  lp.Q.setValueAtTime(0.4, t0);
  lp.connect(dest);
  const attack = duration * 0.38;
  const env = envelopeGain(ctx, lp, t0, level, attack, duration - attack);
  const end = t0 + duration + 0.1;
  for (const m of midiNotes) {
    const f = midiToHz(m);
    osc(ctx, 'triangle', f, env, t0, end).detune.setValueAtTime(-6, t0);
    osc(ctx, 'sine', f, env, t0, end).detune.setValueAtTime(5, t0);
  }
}

/** Çan benzeri tını: uyumsuz (inharmonik) sine kısmi tonları; kısmi üst tonlar daha hızlı söner. */
export function playBell(
  ctx: AudioContext,
  dest: AudioNode,
  t0: number,
  freq: number,
  level: number,
  decay: number,
  ratios: readonly number[] = [1, 2.76, 5.4, 8.93],
): void {
  for (let i = 0; i < ratios.length; i += 1) {
    const d = decay / (1 + i * 0.9);
    const env = envelopeGain(ctx, dest, t0, level / (1 + i * 1.3), 0.004, d);
    osc(ctx, 'sine', freq * ratios[i]!, env, t0, t0 + d + 0.1);
  }
}

/** Gong: alçak, inharmonik kısmi tonlar + kısa gürültü darbesi; yavaş atak, çok uzun sönüm. */
export function playGong(
  ctx: AudioContext,
  dest: AudioNode,
  t0: number,
  freq: number,
  level: number,
  decay: number,
): void {
  const ratios = [1, 1.5, 2.0, 2.74, 3.9];
  for (let i = 0; i < ratios.length; i += 1) {
    const d = decay / (1 + i * 0.6);
    const env = envelopeGain(ctx, dest, t0, level / (1 + i * 0.9), 0.03, d);
    const o = osc(ctx, 'sine', freq * ratios[i]!, env, t0, t0 + d + 0.15);
    // Vuruş sonrası hafif perde düşüşü
    o.frequency.exponentialRampToValueAtTime(freq * ratios[i]! * 0.985, t0 + d);
  }
  const hit = ctx.createBufferSource();
  hit.buffer = getBrownNoise(ctx);
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 600;
  const env = envelopeGain(ctx, dest, t0, level * 0.7, 0.005, 0.35);
  hit.connect(lp);
  lp.connect(env);
  hit.start(t0);
  hit.stop(t0 + 0.45);
}
