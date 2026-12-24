import { RUN_CONFIG } from '../config/runConfig';
import { createRng } from '../utils/rng';

export type Lane = -1 | 0 | 1;
export const LANES: readonly Lane[] = [-1, 0, 1];

/** Lane (fractional while changing) the truck is in at distance x. */
export type TruckPath = (x: number) => number;

interface Segment {
  readonly startX: number;
  readonly lane: Lane;
}

function smoothstep(t: number): number {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
}

/**
 * The truck weaves between lanes along a route fixed by the seed, so a
 * challenge link replays the same road. Segments are generated lazily.
 */
export function createTruckPath(seed: number): TruckPath {
  const c = RUN_CONFIG;
  const rng = createRng(seed ^ 0x51ed270b);
  const segments: Segment[] = [{ startX: -Infinity, lane: 0 }];
  let nextStart = c.truckSegmentMaxM;

  const extendTo = (x: number): void => {
    while (nextStart <= x) {
      const prev = segments[segments.length - 1].lane;
      const lane: Lane = prev === 0 ? (rng() < 0.5 ? -1 : 1) : 0;
      segments.push({ startX: nextStart, lane });
      nextStart += c.truckSegmentMinM + rng() * (c.truckSegmentMaxM - c.truckSegmentMinM);
    }
  };

  return (x: number): number => {
    extendTo(x);
    let i = segments.length - 1;
    while (i > 0 && segments[i].startX > x) i -= 1;
    const cur = segments[i];
    if (i === 0) return cur.lane;
    const prev = segments[i - 1];
    return prev.lane + (cur.lane - prev.lane) * smoothstep((x - cur.startX) / c.truckLaneBlendM);
  };
}
