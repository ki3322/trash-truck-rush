import { RUN_CONFIG } from '../config/runConfig';
import { aimFromDrag, type DragAim } from '../run/aimInput';
import type { Aim, Landing } from '../run/flight';
import { comboMultiplier, type RunState } from '../run/model';
import { button, formatNumber, h } from '../ui/dom';

export interface RunHudHandlers {
  readonly onLane: (dir: -1 | 1) => void;
  readonly onAim: (aim: Aim) => void;
  readonly onRelease: (armed: boolean) => void;
}

interface Drag {
  readonly id: number;
  /** Start and current position in CSS pixels from the stage's top-left. */
  readonly x: number;
  readonly y: number;
  readonly cx: number;
  readonly cy: number;
  readonly aim: DragAim;
}

const C = RUN_CONFIG;
const SVG_NS = 'http://www.w3.org/2000/svg';
const AIM_COLORS = { idle: '#ffffff', miss: '#ff6b6b', hit: '#4cff7a', perfect: '#ffd700' } as const;
/** Aiming band sizes in design pixels. */
const BAND = { outline: 12, line: 7, knob: 20, knobStroke: 5, labelLift: 70, labelMargin: 150 } as const;
const DANGER_PULSE = { base: 0.18, swing: 0.14, periodMs: 120 } as const;

export const multiplierLabel = (m: number): string => m.toFixed(2).replace(/\.?0+$/, '');
const isTouchDevice = (): boolean => 'ontouchstart' in window || navigator.maxTouchPoints > 0;

function svg<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Readonly<Record<string, string>> = {}): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG_NS, tag);
  Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, v));
  return el;
}

/** Controls and read-outs for the run, as HTML over the 3D view. Owns pointer input. */
export class RunHud {
  private readonly score = h('div', 'hud-score outline-dark', '0');
  private readonly sub = h('div', 'hud-sub outline-dark');
  private readonly combo = h('div', 'hud-combo outline-dark');
  private readonly gap = h('div', 'hud-gap outline-dark');
  private readonly gapFill = h('div', 'gap-fill');
  private readonly bags = h('div', 'hud-bags');
  private readonly bagHint = h('div', 'hud-bag-hint outline-dark');
  private readonly vignette = h('div', 'vignette');
  private readonly aimLabel = h('div', 'aim-label outline-dark');
  private readonly band = svg('svg', { class: 'band' });
  private readonly bandOutline = svg('line', { stroke: 'rgba(45,27,0,0.5)', 'stroke-linecap': 'round' });
  private readonly bandLine = svg('line', { 'stroke-linecap': 'round' });
  private readonly bandKnob = svg('circle', { stroke: '#2d1b00' });
  private tutorial: HTMLElement | null = null;
  private drag: Drag | null = null;
  private shown = { score: '', sub: '', gap: '', bags: -1, combo: -1 };
  private readonly cleanups: (() => void)[] = [];

  constructor(
    private readonly root: HTMLElement,
    private readonly handlers: RunHudHandlers,
    showTutorial: boolean,
    private readonly challengeTarget: number | null,
    /** CSS pixels per design pixel, read live because the window can resize. */
    private readonly unit: () => number,
  ) {
    const touch = isTouchDevice();
    this.band.append(this.bandOutline, this.bandLine, this.bandKnob);
    this.band.style.display = 'none';
    const lane = (label: string, dir: -1 | 1): HTMLButtonElement =>
      button(label, 'btn-yellow btn-lane', () => handlers.onLane(dir), { immediate: true, silent: true });
    root.append(
      this.vignette,
      this.band,
      this.aimLabel,
      h('div', 'hud-top', [
        this.gap,
        this.score,
        this.combo,
        this.sub,
        h('div', 'gap-row', [h('span', 'gap-icon', '🏃'), h('div', 'gap-bar', [this.gapFill]), h('span', 'gap-icon', '🚛')]),
      ]),
      h('div', 'hud-lanes', [!touch && h('div', 'hud-keys outline-dark', 'A / D 換車道・空白鍵丟'), h('div', 'row', [lane('◀', -1), lane('▶', 1)])]),
      h('div', 'hud-right', [this.bags, this.bagHint]),
    );
    this.bindDrag();
    if (showTutorial) this.showTutorial(touch);
  }

