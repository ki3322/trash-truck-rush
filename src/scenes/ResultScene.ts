import Phaser from 'phaser';
import { GAME_CONFIG } from '../config/gameConfig';
import { DIFFICULTY_CONFIG } from '../config/difficultyConfig';
import { RESULT_HEADLINES, resultLine } from '../config/texts';
import { track } from '../systems/AnalyticsSystem';
import { audio } from '../systems/AudioSystem';
import { buildChallengeUrl } from '../systems/ChallengeSystem';
import { gameFlow } from '../systems/GameFlow';
import { canvasToBlob, renderShareCanvas } from '../systems/ShareImage';
import { buildShareText, copyText, downloadBlob, shareToThreads, type ShareSummary } from '../systems/ShareSystem';
import { starsFor } from '../run/model';
import { applyOutcome } from '../systems/StorageSystem';
import { getTitle } from '../systems/TitleSystem';
import { gameBaseUrl, getSave, updateSave } from '../state';
import type { RunOutcome, RunSetup } from '../types';
import { Button } from '../ui/Button';
import { onKey } from '../ui/keys';
import { ResultStage } from '../three/ResultStage';
import { mountStage } from '../three/stage';
import { paintBackdrop } from '../ui/backdrop';
import { bottomY, centerView, topY } from '../ui/view';
import { toast } from '../ui/Overlay';
import { COLORS, FONT_FAMILY, TEXT } from '../ui/theme';
import { randomSeed } from '../utils/rng';

const MAX_STARS = 3;
/** How strongly the result colours wash over the 3D street. */
const BACKDROP_TINT = 0.45;
/** Score card geometry (design px). */
const CARD = { top: 452, height: 408, rowHeight: 38 } as const;

export class ResultScene extends Phaser.Scene {
  private outcome!: RunOutcome;
  private summary!: ShareSummary;
  private imageBlob: Blob | null = null;
  private leaving = false;

  constructor() {
    super('Result');
  }

  init(outcome: RunOutcome): void {
    this.outcome = outcome;
    this.imageBlob = null;
    this.leaving = false;
  }

  create(): void {
    const o = this.outcome;
    const { width: W } = GAME_CONFIG;
    const stars = starsFor(o.score);
    const good = stars > 0;
    const title = getTitle(o);
    const line = resultLine(stars, Math.random);
    const prevBest = getSave().best[o.setup.difficulty].bestScore;
    updateSave((s) => applyOutcome(s, o));
    const challengeUrl = buildChallengeUrl(gameBaseUrl(), {
      version: GAME_CONFIG.version,
      difficulty: o.setup.difficulty,
      seed: o.setup.seed,
      targetScore: o.score,
      targetTimeSec: o.durationSec,
    });
    this.summary = { outcome: o, score: o.score, title, line, challengeUrl };
    this.trackOutcome();
    void this.prepareImage();

    centerView(this);
    // 3D street behind a warm (or gloomy) wash that keeps the text readable.
    const [c1, c2] = good ? [0xffe680, 0xff9f43] : [0xcfd8e8, 0x7d8fb3];
    const staged = mountStage(this, () => new ResultStage(good, stars)) !== null;
    paintBackdrop(this, c1, c2, staged ? BACKDROP_TINT : 1);

    this.add.text(W / 2, topY(78), RESULT_HEADLINES[stars], { ...TEXT.title, fontSize: '72px' }).setOrigin(0.5);
    const sub = `${DIFFICULTY_CONFIG[o.setup.difficulty].label}模式・追了 ${o.distanceM} 公尺・撐了 ${Math.round(o.durationSec)} 秒`;
    this.add.text(W / 2, topY(150), sub, { ...TEXT.body, fontSize: '28px', fontStyle: '800' }).setOrigin(0.5);

    this.drawStars(stars);

    const titleColor = good ? '#e85d04' : '#3d5a80';
    this.add.text(430, 290, `${title.emoji} ${title.name}`, { ...TEXT.h2, fontSize: '42px', color: titleColor, align: 'center', wordWrap: { width: 480, useAdvancedWrap: true } }).setOrigin(0.5);
    this.add.text(430, 336, title.description, { ...TEXT.small, fontSize: '22px' }).setOrigin(0.5);
    this.add
      .text(430, 392, `「${line}」`, { fontFamily: FONT_FAMILY, fontSize: '26px', fontStyle: '900', color: '#c1121f', align: 'center', wordWrap: { width: 460, useAdvancedWrap: true } })
      .setOrigin(0.5);

    this.drawCard(o.score > prevBest, prevBest);
    this.buildButtons();
    if (good) audio.play('success');
  }

