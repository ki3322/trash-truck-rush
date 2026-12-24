import { describe, expect, it } from 'vitest';
import { RUN_CONFIG as C } from '../src/config/runConfig';
import { DIFFICULTIES } from '../src/types';
import { hopperRange, launch, predict, stepFlight, type Aim, type Flight } from '../src/run/flight';
import { truckDims } from '../src/run/geometry';
import { canThrow, comboMultiplier, createRun, dimsFor, runnerX, starsFor, stepRun, throwBag, toOutcome, type RunEvent, type RunState } from '../src/run/model';
import { isObstacle, rowItems, rowX } from '../src/run/spawner';
import { createTruckPath, LANES, type Lane, type TruckPath } from '../src/run/truckPath';

const straight: TruckPath = () => 0;
const dims = truckDims(120);
/** Mid power lands on the hopper; the truck is dead ahead. */
const ON_TARGET: Aim = { power: 0.5, lateral: 0 };

function run(s: RunState, ms: number, lane: Lane = 0, path = straight): { state: RunState; events: RunEvent[] } {
  let state = s;
  const events: RunEvent[] = [];
  for (let t = 0; t < ms; t += 16) {
    const r = stepRun(state, lane, 16, path);
    state = r.state;
    events.push(...r.events);
  }
  return { state, events };
}

describe('truck path', () => {
  it('is deterministic, stays in the three lanes and only moves one lane at a time', () => {
    const a = createTruckPath(42);
    const b = createTruckPath(42);
    let prev = a(0);
    for (let x = 0; x < 3000; x += 1) {
      const v = a(x);
      expect(v).toBe(b(x));
      expect(v).toBeGreaterThanOrEqual(-1);
      expect(v).toBeLessThanOrEqual(1);
      expect(Math.abs(v - prev)).toBeLessThan(0.3);
      prev = v;
    }
  });
  it('actually changes lanes', () => {
    const p = createTruckPath(7);
    const seen = new Set(Array.from({ length: 600 }, (_, i) => Math.round(p(i * 5))));
    expect(seen.size).toBeGreaterThan(1);
  });
});

describe('road rows', () => {
  it('never blocks every lane or the truck, and is deterministic', () => {
    for (let i = 0; i < 400; i++) {
      const truckLane = ((i % 5) - 2) / 2;
      const items = rowItems(99, i, 8, truckLane);
      expect(items).toEqual(rowItems(99, i, 8, truckLane));
      const obstacles = items.filter((it) => isObstacle(it.kind));
      expect(obstacles.length).toBeLessThan(LANES.length);
      obstacles.forEach((o) => expect(Math.abs(o.lane - truckLane)).toBeGreaterThanOrEqual(0.75));
      expect(new Set(items.map((it) => it.lane)).size).toBe(items.length);
      items.forEach((it) => expect(it.x).toBe(rowX(i)));
    }
  });
  it('gets busier at higher levels and still hands out bags', () => {
    const count = (level: number) =>
      Array.from({ length: 300 }, (_, i) => rowItems(5, i, level, 0).filter((it) => isObstacle(it.kind)).length).reduce((a, b) => a + b, 0);
    expect(count(8)).toBeGreaterThan(count(0));
    const bags = Array.from({ length: 300 }, (_, i) => rowItems(5, i, 8, 0)).flat().filter((it) => it.kind === 'bag').length;
    expect(bags).toBeGreaterThan(60);
  });
});

describe('bag flight', () => {
  const fly = (f: Flight, truckZ = 0) => {
    let cur = f;
    let bounced = false;
    for (let i = 0; i < 2000; i++) {
      const r = stepFlight(cur, truckZ, dims);
      if (r.kind !== 'flying') return { ...r, bounced };
      bounced = bounced || r.bounced;
      cur = r.flight;
    }
    throw new Error('flight never ended');
  };

  it.each([5, 12, 20, 30])('mid power drops into the hopper from %d m', (gap) => {
    const r = fly(launch(gap, 0, ON_TARGET, dims));
    expect(r.kind).toBe('hit');
    expect(r.kind === 'hit' && r.perfect).toBe(true);
  });
  it('too little power falls short and too much flies over', () => {
    const short = fly(launch(12, 0, { power: 0, lateral: 0 }, dims));
    const over = fly(launch(30, 0, { power: 1, lateral: 0 }, dims));
    expect(short.kind === 'miss' && short.miss).toBe('short');
    expect(over.kind === 'miss' && over.miss).toBe('over');
  });
  it('needs sideways aim when the truck is in another lane', () => {
    const truckZ = C.laneWidthM;
    expect(fly(launch(12, 0, ON_TARGET, dims), truckZ).kind).toBe('miss');
    expect(fly(launch(12, 0, { power: 0.5, lateral: truckZ / C.aimMaxLateralM }, dims), truckZ).kind).toBe('hit');
  });
  it('a slightly long throw can bank off the truck into the hopper', () => {
    let banked = 0;
    for (let p = 0.5; p <= 1; p += 0.005) {
      const r = fly(launch(10, 0, { power: p, lateral: 0 }, dims));
      if (r.kind === 'hit' && r.bounced) {
        banked += 1;
        expect(r.perfect).toBe(false);
      }
    }
    expect(banked).toBeGreaterThan(0);
  });
  it('prediction matches the real flight and marks where it comes down', () => {
    for (const power of [0.1, 0.5, 0.9]) {
      const aim = { power, lateral: 0.2 };
      const p = predict(14, 0, aim, 0, dims);
      expect(p.kind).toBe(fly(launch(14, 0, aim, dims)).kind);
    }
    const onTarget = predict(14, 0, ON_TARGET, 0, dims);
    expect(onTarget.rx).toBeGreaterThan(dims.openStart);
    expect(onTarget.rx).toBeLessThan(dims.openEnd);
    expect(hopperRange(14, dims)).toBeGreaterThan(14);
  });
});

