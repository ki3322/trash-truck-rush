import type { Difficulty } from '../types';

export interface DifficultySettings {
  readonly label: string;
  readonly code: string;
  readonly description: string;
  /** Truck speed at the start and its cap (m/s). */
  readonly startSpeed: number;
  readonly maxSpeed: number;
  /** Speed gained per second of play. */
  readonly accel: number;
  /** How fast the truck pulls away on its own, at the start and per minute of play (m/s). */
  readonly lagMps: number;
  readonly lagGrowthPerMin: number;
  /** Item generator starts this many levels in. */
  readonly startLevel: number;
  /** Hopper opening length along the truck (px at pxPerMeter). */
  readonly openingWidth: number;
}

export const DIFFICULTY_CONFIG: Readonly<Record<Difficulty, DifficultySettings>> = {
  normal: {
    label: '普通',
    code: 'n',
    description: '垃圾車慢慢開・投入口大',
    startSpeed: 7,
    maxSpeed: 12,
    accel: 0.05,
    lagMps: 0.45,
    lagGrowthPerMin: 0.35,
    startLevel: 0,
    openingWidth: 120,
  },
  hard: {
    label: '困難',
    code: 'h',
    description: '垃圾車快・障礙多',
    startSpeed: 8.5,
    maxSpeed: 14,
    accel: 0.07,
    lagMps: 0.65,
    lagGrowthPerMin: 0.45,
    startLevel: 2,
    openingWidth: 96,
  },
  hell: {
    label: '地獄',
    code: 'x',
    description: '垃圾車狂飆・投入口小',
    startSpeed: 10,
    maxSpeed: 16,
    accel: 0.09,
    lagMps: 0.9,
    lagGrowthPerMin: 0.55,
    startLevel: 4,
    openingWidth: 76,
  },
};

export function difficultyFromCode(code: string): Difficulty | null {
  const entry = (Object.keys(DIFFICULTY_CONFIG) as Difficulty[]).find(
    (d) => DIFFICULTY_CONFIG[d].code === code,
  );
  return entry ?? null;
}
