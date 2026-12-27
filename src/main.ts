import './style.css';
import { App, type ScreenFactories } from './app/App';
import { IntroScreen } from './screens/IntroScreen';
import { MenuScreen } from './screens/MenuScreen';
import { ResultScreen } from './screens/ResultScreen';
import { RunScreen } from './screens/RunScreen';
import { initAnalytics, track } from './systems/AnalyticsSystem';
import { audio } from './systems/AudioSystem';
import { challengeFromLocation } from './systems/ChallengeSystem';
import { gameFlow } from './systems/GameFlow';
import { setDifficulty, setPendingChallenge } from './state';
import { World3D } from './three/World3D';
import { h } from './ui/dom';

initAnalytics(import.meta.env.VITE_GA_ID as string | undefined);

const challenge = challengeFromLocation(window.location.search);
if (challenge) {
  setPendingChallenge(challenge);
  setDifficulty(challenge.difficulty);
  track('challenge_open', { difficulty: challenge.difficulty });
}

// Block pinch/double-tap zoom and scroll bounce inside the game.
document.addEventListener('gesturestart', (e) => e.preventDefault());
document.addEventListener('dblclick', (e) => e.preventDefault());
// Long-press on phones would open the image/context menu over the game.
document.addEventListener('contextmenu', (e) => e.preventDefault());
// iOS only allows audio after a touch: unlock on the very first one, anywhere.
document.addEventListener('pointerdown', () => audio.unlock(), { passive: true });

const SCREENS: ScreenFactories = {
  menu: (app) => new MenuScreen(app),
  intro: (app, setup) => new IntroScreen(app, setup),
  run: (app, setup) => new RunScreen(app, setup),
  result: (app, outcome) => new ResultScreen(app, outcome),
};

function start(): void {
  const container = document.getElementById('game');
  if (!container) throw new Error('Missing #game container');
  const ui = h('div', '');
  ui.id = 'ui';
  const stage = h('div', '', [ui]);
  stage.id = 'stage';
  container.append(stage);

  const app = new App(container, stage, ui, World3D.tryCreate(stage), SCREENS);
  gameFlow.go('menu');
  app.go('menu', undefined);
  document.getElementById('loading')?.remove();

  // Expose for automated playtesting in development only.
  if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__app = app;
}

start();
