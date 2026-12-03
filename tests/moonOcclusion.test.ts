import { describe, expect, it } from 'vitest';
import {
  GHOST_FADE_DURATION,
  GHOST_MAX_OPACITY,
  isMoonOccluded,
  stepGhostFade,
} from '../src/render/moon/moonVisual';

describe('Moon occlusion & ghost fade (F1.1-G3)', () => {
  const occluderRadius = 10.85;
  const cameraPos = { x: 0, y: 12, z: 45 };

  it('Ay gezegenin tam arkasındayken örtülü, önündeyken ve yanındayken görünür olarak algılanır', () => {
    // Gezegenin tam arkasında (kamera (0, 12, 45) -> orijin -> arka taraf (0, -3.7, -14))
    expect(isMoonOccluded(cameraPos, { x: 0, y: 0, z: -14 }, occluderRadius)).toBe(true);

    // Gezegenin önünde
    expect(isMoonOccluded(cameraPos, { x: 0, y: 0, z: 14 }, occluderRadius)).toBe(false);

    // Gezegenin yanında (ekvatorun sağında/solunda)
    expect(isMoonOccluded(cameraPos, { x: 14, y: 0, z: 0 }, occluderRadius)).toBe(false);
    expect(isMoonOccluded(cameraPos, { x: -14, y: 0, z: 0 }, occluderRadius)).toBe(false);
  });

  it('hayalet opaklık geçişi aniden değil ~0.15 sn içinde yumuşak gerçekleşir', () => {
    let fade = 0;

    // 1 karede (1/60 sn) tam opaklığa zıplamaz
    fade = stepGhostFade(fade, true, 1 / 60);
    expect(fade).toBeGreaterThan(0);
    expect(fade).toBeLessThan(0.5);

    // Toplam ~0.15 sn'de tam değere ulaşır
    for (let i = 0; i < 10; i += 1) {
      fade = stepGhostFade(fade, true, GHOST_FADE_DURATION / 10);
    }
    expect(fade).toBe(1);
    expect(fade * GHOST_MAX_OPACITY).toBeCloseTo(0.35, 5);

    // Görünür olunca tekrar yumuşakça 0'a iner
    fade = stepGhostFade(fade, false, 1 / 60);
    expect(fade).toBeLessThan(1);
    expect(fade).toBeGreaterThan(0.5);

    for (let i = 0; i < 10; i += 1) {
      fade = stepGhostFade(fade, false, GHOST_FADE_DURATION / 10);
    }
    expect(fade).toBe(0);
  });
});
