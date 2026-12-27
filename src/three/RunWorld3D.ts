import * as THREE from 'three';
import { DIFFICULTY_CONFIG } from '../config/difficultyConfig';
import { RUN_CONFIG } from '../config/runConfig';
import type { Landing } from '../run/flight';
import { dimsFor, runnerX, truckSpeed, type RunState } from '../run/model';
import type { ItemKind, RoadItem } from '../run/spawner';
import { GAME_CONFIG } from '../config/gameConfig';
import { Truck3D, box, makeBag, makeScooter, makeShoeCabinet, mat } from './models';
import { NEIGHBOR_LOOKS, Person3D } from './person';
import { StreetSet, lightStreet } from './street';
import { World3D } from './World3D';

const C = RUN_CONFIG;
const RETICLE_COLORS = { miss: 0xff5252, hit: 0x4cff7a, perfect: 0xffd700 } as const;
const ARC_POINTS = 18;
/** Where the held bag sits in front of the camera (camera space). */
const HAND_REST = new THREE.Vector3(0.5, -0.74, -1.6);

function makeDrink(): THREE.Group {
  const g = new THREE.Group();
  const can = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.8, 12), mat(0xffc400));
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.285, 0.285, 0.25, 12), mat(0xe63946));
  g.add(can, band);
  return g;
}

function makeItem(kind: ItemKind, id: number): THREE.Object3D {
  const g = new THREE.Group();
  if (kind === 'bag') {
    const bag = makeBag(0xff9ec7, 1.5);
    bag.position.y = 1.1;
    g.add(bag);
  } else if (kind === 'drink') {
    const d = makeDrink();
    d.position.y = 1.2;
    g.add(d);
  } else if (kind === 'scooter') {
    const s = makeScooter([0xe63946, 0x3d7ae0, 0x2a9d8f][id % 3]);
    s.scale.setScalar(1.35);
    s.rotation.y = Math.PI / 2;
    g.add(s);
  } else if (kind === 'cabinet') {
    const c = makeShoeCabinet();
    c.scale.setScalar(1.7);
    g.add(c);
  } else {
    const p = new Person3D(NEIGHBOR_LOOKS[1]);
    p.setPose('idle').setFace('happy');
    // Granny looks back at the runner.
    p.root.rotation.y = Math.PI;
    g.add(p.root);
  }
  return g;
}

/**
 * The first-person street: road, buildings that recycle as the runner
 * passes, the truck, road items, the bag in hand and the aiming marker.
 * Purely a view of RunState — no game rules live here.
 */
export class RunWorld3D {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(72, GAME_CONFIG.width / GAME_CONFIG.height, 0.3, 220);
  private readonly truck: Truck3D;
  private readonly street: StreetSet;
  private readonly items = new Map<number, THREE.Object3D>();
  private readonly hand = new THREE.Group();
  private readonly flying: THREE.Group;
  private readonly reticle: THREE.Mesh;
  private readonly arc: THREE.Line;
  private readonly ownedMaterials: THREE.Material[] = [];
  private bob = 0;
  private roll = 0;
  private shake = 0;
  private lastLaneZ = 0;
  private clock = 0;

