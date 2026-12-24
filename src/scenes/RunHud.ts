import Phaser from 'phaser';
import { RUN_CONFIG } from '../config/runConfig';
import { drawBag } from '../objects/Player';
import { aimFromDrag, type DragAim } from '../run/aimInput';
import type { Aim, Landing } from '../run/flight';
import { comboMultiplier, type RunState } from '../run/model';
import { Button } from '../ui/Button';
import { COLORS, TEXT } from '../ui/theme';
import { VIEW } from '../ui/view';

export interface RunHudHandlers {
  readonly onLane: (dir: -1 | 1) => void;
  readonly onAim: (aim: Aim) => void;
  readonly onRelease: (armed: boolean) => void;
}

const C = RUN_CONFIG;
const LANE_BTN = { w: 150, h: 150, bottom: 110, gap: 14, left: 22 } as const;
const GAP_BAR = { x: 96, y: 150, h: 22 } as const;
const AIM_COLORS = { idle: 0xffffff, miss: 0xff6b6b, hit: 0x4cff7a, perfect: 0xffd700 } as const;

/** Screen-space controls and read-outs for the run. Owns pointer input. */
export class RunHud {
  private readonly scoreText: Phaser.GameObjects.Text;
  private readonly subText: Phaser.GameObjects.Text;
  private readonly comboText: Phaser.GameObjects.Text;
  private readonly gapText: Phaser.GameObjects.Text;
  private readonly gapBar: Phaser.GameObjects.Graphics;
  private readonly bagIcons: Phaser.GameObjects.Graphics;
  private readonly bagHint: Phaser.GameObjects.Text;
  private readonly band: Phaser.GameObjects.Graphics;
  private readonly aimText: Phaser.GameObjects.Text;
  private readonly vignette: Phaser.GameObjects.Graphics;
  private tutorial: Phaser.GameObjects.Container | null = null;
  private drag: { id: number; x: number; y: number; aim: DragAim } | null = null;
  private shownBags = -1;
  private shownCombo = -1;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly handlers: RunHudHandlers,
    showTutorial: boolean,
    private readonly challengeTarget: number | null,
  ) {
    const { width: W, height: H } = VIEW;
    const touch = scene.sys.game.device.input.touch;

    this.vignette = scene.add.graphics().setDepth(50);
    const top = scene.add.graphics().setDepth(100);
    top.fillStyle(COLORS.ink, 0.82);
    top.fillRoundedRect(12, 12, W - 24, 176, 22);
    this.scoreText = scene.add.text(W / 2, 22, '0', { ...TEXT.hud, fontSize: '64px' }).setOrigin(0.5, 0).setDepth(101);
    this.subText = scene.add.text(W / 2, 94, '', { ...TEXT.hud, fontSize: '22px', color: '#ffe066' }).setOrigin(0.5, 0).setDepth(101);
    this.comboText = scene.add.text(W - 34, 34, '', { ...TEXT.hud, fontSize: '36px', color: '#ffb347' }).setOrigin(1, 0).setDepth(101);
    scene.add.text(34, GAP_BAR.y - 8, '🏃', { fontSize: '34px' }).setDepth(101);
    scene.add.text(W - 34, GAP_BAR.y - 8, '🚛', { fontSize: '34px' }).setOrigin(1, 0).setDepth(101);
    this.gapBar = scene.add.graphics().setDepth(101);
    this.gapText = scene.add.text(34, 34, '', { ...TEXT.hud, fontSize: '30px' }).setDepth(101);

    this.bagIcons = scene.add.graphics().setDepth(101);
    this.bagHint = scene.add
      .text(W - 30, H - 56, '', { ...TEXT.hud, fontSize: '26px', align: 'right' })
      .setOrigin(1, 0.5)
      .setDepth(101);
    this.band = scene.add.graphics().setDepth(90);
    this.aimText = scene.add.text(0, 0, '', { ...TEXT.hud, fontSize: '34px' }).setOrigin(0.5).setDepth(102).setVisible(false);

    const y = H - LANE_BTN.bottom;
    const lx = LANE_BTN.left + LANE_BTN.w / 2;
    const mk = (x: number, label: string, dir: -1 | 1) =>
      new Button(scene, x, y, { width: LANE_BTN.w, height: LANE_BTN.h, label, fontSize: 64, fill: COLORS.yellow, silent: true, onDown: () => handlers.onLane(dir) }).setDepth(110);
    mk(lx, '◀', -1);
    mk(lx + LANE_BTN.w + LANE_BTN.gap, '▶', 1);
    if (!touch) {
      scene.add.text(lx + (LANE_BTN.w + LANE_BTN.gap) / 2, y - LANE_BTN.h / 2 - 26, 'A / D 換車道・空白鍵丟', { ...TEXT.hud, fontSize: '22px' }).setOrigin(0.5).setDepth(101);
    }

    this.bindDrag();
    if (showTutorial) this.showTutorial(touch);
  }

  /** Any press that isn't on a button starts a swipe-up throw. */
  private bindDrag(): void {
    const input = this.scene.input;
    const move = (p: Phaser.Input.Pointer): void => {
      if (!this.drag || p.id !== this.drag.id) return;
      const aim = aimFromDrag(this.drag.x, this.drag.y, p.x, p.y);
      this.drag = { ...this.drag, aim };
      if (aim.armed) this.handlers.onAim(aim);
    };
    const end = (p: Phaser.Input.Pointer): void => {
      if (!this.drag || p.id !== this.drag.id) return;
      const armed = this.drag.aim.armed;
      this.drag = null;
      this.band.clear();
      this.aimText.setVisible(false);
      this.handlers.onRelease(armed);
    };
    input.on('pointerdown', (p: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]) => {
      if (over.length > 0 || this.drag) return;
      this.drag = { id: p.id, x: p.x, y: p.y, aim: aimFromDrag(p.x, p.y, p.x, p.y) };
    });
    input.on('pointermove', move);
    input.on('pointerup', end);
    input.on('pointerupoutside', end);
  }

  // ── Per-frame ───────────────────────────────────────────
  render(s: RunState, landing: Landing | null, bestToBeat: number): void {
    const { width: W, height: H } = VIEW;
    this.scoreText.setText(Math.floor(s.score).toLocaleString('zh-TW'));
    const target = this.challengeTarget ?? bestToBeat;
    const left = target - Math.floor(s.score);
    this.subText.setText(
      target <= 0 ? '' : left > 0 ? `${this.challengeTarget !== null ? '朋友' : '最高'} ${target.toLocaleString('zh-TW')}・還差 ${left.toLocaleString('zh-TW')}` : this.challengeTarget !== null ? '🏅 已超越朋友！' : '🏆 新紀錄！',
    );
    if (s.combo !== this.shownCombo) {
      this.shownCombo = s.combo;
      this.comboText.setText(s.combo >= 2 ? `🔥×${comboMultiplier(s.combo).toFixed(2).replace(/\.?0+$/, '')}` : '');
    }

    // Gap meter: the runner marker slides left as the truck pulls away.
    const danger = s.gapM >= C.dangerGapM;
    const ratio = Phaser.Math.Clamp((s.gapM - C.minGapM) / (C.maxGapM - C.minGapM), 0, 1);
    const bw = W - GAP_BAR.x * 2;
    this.gapBar.clear();
    this.gapBar.fillStyle(0x555555, 1);
    this.gapBar.fillRoundedRect(GAP_BAR.x, GAP_BAR.y, bw, GAP_BAR.h, GAP_BAR.h / 2);
    this.gapBar.fillStyle(danger ? 0xff6b6b : ratio > 0.5 ? 0xffd166 : 0x7ed957, 1);
    this.gapBar.fillRoundedRect(GAP_BAR.x + bw * ratio, GAP_BAR.y, Math.max(GAP_BAR.h, bw * (1 - ratio)), GAP_BAR.h, GAP_BAR.h / 2);
    this.gapText.setText(danger ? `${s.gapM.toFixed(0)} 公尺 快丟！` : `${s.gapM.toFixed(0)} 公尺`).setColor(danger ? '#ff6b6b' : '#ffffff');

    this.vignette.clear();
    if (danger) {
      const a = 0.18 + 0.14 * Math.sin(s.timeMs / 120);
      this.vignette.lineStyle(36, 0xff3b3b, a);
      this.vignette.strokeRect(0, 0, W, H);
    }

    if (s.bags !== this.shownBags) {
      this.shownBags = s.bags;
      this.bagIcons.clear();
      for (let i = 0; i < C.maxBags; i++) {
        const bx = W - 60 - i * 54;
        if (i < s.bags) drawBag(this.bagIcons, bx, H - 130, 1.1);
        else {
          this.bagIcons.fillStyle(0x000000, 0.35);
          this.bagIcons.fillCircle(bx, H - 134, 14);
        }
      }
      this.bagHint.setText(s.bags > 0 ? '往上滑 ↑ 丟垃圾' : '沒垃圾了！快去撿 👉').setColor(s.bags > 0 ? '#ffffff' : '#ff6b6b');
    }
    this.drawBand(landing);
  }

  private drawBand(landing: Landing | null): void {
    this.band.clear();
    const d = this.drag;
    if (!d || !d.aim.armed) {
      this.aimText.setVisible(false);
      return;
    }
    const p = this.scene.input.manager.pointers.find((ptr) => ptr.id === d.id);
    if (!p) return;
    const color = !landing ? AIM_COLORS.idle : landing.kind === 'miss' ? AIM_COLORS.miss : landing.perfect ? AIM_COLORS.perfect : AIM_COLORS.hit;
    this.band.lineStyle(12, COLORS.ink, 0.5);
    this.band.lineBetween(d.x, d.y, p.x, p.y);
    this.band.lineStyle(7, color, 1);
    this.band.lineBetween(d.x, d.y, p.x, p.y);
    this.band.fillStyle(color, 1);
    this.band.fillCircle(p.x, p.y, 20);
    this.band.lineStyle(5, COLORS.ink, 1);
    this.band.strokeCircle(p.x, p.y, 20);
    const label = !landing ? '' : landing.kind === 'miss' ? '' : landing.perfect ? '完美！放開！' : '可以！放開！';
    this.aimText.setVisible(label !== '').setText(label).setColor(landing?.perfect ? '#ffd700' : '#4cff7a').setPosition(Phaser.Math.Clamp(p.x, 150, VIEW.width - 150), p.y - 70);
  }

  comboPulse(combo: number, multiplier: number): void {
    const t = this.scene.add
      .text(VIEW.width / 2, VIEW.height * 0.3, `${combo} 連中！×${multiplier.toFixed(2).replace(/\.?0+$/, '')}`, { ...TEXT.title, fontSize: '60px', color: '#ffb347' })
      .setOrigin(0.5)
      .setDepth(200)
      .setScale(0.4);
    this.scene.tweens.add({ targets: t, scale: 1, duration: 200, ease: 'Back.easeOut' });
    this.scene.tweens.add({ targets: t, alpha: 0, y: t.y - 40, delay: 600, duration: 300, onComplete: () => t.destroy() });
  }

  banner(text: string, color: string): void {
    const t = this.scene.add
      .text(VIEW.width / 2, VIEW.height * 0.36, text, { ...TEXT.title, fontSize: '64px', color, align: 'center' })
      .setOrigin(0.5)
      .setDepth(210)
      .setScale(0.5);
    this.scene.tweens.add({ targets: t, scale: 1, duration: 220, ease: 'Back.easeOut' });
    this.scene.tweens.add({ targets: t, alpha: 0, delay: 1200, duration: 300, onComplete: () => t.destroy() });
  }

  // ── First-run tutorial ──────────────────────────────────
  private showTutorial(touch: boolean): void {
    const { width: W, height: H } = VIEW;
    // Below the truck so the first throw can still be aimed.
    const cy = H * 0.68;
    const box = this.scene.add.graphics();
    box.fillStyle(COLORS.ink, 0.8);
    box.fillRoundedRect(40, cy - 120, W - 80, 240, 24);
    const lines = touch
      ? '◀ ▶ 閃開障礙、去撿粉紅垃圾袋\n\n在畫面上往上滑 ↑ 丟垃圾\n滑到準星變綠再放開'
      : 'A / D 閃開障礙、去撿粉紅垃圾袋\n\n滑鼠按住往上拖再放開＝丟垃圾\n（或按住空白鍵，準星變綠時放開）';
    const text = this.scene.add.text(W / 2, cy, lines, { ...TEXT.hud, fontSize: '28px', align: 'center', color: '#ffe066', lineSpacing: 6 }).setOrigin(0.5);
    const finger = this.scene.add.text(W - 110, cy + 90, '👆', { fontSize: '64px' }).setOrigin(0.5);
    this.scene.tweens.add({ targets: finger, y: cy - 60, duration: 800, hold: 250, repeat: -1, repeatDelay: 300, ease: 'Sine.easeOut' });
    this.tutorial = this.scene.add.container(0, 0, [box, text, finger]).setDepth(150);
  }

  dismissTutorial(): void {
    const t = this.tutorial;
    if (!t) return;
    this.tutorial = null;
    this.scene.tweens.killTweensOf(t.list);
    this.scene.tweens.add({ targets: t, alpha: 0, duration: 250, onComplete: () => t.destroy() });
  }
}
