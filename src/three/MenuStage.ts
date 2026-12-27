import * as THREE from 'three';
import { DIFFICULTY_CONFIG } from '../config/difficultyConfig';
import { GAME_CONFIG } from '../config/gameConfig';
import { RUN_CONFIG } from '../config/runConfig';
import { Truck3D } from './models';
import { HERO_LOOK, NEIGHBOR_LOOKS, Person3D } from './person';
import type { Stage3D } from './stage';
import { StreetSet, lightStreet } from './street';
import { World3D } from './World3D';

const SPEED_MPS = 6.5;
/** Runners trail the truck: metres behind its rear, and which lane (z). */
const RUNNERS = [
  { look: HERO_LOOK, behind: 5.5, z: 0, face: 'panic' },
  { look: NEIGHBOR_LOOKS[0], behind: 9, z: RUN_CONFIG.laneWidthM, face: 'shock' },
  { look: NEIGHBOR_LOOKS[1], behind: 11.5, z: -RUN_CONFIG.laneWidthM, face: 'panic' },
] as const;
/** Camera rides behind and to the side of the pack, looking past the hero at the truck. */
const CAMERA = { behind: 17, height: 5.2, side: 5.5, lookAhead: 4, lookHeight: 1.0, swayM: 1.2, swayHz: 0.08 } as const;

/** Title backdrop: the whole neighbourhood chasing the truck down the alley, forever. */
export class MenuStage implements Stage3D {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(58, GAME_CONFIG.width / GAME_CONFIG.height, 0.3, 220);
  private readonly street: StreetSet;
  private readonly truck: Truck3D;
  private readonly people: Person3D[];
  private x = 0;
  private clock = 0;

  constructor() {
    lightStreet(this.scene);
    this.street = new StreetSet(this.scene, [-1, 1], -CAMERA.behind - RUNNERS[0].behind);
    this.truck = new Truck3D(DIFFICULTY_CONFIG.normal.openingWidth);
    this.scene.add(this.truck.root);
    this.people = RUNNERS.map((r) => {
      const p = new Person3D(r.look).setPose('run').setRunSpeed(0.8).setFace(r.face);
      this.scene.add(p.root);
      return p;
    });
    this.update(0);
  }

  update(dtMs: number): void {
    const dt = dtMs / 1000;
    this.clock += dt;
    this.x += SPEED_MPS * dt;
    this.truck.root.position.set(this.x, 0, 0);
    this.truck.tick(dtMs, SPEED_MPS * GAME_CONFIG.pxPerMeter);
    this.people.forEach((p, i) => {
      const r = RUNNERS[i];
      // Everyone surges and fades a little so the pack never looks rigid.
      const drift = Math.sin(this.clock * (0.7 + i * 0.23) + i * 2) * 0.8;
      p.root.position.set(this.x - r.behind + drift, 0, r.z);
      p.tick(dtMs);
    });
    const focus = this.x - RUNNERS[0].behind;
    this.street.follow(focus - CAMERA.behind);
    const sway = Math.sin(this.clock * CAMERA.swayHz * Math.PI * 2) * CAMERA.swayM;
    this.camera.position.set(focus - CAMERA.behind, CAMERA.height, CAMERA.side + sway);
    this.camera.lookAt(focus + CAMERA.lookAhead, CAMERA.lookHeight, 0);
  }

  dispose(): void {
    this.street.dispose();
    World3D.dispose(this.scene);
  }
}
