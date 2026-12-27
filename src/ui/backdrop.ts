import type Phaser from 'phaser';
import { COLORS } from './theme';
import { DESIGN_HEIGHT, VIEW } from './view';

const BAG_COLOR = 0xff9ec7;

/**
 * Vertical gradient over the whole view (design area plus the tall-phone
 * strips). Opaque it stands in for the 3D layer when WebGL is missing;
 * translucent it tints the 3D scene so text stays readable.
 */
export function paintBackdrop(scene: Phaser.Scene, topColor: number, bottomColor: number, alpha = 1): Phaser.GameObjects.Graphics {
  const g = scene.add.graphics().setDepth(-100);
  g.fillGradientStyle(topColor, topColor, bottomColor, bottomColor, alpha);
  g.fillRect(0, -VIEW.half, VIEW.width, DESIGN_HEIGHT + VIEW.half * 2);
  return g;
}

/** Small garbage-bag icon for HUD counters. */
export function drawBag(g: Phaser.GameObjects.Graphics, x: number, y: number, s = 1): void {
  g.fillStyle(COLORS.ink, 1);
  g.fillEllipse(x, y + 2 * s, 36 * s, 34 * s);
  g.fillStyle(BAG_COLOR, 1);
  g.fillEllipse(x, y, 32 * s, 30 * s);
  g.fillStyle(0xffffff, 0.45);
  g.fillEllipse(x - 7 * s, y - 6 * s, 9 * s, 7 * s);
  g.fillStyle(BAG_COLOR, 1);
  g.fillTriangle(x - 7 * s, y - 13 * s, x + 7 * s, y - 13 * s, x, y - 4 * s);
  g.fillStyle(COLORS.ink, 1);
  g.fillTriangle(x - 8 * s, y - 22 * s, x - 1 * s, y - 13 * s, x - 9 * s, y - 13 * s);
  g.fillTriangle(x + 8 * s, y - 22 * s, x + 1 * s, y - 13 * s, x + 9 * s, y - 13 * s);
}
