import * as THREE from 'three';
import { DIFFICULTY_CONFIG } from '../config/difficultyConfig';
import { GAME_CONFIG } from '../config/gameConfig';
import { Truck3D, box, makeBag } from './models';
import { HERO_LOOK, Person3D } from './person';
import type { Stage3D } from './stage';
import { STREET, StreetSet, lightStreet } from './street';
import { signTexture, tileTexture } from './textures';
import { World3D } from './World3D';

/** Story beats, in order; the opening screen decides when each one starts. */
export type IntroBeat = 'phone' | 'hear' | 'shock' | 'go';

/** Ground-floor flat beside the alley (metres). The window wall faces the road. */
const ROOM = {
  x0: -4.5, x1: 4.5, zWindow: STREET.roadWidth / 2 + 0.9, depth: 6.4, height: 3.3, wall: 0.2,
  window: { x0: -2.6, x1: 0.8, y0: 1.0, y1: 2.5 },
  wallColor: 0xf3e7c9,
} as const;
const HERO_START = new THREE.Vector3(-0.9, 0, ROOM.zWindow + 1.6);
const BAG_SPOT = new THREE.Vector3(0.3, 0.36, ROOM.zWindow + 1.0);
/** Timed so the truck fills the window as the hero realises what the music is. */
const TRUCK = { startX: -24, speedMps: 6.25, z: -1 } as const;
const HERO_RUN_MPS = 5.5;
/** Radians; the hero normally faces +x, the window is toward -z. */
const HERO_TURN_TO_WINDOW = 1.1;
const CAMERA_HOME = new THREE.Vector3(2.6, 1.7, ROOM.zWindow + 5.2);
const LOOK_HOME = new THREE.Vector3(-0.9, 1.45, ROOM.zWindow + 0.8);
/** Where the camera ends up looking once the hero bolts: out of the window at the truck. */
const LOOK_WINDOW = new THREE.Vector3(-1.3, 1.7, ROOM.zWindow - 1);

/** Opening cutscene: at home on the phone, the truck rolls past the window, grab the bag and run. */
export class IntroStage implements Stage3D {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(62, GAME_CONFIG.width / GAME_CONFIG.height, 0.2, 200);
  private readonly street: StreetSet;
  private readonly truck: Truck3D;
  private readonly hero: Person3D;
  private readonly phone: THREE.Mesh;
  private readonly bag: THREE.Group;
  private readonly look = LOOK_HOME.clone();
  private readonly owned: THREE.Material[] = [];
  private beat: IntroBeat = 'phone';
  private beatTime = 0;
  private truckMoving = false;
  private shake = 0;

  constructor() {
    lightStreet(this.scene);
    this.street = new StreetSet(this.scene, [-1], -60);
    this.buildRoom();

    this.truck = new Truck3D(DIFFICULTY_CONFIG.normal.openingWidth);
    this.truck.root.position.set(TRUCK.startX, 0, TRUCK.z);
    this.scene.add(this.truck.root);

    this.hero = new Person3D(HERO_LOOK).setPose('idle').setBagVisible(false);
    this.hero.root.position.copy(HERO_START);
    this.phone = box(0.05, 0.3, 0.17, 0x222222);
    this.phone.position.set(0.5, 1.5, 0.2);
    this.hero.root.add(this.phone);
    this.scene.add(this.hero.root);

    this.bag = makeBag(HERO_LOOK.bag, 1.1);
    this.bag.position.copy(BAG_SPOT);
    this.scene.add(this.bag);

    this.camera.position.copy(CAMERA_HOME);
    this.camera.lookAt(this.look);
  }

  private add(mesh: THREE.Object3D, x: number, y: number, z: number): void {
    mesh.position.set(x, y, z);
    this.scene.add(mesh);
  }