  constructor(state0: RunState) {
    const { scene, camera } = this;
    lightStreet(scene);
    this.street = new StreetSet(scene);

    this.truck = new Truck3D(DIFFICULTY_CONFIG[state0.difficulty].openingWidth);
    scene.add(this.truck.root);

    // Bag in the runner's hand, attached to the camera.
    const held = makeBag(0xff9ec7, 0.7);
    this.hand.add(held);
    const arm = box(0.16, 0.16, 0.9, 0xf6c9a0);
    arm.position.set(0.1, -0.3, 0.5);
    arm.rotation.x = -0.5;
    this.hand.add(arm);
    this.hand.position.copy(HAND_REST);
    camera.add(this.hand);
    scene.add(camera);

    this.flying = makeBag(0xff9ec7, 1.4);
    this.flying.visible = false;
    scene.add(this.flying);

    const reticleMat = new THREE.MeshBasicMaterial({ color: RETICLE_COLORS.miss, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthTest: false });
    this.reticle = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.85, 28), reticleMat);
    this.reticle.rotation.x = -Math.PI / 2;
    this.reticle.renderOrder = 10;
    this.reticle.visible = false;
    scene.add(this.reticle);
    const arcMat = new THREE.LineDashedMaterial({ color: 0xffffff, dashSize: 0.5, gapSize: 0.35, transparent: true, opacity: 0.9, depthTest: false });
    this.arc = new THREE.Line(new THREE.BufferGeometry().setFromPoints(Array.from({ length: ARC_POINTS }, () => new THREE.Vector3())), arcMat);
    this.arc.renderOrder = 9;
    this.arc.visible = false;
    this.arc.frustumCulled = false;
    scene.add(this.arc);
    this.ownedMaterials.push(reticleMat, arcMat);
  }

  private syncItems(items: readonly RoadItem[], dt: number): void {
    const live = new Set<number>();
    for (const it of items) {
      live.add(it.id);
      let obj = this.items.get(it.id);
      if (!obj) {
        obj = makeItem(it.kind, it.id);
        obj.position.set(it.x, 0, it.lane * C.laneWidthM);
        this.items.set(it.id, obj);
        this.scene.add(obj);
      }
      const pickup = it.kind === 'bag' || it.kind === 'drink';
      if (pickup) {
        obj.visible = !it.spent;
        obj.rotation.y += dt * 2.4;
        obj.position.y = 0.15 * Math.sin(this.clock * 4 + it.id);
      } else if (it.spent) {
        // A bumped obstacle is knocked askew so it reads as "already hit".
        obj.rotation.z = THREE.MathUtils.lerp(obj.rotation.z, 0.5, Math.min(1, dt * 10));
      }
    }
    for (const [id, obj] of this.items) {
      if (live.has(id)) continue;
      this.scene.remove(obj);
      obj.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
      this.items.delete(id);
    }
  }

  /** Camera kick when the runner trips. */
  stumble(): void {
    this.shake = 1;
  }

  /**
   * Draw the current state. `aim` is the pending throw (power 0..1 and its
   * predicted landing) while the player is dragging, otherwise null.
   */
  update(s: RunState, truckZ: number, dtMs: number, aim: { power: number; landing: Landing } | null, running: boolean): void {
    const dt = dtMs / 1000;
    this.clock += dt;
    const x = runnerX(s);
    const dims = dimsFor(s.difficulty);
    const speed = truckSpeed(s);

    this.street.follow(x);
    this.truck.root.position.set(s.truckX, 0, truckZ);
    this.truck.tick(dtMs, running ? speed * GAME_CONFIG.pxPerMeter : 0);
    this.syncItems(s.items, dt);

    // Camera: head bob, lean into lane changes, shake on a stumble.
    if (running) this.bob += dt * speed * 1.35;
    const laneV = dt > 0 ? (s.laneZ - this.lastLaneZ) / dt : 0;
    this.lastLaneZ = s.laneZ;
    this.roll = THREE.MathUtils.lerp(this.roll, THREE.MathUtils.clamp(-laneV * 0.012, -0.12, 0.12), Math.min(1, dt * 10));
    this.shake = Math.max(0, this.shake - dt * 2.2);
    const jolt = this.shake * 0.25;
    const eye = C.eyeHeightM + (running ? Math.abs(Math.sin(this.bob)) * 0.09 : 0) - jolt * 0.6;
    this.camera.position.set(x, eye, s.laneZ + Math.sin(this.clock * 40) * jolt * 0.2);
    this.camera.lookAt(x + 12, eye - 0.5, s.laneZ + (truckZ - s.laneZ) * 0.25);
    this.camera.rotateZ(this.roll + Math.sin(this.clock * 33) * jolt * 0.15);

    // Bag in hand: pulled back while aiming, gone while one is in the air or none are left.
    const pull = aim ? aim.power : 0;
    this.hand.visible = s.bags > 0 && s.flight === null && !s.over;
    this.hand.position.set(HAND_REST.x - pull * 0.12, HAND_REST.y - pull * 0.28 + Math.sin(this.bob * 2) * 0.03, HAND_REST.z + pull * 0.45);
    this.hand.rotation.z = Math.sin(this.bob) * 0.06;

    this.flying.visible = s.flight !== null;
    if (s.flight) {
      this.flying.position.set(s.truckX + s.flight.rx, s.flight.y, s.flight.z);
      this.flying.rotation.x += dt * 9;
    }
    this.drawAim(s, x, aim, dims.rimY);
  }

  private drawAim(s: RunState, x: number, aim: { power: number; landing: Landing } | null, rimY: number): void {
    const show = aim !== null && s.flight === null;
    this.reticle.visible = show;
    this.arc.visible = show;
    if (!aim || !show) return;
    const { landing } = aim;
    const end = new THREE.Vector3(s.truckX + landing.rx, landing.kind === 'hit' ? rimY + 0.08 : 0.08, landing.z);
    const color = landing.kind === 'miss' ? RETICLE_COLORS.miss : landing.perfect ? RETICLE_COLORS.perfect : RETICLE_COLORS.hit;
    (this.reticle.material as THREE.MeshBasicMaterial).color.setHex(color);
    this.reticle.position.copy(end);
    this.reticle.scale.setScalar(1 + 0.12 * Math.sin(this.clock * 10));

    const start = new THREE.Vector3(x + 0.8, C.releaseHeightM, s.laneZ + 0.4);
    const apex = Math.max(start.y, end.y) + start.distanceTo(end) * 0.3;
    const pos = this.arc.geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < ARC_POINTS; i++) {
      const t = i / (ARC_POINTS - 1);
      const y = (1 - t) * (1 - t) * start.y + 2 * (1 - t) * t * apex + t * t * end.y;
      pos.setXYZ(i, THREE.MathUtils.lerp(start.x, end.x, t), y, THREE.MathUtils.lerp(start.z, end.z, t));
    }
    pos.needsUpdate = true;
    this.arc.computeLineDistances();
    (this.arc.material as THREE.LineDashedMaterial).color.setHex(color);
  }

  /** World position of the hopper, for pop-up text. */
  hopperPoint(s: RunState, truckZ: number): THREE.Vector3 {
    const dims = dimsFor(s.difficulty);
    return new THREE.Vector3(s.truckX + (dims.openStart + dims.openEnd) / 2, dims.rimY + 1, truckZ);
  }

  dispose(): void {
    this.ownedMaterials.forEach((m) => m.dispose());
    this.street.dispose();
    World3D.dispose(this.scene);
    this.items.clear();
  }
}
