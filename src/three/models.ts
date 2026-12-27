import * as THREE from 'three';
import { GAME_CONFIG } from '../config/gameConfig';
import { signTexture } from './textures';

/** Low-poly, code-built 3D models. 1 unit = 1 m; physics px → m is ÷ pxPerMeter. */

export const PX = 1 / GAME_CONFIG.pxPerMeter;

const matCache = new Map<number, THREE.MeshLambertMaterial>();
export function mat(color: number): THREE.MeshLambertMaterial {
  let m = matCache.get(color);
  if (!m) {
    m = new THREE.MeshLambertMaterial({ color });
    matCache.set(color, m);
  }
  return m;
}

export function box(w: number, h: number, d: number, color: number): THREE.Mesh {
  return new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color));
}

/** Soft round shadow under characters (cheaper than real shadow maps on phones). */
export function blobShadow(radius: number): THREE.Mesh {
  const m = new THREE.Mesh(
    new THREE.CircleGeometry(radius, 20),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.25, depthWrite: false }),
  );
  m.rotation.x = -Math.PI / 2;
  m.position.y = 0.01;
  return m;
}

export function makeBag(color = 0xff9ec7, size = 1): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.32 * size, 14, 10), mat(color));
  body.scale.set(1, 0.9, 1);
  const knot = new THREE.Mesh(new THREE.ConeGeometry(0.1 * size, 0.2 * size, 6), mat(color));
  knot.position.y = 0.33 * size;
  // Two tied-off handles, like a real drawstring bag.
  g.add(body, knot);
  for (const side of [1, -1]) {
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.07 * size, 0.2 * size, 6), mat(color));
    ear.position.set(0, 0.46 * size, side * 0.07 * size);
    ear.rotation.x = Math.PI + side * 0.5;
    g.add(ear);
  }
  return g;
}

// ── Garbage truck ────────────────────────────────────────

const T = GAME_CONFIG.truck;

/** Taiwanese yellow garbage truck. Origin = rear-bottom-centre; drives toward +x. */
export class Truck3D {
  readonly root = new THREE.Group();
  private readonly wheels: THREE.Mesh[] = [];
  private readonly target: THREE.LineLoop;
  private pulse = 0;

