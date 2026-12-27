import type { App } from '../app/App';
import { ScreenBase } from '../app/ScreenBase';
import { DIFFICULTY_CONFIG } from '../config/difficultyConfig';
import { TUNES, tuneForSeed } from '../config/tunes';
import { audio } from '../systems/AudioSystem';
import { gameFlow } from '../systems/GameFlow';
import { IntroStage, type IntroBeat } from '../three/IntroStage';
import type { RunSetup } from '../types';
import { button, h } from '../ui/dom';

const KEY_ARM_MS = 400;
/** When each story beat starts (ms) and when the run begins. */
const BEAT_AT_MS: Readonly<Record<IntroBeat, number>> = { phone: 0, hear: 1500, shock: 2700, go: 3900 };
const END_AT_MS = 5300;
const NOTES = { count: 16, everyMs: 240, glyphs: ['♪', '♫', '♬'] } as const;

/** Skippable 3D story beat. The game clock does not run here. */
export class IntroScreen extends ScreenBase {
  private readonly scenery: IntroStage | null;
  private readonly caption = h('div', 'intro-caption outline-light');
  private leaving = false;

  constructor(app: App, readonly setup: RunSetup) {
    super(app, 'intro');
    this.scenery = this.mountStage(() => new IntroStage());
    const tune = tuneForSeed(setup.seed);

    this.el.append(
      h('div', 'intro-time outline-light', `晚上 7:58・${DIFFICULTY_CONFIG[setup.difficulty].label}模式`),
      button('跳過 ▶▶', 'btn-white btn-skip', () => this.proceed()),
      this.caption,
    );

    this.beat('phone', '（滑手機中…）', true);
    this.after(BEAT_AT_MS.hear, () => {
      audio.startTruckMusic(tune, 0.9);
      this.spawnNotes();
      this.beat('hear', '等等……');
    });
    this.after(BEAT_AT_MS.shock, () => this.beat('shock', `這聲音是……\n〈${TUNES[tune].title}〉`, true));
    this.after(BEAT_AT_MS.go, () => {
      this.beat('go', '垃圾車來了！！！');
      this.el.classList.add('shake');
    });
    this.after(END_AT_MS, () => this.proceed());

    this.onKey(['Space', 'Enter', 'NumpadEnter'], () => this.proceed(), KEY_ARM_MS);
  }

  /** Caption currently on screen (read by automated tests). */
  get captionText(): string {
    return this.caption.textContent ?? '';
  }

  private beat(beat: IntroBeat, text: string, small = false): void {
    this.scenery?.play(beat);
    this.caption.textContent = text;
    this.caption.classList.toggle('small', small);
    // Restart the pop-in animation.
    this.caption.classList.remove('pop-in');
    void this.caption.offsetWidth;
    this.caption.classList.add('pop-in');
  }

  /** Music notes drifting up the screen once the truck can be heard. */
  private spawnNotes(): void {
    for (let i = 0; i < NOTES.count; i++) {
      this.after(i * NOTES.everyMs, () => {
        const note = h('div', 'note outline-light', NOTES.glyphs[Math.floor(Math.random() * NOTES.glyphs.length)]);
        note.style.left = `${10 + Math.random() * 80}%`;
        note.style.top = `${38 + Math.random() * 18}%`;
        note.addEventListener('animationend', () => note.remove(), { once: true });
        this.el.append(note);
      });
    }
  }

  private proceed(): void {
    if (this.leaving) return;
    this.leaving = true;
    audio.unlock();
    if (!gameFlow.go('run')) return;
    this.app.go('run', this.setup);
  }
}
