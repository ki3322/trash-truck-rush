import * as THREE from 'three';
import { blobShadow, makeBag, mat } from './models';

export type Pose3D = 'idle' | 'run' | 'stumble' | 'dodge' | 'charge' | 'throw' | 'cheer' | 'cry' | 'still';
export type Face3D = 'normal' | 'panic' | 'happy' | 'sad' | 'focus' | 'shock';

export interface PersonLook {
  readonly shirt: number;
  readonly pants: number;
  readonly skin: number;
  readonly hair: number;
  readonly hairStyle: 'short' | 'bun' | 'cap' | 'bald';
  readonly slippers: number;
  readonly scale: number;
  readonly bag: number;
}

export const HERO_LOOK: PersonLook = {
  shirt: 0xffffff, pants: 0x3d7ae0, skin: 0xf9d2ae, hair: 0x2b1d14, hairStyle: 'short', slippers: 0x1f9e89, scale: 1.4, bag: 0xff9ec7,
};

/** Neighbour looks for the crowd (阿伯、阿姨、學生、上班族…). */
export const NEIGHBOR_LOOKS: readonly PersonLook[] = [
  { shirt: 0xe9e9e9, pants: 0x4a4a4a, skin: 0xe9b98f, hair: 0xbdbdbd, hairStyle: 'bald', slippers: 0x3d7ae0, scale: 1.35, bag: 0xffd166 }, // 阿伯
  { shirt: 0xc0392b, pants: 0x34495e, skin: 0xf3c7a5, hair: 0x5d4037, hairStyle: 'bun', slippers: 0xe63946, scale: 1.3, bag: 0x7ed957 }, // 阿姨
  { shirt: 0x2a9d8f, pants: 0x1d3557, skin: 0xf6c9a0, hair: 0x1b1b1b, hairStyle: 'cap', slippers: 0xffffff, scale: 1.38, bag: 0x6ec6ff }, // 學生
  { shirt: 0xdfe7f2, pants: 0x22223b, skin: 0xedc3a0, hair: 0x111111, hairStyle: 'short', slippers: 0x111111, scale: 1.45, bag: 0xb388ff }, // 上班族
  { shirt: 0xf4a261, pants: 0x6d4c41, skin: 0xd9a37a, hair: 0x3e2723, hairStyle: 'short', slippers: 0x2a9d8f, scale: 1.33, bag: 0xff9ec7 }, // 夜市老闆
];

/** Body proportions (metres before `look.scale`): short legs and a big head read as cute. */
const BODY = {
  hipY: 0.6, legGap: 0.095, legRadius: 0.07, legLength: 0.36,
  torsoY: 0.92, torsoRadius: 0.2, torsoLength: 0.2,
  shoulderY: 1.1, shoulderZ: 0.26, armRadius: 0.058, armLength: 0.3,
  headY: 1.5, headRadius: 0.31,
} as const;

const INK = 0x2d1b00;
const MOUTH_RED = 0x8c2f2f;
const basic = (color: number, opacity = 1): THREE.MeshBasicMaterial =>
  new THREE.MeshBasicMaterial({ color, transparent: opacity < 1, opacity, side: THREE.DoubleSide });

type EyeKind = 'dot' | 'wide' | 'arc' | 'narrow';
type MouthKind = 'smile' | 'grin' | 'open' | 'gasp' | 'frown' | 'line';
interface Expression {
  readonly eyes: EyeKind;
  readonly mouth: MouthKind;
  /** Brow slant in radians; positive raises the inner end (worried), negative lowers it (determined). */
  readonly brow: number;
  readonly tears?: boolean;
  readonly sweat?: boolean;
}

