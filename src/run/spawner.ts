import { RUN_CONFIG } from '../config/runConfig';
import { createRng, pick, shuffle } from '../utils/rng';
import { LANES, type Lane } from './truckPath';

export type ObstacleKind = 'scooter' | 'cabinet' | 'granny';
export type PickupKind = 'bag' | 'drink';
export type ItemKind = ObstacleKind | PickupKind;

export const OBSTACLE_KINDS: readonly ObstacleKind[] = ['scooter', 'cabinet', 'granny'];

export interface RoadItem {
  readonly id: number;
  readonly kind: ItemKind;
  readonly x: number;
  readonly lane: Lane;
  /** Picked up or already bumped into: can't affect the runner again. */
  readonly spent: boolean;
}

export function isObstacle(kind: ItemKind): kind is ObstacleKind {
  return (OBSTACLE_KINDS as readonly string[]).includes(kind);
}

export function rowX(index: number): number {
  return RUN_CONFIG.firstRowM + index * RUN_CONFIG.rowSpacingM;
}

const ITEMS_PER_ROW = 4;
/** An obstacle may not sit this close (in lanes) to where the truck drives. */
const TRUCK_CLEARANCE_LANES = 0.75;
const BAG_CHANCE = 0.4;
const DRINK_CHANCE = 0.07;

function obstacleCount(level: number, roll: number): number {
  const none = Math.max(0.1, 0.45 - 0.05 * level);
  const two = Math.min(0.6, 0.08 + 0.07 * level);
  if (roll < none) return 0;
  return roll > 1 - two ? 2 : 1;
}

/**
 * Items for one row of the road. Deterministic for (seed, index), never puts
 * an obstacle in the truck's way, and always leaves a lane open.
 */
export function rowItems(seed: number, index: number, level: number, truckLane: number): RoadItem[] {
  const rng = createRng((seed ^ Math.imul(index + 1, 0x9e3779b1)) >>> 0);
  const x = rowX(index);
  const allowed = shuffle(rng, LANES.filter((l) => Math.abs(l - truckLane) >= TRUCK_CLEARANCE_LANES));
  const count = Math.min(obstacleCount(level, rng()), allowed.length, LANES.length - 1);
  const obstacleLanes = allowed.slice(0, count);
  const items: RoadItem[] = obstacleLanes.map((lane, k) => ({
    id: index * ITEMS_PER_ROW + k, kind: pick(rng, OBSTACLE_KINDS), x, lane, spent: false,
  }));

  const open = LANES.filter((l) => !obstacleLanes.includes(l));
  const roll = rng();
  const kind: PickupKind | null = roll < DRINK_CHANCE ? 'drink' : roll < DRINK_CHANCE + BAG_CHANCE ? 'bag' : null;
  if (kind && open.length > 0) {
    // Lure the runner away from the safe spot right behind the truck.
    const away = open.filter((l) => l !== Math.round(truckLane));
    const lane = away.length > 0 && rng() < 0.7 ? pick(rng, away) : pick(rng, open);
    items.push({ id: index * ITEMS_PER_ROW + ITEMS_PER_ROW - 1, kind, x, lane, spent: false });
  }
  return items;
}
