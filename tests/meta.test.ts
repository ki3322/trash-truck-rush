import { describe, expect, it } from 'vitest';
import { GAME_CONFIG } from '../src/config/gameConfig';
import { RUN_CONFIG } from '../src/config/runConfig';
import { RESULT_HEADLINES, resultLine } from '../src/config/texts';
import { aimFromDrag, AIM_INPUT } from '../src/run/aimInput';
import { buildChallengeUrl, challengeFromLocation, challengeHeadline, decodeChallenge, encodeChallenge, MAX_SCORE } from '../src/systems/ChallengeSystem';
import { GameFlow, canTransition, nextState } from '../src/systems/GameFlow';
import { buildShareText, MAX_SHARE_TEXT, threadsIntentUrl, THREADS_INTENT } from '../src/systems/ShareSystem';
import { applyOutcome, createDefaultSave, parseSave, SAVE_VERSION, StorageSystem, withSound, withTutorialSeen, withVibration } from '../src/systems/StorageSystem';
import { ALL_TITLES, getTitle } from '../src/systems/TitleSystem';
import type { Challenge, RunOutcome } from '../src/types';

const T = RUN_CONFIG.titles;

function outcome(over: Partial<RunOutcome> = {}): RunOutcome {
  return {
    setup: { difficulty: 'hard', seed: 12345, challenge: null },
    score: 1200,
    delivered: 4,
    perfects: 1,
    bankShots: 0,
    maxCombo: 3,
    longestShotM: 9.5,
    distanceM: 320,
    durationSec: 41.2,
    stumbles: 1,
    throws: 6,
    ...over,
  };
}

describe('titles', () => {
  const id = (o: Partial<RunOutcome>) => getTitle(outcome(o)).id;
  it('picks the most impressive matching title', () => {
    expect(id({ score: T.godScore, perfects: T.godPerfects, maxCombo: 20 })).toBe('god');
    expect(id({ maxCombo: T.comboStreak })).toBe('combo');
    expect(id({ longestShotM: RUN_CONFIG.longShotM })).toBe('sniper');
    expect(id({ bankShots: T.bankShots })).toBe('bank');
    expect(id({ distanceM: T.marathonM })).toBe('marathon');
    expect(id({ throws: 0, delivered: 0 })).toBe('hoarder');
    expect(id({ delivered: 0 })).toBe('pitcher');
    expect(id({ stumbles: T.bumperStumbles })).toBe('bumper');
    expect(id({})).toBe('neighbor');
    expect(id({ delivered: 1 })).toBe('tomorrow');
  });
  it('has unique ids and non-empty copy', () => {
    expect(new Set(ALL_TITLES.map((t) => t.id)).size).toBe(ALL_TITLES.length);
    ALL_TITLES.forEach((t) => expect(t.name.length * t.emoji.length * t.description.length).toBeGreaterThan(0));
  });
});

describe('result copy', () => {
  it('has a headline and a line for every star count, clamping out-of-range values', () => {
    expect(RESULT_HEADLINES).toHaveLength(RUN_CONFIG.starThresholds.length + 1);
    for (const stars of [-1, 0, 1, 2, 3, 9]) expect(resultLine(stars, () => 0.5).length).toBeGreaterThan(0);
  });
});

describe('save data', () => {
  it('keeps the best of each stat per difficulty without mutating the input', () => {
    const start = createDefaultSave();
    const a = applyOutcome(start, outcome());
    const b = applyOutcome(a, outcome({ score: 800, distanceM: 500, delivered: 2, maxCombo: 5 }));
    expect(start.stats.plays).toBe(0);
    expect(b.stats).toEqual({ plays: 2, delivered: 6 });
    expect(b.best.hard).toEqual({ bestScore: 1200, bestDistanceM: 500, bestDelivered: 4, bestCombo: 5 });
    expect(b.best.normal.bestScore).toBe(0);
  });
  it('round-trips through storage and survives junk', () => {
    const mem = new Map<string, string>();
    const sys = new StorageSystem({ getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => void mem.set(k, v) });
    const data = withTutorialSeen(withVibration(withSound(applyOutcome(createDefaultSave(), outcome()), false), false));
    expect(sys.save(data)).toBe(true);
    expect(sys.load()).toEqual(data);
    for (const junk of [null, '', '{', '[]', '{"version":99}', JSON.stringify({ ...createDefaultSave(), best: { normal: { bestScore: -1 } } })]) {
      expect(parseSave(junk)).toEqual(createDefaultSave());
    }
    expect(new StorageSystem(null).save(data)).toBe(false);
  });
  it('keeps only the settings from a save written by the old game', () => {
    const old = JSON.stringify({ version: 1, sound: false, vibration: false, tutorialSeen: true, stats: { plays: 9, wins: 3, fails: 6 }, best: {} });
    expect(parseSave(old)).toEqual({ ...createDefaultSave(), sound: false, vibration: false });
    expect(parseSave(old).version).toBe(SAVE_VERSION);
  });
});

