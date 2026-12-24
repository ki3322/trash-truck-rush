import { expect, test, type Page } from '@playwright/test';

/* eslint-disable @typescript-eslint/no-explicit-any */
type W = { __game: any; __bot?: number };

const game = (page: Page) => page.evaluate(() => (window as unknown as W).__game.scene.getScenes(true).map((s: any) => s.scene.key).join(','));

async function waitForScene(page: Page, key: string, timeout = 15_000) {
  await page.waitForFunction((k) => (window as unknown as W).__game?.scene.getScene(k)?.sys.isActive(), key, { timeout });
}

const runState = (page: Page) =>
  page.evaluate(() => {
    const r = (window as unknown as W).__game.scene.getScene('Run');
    const s = r.state;
    return { score: s.score, gapM: s.gapM, bags: s.bags, delivered: s.delivered, stumbles: s.stumbles, throws: s.throws, flying: s.flight !== null, lane: r.currentLane(), over: s.over };
  });

async function startRun(page: Page, difficulty: 'normal' | 'hard' | 'hell', url = '/') {
  await page.goto(url);
  await waitForScene(page, 'Menu');
  await page.evaluate((d) => {
    const m = (window as unknown as W).__game.scene.getScene('Menu');
    m.selectDifficulty(d);
    m.startGame();
  }, difficulty);
  await waitForScene(page, 'Intro');
  await page.waitForTimeout(500); // keys are armed shortly after a scene starts
  await page.keyboard.press('Space'); // skip intro
  await waitForScene(page, 'Run');
  await page.waitForFunction(() => (window as unknown as W).__game.scene.getScene('Run').running, null, { timeout: 10_000 });
}

/** Design-space point → CSS pixels on the page. */
async function toCss(page: Page, x: number, yFromBottom: number) {
  return page.evaluate(([dx, dy]) => {
    const g = (window as unknown as W).__game;
    const rect = g.canvas.getBoundingClientRect();
    const k = rect.width / g.scale.width;
    return { x: rect.left + dx * k, y: rect.top + (g.scale.height - dy) * k };
  }, [x, yFromBottom] as const);
}

/** A simple player: dodge obstacles, grab bags, throw whenever the game says it would go in. */
async function startBot(page: Page) {
  await page.evaluate(() => {
    const w = window as unknown as W;
    const r = w.__game.scene.getScene('Run');
    const LOOK_AHEAD = 16;
    const HAZARDS = ['scooter', 'cabinet', 'granny'];
    w.__bot = window.setInterval(() => {
      if (!r.running) return;
      const s = r.state;
      const x = s.truckX - s.gapM;
      const ahead = s.items.filter((it: any) => !it.spent && it.x > x - 1 && it.x < x + LOOK_AHEAD);
      const blocked = (lane: number) => ahead.some((it: any) => it.lane === lane && HAZARDS.includes(it.kind));
      const hasBag = (lane: number) => ahead.some((it: any) => it.lane === lane && it.kind === 'bag');
      const lanes = [r.targetLane, 0, -1, 1].filter((l: number) => !blocked(l));
      const pick = lanes.find((l: number) => hasBag(l)) ?? lanes[0];
      if (pick !== undefined) r.targetLane = pick;
      if (s.bags === 0 || s.flight) return;
      for (const lateral of [0, -0.4, 0.4, -0.8, 0.8]) {
        const aim = { power: 0.5, lateral };
        if (r.preview(aim).kind === 'hit') {
          r.throwNow(aim);
          return;
        }
      }
    }, 50);
  });
}

const stopBot = (page: Page) => page.evaluate(() => window.clearInterval((window as unknown as W).__bot));

/** Push the truck to the edge of escaping so the run ends within a moment. */
const letTruckEscape = (page: Page) =>
  page.evaluate(() => {
    const r = (window as unknown as W).__game.scene.getScene('Run');
    r.state = { ...r.state, gapM: 31.95, surgeM: 0, bags: 0 };
  });

test('menu renders with no errors', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto('/');
  await waitForScene(page, 'Menu');
  expect(await game(page)).toBe('Menu');
  expect(errors).toEqual([]);
});

for (const difficulty of ['normal', 'hard', 'hell'] as const) {
  test(`a full run on ${difficulty}: dodge, pick up, deliver, then lose the truck`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    await startRun(page, difficulty);
    await startBot(page);
    await page.waitForFunction(() => (window as unknown as W).__game.scene.getScene('Run').state.delivered >= 3, null, { timeout: 40_000 });
    await stopBot(page);
    const mid = await runState(page);
    expect(mid.score).toBeGreaterThan(300);
    expect(mid.over).toBe(false);

    await letTruckEscape(page);
    await waitForScene(page, 'Result', 20_000);
    const result = await page.evaluate(() => {
      const s = (window as unknown as W).__game.scene.getScene('Result');
      return { outcome: s.outcome, url: s.summary.challengeUrl, title: s.summary.title.id };
    });
    expect(result.outcome.delivered).toBeGreaterThanOrEqual(3);
    expect(result.outcome.score).toBeGreaterThanOrEqual(Math.floor(mid.score));
    expect(result.outcome.setup.difficulty).toBe(difficulty);
    expect(result.url).toMatch(/\?challenge=2\.[nhx]\.[0-9a-z]+\.\d+\.\d+$/);
    expect(result.title.length).toBeGreaterThan(0);
    expect(errors).toEqual([]);
  });
}

