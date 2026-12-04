/**
 * Gemi ve liman görsellerinin saf (WebGL'siz) yerleşim matematiği. Testlenebilmesi için
 * three.js'ten bağımsızdır.
 */

/** Derinlik payı bu değerin altına inince halka incelip kırmızıya döner (docs/04 okunabilirlik). */
export const DEPTH_WARN_MARGIN = 0.3;

/** `depth − draft` payından 0 (güvenli) … 1 (kritik/karada) tehlike değeri. */
export function dangerOfMargin(margin: number): number {
  const t = 1 - margin / DEPTH_WARN_MARGIN;
  return t < 0 ? 0 : t > 1 ? 1 : t;
}

/** Karaya oturmuş geminin yana yatma açısı (radyan, ≈ 12°). */
export const GROUNDED_ROLL_RAD = (12 * Math.PI) / 180;

/** a'dan b'ye en kısa açı farkı (radyan, −π…π). */
export function shortestAngleDelta(from: number, to: number): number {
  const twoPi = Math.PI * 2;
  let d = (to - from) % twoPi;
  if (d > Math.PI) d -= twoPi;
  else if (d < -Math.PI) d += twoPi;
  return d;
}

export interface SlotOffset {
  /** Liman merkezinden yerel doğuya açısal kayma (radyan). */
  east: number;
  /** Liman merkezinden yerel kuzeye açısal kayma (radyan). */
  north: number;
}

/**
 * Liman yuvası (slot) düzeni, yalnızca görsel. Tek gemi merkeze oturur; birden fazla gemi
 * liman yarıçapının yarısındaki bir çember üzerinde eşit aralıklı yuvalara dağılır.
 * `rank`, o limana yanaşmış gemiler arasındaki sıra (0 tabanlı), `count` yanaşan gemi sayısıdır.
 */
export function harborSlotOffset(
  rank: number,
  count: number,
  harborRadiusRad: number,
  out: SlotOffset,
): SlotOffset {
  if (count <= 1) {
    out.east = 0;
    out.north = 0;
    return out;
  }
  const angle = Math.PI / 2 + (rank / count) * Math.PI * 2;
  const r = harborRadiusRad * 0.5;
  out.east = Math.cos(angle) * r;
  out.north = Math.sin(angle) * r;
  return out;
}

/**
 * Liman halkasının en küçük görsel yarıçapı (dünya birimi). 390 px genişlikte ≈13 px/birim olduğundan
 * 1.7 birim ≈ 44 px çaplı halka verir (hedef ≥ 36 px). Çarpışma (yanaşma) yarıçapı değişmez.
 */
export const HARBOR_MIN_VISUAL_RADIUS = 1.7;

/** Liman halkasının görsel yarıçapı (dünya birimi); gerçek yanaşma yarıçapından küçük olamaz. */
export function harborVisualRadius(radiusRad: number, planetRadius: number): number {
  return Math.max(radiusRad * planetRadius, HARBOR_MIN_VISUAL_RADIUS);
}