  /** Three stars under the headline; earned ones pop in one after another. */
  private drawStars(earned: number): void {
    const { width: W } = GAME_CONFIG;
    for (let i = 0; i < MAX_STARS; i++) {
      const on = i < earned;
      const star = this.add
        .text(W / 2 + (i - 1) * 84, topY(214), '★', { fontFamily: FONT_FAMILY, fontSize: '72px', color: on ? '#ffc400' : '#00000030', stroke: on ? '#2d1b00' : '#00000000', strokeThickness: on ? 8 : 0 })
        .setOrigin(0.5);
      if (!on) continue;
      star.setScale(0);
      this.tweens.add({ targets: star, scale: 1, delay: 300 + i * 260, duration: 320, ease: 'Back.easeOut', onStart: () => audio.play('count') });
    }
  }

  private drawCard(newRecord: boolean, prevBest: number): void {
    const o = this.outcome;
    const { width: W } = GAME_CONFIG;
    const top = CARD.top;
    const g = this.add.graphics();
    g.fillStyle(COLORS.ink, 1);
    g.fillRoundedRect(40, top + 8, W - 80, CARD.height, 26);
    g.fillStyle(0xffffff, 0.95);
    g.fillRoundedRect(40, top, W - 80, CARD.height, 26);
    g.lineStyle(5, COLORS.ink, 1);
    g.strokeRoundedRect(40, top, W - 80, CARD.height, 26);

    const ch = o.setup.challenge;
    const target = ch ? ch.targetScore.toLocaleString('zh-TW') : '';
    const beat = ch !== null && o.score > ch.targetScore;
    const headline = ch
      ? beat ? `🏅 挑戰成功！贏過朋友的 ${target} 分` : `挑戰失敗…朋友 ${target} 分`
      : newRecord || prevBest <= 0 ? '這一趟的成績' : `離最高分還差 ${(prevBest - o.score).toLocaleString('zh-TW')} 分`;
    this.add
      .text(W / 2, top + 22, headline, { fontFamily: FONT_FAMILY, fontSize: '24px', fontStyle: '900', color: ch ? (beat ? '#2a9d8f' : '#c1121f') : '#6b5a3a' })
      .setOrigin(0.5, 0);

    const accuracy = o.throws > 0 ? `${Math.round((o.delivered / o.throws) * 100)}%` : '—';
    const rows: readonly (readonly [string, string])[] = [
      ['🗑️ 丟進垃圾車', `${o.delivered} 袋（命中率 ${accuracy}）`],
      ['✨ 完美命中', `${o.perfects} 次`],
      ['🔥 最高連中', `${o.maxCombo} 袋`],
      ['🎯 最遠命中', o.longestShotM > 0 ? `${o.longestShotM.toFixed(1)} 公尺` : '—'],
      ['🎱 反彈進車', `${o.bankShots} 次`],
      ['💥 撞到東西', `${o.stumbles} 次`],
    ];
    rows.forEach(([label, value], i) => {
      const y = top + 68 + i * CARD.rowHeight;
      this.add.text(80, y, label, { ...TEXT.small, fontSize: '24px', fontStyle: '700' });
      this.add.text(W - 80, y, value, { ...TEXT.small, fontSize: '24px', fontStyle: '900', color: '#e85d04' }).setOrigin(1, 0);
    });

    const totalY = top + CARD.height - 92;
    g.lineStyle(3, COLORS.ink, 0.25);
    g.lineBetween(76, totalY - 6, W - 76, totalY - 6);
    this.add.text(80, totalY + 24, '最終得分', { ...TEXT.body, color: '#6b5a3a' });
    const scoreText = this.add
      .text(W - 80, totalY, '0', { ...TEXT.title, fontSize: '68px', color: '#e85d04', strokeThickness: 8 })
      .setOrigin(1, 0);
    this.tweens.addCounter({
      from: 0,
      to: o.score,
      duration: 900,
      ease: 'Cubic.easeOut',
      onUpdate: (tw) => scoreText.setText(Math.round(tw.getValue() ?? 0).toLocaleString('zh-TW')),
    });

    if (newRecord && o.score > 0) {
      const badge = this.add
        .text(W - 110, top - 10, '新紀錄！', { fontFamily: FONT_FAMILY, fontSize: '26px', fontStyle: '900', color: '#ffffff', backgroundColor: '#e63946', padding: { x: 12, y: 6 } })
        .setOrigin(0.5)
        .setAngle(8);
      this.tweens.add({ targets: badge, scale: 1.12, yoyo: true, repeat: -1, duration: 400 });
    }
  }

