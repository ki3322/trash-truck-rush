import { RUN_CONFIG } from '../config/runConfig';
import type { RunOutcome } from '../types';

export interface Title {
  readonly id: string;
  readonly name: string;
  readonly emoji: string;
  readonly description: string;
}

interface TitleRule {
  readonly title: Title;
  readonly test: (o: RunOutcome) => boolean;
}

const T = RUN_CONFIG.titles;

/** Ordered: the first matching rule wins, so overlapping conditions are unambiguous. */
const RULES: readonly TitleRule[] = [
  {
    title: { id: 'god', name: '垃圾車之神', emoji: '🏆', description: '高分＋多次完美命中' },
    test: (o) => o.score >= T.godScore && o.perfects >= T.godPerfects,
  },
  {
    title: { id: 'combo', name: '連中狂魔', emoji: '🔥', description: `連續命中 ${T.comboStreak} 袋以上` },
    test: (o) => o.maxCombo >= T.comboStreak,
  },
  {
    title: { id: 'sniper', name: '遠距離神射手', emoji: '🎯', description: '從很遠的地方丟進車斗' },
    test: (o) => o.longestShotM >= RUN_CONFIG.longShotM,
  },
  {
    title: { id: 'bank', name: '反彈藝術家', emoji: '🎱', description: '靠反彈把垃圾送進車' },
    test: (o) => o.bankShots >= T.bankShots,
  },
  {
    title: { id: 'marathon', name: '巷口馬拉松選手', emoji: '🏃', description: `追了超過 ${T.marathonM} 公尺` },
    test: (o) => o.distanceM >= T.marathonM,
  },
  {
    title: { id: 'hoarder', name: '垃圾囤積大師', emoji: '🗑️', description: '一袋都沒丟出去' },
    test: (o) => o.throws === 0,
  },
  {
    title: { id: 'pitcher', name: '垃圾袋投手', emoji: '⚾', description: '丟是丟了，但都沒進' },
    test: (o) => o.delivered === 0,
  },
  {
    title: { id: 'bumper', name: '人體碰碰車', emoji: '💥', description: '一路撞東撞西' },
    test: (o) => o.stumbles >= T.bumperStumbles,
  },
  {
    title: { id: 'neighbor', name: '準時倒垃圾的好鄰居', emoji: '🙂', description: '平安把垃圾送上車' },
    test: (o) => o.delivered >= T.neighborDelivered,
  },
  {
    title: { id: 'tomorrow', name: '明天再說大師', emoji: '😴', description: '垃圾車開走了' },
    test: () => true,
  },
];

export function getTitle(o: RunOutcome): Title {
  // The last rule always matches, so find() never returns undefined.
  return (RULES.find((r) => r.test(o)) ?? RULES[RULES.length - 1]).title;
}

export const ALL_TITLES: readonly Title[] = RULES.map((r) => r.title);
