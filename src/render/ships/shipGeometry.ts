import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** Gemi ve iskele modellerinin ortak ölçeği (dünya birimi). Gezegen yarıçapı 10'dur. */
export const SHIP_LENGTH = 1.1;
export const LANTERN_HEIGHT = 0.82;

/** Fener rengi: sıcak amber (docs/01 renk paleti). */
export const LANTERN_COLOR_HEX = '#FFB547';

export interface Part {
  readonly geometry: THREE.BufferGeometry;
  readonly color: THREE.Color;
  readonly glow: number;
}

export function part(geometry: THREE.BufferGeometry, hex: string, glow = 0): Part {
  return { geometry, color: new THREE.Color(hex), glow };
}

/** Parçaları tek indekssiz geometride birleştirir; köşe başına `aColor` ve `aGlow` yazar. */
export function mergeParts(parts: readonly Part[]): THREE.BufferGeometry {
  const prepared = parts.map((p) => {
    const g = p.geometry.index ? p.geometry.toNonIndexed() : p.geometry;
    g.deleteAttribute('uv');
    const count = g.getAttribute('position').count;
    const colors = new Float32Array(count * 3);
    const glows = new Float32Array(count);
    for (let i = 0; i < count; i += 1) {
      colors[i * 3] = p.color.r;
      colors[i * 3 + 1] = p.color.g;
      colors[i * 3 + 2] = p.color.b;
      glows[i] = p.glow;
    }
    g.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    g.setAttribute('aGlow', new THREE.BufferAttribute(glows, 1));
    return g;
  });
  const merged = mergeGeometries(prepared, false);
  for (const g of prepared) g.dispose();
  for (const p of parts) p.geometry.dispose();
  if (!merged) {
    throw new Error('Gemi geometrisi birleştirilemedi.');
  }
  return merged;
}

export function box(
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  g.translate(x, y, z);
  return g;
}

/**
 * Prosedürel low-poly tekne. Yerel eksenler: +Y yukarı, +Z burun, su çizgisi y = 0.
 * Gövde, kamara, direk, yelken ve amber fener (`aGlow = 1`) tek geometride birleşir.
 */
export function createShipGeometry(): THREE.BufferGeometry {
  const hullShape = new THREE.Shape();
  hullShape.moveTo(0, 0.55);
  hullShape.lineTo(0.2, 0.2);
  hullShape.lineTo(0.23, -0.3);
  hullShape.lineTo(0.17, -0.55);
  hullShape.lineTo(-0.17, -0.55);
  hullShape.lineTo(-0.23, -0.3);
  hullShape.lineTo(-0.2, 0.2);
  hullShape.closePath();

  const hull = new THREE.ExtrudeGeometry(hullShape, { depth: 0.2, bevelEnabled: false });
  hull.rotateX(Math.PI / 2); // shape.y → +Z (burun), derinlik aşağı (−Y)
  hull.translate(0, 0.11, 0);

  // Üçgen yelken (iki yüzlü)
  const sail = new THREE.BufferGeometry();
  const sailVerts = new Float32Array([
    0, 0.22, 0.08, 0, 0.78, 0.08, 0, 0.22, -0.34, 0, 0.22, 0.08, 0, 0.22, -0.34, 0, 0.78, 0.08,
  ]);
  sail.setAttribute('position', new THREE.BufferAttribute(sailVerts, 3));
  sail.setAttribute(
    'normal',
    new THREE.BufferAttribute(
      new Float32Array([1, 0, 0, 1, 0, 0, 1, 0, 0, -1, 0, 0, -1, 0, 0, -1, 0, 0]),
      3,
    ),
  );

  const mast = new THREE.CylinderGeometry(0.02, 0.025, 0.7, 6);
  mast.translate(0, 0.11 + 0.35, 0.08);

  const lantern = new THREE.IcosahedronGeometry(0.065, 0);
  lantern.translate(0, LANTERN_HEIGHT, 0.08);

  return mergeParts([
    part(hull, '#8A6A48'),
    part(box(0.26, 0.16, 0.26, 0, 0.19, -0.3), '#D9CFB8'),
    part(box(0.3, 0.035, 0.24, 0, 0.285, -0.3), '#5B4A3A'),
    part(mast, '#4A3A2C'),
    part(sail, '#EFE8D6'),
    part(lantern, LANTERN_COLOR_HEX, 1),
  ]);
}

/** Küçük ahşap iskele. Yerel +Z iskelenin uzun ekseni; güverte su çizgisinin biraz üstünde. */
export function createPierGeometry(): THREE.BufferGeometry {
  const parts: Part[] = [part(box(0.22, 0.045, 0.8, 0, 0.09, 0), '#A38257')];
  for (const sx of [-1, 1]) {
    for (const z of [-0.34, 0, 0.34]) {
      parts.push(part(box(0.045, 0.3, 0.045, sx * 0.095, -0.04, z), '#5B4632'));
    }
  }
  return mergeParts(parts);
}

/** Yüzeye yassı yatan birim disk (yerel xz düzleminde, normal +Y, yarıçap 1'de kare kenarı). */
export function createDiscGeometry(): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(2, 2);
  g.rotateX(-Math.PI / 2);
  return g;
}

/** Işık sütunu: tabanı y=0, tepesi y=1 olan, tepesi hafif açılan açık silindir (ölçekle uzatılır). */
export function createBeaconGeometry(): THREE.BufferGeometry {
  return new THREE.CylinderGeometry(0.1, 0.05, 1, 8, 1, true).translate(0, 0.5, 0);
}
