import { describe, expect, it } from 'vitest';
import { FixedStepClock, MAX_FRAME_DT, SIM_DT } from '../src/core/loop';

describe('FixedStepClock', () => {
  it('sabit SIM_DT adımlarıyla ilerler ve kalan süreyi alpha olarak döndürür', () => {
    const clock = new FixedStepClock(SIM_DT, MAX_FRAME_DT);
    const ticks: number[] = [];

    const result = clock.advance(SIM_DT * 2.5, (dt) => {
      ticks.push(dt);
    });

    expect(result.steps).toBe(2);
    expect(ticks).toEqual([SIM_DT, SIM_DT]);
    expect(result.alpha).toBeCloseTo(0.5, 5);
  });

  it('arka plan dönüşünde büyük frameDt değerini MAX_FRAME_DT ile kırpar', () => {
    const clock = new FixedStepClock(SIM_DT, MAX_FRAME_DT);
    let count = 0;

    const result = clock.advance(5.0, () => {
      count += 1;
    });

    expect(count).toBe(Math.floor(MAX_FRAME_DT / SIM_DT));
    expect(result.steps).toBe(count);
  });

  it('negatif veya sıfır frameDt değerinde adım atmaz', () => {
    const clock = new FixedStepClock();
    let count = 0;

    const result = clock.advance(-0.2, () => {
      count += 1;
    });

    expect(count).toBe(0);
    expect(result.steps).toBe(0);
    expect(result.alpha).toBe(0);
  });
});
