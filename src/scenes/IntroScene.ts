import Phaser from 'phaser';
import { GAME_CONFIG } from '../config/gameConfig';
import { DIFFICULTY_CONFIG } from '../config/difficultyConfig';
import { TUNES, tuneForSeed, type TuneId } from '../config/tunes';
import { audio } from '../systems/AudioSystem';
import { gameFlow } from '../systems/GameFlow';
import { IntroStage, type IntroBeat } from '../three/IntroStage';
import { mountStage } from '../three/stage';
import type { RunSetup } from '../types';
import { paintBackdrop } from '../ui/backdrop';
import { Button } from '../ui/Button';
import { onKey } from '../ui/keys';
import { bottomY, centerView, topY } from '../ui/view';
import { COLORS, FONT_FAMILY, TEXT } from '../ui/theme';

const KEY_ARM_MS = 400;
/** When each story beat starts (ms) and when the run begins. */
const BEAT_AT_MS: Readonly<Record<IntroBeat, number>> = { phone: 0, hear: 1500, shock: 2700, go: 3900 };
const END_AT_MS = 5300;
const CAPTION_Y = 1010;

/** Skippable 3D story beat. The game clock does not run here. */
export class IntroScene extends Phaser.Scene {
  private setup!: RunSetup;
  private stage: IntroStage | null = null;
  private caption!: Phaser.GameObjects.Text;
  private leaving = false;
  private tuneId: TuneId = 'furElise';

  constructor() {
    super('Intro');
  }

  init(setup: RunSetup): void {
    this.setup = setup;
    this.leaving = false;
    this.tuneId = tuneForSeed(setup.seed);
  }

  create(): void {
    const { width: W } = GAME_CONFIG;
    centerView(this);
    this.stage = mountStage(this, () => new IntroStage());
    if (!this.stage) paintBackdrop(this, 0xf3e7c9, 0xb08968);

    this.add.text(W / 2, topY(90), `晚上 7:58・${DIFFICULTY_CONFIG[this.setup.difficulty].label}模式`, { ...TEXT.h2, fontSize: '40px' }).setOrigin(0.5);
    this.caption = this.add.text(W / 2, bottomY(CAPTION_Y), '', { ...TEXT.title, fontSize: '64px', align: 'center' }).setOrigin(0.5).setDepth(10);

    this.beat('phone', '（滑手機中…）', 44);
    this.time.delayedCall(BEAT_AT_MS.hear, () => {
      audio.startTruckMusic(this.tuneId, 0.9);
      this.spawnNotes();
      this.beat('hear', '等等……');
    });
    this.time.delayedCall(BEAT_AT_MS.shock, () => this.beat('shock', `這聲音是……\n〈${TUNES[this.tuneId].title}〉`, 52));
    this.time.delayedCall(BEAT_AT_MS.go, () => {
      this.beat('go', '垃圾車來了！！！', 76);
      this.cameras.main.shake(400, 0.012);
    });
    this.time.delayedCall(END_AT_MS, () => this.proceed());

    new Button(this, W - 110, topY(180), { width: 180, height: 70, label: '跳過 ▶▶', fontSize: 28, fill: COLORS.white, onClick: () => this.proceed() });
    onKey(this, 'keydown-SPACE', () => this.proceed(), KEY_ARM_MS);
    onKey(this, 'keydown-ENTER', () => this.proceed(), KEY_ARM_MS);
  }

  private beat(beat: IntroBeat, text: string, size = 64): void {
    this.stage?.play(beat);
    this.caption.setText(text).setFontSize(size).setScale(0.6);
    this.tweens.add({ targets: this.caption, scale: 1, duration: 220, ease: 'Back.easeOut' });
  }

  /** Music notes drifting up the screen once the truck can be heard. */
  private spawnNotes(): void {
    const { width: W } = GAME_CONFIG;
    this.time.addEvent({
      delay: 240,
      repeat: 15,
      callback: () => {
        const n = this.add
          .text(Phaser.Math.Between(80, W - 80), Phaser.Math.Between(520, 760), Phaser.Math.RND.pick(['♪', '♫', '♬']), {
            fontFamily: FONT_FAMILY, fontSize: '48px', fontStyle: '900', color: '#e85d04', stroke: '#ffffff', strokeThickness: 6,
          })
          .setOrigin(0.5);
        this.tweens.add({ targets: n, y: n.y - 200, x: n.x + Phaser.Math.Between(-60, 60), alpha: 0, duration: 1500, onComplete: () => n.destroy() });
      },
    });
  }

  private proceed(): void {
    if (this.leaving) return;
    this.leaving = true;
    audio.unlock();
    if (!gameFlow.go('run')) return;
    this.scene.start('Run', this.setup);
  }
}
