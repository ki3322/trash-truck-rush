import { DIFFICULTY_CONFIG } from '../config/difficultyConfig';
import { RUN_CONFIG } from '../config/runConfig';
import type { Difficulty, RunOutcome, RunSetup } from '../types';
import { launch, stepFlight, type Aim, type Flight, type MissKind } from './flight';
import { truckDims, type TruckDims } from './geometry';
import { isObstacle, rowItems, rowX, type ObstacleKind, type PickupKind, type RoadItem } from './spawner';
import type { Lane, TruckPath } from './truckPath';

/** The whole first-person run. Immutable: every step returns a new state. */
export interface RunState {
  readonly seed: number;
  readonly difficulty: Difficulty;
  readonly timeMs: number;
  readonly truckX: number;
  /** Runner → truck rear, in metres. */
  readonly gapM: number;
  /** Runner's sideways position (m). */
  readonly laneZ: number;
  /** Metres still to gain on (positive) or lose to (negative) the truck. */
  readonly surgeM: number;
  readonly invulnUntilMs: number;
  readonly reloadUntilMs: number;
  readonly bags: number;
  readonly items: readonly RoadItem[];
  readonly nextRow: number;
  readonly flight: Flight | null;
  /** Gap when the bag in the air was thrown (for the distance bonus). */
  readonly flightGapM: number;
  readonly score: number;
  readonly delivered: number;
  readonly perfects: number;
  readonly bankShots: number;
  readonly combo: number;
  readonly maxCombo: number;
  readonly longestShotM: number;
  readonly stumbles: number;
  readonly throws: number;
  readonly over: boolean;
}

export type RunEvent =
  | { readonly type: 'pickup'; readonly kind: PickupKind; readonly full: boolean }
  | { readonly type: 'stumble'; readonly kind: ObstacleKind }
  | { readonly type: 'bounce' }
  | { readonly type: 'hit'; readonly perfect: boolean; readonly bank: boolean; readonly shotM: number; readonly points: number; readonly combo: number }
  | { readonly type: 'miss'; readonly kind: MissKind }
  | { readonly type: 'escaped' };

export interface StepResult {
  readonly state: RunState;
  readonly events: readonly RunEvent[];
}

const C = RUN_CONFIG;
/** Points for a bag picked up when the hands are already full. */
const SPARE_BAG_POINTS = 30;

export function createRun(seed: number, difficulty: Difficulty): RunState {
  return {
    seed,
    difficulty,
    timeMs: 0,
    truckX: C.startGapM,
    gapM: C.startGapM,
    laneZ: 0,
    surgeM: 0,
    invulnUntilMs: 0,
    reloadUntilMs: 0,
    bags: C.startBags,
    items: [],
    nextRow: 0,
    flight: null,
    flightGapM: 0,
    score: 0,
    delivered: 0,
    perfects: 0,
    bankShots: 0,
    combo: 0,
    maxCombo: 0,
    longestShotM: 0,
    stumbles: 0,
    throws: 0,
    over: false,
  };
}

export function runnerX(s: RunState): number {
  return s.truckX - s.gapM;
}

export function truckSpeed(s: RunState): number {
  const d = DIFFICULTY_CONFIG[s.difficulty];
  return Math.min(d.maxSpeed, d.startSpeed + (d.accel * s.timeMs) / 1000);
}

export function comboMultiplier(combo: number): number {
  return Math.min(C.comboMaxMultiplier, 1 + combo * C.comboStep);
}

export function dimsFor(difficulty: Difficulty): TruckDims {
  return truckDims(DIFFICULTY_CONFIG[difficulty].openingWidth);
}

export function nearestLane(laneZ: number): Lane {
  return Math.max(-1, Math.min(1, Math.round(laneZ / C.laneWidthM))) as Lane;
}

export function canThrow(s: RunState): boolean {
  return !s.over && s.flight === null && s.bags > 0 && s.timeMs >= s.reloadUntilMs;
}

/** Throw the bag in hand; no-op when there is none or one is already in the air. */
export function throwBag(s: RunState, aim: Aim): RunState {
  if (!canThrow(s)) return s;
  return {
    ...s,
    bags: s.bags - 1,
    throws: s.throws + 1,
    flight: launch(s.gapM, s.laneZ, aim, dimsFor(s.difficulty)),
    flightGapM: s.gapM,
  };
}

function level(s: RunState, distanceM: number): number {
  const base = DIFFICULTY_CONFIG[s.difficulty].startLevel;
  return Math.min(C.maxLevel, base + Math.floor(Math.max(0, distanceM) / C.levelLengthM));
}

/** Move the truck and the runner, and settle how far apart they are. */
function advance(s: RunState, targetLane: Lane, dt: number): RunState {
  const d = DIFFICULTY_CONFIG[s.difficulty];
  const timeMs = s.timeMs + dt * 1000;
  const lag = d.lagMps + (d.lagGrowthPerMin * timeMs) / 60000;
  const surgeStep = Math.sign(s.surgeM) * Math.min(Math.abs(s.surgeM), C.surgeRateMps * dt);
  const gapM = Math.max(C.minGapM, s.gapM + lag * dt - surgeStep);
  const truckX = s.truckX + truckSpeed(s) * dt;
  const ran = Math.max(0, truckX - gapM - runnerX(s));
  const targetZ = targetLane * C.laneWidthM;
  return {
    ...s,
    timeMs,
    truckX,
    gapM,
    surgeM: s.surgeM - surgeStep,
    laneZ: s.laneZ + (targetZ - s.laneZ) * Math.min(1, C.laneChangeRate * dt),
    score: s.score + ran * C.pointsPerMeter,
  };
}