const EXPRESSIONS: Readonly<Record<Face3D, Expression>> = {
  normal: { eyes: 'dot', mouth: 'smile', brow: 0 },
  happy: { eyes: 'arc', mouth: 'grin', brow: 0 },
  panic: { eyes: 'wide', mouth: 'gasp', brow: 0.4, sweat: true },
  shock: { eyes: 'wide', mouth: 'open', brow: 0.25 },
  sad: { eyes: 'dot', mouth: 'frown', brow: 0.55, tears: true },
  focus: { eyes: 'narrow', mouth: 'line', brow: -0.4 },
};

/** Point on the head's surface: yaw swings toward ±z, pitch up/down; the face looks along +x. */
function onHead(yaw: number, pitch: number, lift = 1): THREE.Vector3 {
  const r = BODY.headRadius * lift;
  return new THREE.Vector3(r * Math.cos(pitch) * Math.cos(yaw), r * Math.sin(pitch), r * Math.cos(pitch) * Math.sin(yaw));
}

/** Place a flat feature on the head, facing outward. */
function stick<T extends THREE.Object3D>(obj: T, yaw: number, pitch: number, lift = 1.01): T {
  const p = onHead(yaw, pitch, lift);
  obj.position.copy(p);
  obj.lookAt(p.clone().multiplyScalar(2));
  return obj;
}

interface Eye {
  readonly white: THREE.Mesh;
  readonly pupil: THREE.Mesh;
  readonly arc: THREE.Mesh;
  readonly brow: THREE.Mesh;
  readonly tear: THREE.Mesh;
  readonly side: 1 | -1;
}

/** 3D face: eyes, brows, blush and a mouth that are swapped per expression. */
class Face {
  readonly root = new THREE.Group();
  private readonly eyes: Eye[];
  private readonly mouths: Record<MouthKind, THREE.Object3D>;
  private readonly sweat: THREE.Mesh;

