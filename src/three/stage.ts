import Phaser from 'phaser';
import type * as THREE from 'three';
import { getWorld3D } from './World3D';

/** A self-contained 3D backdrop for one screen (menu, opening, result). */
export interface Stage3D {
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  update(dtMs: number): void;
  dispose(): void;
}

/** Longest frame a stage will animate in one go (tab switches, hitches). */
const MAX_FRAME_MS = 50;

/**
 * Show a stage under a Phaser scene for as long as that scene runs: it is
 * animated and rendered every frame and torn down on shutdown. Returns null
 * when WebGL is unavailable so the scene can paint a flat backdrop instead.
 */
export function mountStage<T extends Stage3D>(host: Phaser.Scene, build: () => T): T | null {
  const world = getWorld3D();
  if (!world) return null;
  const stage = build();
  const canvas = host.game.canvas;
  world.show(stage.scene, stage.camera, canvas);
  const tick = (_time: number, delta: number): void => {
    stage.update(Math.min(delta, MAX_FRAME_MS));
    world.render(canvas);
  };
  host.events.on(Phaser.Scenes.Events.UPDATE, tick);
  host.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
    host.events.off(Phaser.Scenes.Events.UPDATE, tick);
    world.hide();
    stage.dispose();
  });
  return stage;
}