test('the truck gets away if you never throw, and retry goes straight back to the street', async ({ page }) => {
  await startRun(page, 'normal');
  const before = await runState(page);
  await page.waitForTimeout(1500);
  const after = await runState(page);
  expect(after.gapM).toBeGreaterThan(before.gapM);
  expect(after.score).toBeGreaterThan(before.score);

  await letTruckEscape(page);
  await waitForScene(page, 'Result', 20_000);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('trash-truck-rush.save') ?? '{}'));
  expect(saved.version).toBe(2);
  expect(saved.stats.plays).toBe(1);

  await page.waitForTimeout(900); // retry key is armed late
  await page.keyboard.press('Enter');
  await waitForScene(page, 'Run');
  await page.waitForFunction(() => (window as unknown as W).__game.scene.getScene('Run').running, null, { timeout: 10_000 });
  const fresh = await runState(page);
  expect(fresh.delivered).toBe(0);
  expect(fresh.gapM).toBeLessThan(15);
});

test('touch: lane buttons steer, a tap wastes nothing, a swipe up throws a bag', async ({ page }) => {
  await startRun(page, 'normal');
  const right = await toCss(page, 22 + 150 + 14 + 75, 110);
  const left = await toCss(page, 22 + 75, 110);
  await page.touchscreen.tap(right.x, right.y);
  await page.waitForFunction(() => (window as unknown as W).__game.scene.getScene('Run').currentLane() === 1, null, { timeout: 3000 });
  await page.touchscreen.tap(left.x, left.y);
  await page.touchscreen.tap(left.x, left.y);
  await page.waitForFunction(() => (window as unknown as W).__game.scene.getScene('Run').currentLane() === -1, null, { timeout: 3000 });

  const mid = await toCss(page, 400, 500);
  const bags = (await runState(page)).bags;
  await page.touchscreen.tap(mid.x, mid.y);
  await page.waitForTimeout(200);
  expect((await runState(page)).throws).toBe(0);

  // Swipe up with a real touch sequence.
  const cdp = await page.context().newCDPSession(page);
  const touch = (type: string, y: number | null) =>
    cdp.send('Input.dispatchTouchEvent', { type: type as 'touchStart', touchPoints: y === null ? [] : [{ x: mid.x, y, id: 1 }] });
  await touch('touchStart', mid.y);
  for (let i = 1; i <= 8; i++) {
    await touch('touchMove', mid.y - i * 10);
    await page.waitForTimeout(20);
  }
  const aiming = await page.evaluate(() => (window as unknown as W).__game.scene.getScene('Run').aim);
  expect(aiming).not.toBeNull();
  expect(aiming.power).toBeGreaterThan(0);
  await touch('touchEnd', null);
  await page.waitForTimeout(150);
  const thrown = await runState(page);
  expect(thrown.throws).toBe(1);
  expect(thrown.bags).toBeLessThanOrEqual(bags);
});

test('keyboard: A/D change lanes and holding Space then releasing throws', async ({ page }) => {
  await startRun(page, 'normal');
  await page.keyboard.press('KeyD');
  await page.waitForFunction(() => (window as unknown as W).__game.scene.getScene('Run').currentLane() === 1, null, { timeout: 3000 });
  await page.keyboard.press('ArrowLeft');
  await page.waitForFunction(() => (window as unknown as W).__game.scene.getScene('Run').currentLane() === 0, null, { timeout: 3000 });
  await page.keyboard.down('Space');
  await page.waitForTimeout(350);
  await page.keyboard.up('Space');
  await page.waitForTimeout(150);
  expect((await runState(page)).throws).toBe(1);
});

test('challenge link locks difficulty and seed, and the result compares with the friend', async ({ page }) => {
  await page.goto('/?challenge=2.x.abc123.2850.168');
  await waitForScene(page, 'Menu');
  expect(await page.evaluate(() => (window as unknown as W).__game.scene.getScene('Menu').challengePanel !== null)).toBe(true);
  await page.evaluate(() => (window as unknown as W).__game.scene.getScene('Menu').startGame());
  await waitForScene(page, 'Intro');
  const setup = await page.evaluate(() => (window as unknown as W).__game.scene.getScene('Intro').setup);
  expect(setup.difficulty).toBe('hell');
  expect(setup.seed).toBe(parseInt('abc123', 36));
  expect(setup.challenge.targetScore).toBe(2850);
});

test('tampered and old-version challenge links are ignored', async ({ page }) => {
  for (const code of ['2.h.%3Cscript%3E.99999999.1', '1.h.abc123.2850.168']) {
    await page.goto(`/?challenge=${code}`);
    await waitForScene(page, 'Menu');
    expect(await page.evaluate(() => (window as unknown as W).__game.scene.getScene('Menu').challengePanel)).toBeNull();
  }
});

test('game still works when localStorage is blocked', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', { get() { throw new Error('blocked'); } });
  });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await startRun(page, 'normal');
  await letTruckEscape(page);
  await waitForScene(page, 'Result', 20_000);
  expect(errors).toEqual([]);
});

test('Threads fallback reports opened, not failed, when a tab opens', async ({ page }) => {
  await page.goto('/');
  await waitForScene(page, 'Menu');
  const result = await page.evaluate(async () => {
    const opened: string[] = [];
    window.open = ((url: string) => { opened.push(url); return {} as Window; }) as typeof window.open;
    const m = await import('/src/systems/ShareSystem.ts' as string);
    const r = await m.shareToThreads('hello', null);
    return { r, url: opened[0] };
  });
  expect(result.r).toBe('opened_threads');
  expect(result.url).toContain('threads.net/intent/post?text=hello');
});
