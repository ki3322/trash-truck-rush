import { z } from 'zod';
import type { Difficulty, RunOutcome } from '../types';

export const SAVE_KEY = 'trash-truck-rush.save';
export const SAVE_VERSION = 2;

const bestSchema = z.object({
  bestScore: z.number().int().nonnegative(),
  bestDistanceM: z.number().nonnegative(),
  bestDelivered: z.number().int().nonnegative(),
  bestCombo: z.number().int().nonnegative(),
});

const saveSchema = z.object({
  version: z.literal(SAVE_VERSION),
  sound: z.boolean(),
  vibration: z.boolean().default(true),
  tutorialSeen: z.boolean().default(false),
  stats: z.object({
    plays: z.number().int().nonnegative(),
    delivered: z.number().int().nonnegative(),
  }),
  best: z.object({ normal: bestSchema, hard: bestSchema, hell: bestSchema }),
});

/** Settings worth keeping from a save written by an older version of the game. */
const legacySettingsSchema = z.object({ sound: z.boolean(), vibration: z.boolean().default(true) });

export type BestRecord = z.infer<typeof bestSchema>;
export type SaveData = z.infer<typeof saveSchema>;

const EMPTY_BEST: BestRecord = { bestScore: 0, bestDistanceM: 0, bestDelivered: 0, bestCombo: 0 };

export function createDefaultSave(): SaveData {
  return {
    version: SAVE_VERSION,
    sound: true,
    vibration: true,
    tutorialSeen: false,
    stats: { plays: 0, delivered: 0 },
    best: { normal: { ...EMPTY_BEST }, hard: { ...EMPTY_BEST }, hell: { ...EMPTY_BEST } },
  };
}

/**
 * Parse untrusted JSON from storage; anything invalid falls back to defaults.
 * Records from the older (stairs + single throw) game are not comparable, so
 * only the sound and vibration settings carry over from them.
 */
export function parseSave(raw: string | null): SaveData {
  if (!raw) return createDefaultSave();
  try {
    const json: unknown = JSON.parse(raw);
    const result = saveSchema.safeParse(json);
    if (result.success) return result.data;
    const legacy = legacySettingsSchema.safeParse(json);
    return legacy.success ? { ...createDefaultSave(), ...legacy.data } : createDefaultSave();
  } catch {
    return createDefaultSave();
  }
}

export function applyOutcome(save: SaveData, outcome: RunOutcome): SaveData {
  const d: Difficulty = outcome.setup.difficulty;
  const prev = save.best[d];
  return {
    ...save,
    stats: { plays: save.stats.plays + 1, delivered: save.stats.delivered + outcome.delivered },
    best: {
      ...save.best,
      [d]: {
        bestScore: Math.max(prev.bestScore, Math.round(outcome.score)),
        bestDistanceM: Math.max(prev.bestDistanceM, outcome.distanceM),
        bestDelivered: Math.max(prev.bestDelivered, outcome.delivered),
        bestCombo: Math.max(prev.bestCombo, outcome.maxCombo),
      },
    },
  };
}

export function withSound(save: SaveData, sound: boolean): SaveData {
  return { ...save, sound };
}

export function withVibration(save: SaveData, vibration: boolean): SaveData {
  return { ...save, vibration };
}

export function withTutorialSeen(save: SaveData): SaveData {
  return { ...save, tutorialSeen: true };
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** Wraps localStorage; if unavailable (private mode, blocked), keeps data in memory. */
export class StorageSystem {
  private memory: string | null = null;

  constructor(private readonly storage: StorageLike | null) {}

  static fromWindow(): StorageSystem {
    try {
      const s = window.localStorage;
      const probe = '__ttr_probe__';
      s.setItem(probe, '1');
      s.removeItem(probe);
      return new StorageSystem(s);
    } catch {
      return new StorageSystem(null);
    }
  }

  load(): SaveData {
    try {
      return parseSave(this.storage ? this.storage.getItem(SAVE_KEY) : this.memory);
    } catch {
      return parseSave(this.memory);
    }
  }

  save(data: SaveData): boolean {
    const json = JSON.stringify(data);
    this.memory = json;
    if (!this.storage) return false;
    try {
      this.storage.setItem(SAVE_KEY, json);
      return true;
    } catch {
      return false;
    }
  }
}