describe('challenge links', () => {
  const c: Challenge = { version: GAME_CONFIG.version, difficulty: 'hell', seed: 4_000_000_000, targetScore: 123456, targetTimeSec: 187.4 };
  it('round-trips and builds a clean URL', () => {
    expect(decodeChallenge(encodeChallenge(c))).toEqual(c);
    const url = buildChallengeUrl('https://example.com/game/?x=1#frag', c);
    expect(url.startsWith('https://example.com/game/?challenge=')).toBe(true);
    expect(challengeFromLocation(new URL(url).search)).toEqual(c);
    expect(decodeChallenge(encodeChallenge({ ...c, targetTimeSec: null }))?.targetTimeSec).toBeNull();
    expect(decodeChallenge(encodeChallenge({ ...c, targetScore: MAX_SCORE * 10 }))?.targetScore).toBe(MAX_SCORE);
  });
  it('rejects tampered, old-version and malformed codes', () => {
    const code = encodeChallenge(c);
    const bad = [null, '', 'abc', code.replace(/^\d+/, '1'), code.replace('.x.', '.q.'), `${code}.1`, code.replace(/\.\d+\.\d+$/, '.9999999.10'), `${code}<script>`, 'x'.repeat(200)];
    bad.forEach((b) => expect(decodeChallenge(b)).toBeNull());
    expect(challengeFromLocation('?challenge=%E0%A4%A')).toBeNull();
  });
  it('describes the friend in the headline', () => {
    expect(challengeHeadline(c)).toContain('123,456');
    expect(challengeHeadline(c)).toContain('187');
    expect(challengeHeadline({ ...c, targetTimeSec: null })).toContain('123,456');
  });
});

describe('sharing', () => {
  const summary = (o: RunOutcome) => ({ outcome: o, score: o.score, title: getTitle(o), line: '台灣人的極限運動！', challengeUrl: 'https://example.com/?challenge=2.h.abc.1200.412' });
  it('summarises the run and stays within the length limit', () => {
    const text = buildShareText(summary(outcome()));
    for (const part of ['垃圾車來了', '320 公尺', '4 袋', '1,200', 'https://example.com/?challenge=']) expect(text).toContain(part);
    expect(buildShareText(summary(outcome({ delivered: 0, maxCombo: 0, longestShotM: 0 })))).toContain('一袋都沒丟進');
    expect(buildShareText({ ...summary(outcome()), line: '長'.repeat(900) }).length).toBeLessThanOrEqual(MAX_SHARE_TEXT);
  });
  it('encodes the Threads intent', () => {
    const url = threadsIntentUrl('你好 & 再見');
    expect(url.startsWith(`${THREADS_INTENT}?text=`)).toBe(true);
    expect(new URL(url).searchParams.get('text')).toBe('你好 & 再見');
  });
});

describe('game flow', () => {
  it('allows the play loop, including instant retry, and refuses jumps', () => {
    const flow = new GameFlow();
    for (const to of ['menu', 'intro', 'run', 'result', 'run', 'result', 'menu'] as const) expect(flow.go(to)).toBe(true);
    expect(flow.go('result')).toBe(false);
    expect(flow.state).toBe('menu');
    expect(canTransition('boot', 'run')).toBe(false);
    expect(() => nextState('menu', 'result')).toThrow();
  });
});

describe('swipe-up aiming', () => {
  it('a tap or a downward drag never arms a throw', () => {
    expect(aimFromDrag(100, 500, 100, 500).armed).toBe(false);
    expect(aimFromDrag(100, 500, 180, 700).armed).toBe(false);
    expect(aimFromDrag(100, 500, 100, 500 - AIM_INPUT.deadZonePx + 1).armed).toBe(false);
  });
  it('power grows with the swipe and sideways movement aims, both clamped', () => {
    const half = aimFromDrag(100, 500, 100, 500 - (AIM_INPUT.deadZonePx + AIM_INPUT.maxPullPx) / 2);
    expect(half.armed).toBe(true);
    expect(half.power).toBeCloseTo(0.5, 5);
    expect(half.lateral).toBe(0);
    const far = aimFromDrag(100, 500, 100 + AIM_INPUT.lateralPx * 3, -2000);
    expect(far.power).toBe(1);
    expect(far.lateral).toBe(1);
    expect(aimFromDrag(100, 500, 100 - AIM_INPUT.lateralPx / 2, 300).lateral).toBeCloseTo(-0.5, 5);
  });
});
