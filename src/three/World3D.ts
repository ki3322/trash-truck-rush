import * as THREE from 'three';

/**
 * The Three.js canvas that fills the stage, underneath the HTML interface.
 * Renders at the device pixel ratio (capped at 2), so 3D stays sharp on phones.
 */
export class World3D {
  readonly renderer: THREE.WebGLRenderer;
  private readonly canvas: HTMLCanvasElement;
  private active: { scene: THREE.Scene; camera: THREE.PerspectiveCamera } | null = null;
  private lastSize = '';

  private constructor(renderer: THREE.WebGLRenderer, private readonly host: HTMLElement) {
    this.renderer = renderer;
    this.canvas = renderer.domElement;
    this.canvas.id = 'world3d';
    this.canvas.style.display = 'none';
  }

  /** Returns null when WebGL isn't available; screens then use a flat backdrop. */
  static tryCreate(host: HTMLElement): World3D | null {
    try {
      const probe = document.createElement('canvas');
      if (!(probe.getContext('webgl2') || probe.getContext('webgl'))) return null;
      const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      const world = new World3D(renderer, host);
      host.prepend(world.canvas);
      return world;
    } catch {
      return null;
    }
  }

  /** Match the stage's current size (it changes when the window does). */
  private fit(): void {
    const w = this.host.clientWidth;
    const h = this.host.clientHeight;
    const key = `${w}x${h}`;
    if (key === this.lastSize || w === 0 || h === 0) return;
    this.lastSize = key;
    this.renderer.setSize(w, h, false);
    if (this.active) {
      this.active.camera.aspect = w / h;
      this.active.camera.updateProjectionMatrix();
    }
  }

  show(scene: THREE.Scene, camera: THREE.PerspectiveCamera): void {
    this.active = { scene, camera };
    this.canvas.style.display = 'block';
    this.lastSize = '';
    this.fit();
  }

  hide(): void {
    this.active = null;
    this.canvas.style.display = 'none';
  }

  render(): void {
    if (!this.active) return;
    this.fit();
    this.renderer.render(this.active.scene, this.active.camera);
  }

  /** Project a 3D point to a position on the stage, as fractions (0..1) from its top-left. */
  toScreen(point: THREE.Vector3): { x: number; y: number } {
    if (!this.active) return { x: 0.5, y: 0.5 };
    const v = point.clone().project(this.active.camera);
    return { x: (v.x + 1) / 2, y: (1 - v.y) / 2 };
  }

  /**
   * Free the geometry of a scene that is no longer used. Materials and
   * textures are cached and shared between screens, so they are kept.
   */
  static dispose(scene: THREE.Scene): void {
    scene.traverse((obj) => {
      (obj as THREE.Mesh).geometry?.dispose();
    });
    scene.clear();
  }
}
