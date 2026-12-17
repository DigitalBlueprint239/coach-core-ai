// @vitest-environment node
import {describe, expect, it} from 'vitest';
import {landingCapture, LANDING_SECONDS} from '../landingCapture';

describe('film timing for the paired landing', () => {
  it('clamps seeks and preserves both sides of the contact interval', () => {
    expect(LANDING_SECONDS).toBeCloseTo((3587 - 3524)*1001/30000, 6);
    for (const time of [-1, 0, Number.NaN]) {
      expect(landingCapture(time)).toEqual({drop:0, lean:0, support:1});
    }
    for (const time of [1, 1.2, Infinity]) {
      expect(landingCapture(time)).toEqual({drop:1, lean:1, support:0});
    }
  });

  it('preserves the initial recovery step and the later shoulder rotation', () => {
    const stance = landingCapture((3544-3524)/63);
    const fold = landingCapture((3564-3524)/63);
    const settle = landingCapture((3580-3524)/63);
    expect(stance.drop).toBeLessThan(.06);
    expect(stance.support).toBeGreaterThan(.82);
    expect(fold.lean - fold.drop).toBeGreaterThan(.1);
    expect(settle.drop).toBeGreaterThan(settle.lean);
    expect(settle.support).toBeLessThan(.1);
  });

  it('interpolates smoothly and is independent of sample history', () => {
    let prev = landingCapture(0);
    const mid = landingCapture(.5);
    for (let i=1; i<=252; i++) {
      const next = landingCapture(i/252);
      for (const delta of [next.drop-prev.drop, next.lean-prev.lean, prev.support-next.support]) {
        expect(delta).toBeGreaterThanOrEqual(0);
        expect(delta).toBeLessThan(.012);
      }
      prev = next;
    }
    expect(landingCapture(.5)).toEqual(mid);
    expect(mid.drop).toBeCloseTo((landingCapture(31/63).drop+landingCapture(32/63).drop)/2, 7);
  });
});