  constructor(hair: number) {
    const EYE_YAW = 0.36;
    const EYE_PITCH = 0.04;
    this.eyes = ([1, -1] as const).map((side) => {
      const white = stick(new THREE.Mesh(new THREE.CircleGeometry(0.075, 20), basic(0xffffff)), side * EYE_YAW, EYE_PITCH, 1.005);
      const pupil = stick(new THREE.Mesh(new THREE.CircleGeometry(0.046, 20), basic(INK)), side * EYE_YAW, EYE_PITCH, 1.012);
      const shine = new THREE.Mesh(new THREE.CircleGeometry(0.015, 10), basic(0xffffff));
      shine.position.set(0.014, 0.016, 0.002);
      pupil.add(shine);
      // Closed, smiling eye: the top half of a ring.
      const arc = stick(new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.012, 6, 14, Math.PI), basic(INK)), side * EYE_YAW, EYE_PITCH - 0.03, 1.012);
      const brow = stick(new THREE.Mesh(new THREE.PlaneGeometry(0.1, 0.022), basic(hair === 0xbdbdbd ? 0x8a8a8a : INK)), side * EYE_YAW, EYE_PITCH + 0.36, 1.012);
      const tear = stick(new THREE.Mesh(new THREE.CircleGeometry(0.026, 12), basic(0x6ec6ff)), side * (EYE_YAW + 0.06), EYE_PITCH - 0.34, 1.015);
      tear.scale.y = 1.6;
      this.root.add(white, pupil, arc, brow, tear);
      return { white, pupil, arc, brow, tear, side };
    });

    for (const side of [1, -1]) {
      this.root.add(stick(new THREE.Mesh(new THREE.CircleGeometry(0.052, 16), basic(0xff8fa3, 0.55)), side * 0.68, -0.2, 1.006));
    }

    const MOUTH_PITCH = -0.36;
    const arcMouth = (flip: boolean): THREE.Object3D => {
      const holder = stick(new THREE.Group(), 0, MOUTH_PITCH - (flip ? 0 : 0.1), 1.012);
      const m = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.012, 6, 14, Math.PI), basic(INK));
      m.rotation.z = flip ? Math.PI : 0;
      holder.add(m);
      return holder;
    };
    const disc = (radius: number, sx: number, sy: number, half: boolean): THREE.Object3D => {
      const geo = half ? new THREE.CircleGeometry(radius, 20, Math.PI, Math.PI) : new THREE.CircleGeometry(radius, 20);
      const m = stick(new THREE.Mesh(geo, basic(MOUTH_RED)), 0, MOUTH_PITCH + (half ? 0.08 : 0), 1.012);
      m.scale.set(sx, sy, 1);
      return m;
    };
    this.mouths = {
      smile: arcMouth(true),
      frown: arcMouth(false),
      grin: disc(0.085, 1, 1, true),
      open: disc(0.05, 1, 1.2, false),
      gasp: disc(0.06, 1.5, 0.9, false),
      line: stick(new THREE.Mesh(new THREE.PlaneGeometry(0.09, 0.018), basic(INK)), 0, MOUTH_PITCH, 1.012),
    };
    this.root.add(...Object.values(this.mouths));

    this.sweat = stick(new THREE.Mesh(new THREE.CircleGeometry(0.035, 12), basic(0x6ec6ff)), 0.95, 0.42, 1.02);
    this.sweat.scale.y = 1.5;
    this.root.add(this.sweat);
    this.set('normal');
  }

  set(kind: Face3D): void {
    const e = EXPRESSIONS[kind];
    for (const eye of this.eyes) {
      eye.white.visible = e.eyes === 'wide';
      eye.pupil.visible = e.eyes !== 'arc';
      eye.pupil.scale.set(e.eyes === 'wide' ? 0.6 : 1, e.eyes === 'narrow' ? 0.45 : e.eyes === 'wide' ? 0.6 : 1, 1);
      eye.arc.visible = e.eyes === 'arc';
      eye.brow.visible = e.brow !== 0;
      // Undo the previous slant before applying the new one.
      eye.brow.rotateZ(-((eye.brow.userData.slant as number | undefined) ?? 0));
      const slant = e.brow * eye.side;
      eye.brow.rotateZ(slant);
      eye.brow.userData.slant = slant;
      eye.tear.visible = e.tears === true;
    }
    (Object.keys(this.mouths) as MouthKind[]).forEach((k) => (this.mouths[k].visible = k === e.mouth));
    this.sweat.visible = e.sweat === true;
  }
}

/** A cute, rounded cartoon resident, facing +x. Poses are animated procedurally. */
export class Person3D {
  readonly root = new THREE.Group();
  private readonly body = new THREE.Group();
  private readonly legL = new THREE.Group();
  private readonly legR = new THREE.Group();
  private readonly armL = new THREE.Group();
  private readonly armR = new THREE.Group();
  private readonly head = new THREE.Group();
  private readonly face: Face;
  private readonly bag: THREE.Group;
  private readonly extraBag: THREE.Group;
  private readonly slipperR: THREE.Mesh;
  private pose: Pose3D = 'idle';
  private faceKind: Face3D = 'normal';
  private phase = Math.random() * 6;
  private runSpeed = 0;
  private charge = 0;

  constructor(private readonly look: PersonLook = HERO_LOOK) {
    const s = look.scale;
    this.root.add(blobShadow(0.42 * s));
    this.root.add(this.body);
    this.body.scale.setScalar(s);

    this.buildLeg(this.legL, -BODY.legGap);
    this.slipperR = this.buildLeg(this.legR, BODY.legGap);
    this.buildTorso();
    this.buildArm(this.armL, -BODY.shoulderZ);
    this.buildArm(this.armR, BODY.shoulderZ);

    this.face = new Face(look.hair);
    this.buildHead();

    this.bag = makeBag(look.bag, 0.9);
    this.bag.position.set(0.05, -0.62, 0.05);
    this.armR.add(this.bag);
    this.extraBag = makeBag(0xffd166, 0.7);
    this.extraBag.position.set(0, -0.6, -0.05);
    this.extraBag.visible = false;
    this.armL.add(this.extraBag);
  }

