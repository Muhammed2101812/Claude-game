import { describe, expect, it } from 'vitest';
import { SIM_DT } from '../src/core/loop';
import { createMoonBody, setBodyTarget, stepBody } from '../src/sim/bodies';
import { clamp, dot, length, vec3 } from '../src/sim/vec3';

describe('stepBody (kritik sönümlü küresel yay)', () => {
  it('90 derecelik hedefe taşma (overshoot) olmadan yerleşir', () => {
    const moon = createMoonBody({ startLonDeg: 0, response: 3.0, orbit: 'equatorial' });
    setBodyTarget(moon, vec3(0, 0, 1));

    let prevAngle = Math.acos(clamp(dot(moon.dir, moon.target), -1, 1));
    for (let i = 0; i < 300; i += 1) {
      stepBody(moon, SIM_DT);

      // Birim uzunluk ve ekvator kilidi korunur
      expect(length(moon.dir)).toBeCloseTo(1, 6);
      expect(moon.dir.y).toBeCloseTo(0, 8);
      // Hız yüzeye teğet kalır
      expect(dot(moon.vel, moon.dir)).toBeCloseTo(0, 6);

      const angle = Math.acos(clamp(dot(moon.dir, moon.target), -1, 1));
      // Kritik sönümde açı monoton azalır (taşma yok)
      expect(angle).toBeLessThanOrEqual(prevAngle + 1e-6);
      prevAngle = angle;
    }

    expect(prevAngle).toBeLessThan(1e-3);
    expect(length(moon.vel)).toBeLessThan(1e-3);
  });

  it('tam 180 derecelik karşıt hedefe kilitlenmeden ulaşır', () => {
    const moon = createMoonBody({ startLonDeg: 0, response: 3.5, orbit: 'equatorial' });
    setBodyTarget(moon, vec3(-1, 0, 0));

    for (let i = 0; i < 360; i += 1) {
      stepBody(moon, SIM_DT);
    }

    expect(dot(moon.dir, moon.target)).toBeGreaterThan(0.999);
    expect(moon.dir.y).toBeCloseTo(0, 8);
  });

  it('hedef genlik değişimine pürüzsüz yaklaşır', () => {
    const moon = createMoonBody({ amp: 1.0, response: 3.0 });
    moon.targetAmp = 1.6;

    for (let i = 0; i < 240; i += 1) {
      stepBody(moon, SIM_DT);
    }

    expect(moon.amp).toBeCloseTo(1.6, 3);
    expect(Math.abs(moon.ampVel)).toBeLessThan(1e-2);
  });
});