function spawnAndCull(s: RunState, path: TruckPath): RunState {
  const x = runnerX(s);
  let nextRow = s.nextRow;
  const fresh: RoadItem[] = [];
  while (rowX(nextRow) < x + C.spawnAheadM) {
    const rx = rowX(nextRow);
    fresh.push(...rowItems(s.seed, nextRow, level(s, rx - C.startGapM), path(rx)));
    nextRow += 1;
  }
  const kept = s.items.filter((it) => it.x > x - C.despawnBehindM);
  if (fresh.length === 0 && kept.length === s.items.length) return s;
  return { ...s, items: [...kept, ...fresh], nextRow };
}

function touchItems(s: RunState, events: RunEvent[]): RunState {
  const x = runnerX(s);
  const lane = nearestLane(s.laneZ);
  const touched = s.items.filter((it) => !it.spent && it.lane === lane && Math.abs(it.x - x) <= C.itemReachM);
  if (touched.length === 0) return s;
  let next = s;
  for (const it of touched) {
    if (it.kind === 'bag') {
      const full = next.bags >= C.maxBags;
      next = full ? { ...next, score: next.score + SPARE_BAG_POINTS } : { ...next, bags: next.bags + 1 };
      events.push({ type: 'pickup', kind: 'bag', full });
    } else if (it.kind === 'drink') {
      next = { ...next, surgeM: next.surgeM + C.drinkBoostM };
      events.push({ type: 'pickup', kind: 'drink', full: false });
    } else if (isObstacle(it.kind) && next.timeMs >= next.invulnUntilMs) {
      next = {
        ...next,
        surgeM: next.surgeM - C.stumbleLossM,
        invulnUntilMs: next.timeMs + C.stumbleInvulnMs,
        combo: 0,
        stumbles: next.stumbles + 1,
      };
      events.push({ type: 'stumble', kind: it.kind });
    }
  }
  const ids = new Set(touched.map((it) => it.id));
  return { ...next, items: next.items.map((it) => (ids.has(it.id) ? { ...it, spent: true } : it)) };
}

function flyBag(s: RunState, path: TruckPath, dt: number, events: RunEvent[]): RunState {
  if (!s.flight) return s;
  const dims = dimsFor(s.difficulty);
  const truckZ = path(s.truckX) * C.laneWidthM;
  const steps = Math.max(1, Math.round(dt / C.simDt));
  let flight = s.flight;
  for (let i = 0; i < steps; i++) {
    const r = stepFlight(flight, truckZ, dims, dt / steps);
    flight = r.flight;
    if (r.kind === 'flying') {
      if (r.bounced) events.push({ type: 'bounce' });
      continue;
    }
    const landed = { ...s, flight: null, reloadUntilMs: s.timeMs + C.reloadMs };
    if (r.kind === 'miss') {
      events.push({ type: 'miss', kind: r.miss });
      return { ...landed, combo: 0 };
    }
    const bank = flight.bounces > 0;
    const shotM = Math.round(s.flightGapM * 10) / 10;
    const base = (C.deliverBase + C.pointsPerShotMeter * shotM) * (r.perfect ? C.perfectMultiplier : 1);
    const points = Math.round(base * comboMultiplier(s.combo)) + (bank ? C.bankShotBonus : 0);
    const combo = s.combo + 1;
    events.push({ type: 'hit', perfect: r.perfect, bank, shotM, points, combo });
    return {
      ...landed,
      score: s.score + points,
      delivered: s.delivered + 1,
      perfects: s.perfects + (r.perfect ? 1 : 0),
      bankShots: s.bankShots + (bank ? 1 : 0),
      combo,
      maxCombo: Math.max(s.maxCombo, combo),
      longestShotM: Math.max(s.longestShotM, shotM),
      surgeM: s.surgeM + (r.perfect ? C.perfectBoostM : C.deliverBoostM),
    };
  }
  return { ...s, flight };
}

/** Advance the run by `dtMs`. `targetLane` is the lane the player is steering to. */
export function stepRun(s: RunState, targetLane: Lane, dtMs: number, path: TruckPath): StepResult {
  if (s.over) return { state: s, events: [] };
  const dt = dtMs / 1000;
  const events: RunEvent[] = [];
  let next = advance(s, targetLane, dt);
  next = spawnAndCull(next, path);
  next = touchItems(next, events);
  next = flyBag(next, path, dt, events);
  if (next.gapM >= C.maxGapM) {
    events.push({ type: 'escaped' });
    next = { ...next, over: true };
  }
  return { state: next, events };
}

export function toOutcome(s: RunState, setup: RunSetup): RunOutcome {
  return {
    setup,
    score: Math.round(s.score),
    delivered: s.delivered,
    perfects: s.perfects,
    bankShots: s.bankShots,
    maxCombo: s.maxCombo,
    longestShotM: s.longestShotM,
    distanceM: Math.max(0, Math.round(runnerX(s))),
    durationSec: Math.round(s.timeMs / 100) / 10,
    stumbles: s.stumbles,
    throws: s.throws,
  };
}

/** 0–3 stars from the final score. */
export function starsFor(score: number): number {
  return C.starThresholds.filter((t) => score >= t).length;
}
