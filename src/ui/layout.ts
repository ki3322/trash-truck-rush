import { GAME_CONFIG } from '../config/gameConfig';

/**
 * Mobile-first viewport. The game is designed in a 720-wide space that is
 * 1280 tall on 16:9 screens; tall phones (19.5:9 etc.) get extra height
 * instead of black bars, up to MAX_VIEW_HEIGHT.
 */
export const DESIGN_WIDTH = GAME_CONFIG.width;
export const DESIGN_HEIGHT = GAME_CONFIG.height;
export const MAX_VIEW_HEIGHT = 1600;
/** 1rem is this many design pixels, so CSS sizes read as design px ÷ 10. */
export const DESIGN_PX_PER_REM = 10;

export function computeViewHeight(innerWidth: number, innerHeight: number): number {
  if (!(innerWidth > 0 && innerHeight > 0)) return DESIGN_HEIGHT;
  const fitted = Math.round((DESIGN_WIDTH * innerHeight) / innerWidth);
  const clamped = Math.min(MAX_VIEW_HEIGHT, Math.max(DESIGN_HEIGHT, fitted));
  return clamped - (clamped % 2);
}

export interface StageRect {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
  /** CSS pixels per design pixel. */
  readonly unit: number;
}

/** Largest stage with the design aspect that fits the container, centred. */
export function fitStage(containerWidth: number, containerHeight: number): StageRect {
  const viewHeight = computeViewHeight(containerWidth, containerHeight);
  if (!(containerWidth > 0 && containerHeight > 0)) return { left: 0, top: 0, width: 0, height: 0, unit: 0 };
  const unit = Math.min(containerWidth / DESIGN_WIDTH, containerHeight / viewHeight);
  const width = DESIGN_WIDTH * unit;
  const height = viewHeight * unit;
  return { left: (containerWidth - width) / 2, top: (containerHeight - height) / 2, width, height, unit };
}