  private buildButtons(): void {
    const { width: W } = GAME_CONFIG;
    const o = this.outcome;
    new Button(this, W / 2, bottomY(920), { width: 520, height: 100, label: '再追一次', fontSize: 42, fill: COLORS.orange, onClick: () => this.retry() });
    new Button(this, W / 2, bottomY(1030), {
      width: 520, height: 90, label: starsFor(o.score) > 0 ? '分享 Threads' : '分享我的慘況', fontSize: 34, fill: COLORS.ink, textColor: '#ffffff',
      onClick: () => void this.share(),
    });
    new Button(this, W / 2 - 135, bottomY(1135), { width: 250, height: 80, label: '下載成績圖片', fontSize: 26, fill: COLORS.white, onClick: () => void this.download() });
    new Button(this, W / 2 + 135, bottomY(1135), { width: 250, height: 80, label: '複製挑戰連結', fontSize: 26, fill: COLORS.white, onClick: () => void this.copyLink() });
    new Button(this, W / 2, bottomY(1225), { width: 250, height: 70, label: '回首頁', fontSize: 26, fill: 0xd8d0bd, onClick: () => this.home() });
    // Armed late so a Space still held from the last throw can't skip the results.
    onKey(this, 'keydown-ENTER', () => this.retry(), 800);
    onKey(this, 'keydown-SPACE', () => this.retry(), 800);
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
      toast(this, (await copied) ? '已開啟 Threads，文案也複製好了！\n圖片可用「下載成績圖片」附上' : '已開啟 Threads！圖片可用「下載成績圖片」附上');
    } else if (result === 'failed') {
      toast(this, (await copied) ? '無法開啟 Threads，已複製分享文案' : '分享失敗，請改用下載圖片');
    }
  }

  private async download(): Promise<void> {
    const blob = await this.prepareImage();
    if (!blob) {
      toast(this, '這個瀏覽器無法產生圖片 😢');
      return;
    }
    downloadBlob(blob, `trash-truck-rush-${this.summary.score}.png`);
    track('download_result', { difficulty: this.outcome.setup.difficulty });
    toast(this, '成績圖片已下載！');
  }

  private async copyLink(): Promise<void> {
    const ok = await copyText(this.summary.challengeUrl);
    toast(this, ok ? '挑戰連結已複製！快傳給朋友 👉' : this.summary.challengeUrl);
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
    this.scene.start('Run', setup);
  }

  private home(): void {
    if (this.leaving || !gameFlow.go('menu')) return;
    this.leaving = true;
    this.scene.start('Menu');
  }
}
