import type { Level, TutorialId } from '../levels/schema';
import { dot, type Vec3 } from '../sim/vec3';

/**
 * Metinsiz öğretici mantığı (F4.2-G4): hangi öğretici, ne zaman kaybolur, animasyon eğrileri ve
 * ekran yerleşimi. DOM ve three.js'ten bağımsızdır; çizim `ui/tutorial.ts`'tedir.
 */

/** Azaltılmış harekette öğretici animasyonları bu kat yavaşlar (kaybolmaz). */
export const REDUCED_MOTION_SLOWDOWN = 2.5;
/** `double-bulge` kendiliğinden kaybolma süresi (sn). */
export const DOUBLE_BULGE_SECONDS = 6;
/** `flood-ring` kısa süre sonra kaybolur (sn). */
export const FLOOD_RING_SECONDS = 5;
/** Sürükleme eli döngü süresi (sn, normal hızda). */
export const HAND_PERIOD = 3.2;

export function tutorialOf(level: Level): TutorialId | null {
  return level.tutorial ?? null;
}

/** Öğreticinin kaybolma koşullarını besleyen oyun olayları. */
export interface TutorialEvents {
  /** Oyuncu Ay'ı en az bir kez sürükledi. */
  readonly dragged: boolean;
  /** Bir köylü ilk kez yürümeye başladı. */
  readonly villagerWalked: boolean;
}

/** `seconds`: öğretici gösterileli geçen gerçek süre (animasyon yavaşlatmasından bağımsız). */
export function isTutorialDone(id: TutorialId, seconds: number, ev: TutorialEvents): boolean {
  switch (id) {
    case 'drag-moon':
      return ev.dragged;
    case 'double-bulge':
      return ev.dragged || seconds >= DOUBLE_BULGE_SECONDS;
    case 'sand-walk':
      return ev.villagerWalked;
    case 'flood-ring':
      return seconds >= FLOOD_RING_SECONDS;
  }
}

const smooth = (u: number): number => u * u * (3 - 2 * u);

export interface HandPhase {
  /** Yol boyunca ilerleme, 0–1 (yumuşatılmış). */
  readonly progress: number;
  /** Elin görünürlüğü, 0–1. */
  readonly alpha: number;
  /** Tutma: 1 = parmak basılı (küçülmüş), 0 = serbest. */
  readonly grip: number;
}

/**
 * Sürükleme elinin döngüsü: belirir ve tutar (0–0.18), yol boyunca sürükler (0.18–0.82), bırakır ve
 * kaybolur (0.82–1).
 */
export function handPhase(seconds: number, period = HAND_PERIOD): HandPhase {
  const u = (((seconds / period) % 1) + 1) % 1;
  if (u < 0.18) {
    const k = u / 0.18;
    return { progress: 0, alpha: Math.min(1, k * 2), grip: smooth(k) };
  }
  if (u < 0.82) {
    return { progress: smooth((u - 0.18) / 0.64), alpha: 1, grip: 1 };
  }
  const k = (u - 0.82) / 0.18;
  return { progress: 1, alpha: 1 - smooth(k), grip: 1 - smooth(k) };
}

export interface ScreenXY {
  x: number;
  y: number;
}

/**
 * Gezegenin ekran siluet yarıçapı (px): küre `asin(R/d)` açısında görünür.
 * `distance`: kamera-merkez uzaklığı, `fovDeg`: dikey görüş açısı, `viewportH`: ekran yüksekliği (px).
 */
export function planetScreenRadius(
  distance: number,
  planetRadius: number,
  fovDeg: number,
  viewportH: number,
): number {
  const ratio = Math.min(0.999, planetRadius / Math.max(distance, planetRadius * 1.001));
  const tanHalf = Math.tan((fovDeg * Math.PI) / 360);
  return (Math.tan(Math.asin(ratio)) * (viewportH / 2)) / tanHalf;
}

export interface BulgeAnchor {
  readonly x: number;
  readonly y: number;
  /** Okun dışa bakış açısı (radyan, ekran koordinatı: 0 = sağ, saat yönü artı). */
  readonly angle: number;
}

/**
 * "Çift kabarma" okları: gezegen silüetinin iki zıt yanında. Birinci ok Ay'a bakan yanda, ikincisi
 * karşısında (hayalet "ikinci kabarma" burada vurgulanır). Ay merkezle çakışıksa yatay eksen alınır.
 */
export function bulgeAnchors(
  center: ScreenXY,
  radiusPx: number,
  moon: ScreenXY,
  margin = 1.16,
): [BulgeAnchor, BulgeAnchor] {
  let dx = moon.x - center.x;
  let dy = moon.y - center.y;
  const len = Math.hypot(dx, dy);
  if (len < 1e-3) {
    dx = 1;
    dy = 0;
  } else {
    dx /= len;
    dy /= len;
  }
  const angle = Math.atan2(dy, dx);
  const d = radiusPx * margin;
  return [
    { x: center.x + dx * d, y: center.y + dy * d, angle },
    { x: center.x - dx * d, y: center.y - dy * d, angle: angle + Math.PI },
  ];
}

/**
 * Yol düğümleri (birim yönler) boyunca `u` (0–1) konumundaki birim yön: büyük çember parçalarında
 * yay uzunluğuyla orantılı ilerler. Köylü hayaleti kum dilini bu yolla izler.
 */
export function pointAlongPath(nodes: readonly Vec3[], u: number): Vec3 {
  const first = nodes[0];
  if (!first) return { x: 1, y: 0, z: 0 };
  if (nodes.length === 1) return first;
  const lengths: number[] = [];
  let total = 0;
  for (let i = 1; i < nodes.length; i += 1) {
    const a = nodes[i - 1]!;
    const b = nodes[i]!;
    const arc = Math.acos(Math.max(-1, Math.min(1, dot(a, b))));
    lengths.push(arc);
    total += arc;
  }
  let target = Math.max(0, Math.min(1, u)) * total;
  for (let i = 0; i < lengths.length; i += 1) {
    const seg = lengths[i]!;
    if (target <= seg || i === lengths.length - 1) {
      const t = seg > 0 ? Math.min(1, target / seg) : 0;
      const a = nodes[i]!;
      const b = nodes[i + 1]!;
      const x = a.x + (b.x - a.x) * t;
      const y = a.y + (b.y - a.y) * t;
      const z = a.z + (b.z - a.z) * t;
      const n = Math.hypot(x, y, z) || 1;
      return { x: x / n, y: y / n, z: z / n };
    }
    target -= seg;
  }
  return nodes[nodes.length - 1]!;
}