  private buildRoom(): void {
    const { x0, x1, zWindow, depth, height, wall, window: w, wallColor } = ROOM;
    const width = x1 - x0;
    const midX = (x0 + x1) / 2;
    const zBack = zWindow + depth;

    const floorMat = new THREE.MeshLambertMaterial({ map: tileTexture(0xd9b38c, 0xb08968, width / 0.8, depth / 0.8) });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), floorMat);
    floor.rotation.x = -Math.PI / 2;
    this.add(floor, midX, 0.03, zWindow + depth / 2);
    this.owned.push(floorMat);
    // Unlit ceiling: lit from below it would go muddy brown.
    const ceilingMat = new THREE.MeshBasicMaterial({ color: 0xfaf3e0 });
    this.add(new THREE.Mesh(new THREE.BoxGeometry(width, wall, depth), ceilingMat), midX, height + wall / 2, zWindow + depth / 2);
    this.owned.push(ceilingMat);
    const lamp = new THREE.PointLight(0xfff0d0, 1.6, 0, 0);
    this.add(lamp, midX, height - 0.4, zWindow + depth / 2);

    // Window wall: four pieces around the opening, plus the green iron grille.
    this.add(box(width, w.y0, wall, wallColor), midX, w.y0 / 2, zWindow);
    this.add(box(width, height - w.y1, wall, wallColor), midX, (height + w.y1) / 2, zWindow);
    this.add(box(w.x0 - x0, w.y1 - w.y0, wall, wallColor), (x0 + w.x0) / 2, (w.y0 + w.y1) / 2, zWindow);
    this.add(box(x1 - w.x1, w.y1 - w.y0, wall, wallColor), (x1 + w.x1) / 2, (w.y0 + w.y1) / 2, zWindow);
    for (let x = w.x0; x <= w.x1 + 0.01; x += 0.34) this.add(box(0.04, w.y1 - w.y0, 0.04, 0x3f7d4f), x, (w.y0 + w.y1) / 2, zWindow - 0.14);
    for (const y of [w.y0 + 0.04, (w.y0 + w.y1) / 2, w.y1 - 0.04]) this.add(box(w.x1 - w.x0, 0.05, 0.05, 0x3f7d4f), (w.x0 + w.x1) / 2, y, zWindow - 0.14);

    // Side and back walls.
    this.add(box(wall, height, depth, wallColor), x0, height / 2, zWindow + depth / 2);
    this.add(box(width, height, wall, wallColor), midX, height / 2, zBack);

    // Sofa under the calendar.
    const sofaX = x0 + 0.75;
    const sofaZ = zWindow + 2.6;
    this.add(box(1.1, 0.5, 2.6, 0x86b25f), sofaX, 0.3, sofaZ);
    this.add(box(0.3, 1.0, 2.6, 0x6a994e), x0 + 0.3, 0.55, sofaZ);
    for (const dz of [-1.4, 1.4]) this.add(box(1.1, 0.75, 0.25, 0x6a994e), sofaX, 0.42, sofaZ + dz);

    const calendarMat = new THREE.MeshBasicMaterial({ map: signTexture('週二 倒垃圾', 0xe63946, '#ffffff', 512, 256) });
    const calendar = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.75), calendarMat);
    calendar.rotation.y = Math.PI / 2;
    this.add(calendar, x0 + wall / 2 + 0.02, 2.25, sofaZ);
    this.owned.push(calendarMat);
  }

  /** Start the next story beat. */
  play(beat: IntroBeat): void {
    this.beat = beat;
    this.beatTime = 0;
    if (beat === 'hear') this.truckMoving = true;
    if (beat === 'shock') {
      // Spin round to stare out of the window.
      this.hero.setFace('shock');
      this.hero.root.rotation.y = HERO_TURN_TO_WINDOW;
      this.phone.visible = false;
    }
    if (beat === 'go') {
      this.shake = 1;
      this.bag.visible = false;
      this.hero.root.rotation.y = 0;
      this.hero.setPose('run').setRunSpeed(1).setFace('panic').setBagVisible(true);
    }
  }

  update(dtMs: number): void {
    const dt = dtMs / 1000;
    this.beatTime += dt;
    if (this.truckMoving) {
      this.truck.root.position.x += TRUCK.speedMps * dt;
      this.truck.tick(dtMs, TRUCK.speedMps * GAME_CONFIG.pxPerMeter);
    }
    if (this.beat === 'go') this.hero.root.position.x += HERO_RUN_MPS * dt;
    this.hero.tick(dtMs);

    // The camera drifts in, then swings to the window once the truck is the story.
    const target = this.beat === 'phone' ? LOOK_HOME : LOOK_WINDOW;
    this.look.lerp(target, Math.min(1, dt * (this.beat === 'go' ? 3.5 : 1.2)));
    this.shake = Math.max(0, this.shake - dt * 2);
    const jolt = this.shake * 0.08;
    const push = this.beat === 'phone' ? 0 : Math.min(1, this.beatTime * 0.5) * 0.5;
    this.camera.position.set(
      CAMERA_HOME.x - push + Math.sin(this.beatTime * 47) * jolt,
      CAMERA_HOME.y + Math.sin(this.beatTime * 39) * jolt,
      CAMERA_HOME.z - push * 0.6,
    );
    this.camera.lookAt(this.look);
  }

  dispose(): void {
    this.owned.forEach((m) => m.dispose());
    this.street.dispose();
    World3D.dispose(this.scene);
  }
}