  private on<K extends keyof WindowEventMap>(target: Window | HTMLElement, type: K, fn: (e: WindowEventMap[K]) => void): void {
    target.addEventListener(type, fn as EventListener);
    this.cleanups.push(() => target.removeEventListener(type, fn as EventListener));
  }

  private local(e: PointerEvent): { x: number; y: number } {
    const r = this.root.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  /** Any press that isn't on a button starts a swipe-up throw. */
  private bindDrag(): void {
    this.on(this.root, 'pointerdown', (e) => {
      if (this.drag || (e.target as Element).closest('button')) return;
      const p = this.local(e);
      this.drag = { id: e.pointerId, x: p.x, y: p.y, cx: p.x, cy: p.y, aim: aimFromDrag(0, 0, 0, 0) };
    });
    this.on(window, 'pointermove', (e) => {
      const d = this.drag;
      if (!d || e.pointerId !== d.id) return;
      const p = this.local(e);
      const u = this.unit();
      // Drag distances are measured in design pixels so every screen size aims the same.
      const aim = aimFromDrag(d.x / u, d.y / u, p.x / u, p.y / u);
      this.drag = { ...d, cx: p.x, cy: p.y, aim };
      if (aim.armed) this.handlers.onAim(aim);
    });
    const end = (e: PointerEvent): void => {
      const d = this.drag;
      if (!d || e.pointerId !== d.id) return;
      this.drag = null;
      this.hideBand();
      this.handlers.onRelease(d.aim.armed);
    };
    this.on(window, 'pointerup', end);
    this.on(window, 'pointercancel', end);
  }

  private setText(el: HTMLElement, key: 'score' | 'sub' | 'gap', text: string): void {
    if (this.shown[key] === text) return;
    this.shown = { ...this.shown, [key]: text };
    el.textContent = text;
  }

  // ── Per-frame ───────────────────────────────────────────
  render(s: RunState, landing: Landing | null, bestToBeat: number): void {
    const score = Math.floor(s.score);
    this.setText(this.score, 'score', formatNumber(score));
    const friend = this.challengeTarget !== null;
    const target = this.challengeTarget ?? bestToBeat;
    const left = target - score;
    this.setText(this.sub, 'sub', target <= 0 ? '' : left > 0 ? `${friend ? '朋友' : '最高'} ${formatNumber(target)}・還差 ${formatNumber(left)}` : friend ? '🏅 已超越朋友！' : '🏆 新紀錄！');
    if (s.combo !== this.shown.combo) {
      this.shown = { ...this.shown, combo: s.combo };
      this.combo.textContent = s.combo >= 2 ? `🔥×${multiplierLabel(comboMultiplier(s.combo))}` : '';
    }
    this.renderGap(s);
    if (s.bags !== this.shown.bags) this.renderBags(s.bags);
    this.drawBand(landing);
  }

  /** Gap meter: the coloured part shrinks to the right as the truck pulls away. */
  private renderGap(s: RunState): void {
    const danger = s.gapM >= C.dangerGapM;
    const ratio = Math.min(1, Math.max(0, (s.gapM - C.minGapM) / (C.maxGapM - C.minGapM)));
    this.gapFill.style.left = `${ratio * 100}%`;
    this.gapFill.className = `gap-fill ${danger ? 'danger' : ratio > 0.5 ? 'warn' : 'ok'}`;
    this.setText(this.gap, 'gap', danger ? `${s.gapM.toFixed(0)} 公尺 快丟！` : `${s.gapM.toFixed(0)} 公尺`);
    this.gap.classList.toggle('danger', danger);
    this.vignette.style.opacity = danger ? String(DANGER_PULSE.base + DANGER_PULSE.swing * Math.sin(s.timeMs / DANGER_PULSE.periodMs)) : '0';
  }

  private renderBags(bags: number): void {
    this.shown = { ...this.shown, bags };
    this.bags.replaceChildren(...Array.from({ length: C.maxBags }, (_, i) => h('span', i < bags ? 'bag' : 'bag empty')));
    this.bagHint.textContent = bags > 0 ? '往上滑 ↑ 丟垃圾' : '沒垃圾了！快去撿 👉';
    this.bagHint.classList.toggle('danger', bags === 0);
  }

  private hideBand(): void {
    this.band.style.display = 'none';
    this.aimLabel.style.display = 'none';
  }

  private drawBand(landing: Landing | null): void {
    const d = this.drag;
    if (!d || !d.aim.armed) {
      this.hideBand();
      return;
    }
    const u = this.unit();
    const hit = landing !== null && landing.kind !== 'miss';
    const color = !landing ? AIM_COLORS.idle : !hit ? AIM_COLORS.miss : landing.perfect ? AIM_COLORS.perfect : AIM_COLORS.hit;
    const ends = { x1: String(d.x), y1: String(d.y), x2: String(d.cx), y2: String(d.cy) };
    Object.entries(ends).forEach(([k, v]) => {
      this.bandOutline.setAttribute(k, v);
      this.bandLine.setAttribute(k, v);
    });
    this.bandOutline.setAttribute('stroke-width', String(BAND.outline * u));
    this.bandLine.setAttribute('stroke-width', String(BAND.line * u));
    this.bandLine.setAttribute('stroke', color);
    Object.entries({ cx: d.cx, cy: d.cy, r: BAND.knob * u, 'stroke-width': BAND.knobStroke * u }).forEach(([k, v]) => this.bandKnob.setAttribute(k, String(v)));
    this.bandKnob.setAttribute('fill', color);
    this.band.style.display = 'block';

    this.aimLabel.style.display = hit ? 'block' : 'none';
    if (!hit) return;
    const margin = BAND.labelMargin * u;
    this.aimLabel.textContent = landing.perfect ? '完美！放開！' : '可以！放開！';
    this.aimLabel.style.color = landing.perfect ? AIM_COLORS.perfect : AIM_COLORS.hit;
    this.aimLabel.style.left = `${Math.min(this.root.clientWidth - margin, Math.max(margin, d.cx))}px`;
    this.aimLabel.style.top = `${d.cy - BAND.labelLift * u}px`;
  }

  comboPulse(combo: number, multiplier: number): void {
    const el = h('div', 'combo-pulse outline-light', `${combo} 連中！×${multiplierLabel(multiplier)}`);
    el.addEventListener('animationend', () => el.remove(), { once: true });
    this.root.append(el);
  }

  /** Brief full-screen colour flash (hit feedback). */
  flash(color: string): void {
    const el = h('div', 'flash');
    el.style.background = color;
    el.addEventListener('animationend', () => el.remove(), { once: true });
    this.root.append(el);
  }

  // ── First-run tutorial ──────────────────────────────────
  private showTutorial(touch: boolean): void {
    const lines = touch
      ? ['◀ ▶ 閃開障礙、去撿粉紅垃圾袋', '', '在畫面上往上滑 ↑ 丟垃圾', '滑到準星變綠再放開']
      : ['A / D 閃開障礙、去撿粉紅垃圾袋', '', '滑鼠按住往上拖再放開＝丟垃圾', '（或按住空白鍵，準星變綠時放開）'];
    this.tutorial = h('div', 'tutorial', [...lines.map((l) => h('p', '', l || '\u00a0')), h('span', 'tutorial-finger', '👆')]);
    this.root.append(this.tutorial);
  }

  dismissTutorial(): void {
    const t = this.tutorial;
    if (!t) return;
    this.tutorial = null;
    t.classList.add('fade-out');
    t.addEventListener('animationend', () => t.remove(), { once: true });
  }

  dispose(): void {
    this.cleanups.forEach((c) => c());
    this.cleanups.length = 0;
  }
}
