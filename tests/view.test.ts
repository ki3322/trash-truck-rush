import { describe, expect, it } from 'vitest';
import { computeViewHeight, DESIGN_HEIGHT, DESIGN_WIDTH, fitStage, MAX_VIEW_HEIGHT } from '../src/ui/layout';

describe('mobile viewport height', () => {
  it.each([
    [390, 844, 1558], // iPhone 13/14: 19.5:9
    [360, 800, 1600], // tall Android: clamped
    [375, 667, DESIGN_HEIGHT], // iPhone SE: 16:9 → design height
    [768, 1024, DESIGN_HEIGHT], // tablet: wider than 9:16
    [1280, 800, DESIGN_HEIGHT], // desktop landscape
  ])('%sx%s → %s', (w, h, expected) => {
    const v = computeViewHeight(w, h);
    expect(v).toBe(expected);
    expect(v % 2).toBe(0);
    expect(v).toBeLessThanOrEqual(MAX_VIEW_HEIGHT);
  });
  it('handles bad input', () => {
    expect(computeViewHeight(0, 0)).toBe(DESIGN_HEIGHT);
    expect(computeViewHeight(NaN, 800)).toBe(DESIGN_HEIGHT);
  });
});

describe('stage fitting', () => {
  it('fills a tall phone edge to edge', () => {
    const r = fitStage(390, 844);
    expect(r.width).toBeCloseTo(390, 0);
    expect(r.height).toBeCloseTo(844, 0);
    expect(r.unit).toBeCloseTo(390 / DESIGN_WIDTH, 2);
    expect(Math.abs(r.left)).toBeLessThan(1);
  });
  it('letterboxes and centres on a wide screen', () => {
    const r = fitStage(1280, 800);
    expect(r.height).toBe(800);
    expect(r.width).toBeCloseTo((800 * DESIGN_WIDTH) / DESIGN_HEIGHT, 5);
    expect(r.left).toBeCloseTo((1280 - r.width) / 2, 5);
    expect(r.top).toBe(0);
  });
  it('never overflows the container', () => {
    for (const [w, h] of [[360, 800], [375, 667], [768, 1024], [320, 900]] as const) {
      const r = fitStage(w, h);
      expect(r.width).toBeLessThanOrEqual(w + 1e-6);
      expect(r.height).toBeLessThanOrEqual(h + 1e-6);
    }
  });
  it('returns an empty rect for a hidden container', () => {
    expect(fitStage(0, 0).unit).toBe(0);
  });
});
