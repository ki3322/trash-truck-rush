import * as THREE from 'three';
import { DIFFICULTY_CONFIG } from '../config/difficultyConfig';
import { GAME_CONFIG } from '../config/gameConfig';
import { Truck3D } from './models';
import { HERO_LOOK, NEIGHBOR_LOOKS, Person3D } from './person';
import type { Stage3D } from './stage';
import { StreetSet, lightStreet } from './street';
import { World3D } from './World3D';

const DUSK_SKY = 0x8fa3c4;
/** The hero stands at the origin, turned to face the camera. */
const HERO_TURN = -0.25;
const CAMERA = { x: 16.5, y: 2.0, z: -2.56, fov: 50 } as const;
/** Aim point, chosen so the hero lands in the upper-left of the screen, clear of the score card. */
const LOOK = { x: 0, y: -2.4, z: -2.56 } as const;
const TRUCK = { parkedX: -9, leavingX: -14, leaveMps: 5, resetX: -90, z: -2.6 } as const;
const FANS = [
  { look: NEIGHBOR_LOOKS[0], x: -3, z: 0.7 },
  { look: NEIGHBOR_LOOKS[1], x: -5.5, z: -0.5 },
] as const;

/**
 * Result backdrop. A good run ends with the truck pulled over and the
 * neighbours cheering; a bad one with the truck driving off into the dusk.
 */
export class ResultStage implements Stage3D {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(CAMERA.fov, GAME_CONFIG.width / GAME_CONFIG.height, 0.3, 220);
  private readonly street: StreetSet;
  private readonly truck: Truck3D;
  private readonly people: Person3D[] = [];

  constructor(private readonly good: boolean, stars: number) {
    lightStreet(this.scene, good ? undefined : DUSK_SKY);
    this.street = new StreetSet(this.scene, [-1, 1], -80);

    const hero = new Person3D(HERO_LOOK).setPose(good ? 'cheer' : 'cry').setBagVisible(!good);
    hero.root.rotation.y = HERO_TURN;
    this.scene.add(hero.root);
    this.people.push(hero);

    // The truck faces away down the street, hopper toward the camera.
    this.truck = new Truck3D(DIFFICULTY_CONFIG.normal.openingWidth);
    this.truck.root.rotation.y = Math.PI;
    this.truck.root.position.set(good ? TRUCK.parkedX : TRUCK.leavingX, 0, TRUCK.z);
    this.scene.add(this.truck.root);

    FANS.slice(0, Math.max(0, stars - 1)).forEach((f) => {
      const fan = new Person3D(f.look).setPose('cheer').setBagVisible(false);
      fan.root.position.set(f.x, 0, f.z);
      fan.root.rotation.y = HERO_TURN;
      this.scene.add(fan.root);
      this.people.push(fan);
    });

    this.camera.position.set(CAMERA.x, CAMERA.y, CAMERA.z);
    this.camera.lookAt(LOOK.x, LOOK.y, LOOK.z);
  }

  update(dtMs: number): void {
    this.people.forEach((p) => p.tick(dtMs));
    if (this.good) {
      this.truck.tick(dtMs, 0);
      return;
    }
    const x = this.truck.root.position.x - (TRUCK.leaveMps * dtMs) / 1000;
    this.truck.root.position.x = x < TRUCK.resetX ? TRUCK.leavingX : x;
    this.truck.tick(dtMs, TRUCK.leaveMps * GAME_CONFIG.pxPerMeter);
  }

  dispose(): void {
    this.street.dispose();
    World3D.dispose(this.scene);
  }
}
