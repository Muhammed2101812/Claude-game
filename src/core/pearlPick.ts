import * as THREE from 'three';
import { isMoonOccluded } from '../render/moon/moonVisual';
import { isExposed } from '../sim/collectibles';
import type { World } from '../sim/world';

/** Dokunma hedefinin en küçük yarıçapı (CSS px): 44 px çaplı hedef. */
export const PEARL_HIT_RADIUS_PX = 22;

const scratch = new THREE.Vector3();

/**
 * Ekran noktasına (CSS px) en yakın, AÇIKTA ve toplanmamış inciyi bulur; yoksa null.
 * İnciler gezegenin arkasındaysa seçilemez. Su altındaki inciye dokunmak yok sayılır
 * (böylece dokunuş kamera sürüklemesine kalır). Kare döngüsünde tahsis yapmaz.
 */
export function pickPearl(
  world: World,
  camera: THREE.Camera,
  clientX: number,
  clientY: number,
  viewportWidth: number,
  viewportHeight: number,
  planetRadius: number,
  tideScale: number,
  hitRadiusPx: number = PEARL_HIT_RADIUS_PX,
): string | null {
  let bestId: string | null = null;
  let bestDist = hitRadiusPx;
  for (let i = 0; i < world.collectibles.length; i += 1) {
    const c = world.collectibles[i]!;
    if (c.collected || !isExposed(c, world.bodies)) continue;
    scratch.set(c.pos.x, c.pos.y, c.pos.z).multiplyScalar(planetRadius + c.seabed * tideScale);
    if (isMoonOccluded(camera.position, scratch, planetRadius * 0.99)) continue;
    scratch.project(camera);
    if (scratch.z > 1 || scratch.z < -1) continue;
    const sx = ((scratch.x + 1) / 2) * viewportWidth;
    const sy = ((1 - scratch.y) / 2) * viewportHeight;
    const d = Math.hypot(sx - clientX, sy - clientY);
    if (d <= bestDist) {
      bestDist = d;
      bestId = c.id;
    }
  }
  return bestId;
}