  private buildLeg(group: THREE.Group, z: number): THREE.Mesh {
    const { look } = this;
    group.position.set(0, BODY.hipY, z);
    const leg = new THREE.Mesh(new THREE.CapsuleGeometry(BODY.legRadius, BODY.legLength, 4, 10), mat(look.skin));
    leg.position.y = -(BODY.legLength / 2 + BODY.legRadius) + 0.04;
    const slipper = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.13, 4, 10), mat(look.slippers));
    slipper.rotation.z = Math.PI / 2;
    slipper.scale.set(0.7, 1, 1);
    slipper.position.set(0.05, -BODY.hipY + 0.055, 0);
    group.add(leg, slipper);
    this.body.add(group);
    return slipper;
  }

  private buildTorso(): void {
    const { look } = this;
    const shirt = new THREE.Mesh(new THREE.CapsuleGeometry(BODY.torsoRadius, BODY.torsoLength, 6, 16), mat(look.shirt));
    shirt.position.y = BODY.torsoY;
    shirt.scale.set(0.9, 1, 1.08);
    const shorts = new THREE.Mesh(new THREE.CylinderGeometry(0.185, 0.2, 0.2, 16), mat(look.pants));
    shorts.position.y = BODY.hipY + 0.07;
    shorts.scale.set(0.9, 1, 1.08);
    const logo = new THREE.Mesh(new THREE.CircleGeometry(0.06, 16), basic(0xf5c400));
    logo.rotation.y = Math.PI / 2;
    logo.position.set(BODY.torsoRadius * 0.9 + 0.004, BODY.torsoY + 0.05, 0);
    this.body.add(shirt, shorts, logo);
  }

  private buildArm(group: THREE.Group, z: number): void {
    const { look } = this;
    group.position.set(0, BODY.shoulderY, z);
    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(BODY.armRadius, BODY.armLength, 4, 10), mat(look.skin));
    arm.position.y = -(BODY.armLength / 2 + 0.04);
    const sleeve = new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 10), mat(look.shirt));
    sleeve.position.y = -0.03;
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.072, 12, 10), mat(look.skin));
    hand.position.y = -(BODY.armLength + 0.1);
    group.add(arm, sleeve, hand);
    this.body.add(group);
  }

  private buildHead(): void {
    const { look } = this;
    const r = BODY.headRadius;
    this.head.position.y = BODY.headY;
    const skull = new THREE.Mesh(new THREE.SphereGeometry(r, 24, 18), mat(look.skin));
    skull.scale.y = 0.94;
    this.head.add(skull, this.face.root, this.makeHair());
    for (const side of [1, -1]) {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), mat(look.skin));
      ear.position.set(-0.02, -0.02, side * (r - 0.01));
      this.head.add(ear);
    }
    this.body.add(this.head);
  }

  private makeHair(): THREE.Object3D {
    const g = new THREE.Group();
    const { hair, hairStyle } = this.look;
    const r = BODY.headRadius;
    if (hairStyle === 'bald') {
      // Uncle keeps a grey fringe above each ear.
      for (const side of [1, -1]) {
        const tuft = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), mat(hair));
        tuft.scale.set(1.3, 0.7, 0.5);
        tuft.position.set(-0.06, 0.08, side * (r - 0.03));
        g.add(tuft);
      }
      return g;
    }
    const isCap = hairStyle === 'cap';
    const cap = new THREE.Mesh(new THREE.SphereGeometry(r + 0.02, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.46), mat(isCap ? 0xe63946 : hair));
    // Tilted back so the forehead shows.
    cap.rotation.z = 0.5;
    g.add(cap);
    if (hairStyle === 'short') {
      const tuft = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.14, 8), mat(hair));
      tuft.position.set(0.02, r + 0.03, 0);
      tuft.rotation.z = -0.5;
      g.add(tuft);
    }
    if (hairStyle === 'bun') {
      const bun = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 10), mat(hair));
      bun.position.set(-0.14, r + 0.02, 0);
      g.add(bun);
    }
    if (isCap) {
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.025, 16, 1, false, 0, Math.PI), mat(0xe63946));
      brim.position.set(r * 0.72, 0.13, 0);
      g.add(brim);
    }
    return g;
  }

  setFace(face: Face3D): this {
    if (face !== this.faceKind) {
      this.faceKind = face;
      this.face.set(face);
    }
    return this;
  }

  setPose(pose: Pose3D): this {
    this.pose = pose;
    return this;
  }

  getPose(): Pose3D {
    return this.pose;
  }

  setRunSpeed(r: number): this {
    this.runSpeed = Math.min(1, Math.max(0, r));
    return this;
  }

  setCharge(r: number): this {
    this.charge = r;
    return this;
  }

  setBagVisible(on: boolean): this {
    this.bag.visible = on;
    return this;
  }

  setExtraBag(on: boolean): this {
    this.extraBag.visible = on;
    return this;
  }

  setBarefoot(on: boolean): this {
    this.slipperR.visible = !on;
    return this;
  }

  /** World position of the bag hand. */
  handWorld(target = new THREE.Vector3()): THREE.Vector3 {
    return this.bag.getWorldPosition(target);
  }

  tick(dtMs: number): void {
    const dt = dtMs / 1000;
    const hz = this.pose === 'run' ? 2 + this.runSpeed * 4 : 1.2;
    this.phase += dt * hz * Math.PI * 2;
    const s = Math.sin(this.phase);
    const c = Math.cos(this.phase);
    let legA = 0;
    let legB = 0;
    let armA = 0.15;
    let armB = -0.15;
    let lean = 0;
    let lift = 0;
    let headTilt = 0;
    switch (this.pose) {
      case 'idle':
        lift = Math.abs(s) * 0.02;
        break;
      case 'still':
        lift = Math.sin(this.phase * 3) * 0.01;
        this.setFace('focus');
        break;
      case 'run': {
        const amp = 0.55 + this.runSpeed * 0.45;
        legA = s * amp;
        legB = -s * amp;
        armA = -s * amp * 1.2;
        armB = s * amp * 1.2;
        lean = -0.12 - this.runSpeed * 0.15;
        lift = Math.abs(c) * (0.05 + this.runSpeed * 0.06);
        break;
      }
      case 'stumble':
        lean = 0.35;
        armA = 2.4;
        armB = 2.8;
        legA = 0.6;
        this.setFace('shock');
        break;
      case 'dodge':
        lift = 0.35;
        legA = 0.9;
        legB = -0.6;
        armA = 2.6;
        armB = 2.2;
        break;
      case 'charge':
        armB = -1.4 - this.charge * 1.2;
        armA = 0.6;
        lean = 0.12 + this.charge * 0.1;
        legA = 0.3;
        legB = -0.3;
        this.setFace('focus');
        break;
      case 'throw':
        armB = 2.5;
        armA = -0.5;
        lean = -0.2;
        legA = -0.3;
        legB = 0.4;
        break;
      case 'cheer':
        lift = Math.abs(s) * 0.4;
        armA = 2.9 + s * 0.2;
        armB = 2.9 - s * 0.2;
        this.setFace('happy');
        break;
      case 'cry':
        lean = -0.25;
        headTilt = -0.35 + s * 0.04;
        armA = 0.1;
        armB = -0.1;
        this.setFace('sad');
        break;
    }
    this.legL.rotation.z = legA;
    this.legR.rotation.z = legB;
    this.armL.rotation.z = armA;
    this.armR.rotation.z = armB;
    this.body.rotation.z = lean;
    this.body.position.y = lift;
    this.head.rotation.z = headTilt;
  }
}