  constructor(openingWidthPx: number) {
    const halfW = GAME_CONFIG.truckHalfWidth * PX;
    const openHalf = GAME_CONFIG.openingHalfWidth * PX;
    const W = halfW * 2;
    const lip = T.lipWidth * PX;
    const open = openingWidthPx * PX;
    const rim = T.rimHeight * PX;
    const lipH = T.lipHeight * PX;
    const clearance = T.chassisClearance * PX;
    const boxX = lip * 2 + open;
    const boxW = T.boxWidth * PX;
    const cabW = T.cabWidth * PX;
    const hopperLen = boxX;

    const add = (m: THREE.Mesh, x: number, y: number, z = 0) => {
      m.position.set(x, y, z);
      this.root.add(m);
      return m;
    };
    // Chassis + lower hopper body
    add(box(hopperLen + boxW + cabW, 0.25, W * 0.9, 0x2d1b00), (hopperLen + boxW + cabW) / 2, clearance - 0.05);
    const bodyH = rim - lipH - clearance;
    add(box(hopperLen, bodyH, W, 0xd9a800), hopperLen / 2, clearance + bodyH / 2);
    // Hopper walls up to the rim (rear, front, and side strips beside the opening)
    const wallH = lipH;
    const wallY = rim - wallH / 2;
    add(box(lip, wallH, W, 0xd9a800), lip / 2, wallY);
    add(box(lip, wallH, W, 0xd9a800), lip + open + lip / 2, wallY);
    const side = halfW - openHalf;
    add(box(open, wallH, side, 0xd9a800), lip + open / 2, wallY, openHalf + side / 2);
    add(box(open, wallH, side, 0xd9a800), lip + open / 2, wallY, -openHalf - side / 2);
    // Dark trash pile inside the opening
    add(box(open, 0.1, openHalf * 2, 0x2b2b2b), lip + open / 2, rim - 0.35);
    // Hazard stripes on the rear
    for (let i = 0; i < 6; i++) {
      add(box(0.02, 0.28, W / 6, i % 2 ? 0xffe066 : 0x2d1b00), -0.011, clearance + 0.45, -halfW + W / 12 + (i * W) / 6);
    }
    add(box(0.03, 0.35, 0.18, 0xff3b30), -0.02, rim - lipH - 0.4, halfW - 0.2);
    add(box(0.03, 0.35, 0.18, 0xff3b30), -0.02, rim - lipH - 0.4, -halfW + 0.2);

    // Box
    const boxH = T.boxHeight * PX;
    add(box(boxW, boxH - clearance, W, 0xf5c400), boxX + boxW / 2, clearance + (boxH - clearance) / 2);
    add(box(boxW, 0.3, W + 0.02, 0x3a8f3a), boxX + boxW / 2, clearance + (boxH - clearance) * 0.42);
    add(box(0.6, 0.3, 0.5, 0xdddddd), boxX + 0.6, boxH + 0.15);
    const sign = new THREE.MeshBasicMaterial({ map: signTexture('♪ 垃圾車 ♪', 0xf5c400, '#1f5130') });
    for (const z of [halfW + 0.012, -halfW - 0.012]) {
      const p = new THREE.Mesh(new THREE.PlaneGeometry(boxW * 0.85, boxW * 0.22), sign);
      p.position.set(boxX + boxW / 2, clearance + (boxH - clearance) * 0.7, z);
      p.rotation.y = z > 0 ? 0 : Math.PI;
      this.root.add(p);
    }
    // Cab
    const cabH = T.cabHeight * PX;
    const cabX = boxX + boxW;
    add(box(cabW, cabH - clearance, W, 0xffe066), cabX + cabW / 2, clearance + (cabH - clearance) / 2);
    add(box(0.05, 0.9, W * 0.8, 0x7fd0ff), cabX + cabW + 0.01, cabH - 0.75);

    // Wheels (axis along z)
    const wheelR = T.wheelRadius * PX;
    for (const x of [lip + open / 2, boxX + boxW - 0.8, cabX + cabW - 0.75]) {
      for (const z of [halfW - 0.15, -halfW + 0.15]) {
        const w = new THREE.Mesh(new THREE.CylinderGeometry(wheelR, wheelR, 0.3, 14), mat(0x222222));
        w.rotation.x = Math.PI / 2;
        const hub = new THREE.Mesh(new THREE.CylinderGeometry(wheelR * 0.4, wheelR * 0.4, 0.32, 8), mat(0xbbbbbb));
        hub.rotation.x = Math.PI / 2;
        w.add(hub);
        add(w, x, wheelR, z);
        this.wheels.push(w);
      }
    }

    // Glowing target outline around the opening
    const pts = [
      new THREE.Vector3(lip, rim + 0.03, -openHalf),
      new THREE.Vector3(lip + open, rim + 0.03, -openHalf),
      new THREE.Vector3(lip + open, rim + 0.03, openHalf),
      new THREE.Vector3(lip, rim + 0.03, openHalf),
    ];
    this.target = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0x00e676 }));
    this.root.add(this.target);
  }

  setTargetVisible(on: boolean): void {
    this.target.visible = on;
  }

  tick(dtMs: number, speedPx: number): void {
    const wheelR = T.wheelRadius * PX;
    const dist = (speedPx * PX * dtMs) / 1000;
    this.wheels.forEach((w) => (w.rotation.y -= dist / wheelR));
    this.pulse += dtMs / 1000;
    (this.target.material as THREE.LineBasicMaterial).color.setHSL(0.38, 1, 0.45 + 0.2 * Math.sin(this.pulse * 6));
  }
}

// ── Props ────────────────────────────────────────────────

export function makeShoeCabinet(): THREE.Group {
  const g = new THREE.Group();
  const cab = box(0.5, 1.1, 0.9, 0xb5835a);
  cab.position.y = 0.55;
  g.add(cab);
  [0xe63946, 0x3d7ae0, 0xffffff, 0x2a9d8f].forEach((c, i) => {
    const shoe = box(0.3, 0.12, 0.16, c);
    shoe.position.set(0.1, 1.17, -0.3 + i * 0.2);
    g.add(shoe);
  });
  return g;
}

export function makeSlipper(color = 0x1f9e89): THREE.Mesh {
  return box(0.42, 0.07, 0.2, color);
}

export function makeScooter(color: number): THREE.Group {
  const g = new THREE.Group();
  const body = box(1.6, 0.55, 0.5, color);
  body.position.y = 0.6;
  const seat = box(0.7, 0.15, 0.45, 0x222222);
  seat.position.set(-0.2, 0.95, 0);
  const handle = box(0.08, 0.7, 0.6, 0x2d1b00);
  handle.position.set(0.7, 1.1, 0);
  g.add(body, seat, handle);
  for (const x of [-0.6, 0.6]) {
    const w = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.15, 12), mat(0x222222));
    w.rotation.x = Math.PI / 2;
    w.position.set(x, 0.3, 0);
    g.add(w);
  }
  return g;
}
