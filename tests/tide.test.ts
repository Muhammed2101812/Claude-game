import { describe, expect, it } from 'vitest';
import { createRng } from '../src/core/rng';
import { createMoonBody } from '../src/sim/bodies';
import {
  tideGradient,
  tideGradientInto,
  tideHeight,
  tideRate,
  type TideBody,
} from '../src/sim/tide';
import {
  add,
  dot,
  latLonToDir,
  normalize,
  projectOnTangent,
  scale,
  vec3,
  type Vec3,
} from '../src/sim/vec3';

function randomUnitVec(rng: ReturnType<typeof createRng>): Vec3 {
  const z = rng.range(-1, 1);
  const a = rng.range(0, Math.PI * 2);
  const r = Math.sqrt(Math.max(0, 1 - z * z));
  return vec3(r * Math.cos(a), z, r * Math.sin(a));
}

describe('tide model (Legendre P2)', () => {
  it('Ay yönünde (+1) ve tam arka yüzde (-1) +A, kenar kuşakta (0) -A/2 verir', () => {
    const moon: TideBody = {
      dir: vec3(1, 0, 0),
      vel: vec3(0, 0, 0),
      amp: 1.2,
      ampVel: 0,
    };

    expect(tideHeight(vec3(1, 0, 0), [moon])).toBeCloseTo(1.2, 8);
    expect(tideHeight(vec3(-1, 0, 0), [moon])).toBeCloseTo(1.2, 8);
    expect(tideHeight(vec3(0, 1, 0), [moon])).toBeCloseTo(-0.6, 8);
    expect(tideHeight(vec3(0, 0, 1), [moon])).toBeCloseTo(-0.6, 8);
  });

  it('birden fazla gök cisminin etkisini toplar (sizigy / kuadratür)', () => {
    const moon: TideBody = { dir: vec3(1, 0, 0), vel: vec3(0, 0, 0), amp: 1.0, ampVel: 0 };
    const sunAligned: TideBody = { dir: vec3(1, 0, 0), vel: vec3(0, 0, 0), amp: 0.46, ampVel: 0 };
    const sunQuad: TideBody = { dir: vec3(0, 0, 1), vel: vec3(0, 0, 0), amp: 0.46, ampVel: 0 };

    // Sizigy: 1.0 + 0.46 = 1.46
    expect(tideHeight(vec3(1, 0, 0), [moon, sunAligned])).toBeCloseTo(1.46, 8);
    // Kuadratür: 1.0 - 0.23 = 0.77
    expect(tideHeight(vec3(1, 0, 0), [moon, sunQuad])).toBeCloseTo(0.77, 8);
  });

  it('analitik yüzey gradyanı sayısal türevle uyuşur ve küreye teğet kalır', () => {
    const rng = createRng(2026);
    const bodies: TideBody[] = [
      { dir: normalize(vec3(0.8, 0.3, -0.5)), vel: vec3(0, 0, 0), amp: 1.1, ampVel: 0 },
      { dir: normalize(vec3(-0.4, 0.6, 0.7)), vel: vec3(0, 0, 0), amp: 0.5, ampVel: 0 },
    ];

    const eps = 1e-6;
    for (let i = 0; i < 40; i += 1) {
      const p = randomUnitVec(rng);
      const grad = tideGradient(p, bodies);

      // Gradyan küre yüzeyine teğet olmalıdır
      expect(dot(grad, p)).toBeCloseTo(0, 8);

      // Rastgele bir teğet yönde sayısal yön türeviyle karşılaştır
      const tDir = normalize(projectOnTangent(randomUnitVec(rng), p));
      const pPlus = normalize(add(p, scale(tDir, eps)));
      const pMinus = normalize(add(p, scale(tDir, -eps)));
      const numericDeriv = (tideHeight(pPlus, bodies) - tideHeight(pMinus, bodies)) / (2 * eps);
      const analyticDeriv = dot(grad, tDir);

      expect(analyticDeriv).toBeCloseTo(numericDeriv, 5);
    }
  });

  it('analitik dh/dt sayısal zaman türeviyle uyuşur', () => {
    const rng = createRng(777);
    const dir0 = normalize(vec3(0.6, 0.2, 0.77));
    const vel0 = projectOnTangent(vec3(-0.9, 0.4, 0.5), dir0);
    const amp0 = 1.0;
    const ampVel0 = 0.35;

    const body: TideBody = { dir: dir0, vel: vel0, amp: amp0, ampVel: ampVel0 };
    const eps = 1e-6;

    const bodyPlus: TideBody = {
      dir: normalize(add(dir0, scale(vel0, eps))),
      vel: vel0,
      amp: amp0 + ampVel0 * eps,
      ampVel: ampVel0,
    };
    const bodyMinus: TideBody = {
      dir: normalize(add(dir0, scale(vel0, -eps))),
      vel: vel0,
      amp: amp0 - ampVel0 * eps,
      ampVel: ampVel0,
    };

    for (let i = 0; i < 40; i += 1) {
      const p = randomUnitVec(rng);
      const analyticRate = tideRate(p, [body]);
      const numericRate = (tideHeight(p, [bodyPlus]) - tideHeight(p, [bodyMinus])) / (2 * eps);

      expect(analyticRate).toBeCloseTo(numericRate, 5);
    }
  });
});

describe('tideGradientInto', () => {
  it('tideGradient ile aynı sonucu verir ve out nesnesini yeniden kullanır', () => {
    const bodies = [createMoonBody({ startLonDeg: 20, amp: 1 })];
    const p = latLonToDir(10, 50);
    const out = { x: 0, y: 0, z: 0 };
    const r = tideGradientInto(p, bodies, out);
    expect(r).toBe(out);
    expect(out).toEqual(tideGradient(p, bodies));
  });
});
