import type { Stage3D } from '../three/stage';
import { h } from '../ui/dom';
import type { App, Screen } from './App';

interface Timer {
  readonly at: number;
  readonly fn: () => void;
}

/**
 * Shared plumbing for screens: a root element, timers that follow the game
 * clock (so they pause with the tab), listeners that are removed on exit,
 * and an optional 3D backdrop.
 */
export abstract class ScreenBase implements Screen {
  readonly el: HTMLDivElement;
  protected elapsed = 0;
  private timers: Timer[] = [];
  private readonly cleanups: (() => void)[] = [];
  private stage: Stage3D | null = null;

  constructor(protected readonly app: App, name: string) {
    this.el = h('div', `screen screen-${name}`);
    app.ui.append(this.el);
  }

  /** Run `fn` once, `ms` of game time from now. */
  protected after(ms: number, fn: () => void): void {
    this.timers = [...this.timers, { at: this.elapsed + ms, fn }];
  }

  protected listen<K extends keyof WindowEventMap>(target: Window | HTMLElement, type: K, handler: (e: WindowEventMap[K]) => void, options?: AddEventListenerOptions): void {
    target.addEventListener(type, handler as EventListener, options);
    this.cleanups.push(() => target.removeEventListener(type, handler as EventListener, options));
  }

  /**
   * Key press that ignores OS auto-repeat and, optionally, presses in the
   * first `armMs` so a key still held from the previous screen can't fire.
   */
  protected onKey(codes: readonly string[], handler: () => void, armMs = 0): void {
    this.listen(window, 'keydown', (e) => {
      if (e.repeat || this.elapsed < armMs || !codes.includes(e.code)) return;
      e.preventDefault();
      handler();
    });
  }

  /** Show a 3D backdrop for this screen; false (and a flat CSS backdrop) without WebGL. */
  protected mountStage<T extends Stage3D>(build: () => T): T | null {
    const { world } = this.app;
    if (!world) {
      this.el.classList.add('no-3d');
      return null;
    }
    const stage = build();
    this.stage = stage;
    world.show(stage.scene, stage.camera);
    return stage;
  }

  update(dtMs: number): void {
    this.elapsed += dtMs;
    const due = this.timers.filter((t) => t.at <= this.elapsed);
    if (due.length > 0) {
      this.timers = this.timers.filter((t) => t.at > this.elapsed);
      due.forEach((t) => t.fn());
    }
    this.stage?.update(dtMs);
    this.tick(dtMs);
  }

  /** Per-frame work for the concrete screen. */
  protected tick(_dtMs: number): void {}

  dispose(): void {
    this.timers = [];
    this.cleanups.forEach((c) => c());
    this.cleanups.length = 0;
    this.stage?.dispose();
    this.stage = null;
    this.el.remove();
  }
}
