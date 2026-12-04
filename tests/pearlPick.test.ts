import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { pickPearl } from '../src/core/pearlPick';
import { createWorld } from '../src/sim/world';
import { makeLevel, terrainOf } from './helpers';

const R = 10;
const W = 390;
const H = 844;

function setup(moonStart: number, height = 0.5) {
  const level = makeLevel({
    ships: [],
    harbors: [],
    terrain: [{ type: 'island', at: [0, 0], radius: 6, height, softness: 0.5 }],
    bodies: [{ kind: 'moon', amp: 1, orbit: 'equatorial', start: moonStart, response: 2.8 }],
    collectibles: [{ type: 'pearl', at: [0, 0] }],
    goals: { primary: [{ type: 'collect', id: 'pearl' }] },
  });
  const world = createWorld(level, terrainOf(level));
  const camera = new THREE.PerspectiveCamera(45, W / H, 0.5, 600);
  camera.position.set(40, 0, 0);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  camera.updateProjectionMatrix();
  return { world, camera };
}

function screenOfPearl(camera: THREE.Camera, seabed: number): { x: number; y: number } {
  const p = new THREE.Vector3(R + seabed * 0.85, 0, 0).project(camera);
  return { x: ((p.x + 1) / 2) * W, y: ((1 - p.y) / 2) * H };
}

describe('pickPearl', () => {
  it('açıktaki inciye 44 px hedef içinde dokunmak kimliği döndürür', () => {
    const { world, camera } = setup(90); // Ay uzakta: su alçak, inci açıkta
    const c = world.collectibles[0]!;
    const s = screenOfPearl(camera, c.seabed);
    expect(pickPearl(world, camera, s.x, s.y, W, H, R, 0.85)).toBe('pearl');
    expect(pickPearl(world, camera, s.x + 15, s.y - 15, W, H, R, 0.85)).toBe('pearl');
  });

  it('deniz seviyesinin altındaki (negatif yükseklikli) açıkta inci de seçilir', () => {
    const { world, camera } = setup(90, -0.2);
    const c = world.collectibles[0]!;
    expect(c.seabed).toBeLessThan(0);
    const s = screenOfPearl(camera, c.seabed);
    expect(pickPearl(world, camera, s.x, s.y, W, H, R, 0.85)).toBe('pearl');
  });

  it('hedefin dışına (22 px üstü) dokunmak yok sayılır', () => {
    const { world, camera } = setup(90);
    const s = screenOfPearl(camera, world.collectibles[0]!.seabed);
    expect(pickPearl(world, camera, s.x + 60, s.y, W, H, R, 0.85)).toBeNull();
  });

  it('su altındaki inci seçilmez (dokunuş kameraya kalır)', () => {
    const { world, camera } = setup(0); // Ay inciin tepesinde: su yüksek
    const s = screenOfPearl(camera, world.collectibles[0]!.seabed);
    expect(pickPearl(world, camera, s.x, s.y, W, H, R, 0.85)).toBeNull();
  });

  it('toplanmış inci seçilmez', () => {
    const { world, camera } = setup(90);
    world.collectibles[0]!.collected = true;
    const s = screenOfPearl(camera, world.collectibles[0]!.seabed);
    expect(pickPearl(world, camera, s.x, s.y, W, H, R, 0.85)).toBeNull();
  });

  it('gezegenin arkasındaki inci seçilmez', () => {
    const { world, camera } = setup(90);
    camera.position.set(-40, 0, 0);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();
    const s = { x: W / 2, y: H / 2 };
    expect(pickPearl(world, camera, s.x, s.y, W, H, R, 0.85)).toBeNull();
  });
});
