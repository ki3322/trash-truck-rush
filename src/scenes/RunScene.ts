import Phaser from 'phaser';
import { RUN_CONFIG } from '../config/runConfig';
import { tuneForSeed } from '../config/tunes';
import { predict, type Aim, type Landing, type MissKind } from '../run/flight';
import { canThrow, comboMultiplier, createRun, dimsFor, nearestLane, stepRun, throwBag, toOutcome, type RunEvent, type RunState } from '../run/model';
import { createTruckPath, type Lane, type TruckPath } from '../run/truckPath';
import { track } from '../systems/AnalyticsSystem';
import { audio } from '../systems/AudioSystem';
import { gameFlow } from '../systems/GameFlow';
import { haptic } from '../systems/Haptics';
import { withTutorialSeen } from '../systems/StorageSystem';
import { getSave, updateSave } from '../state';
import { RunWorld3D } from '../three/RunWorld3D';
import { getWorld3D, type World3D } from '../three/World3D';
import type { RunSetup } from '../types';
import { popText } from '../ui/Overlay';
import { onKey } from '../ui/keys';
import { TEXT } from '../ui/theme';
import { VIEW } from '../ui/view';
import { RunHud } from './RunHud';

const C = RUN_CONFIG;
/** Longest frame the simulation will swallow in one go (tab switches, hitches). */
const MAX_FRAME_MS = 50;
const COUNT_STEP_MS = 600;
const GAME_OVER_HOLD_MS = 1600;
const MISS_TEXT: Readonly<Record<MissKind, string>> = {
  short: '太近了，沒丟到！',
  over: '飛過頭了！',
  side: '丟歪了！',
  lost: '垃圾袋不見了…',
};

/**
 * First-person chase. Game rules live in run/model.ts; this scene feeds it
 * input, plays the feedback, and hands the state to the 3D view and the HUD.
 */
export class RunScene extends Phaser.Scene {
  private setup!: RunSetup;
  private state!: RunState;
  private path!: TruckPath;
  private targetLane: Lane = 0;
  private running = false;
  private ended = false;
  /** Pending throw while the player drags (or holds Space). */
  private aim: Aim | null = null;
  private keyChargeMs: number | null = null;
  private bestToBeat = 0;
  private recordAnnounced = false;
  private world: World3D | null = null;
  private view: RunWorld3D | null = null;
  private hud!: RunHud;

  constructor() {
    super('Run');
  }

  init(setup: RunSetup): void {
    this.setup = setup;
    this.state = createRun(setup.seed, setup.difficulty);
    this.path = createTruckPath(setup.seed);
    this.targetLane = 0;
    this.running = false;
    this.ended = false;
    this.aim = null;
    this.keyChargeMs = null;
    this.bestToBeat = getSave().best[setup.difficulty].bestScore;
    this.recordAnnounced = false;
  }

  create(): void {
    this.world = getWorld3D();
    if (!this.world) {
      this.unsupported();
      return;
    }
    this.view = new RunWorld3D(this.state);
    this.world.show(this.view.scene, this.view.camera, this.game.canvas);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.teardown());

