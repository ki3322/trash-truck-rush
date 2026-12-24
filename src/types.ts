export type Difficulty = 'normal' | 'hard' | 'hell';

export const DIFFICULTIES: readonly Difficulty[] = ['normal', 'hard', 'hell'];

export interface Challenge {
  readonly version: number;
  readonly difficulty: Difficulty;
  readonly seed: number;
  readonly targetScore: number;
  /** How long the friend kept up with the truck, in seconds (null if unknown). */
  readonly targetTimeSec: number | null;
}

export interface RunSetup {
  readonly difficulty: Difficulty;
  readonly seed: number;
  readonly challenge: Challenge | null;
}

/** Everything the result screen, titles, sharing and records need about a finished run. */
export interface RunOutcome {
  readonly setup: RunSetup;
  readonly score: number;
  readonly delivered: number;
  readonly perfects: number;
  readonly bankShots: number;
  readonly maxCombo: number;
  readonly longestShotM: number;
  readonly distanceM: number;
  readonly durationSec: number;
  readonly stumbles: number;
  readonly throws: number;
}