describe('run model', () => {
  it('the truck slowly pulls away and escapes if you never deliver', () => {
    const start = createRun(1, 'normal');
    const { state, events } = run(start, 120_000);
    expect(state.over).toBe(true);
    expect(events.some((e) => e.type === 'escaped')).toBe(true);
    expect(state.gapM).toBeGreaterThanOrEqual(C.maxGapM);
    // Stepping a finished run changes nothing.
    expect(stepRun(state, 0, 16, straight).state).toBe(state);
  });
  it('a delivery scores, builds combo, uses a bag and closes the gap', () => {
    const drifted = run(createRun(1, 'normal'), 6000).state;
    const thrown = throwBag(drifted, ON_TARGET);
    expect(thrown.bags).toBe(drifted.bags - 1);
    expect(canThrow(thrown)).toBe(false);
    expect(throwBag(thrown, ON_TARGET)).toBe(thrown);
    const { state, events } = run(thrown, 2500);
    const hit = events.find((e) => e.type === 'hit');
    expect(hit && hit.type === 'hit' && hit.perfect).toBe(true);
    expect(state.delivered).toBe(1);
    expect(state.combo).toBe(1);
    expect(state.score).toBeGreaterThan(drifted.score + C.deliverBase);
    expect(state.gapM).toBeLessThan(thrown.gapM);
    expect(state.gapM).toBeGreaterThanOrEqual(C.minGapM);
  });
  it('a miss resets the combo and combo raises the multiplier up to a cap', () => {
    const s = { ...createRun(1, 'normal'), combo: 4 };
    const { state, events } = run(throwBag(s, { power: 0, lateral: 0 }), 2500);
    expect(events.some((e) => e.type === 'miss')).toBe(true);
    expect(state.combo).toBe(0);
    expect(comboMultiplier(0)).toBe(1);
    expect(comboMultiplier(2)).toBeGreaterThan(comboMultiplier(1));
    expect(comboMultiplier(999)).toBe(C.comboMaxMultiplier);
  });
  it('bumping an obstacle costs ground once, then you are briefly immune', () => {
    const base = createRun(1, 'normal');
    const x = runnerX(base) + 3;
    const wall = (id: number, dx: number) => ({ id, kind: 'scooter' as const, x: x + dx, lane: 0 as Lane, spent: false });
    const s = { ...base, combo: 3, nextRow: 1_000_000, items: [wall(1, 0), wall(2, 1.5)] };
    const { state, events } = run(s, 3000);
    expect(events.filter((e) => e.type === 'stumble')).toHaveLength(1);
    expect(state.stumbles).toBe(1);
    expect(state.combo).toBe(0);
    expect(state.gapM).toBeGreaterThan(run({ ...base, nextRow: 1_000_000 }, 3000).state.gapM + C.stumbleLossM - 0.5);
  });
  it('steering into a lane picks up bags there, up to the limit', () => {
    const base = createRun(1, 'normal');
    const x = runnerX(base);
    const bag = (id: number, dx: number) => ({ id, kind: 'bag' as const, x: x + dx, lane: 1 as Lane, spent: false });
    const s = { ...base, nextRow: 1_000_000, items: [bag(1, 12), bag(2, 16), bag(3, 20), bag(4, 24)] };
    expect(run(s, 4000, 0).state.bags).toBe(C.startBags);
    const { state, events } = run(s, 4000, 1);
    expect(state.bags).toBe(C.maxBags);
    expect(events.filter((e) => e.type === 'pickup' && e.full)).toHaveLength(2);
    expect(state.laneZ).toBeCloseTo(C.laneWidthM, 1);
  });
  it('a drink closes the gap', () => {
    const base = { ...createRun(1, 'normal'), gapM: 20, nextRow: 1_000_000 };
    const withDrink = { ...base, items: [{ id: 1, kind: 'drink' as const, x: runnerX(base) + 5, lane: 0 as Lane, spent: false }] };
    expect(run(withDrink, 3000).state.gapM).toBeLessThan(run(base, 3000).state.gapM - C.drinkBoostM + 0.5);
  });
  it('spawns rows ahead, drops them behind, and is deterministic for a seed', () => {
    const path = createTruckPath(77);
    const a = run(createRun(77, 'hard'), 20_000, 0, path);
    const b = run(createRun(77, 'hard'), 20_000, 0, path);
    expect(a.state).toEqual(b.state);
    expect(a.state.items.length).toBeGreaterThan(0);
    const x = runnerX(a.state);
    a.state.items.forEach((it) => expect(it.x).toBeGreaterThan(x - C.despawnBehindM));
  });
  it.each(DIFFICULTIES)('%s: harder modes have a smaller hopper and outcome carries the stats', (d) => {
    expect(dimsFor(d).openEnd).toBeLessThanOrEqual(dimsFor('normal').openEnd);
    const s = run(createRun(3, d), 5000).state;
    const o = toOutcome(s, { difficulty: d, seed: 3, challenge: null });
    expect(o.score).toBe(Math.round(s.score));
    expect(o.distanceM).toBeGreaterThan(20);
    expect(o.durationSec).toBeCloseTo(5, 0);
  });
  it('stars follow the score thresholds', () => {
    const [one, two, three] = C.starThresholds;
    expect([0, one, two, three].map(starsFor)).toEqual([0, 1, 2, 3]);
  });
});
