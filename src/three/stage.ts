import type * as THREE from 'three';

/** A self-contained 3D backdrop for one screen (menu, opening, result). */
export interface Stage3D {
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  update(dtMs: number): void;
  dispose(): void;
}
