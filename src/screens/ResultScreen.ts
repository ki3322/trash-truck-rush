import type { App } from '../app/App';
import { ScreenBase } from '../app/ScreenBase';
import { DIFFICULTY_CONFIG } from '../config/difficultyConfig';
import { GAME_CONFIG } from '../config/gameConfig';
import { RESULT_HEADLINES, resultLine } from '../config/texts';
import { starsFor } from '../run/model';
import { track } from '../systems/AnalyticsSystem';
import { audio } from '../systems/AudioSystem';
import { buildChallengeUrl } from '../systems/ChallengeSystem';
import { gameFlow } from '../systems/GameFlow';
import { canvasToBlob, renderShareCanvas } from '../systems/ShareImage';
import { buildShareText, copyText, downloadBlob, shareToThreads, type ShareSummary } from '../systems/ShareSystem';
import { applyOutcome } from '../systems/StorageSystem';
import { getTitle } from '../systems/TitleSystem';
import { gameBaseUrl, getSave, updateSave } from '../state';
import { ResultStage } from '../three/ResultStage';
import type { RunOutcome, RunSetup } from '../types';
import { button, formatNumber, h, toast } from '../ui/dom';
import { randomSeed } from '../utils/rng';

const MAX_STARS = 3;
const STAR_POP = { firstMs: 300, everyMs: 260 } as const;
const SCORE_COUNT_MS = 900;
/** Armed late so a Space still held from the last throw can't skip the results. */
const RETRY_KEY_ARM_MS = 800;

export class ResultScreen extends ScreenBase {
  /** What is shared and linked for this run (read by automated tests). */
  readonly summary: ShareSummary;
  private readonly scoreEl = h('div', 'card-score', '0');
  private imageBlob: Blob | null = null;
  private leaving = false;

  constructor(app: App, readonly outcome: RunOutcome) {
    super(app, 'result');
    const o = outcome;
    const stars = starsFor(o.score);
    const good = stars > 0;
    const title = getTitle(o);
    const prevBest = getSave().best[o.setup.difficulty].bestScore;
    updateSave((s) => applyOutcome(s, o));
    const challengeUrl = buildChallengeUrl(gameBaseUrl(), {
      version: GAME_CONFIG.version,
      difficulty: o.setup.difficulty,
      seed: o.setup.seed,
      targetScore: o.score,
      targetTimeSec: o.durationSec,
    });
    this.summary = { outcome: o, score: o.score, title, line: resultLine(stars, Math.random), challengeUrl };
    this.trackOutcome();
    void this.prepareImage();

    this.el.classList.add(good ? 'good' : 'bad');
    this.mountStage(() => new ResultStage(good, stars));
    this.el.append(
      h('h1', 'result-headline outline-light', RESULT_HEADLINES[stars]),
      h('div', 'result-sub', `${DIFFICULTY_CONFIG[o.setup.difficulty].label}模式・追了 ${o.distanceM} 公尺・撐了 ${Math.round(o.durationSec)} 秒`),
      this.buildStars(stars),
      h('div', 'result-who', [
        h('div', 'who-title outline-light', `${title.emoji} ${title.name}`),
        h('div', 'who-desc', title.description),
        h('div', 'who-line', `「${this.summary.line}」`),
      ]),
      this.buildCard(o.score > prevBest, prevBest),
      h('div', 'spacer'),
      ...this.buildButtons(good),
    );
    if (good) audio.play('success');
    this.onKey(['Enter', 'NumpadEnter', 'Space'], () => this.retry(), RETRY_KEY_ARM_MS);
  }

  /** Three stars under the headline; earned ones pop in one after another. */
  private buildStars(earned: number): HTMLElement {
    return h('div', 'stars', Array.from({ length: MAX_STARS }, (_, i) => {
      const on = i < earned;
      const star = h('span', on ? 'star on' : 'star', '★');
      if (on) {
        const delay = STAR_POP.firstMs + i * STAR_POP.everyMs;
        star.style.animationDelay = `${delay}ms`;
        this.after(delay, () => audio.play('count'));
      }
      return star;
    }));
  }

