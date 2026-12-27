import * as THREE from 'three';
import { RUN_CONFIG } from '../config/runConfig';
import { box, mat } from './models';
import { facadeTexture, signTexture } from './textures';

/** Dimensions of the alley every 3D screen is set in (metres). */
export const STREET = {
  sky: 0x9ed8f5,
  roadWidth: RUN_CONFIG.laneWidthM * 3 + 1.2,
  sidewalkWidth: 3,
  roadLength: 260,
  roadTileM: 8,
  /** How far behind the followed point the road starts. */
  roadBehindM: 20,
  buildingPitch: 11,
  buildingDepth: 9,
  buildingsPerSide: 16,
  floorHeight: 3.6,
} as const;

const BUILDING_COLORS = [0xe7d3a8, 0xc9d6df, 0xf2c6b4, 0xd8e2c8, 0xe9dcb8];
const SHOP_SIGNS: readonly (readonly [string, number])[] = [
  ['早餐店', 0xe63946], ['巷口超商', 0x2a9d8f], ['機車行', 0x3d7ae0], ['牛肉麵', 0xc1121f], ['手搖飲', 0xff8c1a], ['五金行', 0x6b5a3a],
];

export type StreetSide = -1 | 1;

interface Building {
  readonly group: THREE.Group;
  readonly side: StreetSide;
  slot: number;
}

function roadTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#4a4a4a';
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = 'rgba(255,255,255,0.05)';
    for (let i = 0; i < 60; i++) ctx.fillRect((i * 97) % 256, (i * 53) % 256, 3, 3);
    const edge = (0.6 / STREET.roadWidth) * 256;
    ctx.fillStyle = '#f4d03f';
    // u runs along the road, v across it.
    ctx.fillRect(0, edge - 3, 256, 5);
    ctx.fillRect(0, 256 - edge - 2, 256, 5);
    ctx.fillStyle = '#ffffff';
    for (const lane of [1, 2]) {
      const v = edge + ((256 - edge * 2) * lane) / 3;
      ctx.fillRect(0, v - 3, 110, 6);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(STREET.roadLength / STREET.roadTileM, 1);
  tex.anisotropy = 4;
  return tex;
}

/** Daylight and sky shared by every street scene. */
export function lightStreet(scene: THREE.Scene, sky: number = STREET.sky): void {
  scene.background = new THREE.Color(sky);
  scene.fog = new THREE.Fog(sky, 70, 200);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8a7a5a, 1.25));
  const sun = new THREE.DirectionalLight(0xfff1c1, 1.4);
  sun.position.set(-6, 12, 5);
  scene.add(sun);
  // Soft fill from the front so faces turned toward the camera are not left in shade.
  const fill = new THREE.DirectionalLight(0xffffff, 0.75);
  fill.position.set(8, 5, 3);
  scene.add(fill);
}

/**
 * The alley: a road along +x with apartment blocks on either side. Call
 * `follow(x)` as the action moves and the set recycles itself endlessly.
 */
export class StreetSet {
  private readonly road: THREE.Mesh;
  private readonly roadTex: THREE.CanvasTexture;
  private readonly buildings: Building[] = [];
  private readonly owned: THREE.Material[] = [];

  /** `startX` is where the action begins; buildings are laid out from just behind it. */
  constructor(private readonly scene: THREE.Scene, sides: readonly StreetSide[] = [-1, 1], startX = 0) {
    this.roadTex = roadTexture();
    const roadMat = new THREE.MeshLambertMaterial({ map: this.roadTex });
    this.road = new THREE.Mesh(new THREE.PlaneGeometry(STREET.roadLength, STREET.roadWidth), roadMat);
    this.road.rotation.x = -Math.PI / 2;
    // Pavement under and beside the road, a hair lower so it never z-fights.
    const walk = new THREE.Mesh(new THREE.PlaneGeometry(STREET.roadLength, STREET.roadWidth + STREET.sidewalkWidth * 2 + 40), mat(0xbdbdbd));
    walk.position.z = -0.02;
    this.road.add(walk);
    scene.add(this.road);
    this.owned.push(roadMat);

    const first = Math.floor(startX / STREET.buildingPitch) - 1;
    for (const side of sides) {
      for (let i = 0; i < STREET.buildingsPerSide; i++) {
        const b: Building = { group: new THREE.Group(), side, slot: first + i };
        this.buildings.push(b);
        scene.add(b.group);
        this.dress(b);
      }
    }
    this.follow(startX);
  }

  /** (Re)build one building for whichever slot along the street it now stands in. */
  private dress(b: Building): void {
    const g = b.group;
    const { side } = b;
    g.clear();
    const h = Math.abs(Math.sin(b.slot * 12.9898 + side * 78.233)) % 1;
    const floors = 3 + Math.floor(h * 4);
    const height = floors * STREET.floorHeight;
    const depth = STREET.buildingDepth;
    const width = STREET.buildingPitch - 0.4;
    const index = ((b.slot % 1000) + 1000) % 1000;
    const color = BUILDING_COLORS[(index * 7 + (side > 0 ? 3 : 0)) % BUILDING_COLORS.length];
    const body = box(width, height, depth, color);
    body.position.y = height / 2;
    g.add(body);
    const facade = new THREE.Mesh(new THREE.PlaneGeometry(width, height), new THREE.MeshLambertMaterial({ map: facadeTexture(color, floors) }));
    facade.position.set(0, height / 2, -side * (depth / 2 + 0.02));
    facade.rotation.y = side > 0 ? Math.PI : 0;
    g.add(facade);
    this.owned.push(facade.material as THREE.Material);
    if ((index + (side > 0 ? 1 : 0)) % 2 === 0) {
      const [text, bg] = SHOP_SIGNS[(index + (side > 0 ? 2 : 0)) % SHOP_SIGNS.length];
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 1.4), new THREE.MeshBasicMaterial({ map: signTexture(text, bg) }));
      sign.position.set(0, 3.9, -side * (depth / 2 + 0.06));
      sign.rotation.y = side > 0 ? Math.PI : 0;
      g.add(sign);
      this.owned.push(sign.material as THREE.Material);
    }
    g.position.set(b.slot * STREET.buildingPitch, 0, side * (STREET.roadWidth / 2 + STREET.sidewalkWidth + depth / 2));
  }

  /** Keep the road under, and the buildings ahead of, the point at distance `x`. */
  follow(x: number): void {
    this.road.position.set(x + STREET.roadLength / 2 - STREET.roadBehindM, 0, 0);
    this.roadTex.offset.x = (this.road.position.x / STREET.roadTileM) % 1;
    for (const b of this.buildings) {
      if (b.group.position.x < x - STREET.buildingPitch * 1.5) {
        b.slot += STREET.buildingsPerSide;
        this.dress(b);
      }
    }
  }

  dispose(): void {
    this.owned.forEach((m) => m.dispose());
    this.roadTex.dispose();
    this.buildings.forEach((b) => this.scene.remove(b.group));
  }
}
