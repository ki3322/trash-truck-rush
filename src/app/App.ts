import type { World3D } from '../three/World3D';
import type { RunOutcome, RunSetup } from '../types';
import { DESIGN_PX_PER_REM, fitStage } from '../ui/layout';

/** One full-screen state of the game. */
export interface Screen {
  update(dtMs: number): void;
  dispose(): void;
}

/** What each screen needs to be handed when it opens. */
export interface ScreenData {
  menu: undefined;
  intro: RunSetup;
  run: RunSetup;
  result: RunOutcome;
}
export type ScreenName = keyof ScreenData;
export type ScreenFactories = { readonly [K in ScreenName]: (app: App, data: ScreenData[K]) => Screen };

/** Longest frame a screen is asked to simulate in one go (tab switches, hitches). */
const MAX_FRAME_MS = 50;

/**
 * The game shell: sizes the stage, runs the frame loop, and swaps screens.
 * The 3D canvas and the HTML interface both live inside `stage`.
 */
export class App {
  private current: Screen | null = null;
  private currentName: ScreenName | null = null;
  private last = 0;
  /** CSS pixels per design pixel; pointer positions are divided by this. */
  unit = 1;

  constructor(
    readonly container: HTMLElement,
    readonly stage: HTMLElement,
    readonly ui: HTMLElement,
    readonly world: World3D | null,
    private readonly factories: ScreenFactories,
  ) {
    this.resize();
    window.addEventListener('resize', () => this.resize());
    window.addEventListener('orientationchange', () => this.resize());
    requestAnimationFrame((t) => this.frame(t));
  }

  /** The open screen and its name (used by automated playtests). */
  get screen(): Screen | null {
    return this.current;
  }

  get screenName(): ScreenName | null {
    return this.currentName;
  }

  private resize(): void {
    const rect = fitStage(this.container.clientWidth, this.container.clientHeight);
    if (rect.unit <= 0) return;
    this.unit = rect.unit;
    Object.assign(this.stage.style, { left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px`, height: `${rect.height}px` });
    document.documentElement.style.fontSize = `${rect.unit * DESIGN_PX_PER_REM}px`;
  }

  go<K extends ScreenName>(name: K, data: ScreenData[K]): void {
    this.current?.dispose();
    this.ui.replaceChildren();
    this.world?.hide();
    this.currentName = name;
    this.current = this.factories[name](this, data);
  }

  private frame(now: number): void {
    const dt = this.last === 0 ? 0 : Math.min(now - this.last, MAX_FRAME_MS);
    this.last = now;
    this.current?.update(dt);
    this.world?.render();
    requestAnimationFrame((t) => this.frame(t));
  }
}
