import type { Aim } from './flight';

/** Drag distances in design pixels (the 720-wide game space). */
export const AIM_INPUT = {
  deadZonePx: 26,
  maxPullPx: 300,
  lateralPx: 220,
} as const;

export interface DragAim extends Aim {
  /** False inside the dead zone: lifting the finger cancels instead of throwing. */
  readonly armed: boolean;
}

/**
 * Swipe-up throw: dragging up sets the power, dragging sideways aims left or
 * right. A press that never moves up is just a tap and throws nothing.
 */
export function aimFromDrag(startX: number, startY: number, curX: number, curY: number): DragAim {
  const up = startY - curY;
  const armed = up >= AIM_INPUT.deadZonePx;
  const span = AIM_INPUT.maxPullPx - AIM_INPUT.deadZonePx;
  return {
    armed,
    power: armed ? Math.min(1, (up - AIM_INPUT.deadZonePx) / span) : 0,
    lateral: Math.max(-1, Math.min(1, (curX - startX) / AIM_INPUT.lateralPx)),
  };
}
