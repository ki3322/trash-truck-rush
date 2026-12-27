import type { App } from '../app/App';
import { ScreenBase } from '../app/ScreenBase';
import { DIFFICULTY_CONFIG } from '../config/difficultyConfig';
import { DISCLAIMER, HOW_TO_PLAY } from '../config/texts';
import { track } from '../systems/AnalyticsSystem';
import { audio } from '../systems/AudioSystem';
import { challengeHeadline } from '../systems/ChallengeSystem';
import { gameFlow } from '../systems/GameFlow';
import { haptic, hapticsSupported, setHapticsEnabled } from '../systems/Haptics';
import { withSound, withVibration } from '../systems/StorageSystem';
import { getDifficulty, getPendingChallenge, getSave, setDifficulty, setPendingChallenge, updateSave } from '../state';
import { MenuStage } from '../three/MenuStage';
import { DIFFICULTIES, type Difficulty, type RunSetup } from '../types';
import { button, formatNumber, h, showOverlay } from '../ui/dom';
import { randomSeed } from '../utils/rng';

const START_KEY_ARM_MS = 400;
const soundLabel = (on: boolean): string => (on ? '🔊 音效開' : '🔇 音效關');
const vibrationLabel = (on: boolean): string => (on ? '📳 震動開' : '📴 震動關');

/** Title screen over the live 3D street. */
export class MenuScreen extends ScreenBase {
  private readonly diffButtons = new Map<Difficulty, HTMLButtonElement>();
  private readonly diffInfo = h('div', 'diff-info outline-dark');
  /** The friend-challenge card, while one is pending (read by automated tests). */
  challengePanel: HTMLElement | null = null;

  constructor(app: App) {
    super(app, 'menu');
    audio.stopMusic();
    this.mountStage(() => new MenuStage());

    const diffRow = h('div', 'row', DIFFICULTIES.map((d) => {
      const b = button(DIFFICULTY_CONFIG[d].label, 'btn-diff', () => this.selectDifficulty(d));
      this.diffButtons.set(d, b);
      return b;
    }));
    this.el.append(
      h('h1', 'menu-title outline-light', '垃圾車來了！'),
      h('div', 'menu-subtitle outline-light', '台灣人的極限運動'),
      h('div', 'menu-en outline-light', 'Trash Truck Rush Taiwan'),
      this.buildToggles(),
      h('div', 'spacer'),
      button('開始追垃圾車', 'btn-orange btn-start', () => this.startGame()),
      this.diffInfo,
      diffRow,
      h('div', 'row', [
        button('遊戲玩法', 'btn-white btn-half', () => showOverlay(this.el, '遊戲玩法', HOW_TO_PLAY)),
        button('最佳紀錄', 'btn-white btn-half', () => this.showRecords()),
      ]),
      h('div', 'disclaimer', DISCLAIMER),
    );
    this.refreshDifficulty();
    if (getPendingChallenge()) this.showChallenge();
    this.onKey(['Enter', 'NumpadEnter'], () => this.startGame(), START_KEY_ARM_MS);
  }

  private buildToggles(): HTMLElement {
    const sound = button(soundLabel(getSave().sound), 'btn-white btn-toggle', () => {
      audio.unlock();
      const on = !getSave().sound;
      updateSave((s) => withSound(s, on));
      audio.setEnabled(on);
      sound.textContent = soundLabel(on);
    });
    const toggles = h('div', 'toggles', [sound]);
    // iOS Safari can't vibrate: don't show a dead toggle.
    if (hapticsSupported()) {
      const vibration = button(vibrationLabel(getSave().vibration), 'btn-white btn-toggle', () => {
        const on = !getSave().vibration;
        updateSave((s) => withVibration(s, on));
        setHapticsEnabled(on);
        if (on) haptic('go');
        vibration.textContent = vibrationLabel(on);
      });
      toggles.append(vibration);
    }
    return toggles;
  }

  selectDifficulty(d: Difficulty): void {
    if (getPendingChallenge()) return; // a challenge locks the difficulty
    setDifficulty(d);
    this.refreshDifficulty();
    track('select_difficulty', { difficulty: d });
  }

  private refreshDifficulty(): void {
    const current = getDifficulty();
    this.diffButtons.forEach((b, d) => b.classList.toggle('selected', d === current));
    const best = getSave().best[current].bestScore;
    this.diffInfo.textContent = `${DIFFICULTY_CONFIG[current].description}${best > 0 ? `　🏆 ${formatNumber(best)}` : ''}`;
  }

  private showRecords(): void {
    const save = getSave();
    const lines = DIFFICULTIES.flatMap((d) => {
      const b = save.best[d];
      return [
        `【${DIFFICULTY_CONFIG[d].label}】最高分 ${formatNumber(b.bestScore)}`,
        `　最遠 ${b.bestDistanceM} 公尺・最多 ${b.bestDelivered} 袋・最高連中 ${b.bestCombo}`,
      ];
    });
    showOverlay(this.el, '最佳紀錄', [...lines, `總遊玩 ${save.stats.plays} 次・一共送了 ${save.stats.delivered} 袋垃圾上車`]);
  }

  private showChallenge(): void {
    const c = getPendingChallenge();
    if (!c) return;
    const decline = (): void => {
      setPendingChallenge(null);
      this.challengePanel?.remove();
      this.challengePanel = null;
      this.refreshDifficulty();
    };
    this.challengePanel = h('div', 'challenge', [
      h('div', 'challenge-head', '📣 好友挑戰！'),
      h('p', '', challengeHeadline(c)),
      h('p', '', `${DIFFICULTY_CONFIG[c.difficulty].label}模式・同一條路線`),
      h('p', '', '你有辦法打敗他嗎？'),
      h('div', 'row', [button('接受挑戰', 'btn-orange btn-accept', () => this.startGame()), button('自己玩', 'btn-white btn-decline', decline)]),
    ]);
    this.el.append(this.challengePanel);
  }

  startGame(): void {
    if (gameFlow.state !== 'menu') return;
    audio.unlock();
    const challenge = getPendingChallenge();
    const setup: RunSetup = {
      difficulty: challenge ? challenge.difficulty : getDifficulty(),
      seed: challenge ? challenge.seed : randomSeed(),
      challenge,
    };
    track('game_start', { difficulty: setup.difficulty, challenge: challenge !== null });
    gameFlow.go('intro');
    this.app.go('intro', setup);
  }
}
