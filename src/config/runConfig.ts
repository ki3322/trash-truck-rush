/**
 * Tuning for the first-person chase. Distances are world metres (the cartoon
 * world is roughly 1.6× life size, so a "metre" here is generous).
 */
export const RUN_CONFIG = {
  countdownSec: 3,

  // ── Lanes & movement ─────────────────────────────────────
  laneWidthM: 2.6,
  /** Higher = snappier lane changes (1/s). */
  laneChangeRate: 11,
  eyeHeightM: 2.25,

  // ── Keeping up with the truck ────────────────────────────
  startGapM: 9,
  minGapM: 5,
  /** Further than this and the truck has got away. */
  maxGapM: 32,
  /** Gap at which the HUD starts warning. */
  dangerGapM: 24,
  /** How fast a boost closes / a stumble opens the gap (m/s). */
  surgeRateMps: 7,
  deliverBoostM: 5,
  perfectBoostM: 7,
  drinkBoostM: 8,
  stumbleLossM: 4.5,
  stumbleInvulnMs: 1100,

  // ── Bags ─────────────────────────────────────────────────
  startBags: 3,
  maxBags: 5,
  reloadMs: 320,

  // ── Road items ───────────────────────────────────────────
  rowSpacingM: 11,
  firstRowM: 30,
  spawnAheadM: 90,
  despawnBehindM: 8,
  /** Half length of the zone in which an item touches the runner (m). */
  itemReachM: 1.1,
  /** Distance run per difficulty step of the item generator (m). */
  levelLengthM: 160,
  maxLevel: 8,

  // ── Truck path ───────────────────────────────────────────
  truckSegmentMinM: 45,
  truckSegmentMaxM: 80,
  truckLaneBlendM: 10,

  // ── Throwing ─────────────────────────────────────────────
  gravity: 20,
  throwAngleDeg: 50,
  releaseHeightM: 2.0,
  /** Drag power 0..1 maps to a throw of (distance to the hopper) × (min..max). Mid power = the hopper. */
  rangeMinRatio: 0.5,
  rangeMaxRatio: 1.5,
  /** Lateral aim reachable by dragging sideways (m each way). */
  aimMaxLateralM: 3.2,
  /** Range within this of the hopper snaps onto it (m, plus a share of the gap). */
  assistBaseM: 0.9,
  assistPerGap: 0.08,
  perfectZoneRatio: 0.4,
  maxBounces: 2,
  roofRestitution: 0.45,
  wallRestitution: 0.4,
  maxFlightSec: 5,
  simDt: 1 / 120,
  /** Keyboard: seconds for Space to sweep power from 0 to 1. */
  keyChargeSec: 0.9,

  // ── Scoring ──────────────────────────────────────────────
  pointsPerMeter: 1,
  deliverBase: 100,
  pointsPerShotMeter: 10,
  perfectMultiplier: 1.5,
  bankShotBonus: 150,
  comboStep: 0.25,
  comboMaxMultiplier: 5,
  /** Minimum score for 1, 2 and 3 stars. */
  starThresholds: [1500, 5000, 12000],
  longShotM: 18,
  /** Thresholds for the result-screen titles. */
  titles: { godScore: 12000, godPerfects: 5, comboStreak: 8, bankShots: 2, marathonM: 600, bumperStumbles: 4, neighborDelivered: 3 },
} as const;

export type RunConfig = typeof RUN_CONFIG;
