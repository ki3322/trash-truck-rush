import type { App } from '../app/App';
import { ScreenBase } from '../app/ScreenBase';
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
import type { RunSetup } from '../types';
import { banner, h, popText } from '../ui/dom';
import { DESIGN_WIDTH } from '../ui/layout';
import { RunHud } from './RunHud';

const C = RUN_CONFIG;
const COUNT_STEP_MS = 600;
const COUNT_STEPS = ['3', '2', '1', '追！'] as const;
const COUNT_FADE_MS = 650;
const GAME_OVER_HOLD_MS = 1600;
const UNSUPPORTED_HOLD_MS = 2600;
const THROW_KEY_ARM_MS = 300;
const PERFECT_CHIME_MS = 120;
/** Keep hit pop-ups this far (design px) from the screen edges. */
const POP_MARGIN = 140 / DESIGN_WIDTH;
const MUSIC_TEMPO = { base: 1.2, extra: 0.7 } as const;
const FLASH = { stumble: 'rgba(255,80,80,0.55)', perfect: 'rgba(255,240,160,0.5)' } as const;
const MISS_TEXT: Readonly<Record<MissKind, string>> = {
  short: '太近了，沒丟到！',
  over: '飛過頭了！',
  side: '丟歪了！',
  lost: '垃圾袋不見了…',
};

/**
 * First-person chase. Game rules live in run/model.ts; this screen feeds it
 * input, plays the feedback, and hands the state to the 3D view and the HUD.
 */
export class RunScreen extends ScreenBase {
  state: RunState;
  readonly path: TruckPath;
  targetLane: Lane = 0;
  running = false;
  /** Pending throw while the player drags (or holds Space). */
  aim: Aim | null = null;
  private ended = false;
  private keyChargeMs: number | null = null;
  private readonly bestToBeat: number;
  private recordAnnounced = false;
  private readonly view: RunWorld3D | null = null;
  private readonly hud: RunHud | null = null;

  constructor(app: App, readonly setup: RunSetup) {
    super(app, 'run');
    this.state = createRun(setup.seed, setup.difficulty);
    this.path = createTruckPath(setup.seed);
    this.bestToBeat = getSave().best[setup.difficulty].bestScore;
    if (!app.world) {
      this.unsupported();
      return;
    }
    this.view = new RunWorld3D(this.state);
    app.world.show(this.view.scene, this.view.camera);
    this.hud = new RunHud(this.el, {
      onLane: (dir) => this.steer(dir),
      onAim: (aim) => this.setAim(aim),
      onRelease: (armed) => this.releaseAim(armed),
    }, !getSave().tutorialSeen, setup.challenge?.targetScore ?? null, () => app.unit);
    this.bindKeys();
    this.runCountdown();
    audio.startTruckMusic(tuneForSeed(setup.seed), MUSIC_TEMPO.base);
  }

  private unsupported(): void {
    this.el.classList.add('no-3d');
    this.el.append(h('div', 'unsupported', '這個裝置或瀏覽器不支援 3D，\n沒辦法進行遊戲 😢'));
    this.after(UNSUPPORTED_HOLD_MS, () => {
      if (gameFlow.go('menu')) this.app.go('menu', undefined);
    });
  }

