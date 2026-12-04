import * as THREE from 'three';
import { box, mergeParts, part } from '../ships/shipGeometry';

/** Köylü figürünün gerçek boyu (dünya birimi, ölçeklenmeden). */
export const VILLAGER_HEIGHT = 1.0;
/** Lamba rengi: sıcak amber (docs/01 §6.2). */
export const LAMP_COLOR_HEX = '#FFB547';
/** Lambanın yerel konumu (halo kartı bunu izler). */
export const LAMP_OFFSET = { x: 0.24, y: 0.5, z: 0.1 };

/**
 * Köylü: kapsül gövde + baş + elinde amber lamba (`aGlow = 1`). Yerel +Y yukarı, +Z yürüme yönü,
 * ayaklar y = 0.
 */
export function createVillagerGeometry(): THREE.BufferGeometry {
  const body = new THREE.CapsuleGeometry(0.16, 0.34, 2, 6);
  body.translate(0, 0.34, 0);
  const head = new THREE.IcosahedronGeometry(0.13, 1);
  head.translate(0, 0.8, 0);
  const hat = new THREE.ConeGeometry(0.15, 0.12, 6);
  hat.translate(0, 0.95, 0);
  const arm = box(0.05, 0.05, 0.2, 0.2, 0.46, 0.06);
  const lamp = new THREE.IcosahedronGeometry(0.075, 0);
  lamp.translate(LAMP_OFFSET.x, LAMP_OFFSET.y, LAMP_OFFSET.z);
  return mergeParts([
    part(body, '#8FA3B8'),
    part(head, '#EBD3B2'),
    part(hat, '#5B6E8C'),
    part(arm, '#6F8299'),
    part(lamp, LAMP_COLOR_HEX, 1),
  ]);
}

/** Küçük ev: gövde + piramit çatı + amber pencereler (`aGlow = 1`). Yerel +Y yukarı, zemin y = 0. */
export function createHouseGeometry(): THREE.BufferGeometry {
  const wall = box(0.62, 0.4, 0.5, 0, 0.2, 0);
  const roof = new THREE.ConeGeometry(0.5, 0.34, 4);
  roof.rotateY(Math.PI / 4);
  roof.translate(0, 0.57, 0);
  const chimney = box(0.08, 0.2, 0.08, 0.16, 0.66, 0.05);
  const win1 = box(0.12, 0.13, 0.02, -0.14, 0.24, 0.26);
  const win2 = box(0.12, 0.13, 0.02, 0.14, 0.24, 0.26);
  const win3 = box(0.02, 0.13, 0.12, 0.32, 0.24, 0);
  return mergeParts([
    part(wall, '#C9B99A'),
    part(roof, '#56607F'),
    part(chimney, '#5B4A3A'),
    part(win1, '#FFB547', 1),
    part(win2, '#FFB547', 1),
    part(win3, '#FFB547', 1),
  ]);
}

/** İnci: parlak, hafif pembe-beyaz küre (`aGlow` ile kendi ışığı). */
export function createPearlGeometry(): THREE.BufferGeometry {
  return mergeParts([part(new THREE.IcosahedronGeometry(1, 1), '#F6E9FF', 0.35)]);
}

/** Yüzeye yassı yatan birim disk (xz düzlemi). */
export function createFlatDisc(): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(2, 2);
  g.rotateX(-Math.PI / 2);
  return g;
}

/** Kameraya dönük kart için birim kare (xy, -0.5…0.5). */
export function createBillboardQuad(): THREE.BufferGeometry {
  return new THREE.PlaneGeometry(1, 1);
}

/** Işık sütunu: tabanı y=0, tepesi y=1 olan, tepesi hafif açılan açık silindir (ölçekle uzatılır). */
export function createBeaconGeometry(): THREE.BufferGeometry {
  return new THREE.CylinderGeometry(0.1, 0.05, 1, 8, 1, true).translate(0, 0.5, 0);
}