  private buildCard(newRecord: boolean, prevBest: number): HTMLElement {
    const o = this.outcome;
    const ch = o.setup.challenge;
    const beat = ch !== null && o.score > ch.targetScore;
    const headline = ch
      ? beat ? `🏅 挑戰成功！贏過朋友的 ${formatNumber(ch.targetScore)} 分` : `挑戰失敗…朋友 ${formatNumber(ch.targetScore)} 分`
      : newRecord || prevBest <= 0 ? '這一趟的成績' : `離最高分還差 ${formatNumber(prevBest - o.score)} 分`;
    const accuracy = o.throws > 0 ? `${Math.round((o.delivered / o.throws) * 100)}%` : '—';
    const rows: readonly (readonly [string, string])[] = [
      ['🗑️ 丟進垃圾車', `${o.delivered} 袋（命中率 ${accuracy}）`],
      ['✨ 完美命中', `${o.perfects} 次`],
      ['🔥 最高連中', `${o.maxCombo} 袋`],
      ['🎯 最遠命中', o.longestShotM > 0 ? `${o.longestShotM.toFixed(1)} 公尺` : '—'],
      ['🎱 反彈進車', `${o.bankShots} 次`],
      ['💥 撞到東西', `${o.stumbles} 次`],
    ];
    return h('div', 'card', [
      newRecord && o.score > 0 && h('div', 'card-record', '新紀錄！'),
      h('div', ch ? (beat ? 'card-head win' : 'card-head lose') : 'card-head', headline),
      ...rows.map(([label, value]) => h('div', 'card-row', [h('span', '', label), h('b', '', value)])),
      h('div', 'card-total', [h('span', '', '最終得分'), this.scoreEl]),
    ]);
  }

  private buildButtons(good: boolean): HTMLElement[] {
    return [
      button('再追一次', 'btn-orange btn-retry', () => this.retry()),
      button(good ? '分享 Threads' : '分享我的慘況', 'btn-ink btn-share', () => void this.share()),
      h('div', 'row', [
        button('下載成績圖片', 'btn-white btn-small', () => void this.download()),
        button('複製挑戰連結', 'btn-white btn-small', () => void this.copyLink()),
      ]),
      button('回首頁', 'btn-grey btn-home', () => this.home()),
    ];
  }

  protected tick(): void {
    const t = Math.min(1, this.elapsed / SCORE_COUNT_MS);
    const eased = 1 - (1 - t) ** 3;
    const shown = formatNumber(this.outcome.score * eased);
    if (this.scoreEl.textContent !== shown) this.scoreEl.textContent = shown;
  }

  private trackOutcome(): void {
    const o = this.outcome;
    const params = { difficulty: o.setup.difficulty, score: o.score, delivered: o.delivered, distance: o.distanceM, max_combo: o.maxCombo };
    track(o.delivered > 0 ? 'game_complete' : 'game_fail', params);
    if (o.setup.challenge) track('challenge_complete', { difficulty: o.setup.difficulty, beat: o.score > o.setup.challenge.targetScore });
  }

  private async prepareImage(): Promise<Blob | null> {
    if (this.imageBlob) return this.imageBlob;
    try {
      this.imageBlob = await canvasToBlob(renderShareCanvas(this.summary));
    } catch {
      this.imageBlob = null;
    }
    return this.imageBlob;
  }

  private async share(): Promise<void> {
    const text = buildShareText(this.summary);
    // Start the clipboard write while we still hold the tap's user activation;
    // opening a tab or share sheet afterwards would make it fail.
    const copied = copyText(text);
    // Use the pre-rendered image so the share call stays inside the tap gesture.
    const result = await shareToThreads(text, this.imageBlob);
    track('share_result', { method: result, score: this.outcome.score });
    if (result === 'opened_threads') {
      toast(this.el, (await copied) ? '已開啟 Threads，文案也複製好了！\n圖片可用「下載成績圖片」附上' : '已開啟 Threads！圖片可用「下載成績圖片」附上');
    } else if (result === 'failed') {
      toast(this.el, (await copied) ? '無法開啟 Threads，已複製分享文案' : '分享失敗，請改用下載圖片');
    }
  }

  private async download(): Promise<void> {
    const blob = await this.prepareImage();
    if (!blob) {
      toast(this.el, '這個瀏覽器無法產生圖片 😢');
      return;
    }
    downloadBlob(blob, `trash-truck-rush-${this.summary.score}.png`);
    track('download_result', { difficulty: this.outcome.setup.difficulty });
    toast(this.el, '成績圖片已下載！');
  }

  private async copyLink(): Promise<void> {
    const ok = await copyText(this.summary.challengeUrl);
    toast(this.el, ok ? '挑戰連結已複製！快傳給朋友 👉' : this.summary.challengeUrl);
  }

  private retry(): void {
    if (this.leaving || !gameFlow.go('run')) return;
    this.leaving = true;
    const o = this.outcome;
    track('retry_game', { difficulty: o.setup.difficulty });
    const setup: RunSetup = {
      difficulty: o.setup.difficulty,
      seed: o.setup.challenge ? o.setup.challenge.seed : randomSeed(),
      challenge: o.setup.challenge,
    };
    this.app.go('run', setup);
  }

  private home(): void {
    if (this.leaving || !gameFlow.go('menu')) return;
    this.leaving = true;
    this.app.go('menu', undefined);
  }
}