  // ── Input ───────────────────────────────────────────────
  private bindKeys(): void {
    this.onKey(['KeyA', 'ArrowLeft'], () => this.steer(-1));
    this.onKey(['KeyD', 'ArrowRight'], () => this.steer(1));
    this.onKey(['Space'], () => {
      if (this.running && canThrow(this.state)) this.keyChargeMs = 0;
    }, THROW_KEY_ARM_MS);
    this.listen(window, 'keyup', (e) => {
      if (e.code !== 'Space' || this.keyChargeMs === null) return;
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

  throwNow(aim: Aim): void {
    const next = throwBag(this.state, aim);
    if (next === this.state) return;
    this.state = next;
    audio.play('throw');
    haptic('tap');
    if (!getSave().tutorialSeen) updateSave(withTutorialSeen);
    this.hud?.dismissTutorial();
    track('throw_garbage', { difficulty: this.setup.difficulty, power: Math.round(aim.power * 100) });
  }

  /** Keyboard throw: power sweeps up and down while Space is held; sideways aim follows the truck. */
  private updateKeyAim(delta: number, truckZ: number): void {
    if (this.keyChargeMs === null) return;
    this.keyChargeMs += delta;
    const phase = (this.keyChargeMs / 1000 / C.keyChargeSec) % 2;
    const lateral = Math.max(-1, Math.min(1, (truckZ - this.state.laneZ) / C.aimMaxLateralM));
    this.aim = { power: phase <= 1 ? phase : 2 - phase, lateral };
  }

  // ── Flow ────────────────────────────────────────────────
  private runCountdown(): void {
    const label = h('div', 'countdown outline-light');
    this.el.append(label);
    COUNT_STEPS.forEach((text, i) => {
      this.after(i * COUNT_STEP_MS, () => {
        const last = i === COUNT_STEPS.length - 1;
        label.textContent = text;
        label.classList.remove('pop-in');
        void label.offsetWidth;
        label.classList.add('pop-in');
        audio.play(last ? 'go' : 'count');
        if (!last) return;
        haptic('go');
        this.running = true;
        label.classList.add('fade-late');
        this.after(COUNT_FADE_MS, () => label.remove());
      });
    });
  }

  protected tick(dt: number): void {
    if (!this.view || !this.hud) return;
    if (this.running && !this.ended) {
      const { state, events } = stepRun(this.state, this.targetLane, dt, this.path);
      this.state = state;
      events.forEach((e) => this.onEvent(e));
    }
    const truckZ = this.truckZ();
    this.updateKeyAim(dt, truckZ);
    const landing = this.aim && canThrow(this.state) ? predict(this.state.gapM, this.state.laneZ, this.aim, truckZ, dimsFor(this.state.difficulty)) : null;
    this.view.update(this.state, truckZ, dt, this.aim && landing ? { power: this.aim.power, landing } : null, this.running && !this.ended);
    this.hud.render(this.state, landing, this.bestToBeat);
    audio.setTempo(MUSIC_TEMPO.base + Math.max(0, (this.state.gapM - C.startGapM) / (C.maxGapM - C.startGapM)) * MUSIC_TEMPO.extra);
    this.checkRecord();
  }

  private truckZ(): number {
    return this.path(this.state.truckX) * C.laneWidthM;
  }

  private checkRecord(): void {
    if (this.recordAnnounced || this.bestToBeat <= 0 || this.state.score <= this.bestToBeat) return;
    this.recordAnnounced = true;
    banner(this.el, '🏆 破紀錄了！', '#e8a400');
    audio.play('success');
  }

  private onEvent(e: RunEvent): void {
    switch (e.type) {
      case 'pickup':
        audio.play('catch');
        haptic('tap');
        popText(this.el, 0.5, 0.62, e.kind === 'drink' ? '⚡ 蠻牛！衝刺！' : e.full ? '手滿了 +30' : '+1 袋垃圾', e.kind === 'drink' ? '#ffe066' : '#ff9ec7', 3.8);
        break;
      case 'stumble':
        audio.play('stumble');
        haptic('stumble');
        this.view?.stumble();
        this.hud?.flash(FLASH.stumble);
        popText(this.el, 0.5, 0.5, e.kind === 'granny' ? '撞到阿嬤了！對不起！' : e.kind === 'scooter' ? '撞到機車！' : '撞到鞋櫃！', '#ff6b6b', 4);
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
        popText(this.el, 0.5, 0.4, MISS_TEXT[e.kind], '#ff6b6b', 4);
        break;
      case 'escaped':
        this.gameOver();
        break;
    }
  }

  private onHit(e: Extract<RunEvent, { type: 'hit' }>): void {
    const at = this.app.world && this.view ? this.app.world.toScreen(this.view.hopperPoint(this.state, this.truckZ())) : { x: 0.5, y: 0.4 };
    const x = Math.min(1 - POP_MARGIN, Math.max(POP_MARGIN, at.x));
    audio.play('hit');
    haptic('hit');
    if (e.perfect) this.after(PERFECT_CHIME_MS, () => audio.play('success'));
    const head = e.bank ? '反彈進車！' : e.perfect ? '完美！' : '進了！';
    popText(this.el, x, at.y - 0.03, head, e.perfect ? '#ffe066' : '#7CFC00', e.perfect ? 6.4 : 5.2);
    popText(this.el, x, at.y + 0.02, `+${e.points}`, '#ffffff', 4.4);
    if (e.combo >= 2) this.hud?.comboPulse(e.combo, comboMultiplier(e.combo));
    if (e.perfect) this.hud?.flash(FLASH.perfect);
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
    banner(this.el, '垃圾車開走了…', '#d62828');
    const outcome = toOutcome(this.state, this.setup);
    this.after(GAME_OVER_HOLD_MS, () => {
      if (gameFlow.go('result')) this.app.go('result', outcome);
    });
  }

  /** Lane the runner is in right now (used by automated playtests). */
  currentLane(): Lane {
    return nearestLane(this.state.laneZ);
  }

  /** What a throw with this aim would do right now (used by automated playtests). */
  preview(aim: Aim): Landing {
    return predict(this.state.gapM, this.state.laneZ, aim, this.truckZ(), dimsFor(this.state.difficulty));
  }

  dispose(): void {
    this.hud?.dispose();
    this.view?.dispose();
    super.dispose();
  }
}
