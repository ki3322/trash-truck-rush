import { audio } from '../systems/AudioSystem';

type Child = Node | string | null | undefined | false;

/** Create an element with a class, and either text or children. */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', content: string | readonly Child[] = ''): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (typeof content === 'string') el.textContent = content;
  else content.forEach((c) => c && el.append(c));
  return el;
}

export interface ButtonOptions {
  /** Fire as soon as the finger lands (for in-game controls) instead of on release. */
  readonly immediate?: boolean;
  readonly silent?: boolean;
}

export function button(label: string, className: string, onPress: () => void, opts: ButtonOptions = {}): HTMLButtonElement {
  const el = h('button', `btn ${className}`, label);
  el.type = 'button';
  const fire = (): void => {
    if (el.disabled) return;
    if (!opts.silent) audio.play('click');
    onPress();
  };
  if (opts.immediate) {
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      fire();
    });
  } else {
    el.addEventListener('click', fire);
  }
  return el;
}

/** Remove an element once its CSS animation has played. */
function removeAfterAnimation(el: HTMLElement): void {
  el.addEventListener('animationend', () => el.remove(), { once: true });
}

/** Short floating message near the bottom of the screen. */
export function toast(root: HTMLElement, message: string): void {
  const el = h('div', 'toast', message);
  root.append(el);
  removeAfterAnimation(el);
}

/** Floating "+200" style text that rises and fades. Position is a fraction of the stage. */
export function popText(root: HTMLElement, x: number, y: number, message: string, color = '#ffffff', sizeRem = 3.4): void {
  const el = h('div', 'pop outline-dark', message);
  el.style.left = `${x * 100}%`;
  el.style.top = `${y * 100}%`;
  el.style.color = color;
  el.style.fontSize = `${sizeRem}rem`;
  root.append(el);
  removeAfterAnimation(el);
}

/** Big centred announcement that pops in and fades. */
export function banner(root: HTMLElement, message: string, color: string, y = 0.36): void {
  const el = h('div', 'banner outline-light', message);
  el.style.top = `${y * 100}%`;
  el.style.color = color;
  root.append(el);
  removeAfterAnimation(el);
}

/** Modal panel with a title, body lines and a close button. */
export function showOverlay(root: HTMLElement, title: string, lines: readonly string[]): HTMLElement {
  const shade = h('div', 'modal');
  const close = button('知道了', 'btn-yellow modal-close', () => shade.remove());
  shade.append(h('div', 'modal-panel', [h('h2', 'modal-title', title), h('div', 'modal-body', lines.map((l) => h('p', '', l || '\u00a0'))), close]));
  root.append(shade);
  return shade;
}

export const formatNumber = (n: number): string => Math.round(n).toLocaleString('zh-TW');
