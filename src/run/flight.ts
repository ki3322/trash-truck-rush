import { RUN_CONFIG } from '../config/runConfig';
import type { TruckDims } from './geometry';

/** Thumb input for a throw: power along the drag, lateral aim across it. */
export interface Aim {
  /** 0..1 */
  readonly power: number;
  /** -1..1, sideways aim relative to the runner. */
  readonly lateral: number;
}

/** A bag in the air. `rx` is measured from the truck's rear lip, so the truck's own speed drops out. */
export interface Flight {
  readonly rx: number;
  readonly y: number;
  readonly z: number;
  readonly vx: number;
  readonly vy: number;
  readonly vz: number;
  readonly bounces: number;
  /** Aim was close enough to count as perfect if it also lands centred. */
  readonly perfectEligible: boolean;
  readonly elapsed: number;
}

export type MissKind = 'short' | 'over' | 'side' | 'lost';

export type FlightStep =
  | { readonly kind: 'flying'; readonly flight: Flight; readonly bounced: boolean }
  | { readonly kind: 'hit'; readonly flight: Flight; readonly perfect: boolean }
  | { readonly kind: 'miss'; readonly flight: Flight; readonly miss: MissKind };

/** A bag landing on the roof skids back toward the rear at this speed plus a share of its own. */
const ROOF_KICKBACK_MPS = 1;
const ROOF_KICKBACK_SHARE = 0.15;

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

/** Distance from the runner to the middle of the hopper opening. */
export function hopperRange(gapM: number, dims: TruckDims): number {
  return gapM + (dims.openStart + dims.openEnd) / 2;
}

export function assistRadius(gapM: number): number {
  return RUN_CONFIG.assistBaseM + RUN_CONFIG.assistPerGap * gapM;
}

/** Turn an aim into a launched bag. Ranges close to the hopper snap onto it. */
export function launch(gapM: number, laneZ: number, aim: Aim, dims: TruckDims): Flight {
  const c = RUN_CONFIG;
  const power = clamp(aim.power, 0, 1);
  const target = hopperRange(gapM, dims);
  const wanted = target * (c.rangeMinRatio + (c.rangeMaxRatio - c.rangeMinRatio) * power);
  const assist = assistRadius(gapM);
  const error = wanted - target;
  const snapped = Math.abs(error) <= assist;
  const range = snapped ? target : wanted;

  // Speed that crosses rim height on the way down exactly `range` ahead.
  const theta = (c.throwAngleDeg * Math.PI) / 180;
  const rise = dims.rimY - c.releaseHeightM;
  const cos = Math.cos(theta);
  const speed = Math.sqrt((c.gravity * range * range) / (2 * cos * cos * Math.max(0.2, range * Math.tan(theta) - rise)));
  const vx = speed * cos;
  const aimZ = laneZ + clamp(aim.lateral, -1, 1) * c.aimMaxLateralM;
  return {
    rx: -gapM,
    y: c.releaseHeightM,
    z: laneZ,
    vx,
    vy: speed * Math.sin(theta),
    vz: (aimZ - laneZ) / (range / vx),
    bounces: 0,
    perfectEligible: snapped && Math.abs(error) <= assist * c.perfectZoneRatio,
    elapsed: 0,
  };
}

function missKind(f: Flight, truckZ: number, dims: TruckDims): MissKind {
  if (Math.abs(f.z - truckZ) > dims.halfWidth) return 'side';
  return f.rx < dims.openStart ? 'short' : 'over';
}

/** Advance the bag one step against a truck centred on `truckZ`. */
export function stepFlight(f: Flight, truckZ: number, dims: TruckDims, dt: number = RUN_CONFIG.simDt): FlightStep {
  const c = RUN_CONFIG;
  const vy = f.vy - c.gravity * dt;
  const next: Flight = { ...f, rx: f.rx + f.vx * dt, y: f.y + vy * dt, z: f.z + f.vz * dt, vy, elapsed: f.elapsed + dt };
  const dz = Math.abs(next.z - truckZ);
  const overTruck = dz <= dims.halfWidth;
  const falling = vy < 0;

  // Dropping through the hopper opening.
  if (falling && f.y > dims.rimY && next.y <= dims.rimY && next.rx >= dims.openStart && next.rx <= dims.openEnd && dz <= dims.openHalfWidth) {
    return { kind: 'hit', flight: next, perfect: f.perfectEligible && f.bounces === 0 && dz <= dims.openHalfWidth * c.perfectZoneRatio };
  }
  const canBounce = f.bounces < c.maxBounces;
  // The compactor's rear wall above the hopper: rebounds back toward the opening.
  if (canBounce && overTruck && f.vx > 0 && f.rx < dims.openEnd && next.rx >= dims.openEnd && next.y > dims.rimY && next.y < dims.boxY) {
    return { kind: 'flying', bounced: true, flight: { ...next, rx: dims.openEnd - 0.01, vx: -f.vx * c.wallRestitution, bounces: f.bounces + 1 } };
  }
  // The roof: a hard bounce that can roll the bag back off the rear edge.
  if (canBounce && overTruck && falling && f.y > dims.boxY && next.y <= dims.boxY && next.rx > dims.openEnd && next.rx < dims.boxEnd) {
    return {
      kind: 'flying',
      bounced: true,
      flight: { ...next, y: dims.boxY + 0.01, vy: -vy * c.roofRestitution, vx: -(ROOF_KICKBACK_MPS + Math.abs(f.vx) * ROOF_KICKBACK_SHARE), bounces: f.bounces + 1 },
    };
  }
  if (next.y <= 0) return { kind: 'miss', flight: next, miss: missKind(next, truckZ, dims) };
  if (next.elapsed > c.maxFlightSec) return { kind: 'miss', flight: next, miss: 'lost' };
  return { kind: 'flying', flight: next, bounced: false };
}

export interface Landing {
  readonly kind: 'hit' | 'miss';
  readonly perfect: boolean;
  /** Where the bag first comes down to rim height (or the ground), for the aiming marker. */
  readonly rx: number;
  readonly z: number;
}

/** Fly the throw to its end with the truck holding its lane; used for the aiming marker. */
export function predict(gapM: number, laneZ: number, aim: Aim, truckZ: number, dims: TruckDims): Landing {
  let f = launch(gapM, laneZ, aim, dims);
  let mark: { rx: number; z: number } | null = null;
  for (let i = 0; i < RUN_CONFIG.maxFlightSec / RUN_CONFIG.simDt + 2; i++) {
    const step = stepFlight(f, truckZ, dims);
    if (!mark && step.flight.vy < 0 && step.flight.y <= dims.rimY) mark = { rx: step.flight.rx, z: step.flight.z };
    if (step.kind === 'hit') return { kind: 'hit', perfect: step.perfect, ...(mark ?? step.flight) };
    if (step.kind === 'miss') return { kind: 'miss', perfect: false, ...(mark ?? step.flight) };
    f = step.flight;
  }
  return { kind: 'miss', perfect: false, rx: f.rx, z: f.z };
}