    this.hud = new RunHud(this, {
      onLane: (dir) => this.steer(dir),
      onAim: (aim) => this.setAim(aim),
      onRelease: (armed) => this.releaseAim(armed),
    }, !getSave().tutorialSeen, this.setup.challenge?.targetScore ?? null);
    this.bindKeys();
    this.runCountdown();
    audio.startTruckMusic(tuneForSeed(this.setup.seed), 1.2);
  }

  private unsupported(): void {
    const { width: W, height: H } = VIEW;
    this.add.rectangle(W / 2, H / 2, W, H, 0x2d1b00);
    this.add.text(W / 2, H / 2, '這個裝置或瀏覽器不支援 3D，\n沒辦法進行遊戲 😢', { ...TEXT.h2, fontSize: '36px', align: 'center' }).setOrigin(0.5);
    this.time.delayedCall(2600, () => {
      if (gameFlow.go('menu')) this.scene.start('Menu');
    });
  }

  private teardown(): void {
    this.world?.hide();
    this.view?.dispose();
    this.view = null;
  }

  // ── Input ───────────────────────────────────────────────
  private bindKeys(): void {
    onKey(this, 'keydown-A', () => this.steer(-1));
    onKey(this, 'keydown-LEFT', () => this.steer(-1));
    onKey(this, 'keydown-D', () => this.steer(1));
    onKey(this, 'keydown-RIGHT', () => this.steer(1));
    onKey(this, 'keydown-SPACE', () => {
      if (this.running && canThrow(this.state)) this.keyChargeMs = 0;
    }, 300);
    this.input.keyboard?.on('keyup-SPACE', () => {
      if (this.keyChargeMs === null) return;
      this.keyChargeMs = null;
      this.releaseAim(true);
    });
  }

  private steer(dir: -1 | 1): void {
    audio.unlock();
    if (!this.running) return;
    const lane = Math.max(-1, Math.min(1, this.targetLane + dir)) as Lane;
    if (lane === this.targetLane) return;
    this.targetLane = lane;
    audio.play('step');
    haptic('tap');
  }

  private setAim(aim: Aim): void {
    if (this.running && canThrow(this.state)) this.aim = aim;
  }

  /** Finger lifted: throw if the drag was long enough, otherwise put the bag back. */
  private releaseAim(armed: boolean): void {
    const aim = this.aim;
    this.aim = null;
    if (!aim || !armed || !this.running) return;
    this.throwNow(aim);
  }

  private throwNow(aim: Aim): void {
    const next = throwBag(this.state, aim);
    if (next === this.state) return;
    this.state = next;
    audio.play('throw');
    haptic('tap');
    if (!getSave().tutorialSeen) updateSave(withTutorialSeen);
    this.hud.dismissTutorial();
    track('throw_garbage', { difficulty: this.setup.difficulty, power: Math.round(aim.power * 100) });
  }

  /** Keyboard throw: power sweeps up and down while Space is held; sideways aim follows the truck. */
  private updateKeyAim(delta: number, truckZ: number): void {
    if (this.keyChargeMs === null) return;
    this.keyChargeMs += delta;
    const phase = (this.keyChargeMs / 1000 / C.keyChargeSec) % 2;
    const lateral = Phaser.Math.Clamp((truckZ - this.state.laneZ) / C.aimMaxLateralM, -1, 1);
    this.aim = { power: phase <= 1 ? phase : 2 - phase, lateral };
  }

  // ── Flow ────────────────────────────────────────────────
  private runCountdown(): void {
    const { width: W, height: H } = VIEW;
    const label = this.add.text(W / 2, H * 0.4, '', { ...TEXT.title, fontSize: '170px', color: '#e85d04' }).setOrigin(0.5).setDepth(300);
    const steps = ['3', '2', '1', '追！'];
    steps.forEach((text, i) => {
      this.time.delayedCall(i * COUNT_STEP_MS, () => {
        const last = i === steps.length - 1;
        label.setText(text).setScale(1.6).setAlpha(1);
        this.tweens.add({ targets: label, scale: 1, duration: 250, ease: 'Back.easeOut' });
        audio.play(last ? 'go' : 'count');
        if (!last) return;
        haptic('go');
        this.running = true;
        this.tweens.add({ targets: label, alpha: 0, delay: 350, duration: 300, onComplete: () => label.destroy() });
      });
    });
  }

  update(_time: number, delta: number): void {
    if (!this.world || !this.view) return;
    const dt = Math.min(delta, MAX_FRAME_MS);
    if (this.running && !this.ended) {
      const { state, events } = stepRun(this.state, this.targetLane, dt, this.path);
      this.state = state;
      events.forEach((e) => this.onEvent(e));
    }
    const truckZ = this.path(this.state.truckX) * C.laneWidthM;
    this.updateKeyAim(dt, truckZ);
    const landing = this.aim && canThrow(this.state) ? predict(this.state.gapM, this.state.laneZ, this.aim, truckZ, dimsFor(this.state.difficulty)) : null;
    this.view.update(this.state, truckZ, dt, this.aim && landing ? { power: this.aim.power, landing } : null, this.running && !this.ended);
    this.world.render(this.game.canvas);
    this.hud.render(this.state, landing, this.bestToBeat);
    audio.setTempo(1.2 + Math.max(0, (this.state.gapM - C.startGapM) / (C.maxGapM - C.startGapM)) * 0.7);
    this.checkRecord();
  }

  private checkRecord(): void {
    if (this.recordAnnounced || this.bestToBeat <= 0 || this.state.score <= this.bestToBeat) return;
    this.recordAnnounced = true;
    this.hud.banner('🏆 破紀錄了！', '#ffe066');
    audio.play('success');
  }

  private onEvent(e: RunEvent): void {
    const { width: W, height: H } = VIEW;
    switch (e.type) {
      case 'pickup':
        audio.play('catch');
        haptic('tap');
        popText(this, W / 2, H * 0.62, e.kind === 'drink' ? '⚡ 蠻牛！衝刺！' : e.full ? '手滿了 +30' : '+1 袋垃圾', e.kind === 'drink' ? '#ffe066' : '#ff9ec7', 38);
        break;
      case 'stumble':
        audio.play('stumble');
        haptic('stumble');
        this.view?.stumble();
        this.cameras.main.flash(180, 255, 80, 80);
        popText(this, W / 2, H * 0.5, e.kind === 'granny' ? '撞到阿嬤了！對不起！' : e.kind === 'scooter' ? '撞到機車！' : '撞到鞋櫃！', '#ff6b6b', 40);
        break;
      case 'bounce':
        audio.play('bounce');
        haptic('bounce');
        break;
      case 'hit':
        this.onHit(e);
        break;
      case 'miss':
        audio.play('miss');
        popText(this, W / 2, H * 0.4, MISS_TEXT[e.kind], '#ff6b6b', 40);
        break;
      case 'escaped':
        this.gameOver();
        break;
    }
  }

  private onHit(e: Extract<RunEvent, { type: 'hit' }>): void {
    const { width: W, height: H } = VIEW;
    const at = this.world && this.view
      ? this.world.toScreen(this.view.hopperPoint(this.state, this.path(this.state.truckX) * C.laneWidthM), W, H)
      : { x: W / 2, y: H * 0.4 };
    const x = Phaser.Math.Clamp(at.x, 140, W - 140);
    audio.play('hit');
    haptic('hit');
    if (e.perfect) this.time.delayedCall(120, () => audio.play('success'));
    const head = e.bank ? '反彈進車！' : e.perfect ? '完美！' : '進了！';
    popText(this, x, at.y - 40, head, e.perfect ? '#ffe066' : '#7CFC00', e.perfect ? 64 : 52);
    popText(this, x, at.y + 30, `+${e.points}`, '#ffffff', 44);
    if (e.combo >= 2) this.hud.comboPulse(e.combo, comboMultiplier(e.combo));
    if (e.perfect) this.cameras.main.flash(120, 255, 240, 160);
  }

  private gameOver(): void {
    if (this.ended) return;
    this.ended = true;
    this.running = false;
    this.aim = null;
    this.keyChargeMs = null;
    audio.stopMusic();
    audio.play('fail');
    haptic('fail');
    this.hud.banner('垃圾車開走了…', '#ff6b6b');
    const outcome = toOutcome(this.state, this.setup);
    this.time.delayedCall(GAME_OVER_HOLD_MS, () => {
      if (gameFlow.go('result')) this.scene.start('Result', outcome);
    });
  }

  /** Lane the runner is in right now (used by automated playtests). */
  currentLane(): Lane {
    return nearestLane(this.state.laneZ);
  }

  /** What a throw with this aim would do right now (used by automated playtests). */
  preview(aim: Aim): Landing {
    return predict(this.state.gapM, this.state.laneZ, aim, this.path(this.state.truckX) * C.laneWidthM, dimsFor(this.state.difficulty));
  }
}
