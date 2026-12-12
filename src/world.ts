import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { GameState, WeatherType, TimeOfDay, StreetEventState, BikeState } from './types';
import type { AABB, VehicleOBBCollider, CircleCollider } from './physics';
import { SERVICE_STATIONS, INTERIOR_VENUES, isIncidentNearRoute } from './systems';
import { FirstPersonCockpit } from './cockpit';
import { disposeObject3D } from './perf';

export interface TrafficAgent {
  mesh: THREE.Object3D;
  axis: 'x' | 'z';
  lanePos: number;
  dir: 1 | -1;
  pos: number;
  speed: number;
  baseSpeed: number;
  halfW: number;
  halfL: number;
  stopTimer: number;
}

export interface RivalCourierAgent {
  mesh: THREE.Object3D;
  x: number;
  z: number;
  targetX: number;
  targetZ: number;
  speed: number;
  name: string;
  color: string;
}

export interface PedestrianAgent {
  mesh: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  torso: THREE.Group;
  axis: 'x' | 'z';
  fixedCoord: number;
  pos: number;
  dir: 1 | -1;
  speed: number;
  phase: number;
}

const ROAD_LINES = [-96, -48, 0, 48, 96];
const ROAD_WIDTH = 13.5;

const FACADE_PALETTE = [
  '#d98a5b', // terracotta
  '#57a4a1', // pastel teal
  '#e7d6b6', // warm cream
  '#c95f4a', // brick red
  '#e2b76d', // ochre gold
  '#b97b74', // dusty rose
  '#d5ccb9', // historic stone
  '#6b9080', // sage green
];

const SHOP_SIGNS = [
  { text: 'MOTO SERVİS', bg: '#1d4e89', fg: '#ffffff' },
  { text: 'DÖNER & KEBAP', bg: '#b22222', fg: '#fff4d6' },
  { text: 'KAHVE', bg: '#5c3a21', fg: '#f8e6c8' },
  { text: 'BAKKAL', bg: '#2d6a4f', fg: '#f1faee' },
  { text: 'ECZANE', bg: '#d62828', fg: '#ffffff' },
  { text: 'OTO YIKAMA', bg: '#0077b6', fg: '#ffffff' },
  { text: 'FIRIN & BÖREK', bg: '#bc6c25', fg: '#fefae0' },
  { text: 'MANAV', bg: '#3a7d44', fg: '#fefae0' },
];

function createSignTexture(text: string, bg: string, fg: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 256, 64);
  ctx.strokeStyle = 'rgba(255,255,255,0.5)';
  ctx.lineWidth = 4;
  ctx.strokeRect(4, 4, 248, 56);
  ctx.fillStyle = fg;
  ctx.font = 'bold 25px "Chakra Petch", "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 128, 34);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Generates a warm plaster/stone architectural facade texture with subtle weathering,
 * stone plinth base, and horizontal floor-line moldings.
 */
function createFacadeTexture(hexColor: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = hexColor;
  ctx.fillRect(0, 0, 256, 256);

  // Subtle plaster stucco grain
  for (let i = 0; i < 900; i++) {
    const x = (i * 73) % 256;
    const y = (i * 137) % 256;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.055)' : 'rgba(0,0,0,0.05)';
    ctx.fillRect(x, y, 4, 4);
  }

  // Horizontal Ottoman/Istanbul floor stringcourses
  ctx.fillStyle = 'rgba(255,248,236,0.28)';
  for (let y = 44; y < 220; y += 60) {
    ctx.fillRect(0, y, 256, 5);
    ctx.fillStyle = 'rgba(0,0,0,0.12)';
    ctx.fillRect(0, y + 5, 256, 2);
    ctx.fillStyle = 'rgba(255,248,236,0.28)';
  }

  // Corner stone quoins
  for (let y = 0; y < 220; y += 22) {
    ctx.fillStyle = 'rgba(255,250,240,0.18)';
    ctx.fillRect(0, y, 10, 14);
    ctx.fillRect(246, y, 10, 14);
  }

  // Ground-floor stone plinth
  ctx.fillStyle = '#c8bfb0';
  ctx.fillRect(0, 214, 256, 42);
  ctx.fillStyle = 'rgba(0,0,0,0.14)';
  ctx.fillRect(0, 214, 256, 4);
  for (let x = 0; x < 256; x += 32) {
    ctx.fillStyle = 'rgba(0,0,0,0.08)';
    ctx.fillRect(x, 218, 2, 38);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

/**
 * Generates a striped Istanbul shopfront cloth awning texture.
 */
function createAwningTexture(stripeHex: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  for (let x = 0; x < 128; x += 16) {
    ctx.fillStyle = (x / 16) % 2 === 0 ? stripeHex : '#faf3e6';
    ctx.fillRect(x, 0, 16, 64);
  }
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  ctx.fillRect(0, 56, 128, 8);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class IstanbulWorld {
  public scene: THREE.Scene;
  public colliders: AABB[] = [];
  private staticCircles: CircleCollider[] = [];
  public playerPivot: THREE.Group;
  public playerBikeGroup: THREE.Group;
  private playerThirdPersonGroup: THREE.Group;
  public fpsCockpit: FirstPersonCockpit;
  private playerFrontWheel: THREE.Object3D | null = null;
  private playerRearWheel: THREE.Object3D | null = null;
  private playerBodyMaterials: THREE.MeshStandardMaterial[] = [];
  private playerRimMaterials: THREE.MeshStandardMaterial[] = [];
  private playerSeatMaterials: THREE.MeshStandardMaterial[] = [];
  private playerBagMaterials: THREE.MeshStandardMaterial[] = [];
  private playerHelmetMaterials: THREE.MeshStandardMaterial[] = [];
  private playerBoxMeshes: THREE.Mesh[] = [];
  private playerRiderMeshes: THREE.Object3D[] = [];
  private cockpitVisible = false;
  private pendingBikeCosmetics: BikeState | null = null;
  private onMotoLoadedCb: ((tpl: THREE.Object3D) => void) | null = null;

  public traffic: TrafficAgent[] = [];
  public rivals: RivalCourierAgent[] = [];
  public pedestrians: PedestrianAgent[] = [];

  private hemiLight: THREE.HemisphereLight;
  private sunLight: THREE.DirectionalLight;
  private lampMat: THREE.MeshStandardMaterial;
  private windowGlassMat: THREE.MeshStandardMaterial;
  private shopGlassMat: THREE.MeshStandardMaterial;
  private beaconRedMat: THREE.MeshStandardMaterial;
  private beaconBlueMat: THREE.MeshStandardMaterial;
  private signalNSRedMat: THREE.MeshStandardMaterial;
  private signalNSGreenMat: THREE.MeshStandardMaterial;
  private signalEWRedMat: THREE.MeshStandardMaterial;
  private signalEWGreenMat: THREE.MeshStandardMaterial;
  private objectiveMarker: THREE.Group;
  private objectiveRing: THREE.Mesh;
  private precipPoints: THREE.Points;
  private precipVelocities: Float32Array;
  private precipMat: THREE.PointsMaterial;
  private eventMeshes = new Map<string, THREE.Group>();

  private templates: Record<string, THREE.Object3D> = {};

  constructor(private streetEvents: StreetEventState[]) {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x9ec8e6);
    this.scene.fog = new THREE.FogExp2(0xc9dff0, 0.0042);

    // Physical-unit lighting
    this.hemiLight = new THREE.HemisphereLight(0xfff5e4, 0x5c6670, 1.65);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff0d4, 2.8);
    this.sunLight.position.set(55, 85, 45);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 220;
    const d = 42;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0008;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.lampMat = new THREE.MeshStandardMaterial({
      color: 0xfff2c2,
      emissive: 0xffc864,
      emissiveIntensity: 0.4,
    });
    this.windowGlassMat = new THREE.MeshStandardMaterial({
      color: 0x1f364d,
      emissive: 0xffbe5c,
      emissiveIntensity: 0.04,
      roughness: 0.12,
      metalness: 0.72,
    });
    this.shopGlassMat = new THREE.MeshStandardMaterial({
      color: 0x1a344a,
      emissive: 0xffc870,
      emissiveIntensity: 0.06,
      roughness: 0.1,
      metalness: 0.68,
    });
    this.beaconRedMat = new THREE.MeshStandardMaterial({
      color: 0xff2222,
      emissive: 0xff1111,
      emissiveIntensity: 3.0,
    });
    this.beaconBlueMat = new THREE.MeshStandardMaterial({
      color: 0x2277ff,
      emissive: 0x1155ff,
      emissiveIntensity: 3.0,
    });
    this.signalNSRedMat = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 2.2 });
    this.signalNSGreenMat = new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x22c55e, emissiveIntensity: 0.1 });
    this.signalEWRedMat = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 0.1 });
    this.signalEWGreenMat = new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x22c55e, emissiveIntensity: 2.2 });

    this.playerPivot = new THREE.Group();
    this.playerBikeGroup = new THREE.Group();
    this.playerThirdPersonGroup = new THREE.Group();
    this.fpsCockpit = new FirstPersonCockpit('#d93829');
    this.playerBikeGroup.add(this.playerThirdPersonGroup);
    this.playerBikeGroup.add(this.fpsCockpit.group);
    this.playerPivot.add(this.playerBikeGroup);
    this.scene.add(this.playerPivot);

    // Objective beacon (sized and elevated to sit cleanly on the 0.24m raised sidewalk curb)
    this.objectiveMarker = new THREE.Group();
    const ringGeo = new THREE.RingGeometry(0.92, 1.3, 28);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xfbbf24,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85,
    });
    this.objectiveRing = new THREE.Mesh(ringGeo, ringMat);
    this.objectiveRing.rotation.x = -Math.PI / 2;
    this.objectiveRing.position.y = 0.27;
    this.objectiveMarker.add(this.objectiveRing);

    const beamGeo = new THREE.CylinderGeometry(0.3, 1.05, 18, 14, 1, true);
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: 0.24,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.y = 9.27;
    this.objectiveMarker.add(beam);
    this.objectiveMarker.visible = false;
    this.scene.add(this.objectiveMarker);

    // Build ground, roads, Bosphorus, upgraded Istanbul buildings, trees & pedestrians
    this.buildEnvironment();
    this.buildPrecipitation();
    this.buildFallbackPlayerBike();
    this.buildPedestrians();
    this.buildServiceStations();
    this.buildInteriorEntrances();
    this.buildTrafficSignals();

    // Load Blender GLB hero models asynchronously
    void this.loadGlbAssets();
  }

  private buildTrafficSignals(): void {
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5, metalness: 0.6 });
    const housingMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.6 });
    const poleGeo = new THREE.CylinderGeometry(0.1, 0.12, 4.6, 8);
    const boxGeo = new THREE.BoxGeometry(0.42, 1.05, 0.36);
    const bulbGeo = new THREE.SphereGeometry(0.11, 8, 8);

    const junctions: Array<[number, number]> = [
      [0, 0],
      [0, -48],
      [48, 0],
      [-48, 0],
    ];
    for (const [jx, jz] of junctions) {
      // Corner signal facing North-South traffic
      const postNS = new THREE.Group();
      postNS.position.set(jx + 7.6, 0, jz + 7.6);
      const pole1 = new THREE.Mesh(poleGeo, poleMat);
      pole1.position.y = 2.3;
      const box1 = new THREE.Mesh(boxGeo, housingMat);
      box1.position.y = 4.55;
      const red1 = new THREE.Mesh(bulbGeo, this.signalNSRedMat);
      red1.position.set(0, 4.8, 0.18);
      const grn1 = new THREE.Mesh(bulbGeo, this.signalNSGreenMat);
      grn1.position.set(0, 4.3, 0.18);
      postNS.add(pole1, box1, red1, grn1);
      this.scene.add(postNS);

      // Opposite corner signal facing East-West traffic
      const postEW = new THREE.Group();
      postEW.position.set(jx - 7.6, 0, jz - 7.6);
      postEW.rotation.y = Math.PI / 2;
      const pole2 = new THREE.Mesh(poleGeo, poleMat);
      pole2.position.y = 2.3;
      const box2 = new THREE.Mesh(boxGeo, housingMat);
      box2.position.y = 4.55;
      const red2 = new THREE.Mesh(bulbGeo, this.signalEWRedMat);
      red2.position.set(0, 4.8, 0.18);
      const grn2 = new THREE.Mesh(bulbGeo, this.signalEWGreenMat);
      grn2.position.set(0, 4.3, 0.18);
      postEW.add(pole2, box2, red2, grn2);
      this.scene.add(postEW);
    }
  }

  public isRunningRedLight(x: number, z: number, yaw: number, elapsed: number): boolean {
    const nsGreen = Math.floor(elapsed / 12) % 2 === 0;
    const junctions: Array<[number, number]> = [
      [0, 0],
      [0, -48],
      [48, 0],
      [-48, 0],
    ];
    const movingNS = Math.abs(Math.cos(yaw)) > Math.abs(Math.sin(yaw));
    const isRedForPlayer = movingNS ? !nsGreen : nsGreen;
    if (!isRedForPlayer) return false;
    for (const [jx, jz] of junctions) {
      if (Math.hypot(x - jx, z - jz) < 6.5) return true;
    }
    return false;
  }

  private buildInteriorEntrances(): void {
    const ringGeo = new THREE.RingGeometry(0.95, 1.35, 24);
    const pillarGeo = new THREE.CylinderGeometry(0.16, 0.36, 3.2, 12, 1, true);
    for (const v of INTERIOR_VENUES) {
      const col = new THREE.Color(v.color);
      const ringMat = new THREE.MeshBasicMaterial({
        color: col,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.82,
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(v.x, 0.27, v.z);
      this.scene.add(ring);

      const beamMat = new THREE.MeshBasicMaterial({
        color: col,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.18,
        depthWrite: false,
      });
      const beam = new THREE.Mesh(pillarGeo, beamMat);
      beam.position.set(v.x, 1.87, v.z);
      this.scene.add(beam);
    }
  }

  private buildEnvironment(): void {
    const texLoader = new THREE.TextureLoader();

    const asphaltTex = texLoader.load('assets/textures/asphalt_road.png');
    asphaltTex.colorSpace = THREE.SRGBColorSpace;
    asphaltTex.wrapS = THREE.RepeatWrapping;
    asphaltTex.wrapT = THREE.RepeatWrapping;
    asphaltTex.repeat.set(3, 36);

    const cobbleTex = texLoader.load('assets/textures/cobblestone.png');
    cobbleTex.colorSpace = THREE.SRGBColorSpace;
    cobbleTex.wrapS = THREE.RepeatWrapping;
    cobbleTex.wrapT = THREE.RepeatWrapping;
    cobbleTex.repeat.set(42, 42);

    // Base cobblestone city ground (covers -112..+112, cleanly meeting the northern Bosphorus seawall)
    const groundMat = new THREE.MeshStandardMaterial({
      map: cobbleTex,
      roughness: 0.88,
      metalness: 0.02,
      color: 0xd8d1c5,
    });
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(224, 224), groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.scene.add(ground);

    // Bosphorus Sea immediately beyond the northern waterfront seawall (z < -110)
    const waterMat = new THREE.MeshStandardMaterial({
      color: 0x2b7a9e,
      roughness: 0.22,
      metalness: 0.35,
    });
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(900, 420), waterMat);
    sea.rotation.x = -Math.PI / 2;
    sea.position.set(0, -0.35, -320);
    this.scene.add(sea);

    // Distant hillside across the Golden Horn / Bosphorus for the Mosque skyline (cleanly across the water)
    const hillMat = new THREE.MeshStandardMaterial({ color: 0x8ea48b, roughness: 0.9 });
    const hill = new THREE.Mesh(new THREE.CylinderGeometry(78, 112, 16, 20), hillMat);
    hill.position.set(-14, 7.5, -285);
    this.scene.add(hill);

    // Solid Istanbul waterfront seawall (North) & stone perimeter barrier walls (East/West/South)
    const wallMat = new THREE.MeshStandardMaterial({ color: 0xbfb6a6, roughness: 0.82 });
    const railTopMat = new THREE.MeshStandardMaterial({ color: 0x2a313a, roughness: 0.48, metalness: 0.65 });
    const wallSpan = 220;
    const wallDist = 109.5;
    const wallSpecs: Array<{ x: number; z: number; w: number; d: number }> = [
      { x: 0, z: -wallDist, w: wallSpan, d: 1.4 }, // North Bosphorus seawall
      { x: 0, z: wallDist, w: wallSpan, d: 1.4 },  // South perimeter wall
      { x: -wallDist, z: 0, w: 1.4, d: wallSpan }, // West perimeter wall
      { x: wallDist, z: 0, w: 1.4, d: wallSpan },  // East perimeter wall
    ];
    for (const ws of wallSpecs) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(ws.w, 1.15, ws.d), wallMat);
      wall.position.set(ws.x, 0.575, ws.z);
      wall.receiveShadow = true;
      wall.castShadow = true;
      this.scene.add(wall);

      const cap = new THREE.Mesh(
        new THREE.BoxGeometry(ws.w > ws.d ? ws.w : 0.24, 0.14, ws.d > ws.w ? ws.d : 0.24),
        railTopMat
      );
      cap.position.set(ws.x, 1.22, ws.z);
      this.scene.add(cap);

      this.colliders.push({
        minX: ws.x - ws.w / 2 - 0.2,
        maxX: ws.x + ws.w / 2 + 0.2,
        minZ: ws.z - ws.d / 2 - 0.2,
        maxZ: ws.z + ws.d / 2 + 0.2,
      });
    }

    // Road asphalt strips + lane markings + crosswalks
    const roadMat = new THREE.MeshStandardMaterial({
      map: asphaltTex,
      roughness: 0.82,
      color: 0xc8ced6,
    });
    const dashMat = new THREE.MeshBasicMaterial({ color: 0xf5f5f5 });
    const yellowLineMat = new THREE.MeshBasicMaterial({ color: 0xf4c430 });

    const dashGeoNS = new THREE.PlaneGeometry(0.24, 4.2);
    const dashGeoEW = new THREE.PlaneGeometry(4.2, 0.24);
    const zebraGeoNS = new THREE.PlaneGeometry(0.75, 3.0);
    const zebraGeoEW = new THREE.PlaneGeometry(3.0, 0.75);

    for (const rc of ROAD_LINES) {
      const ns = new THREE.Mesh(new THREE.PlaneGeometry(ROAD_WIDTH, 214), roadMat);
      ns.rotation.x = -Math.PI / 2;
      ns.position.set(rc, 0.02, 0);
      ns.receiveShadow = true;
      this.scene.add(ns);

      const ew = new THREE.Mesh(new THREE.PlaneGeometry(214, ROAD_WIDTH), roadMat);
      ew.rotation.x = -Math.PI / 2;
      ew.position.set(0, 0.025, rc);
      ew.receiveShadow = true;
      this.scene.add(ew);

      for (let p = -100; p <= 100; p += 10) {
        if (ROAD_LINES.some((x) => Math.abs(x - p) < 9)) continue;
        const d1 = new THREE.Mesh(dashGeoNS, yellowLineMat);
        d1.rotation.x = -Math.PI / 2;
        d1.position.set(rc, 0.035, p);
        this.scene.add(d1);

        const d2 = new THREE.Mesh(dashGeoEW, yellowLineMat);
        d2.rotation.x = -Math.PI / 2;
        d2.position.set(p, 0.036, rc);
        this.scene.add(d2);
      }
    }

    for (const rx of ROAD_LINES) {
      for (const rz of ROAD_LINES) {
        for (let s = -4.5; s <= 4.5; s += 1.5) {
          const z1 = new THREE.Mesh(zebraGeoNS, dashMat);
          z1.rotation.x = -Math.PI / 2;
          z1.position.set(rx + s, 0.04, rz + 8.5);
          this.scene.add(z1);

          const z2 = new THREE.Mesh(zebraGeoEW, dashMat);
          z2.rotation.x = -Math.PI / 2;
          z2.position.set(rx + 8.5, 0.04, rz + s);
          this.scene.add(z2);
        }
      }
    }

    // ==================== UPGRADED ISTANBUL BUILDINGS & TREES (INSTANCED DETAILS) ====================
    const facadeMats = FACADE_PALETTE.map(
      (hex) =>
        new THREE.MeshStandardMaterial({
          map: createFacadeTexture(hex),
          roughness: 0.78,
          metalness: 0.04,
        })
    );
    const roofMat = new THREE.MeshStandardMaterial({ color: 0x9b4532, roughness: 0.82 });
    const stoneTrimMat = new THREE.MeshStandardMaterial({ color: 0xe6dfd3, roughness: 0.72 });
    const ironRailMat = new THREE.MeshStandardMaterial({ color: 0x1f252c, roughness: 0.45, metalness: 0.72 });
    const chimneyMat = new THREE.MeshStandardMaterial({ color: 0x8d493a, roughness: 0.88 });
    const curbMat = new THREE.MeshStandardMaterial({ color: 0xc6bfb2, roughness: 0.88 });
    const awningMats = [
      new THREE.MeshStandardMaterial({ map: createAwningTexture('#b83428'), roughness: 0.72 }),
      new THREE.MeshStandardMaterial({ map: createAwningTexture('#1d4e89'), roughness: 0.72 }),
      new THREE.MeshStandardMaterial({ map: createAwningTexture('#2d6a4f'), roughness: 0.72 }),
    ];
    const signTextures = SHOP_SIGNS.map((s) => createSignTexture(s.text, s.bg, s.fg));
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x22262b, roughness: 0.48, metalness: 0.65 });

    // Collect transforms for InstancedMeshes to keep draw calls super lean!
    const winFrameMatrices: THREE.Matrix4[] = [];
    const winGlassMatrices: THREE.Matrix4[] = [];
    const winSillMatrices: THREE.Matrix4[] = [];
    const balconySlabMatrices: THREE.Matrix4[] = [];
    const balconyRailMatrices: THREE.Matrix4[] = [];
    const shopGlassMatrices: THREE.Matrix4[] = [];
    const chimneyMatrices: THREE.Matrix4[] = [];
    const corniceMatrices: THREE.Matrix4[] = [];

    // Tree instancing arrays
    const treePlanterMatrices: THREE.Matrix4[] = [];
    const treeTrunkMatrices: THREE.Matrix4[] = [];
    const treeBranchMatrices: THREE.Matrix4[] = [];
    const leafDarkMatrices: THREE.Matrix4[] = [];
    const leafMidMatrices: THREE.Matrix4[] = [];
    const leafLightMatrices: THREE.Matrix4[] = [];

    const tmpMat = new THREE.Matrix4();
    const tmpPos = new THREE.Vector3();
    const tmpQuat = new THREE.Quaternion();
    const tmpScale = new THREE.Vector3();
    const tmpEuler = new THREE.Euler();

    const pushInst = (
      arr: THREE.Matrix4[],
      px: number,
      py: number,
      pz: number,
      rx: number,
      ry: number,
      rz: number,
      sx = 1,
      sy = 1,
      sz = 1
    ) => {
      tmpPos.set(px, py, pz);
      tmpEuler.set(rx, ry, rz);
      tmpQuat.setFromEuler(tmpEuler);
      tmpScale.set(sx, sy, sz);
      tmpMat.compose(tmpPos, tmpQuat, tmpScale);
      arr.push(tmpMat.clone());
    };

    const curbGeo = new THREE.BoxGeometry(33, 0.24, 33);
    const signGeo = new THREE.PlaneGeometry(5.4, 1.28);
    const awningGeo = new THREE.BoxGeometry(6.8, 0.16, 1.9);
    const poleGeo = new THREE.CylinderGeometry(0.1, 0.16, 6.2, 8);
    const bulbGeo = new THREE.SphereGeometry(0.32, 8, 8);
    const lampCapGeo = new THREE.ConeGeometry(0.38, 0.26, 8);

    let blockIdx = 0;
    for (let gx = 0; gx < ROAD_LINES.length - 1; gx++) {
      for (let gz = 0; gz < ROAD_LINES.length - 1; gz++) {
        const cx = (ROAD_LINES[gx] + ROAD_LINES[gx + 1]) / 2;
        const cz = (ROAD_LINES[gz] + ROAD_LINES[gz + 1]) / 2;
        blockIdx++;

        // Raised cobblestone sidewalk curb pad
        const curb = new THREE.Mesh(curbGeo, curbMat);
        curb.position.set(cx, 0.12, cz);
        curb.receiveShadow = true;
        this.scene.add(curb);

        const subOffsets = [
          { dx: -7.4, dz: -7.4, w: 11.8, d: 11.8 },
          { dx: 7.4, dz: -7.4, w: 11.8, d: 11.8 },
          { dx: -7.4, dz: 7.4, w: 11.8, d: 11.8 },
          { dx: 7.4, dz: 7.4, w: 11.8, d: 11.8 },
        ];

        subOffsets.forEach((sub, idx) => {
          const bx = cx + sub.dx;
          const bz = cz + sub.dz;

          // Leave this lot open if a dedicated roadside Fuel & Moto Service Station occupies it
          if (SERVICE_STATIONS.some((st) => Math.hypot(bx - st.lotX, bz - st.lotZ) < 4.5)) {
            return;
          }

          const seed = blockIdx * 17 + idx * 31;
          const floors = 3 + (seed % 3); // 3 to 5 floors
          const h = 4.2 + (floors - 1) * 3.1;
          const halfW = sub.w / 2;
          const halfD = sub.d / 2;

          // Main textured building body
          const bldg = new THREE.Mesh(
            new THREE.BoxGeometry(sub.w, h, sub.d),
            facadeMats[seed % facadeMats.length]
          );
          bldg.position.set(bx, h / 2 + 0.22, bz);
          bldg.castShadow = true;
          bldg.receiveShadow = true;
          this.scene.add(bldg);

          // Stepped stone cornice under roofline
          pushInst(corniceMatrices, bx, h + 0.25, bz, 0, 0, 0, sub.w + 0.45, 0.36, sub.d + 0.45);

          // Terracotta roof cap
          const roof = new THREE.Mesh(new THREE.BoxGeometry(sub.w + 0.6, 0.55, sub.d + 0.6), roofMat);
          roof.position.set(bx, h + 0.68, bz);
          this.scene.add(roof);

          // Brick rooftop chimney
          const chX = bx + ((seed % 2 === 0 ? 1 : -1) * 2.8);
          const chZ = bz + ((seed % 3 === 0 ? 1 : -1) * 2.6);
          pushInst(chimneyMatrices, chX, h + 1.55, chZ, 0, 0, 0, 0.85, 1.35, 0.85);

          // Framed windows + sills + balconies on ALL 4 sides (3 columns per side)
          const sides: Array<{ nx: number; nz: number; ry: number; span: number; outward: boolean }> = [
            { nx: 0, nz: 1, ry: 0, span: halfD, outward: sub.dz > 0 },
            { nx: 0, nz: -1, ry: Math.PI, span: halfD, outward: sub.dz < 0 },
            { nx: 1, nz: 0, ry: Math.PI / 2, span: halfW, outward: sub.dx > 0 },
            { nx: -1, nz: 0, ry: -Math.PI / 2, span: halfW, outward: sub.dx < 0 },
          ];

          for (const side of sides) {
            if (!side.outward) continue; // Only detail street-facing outer facades for crisp looks + high FPS

            const tx = -side.nz; // tangent X along facade
            const tz = side.nx; // tangent Z along facade

            // Upper floor windows (3 across)
            for (let f = 1; f < floors; f++) {
              const wy = 4.2 + (f - 1) * 3.1 + 1.35;
              for (const colOffset of [-3.4, 0, 3.4]) {
                const wx = bx + side.nx * (side.span + 0.04) + tx * colOffset;
                const wz = bz + side.nz * (side.span + 0.04) + tz * colOffset;
                // Stone surround frame
                pushInst(winFrameMatrices, wx, wy, wz, 0, side.ry, 0, 1.68, 1.92, 0.14);
                // Recessed reflective glass pane
                pushInst(
                  winGlassMatrices,
                  wx + side.nx * 0.05,
                  wy,
                  wz + side.nz * 0.05,
                  0,
                  side.ry,
                  0,
                  1.34,
                  1.6,
                  0.08
                );
                // Protruding stone sill
                pushInst(
                  winSillMatrices,
                  wx + side.nx * 0.12,
                  wy - 0.98,
                  wz + side.nz * 0.12,
                  0,
                  side.ry,
                  0,
                  1.88,
                  0.16,
                  0.32
                );
              }

              // Istanbul balcony on center window of alternating floors
              if ((f + seed) % 2 === 1) {
                const balX = bx + side.nx * (side.span + 0.52);
                const balZ = bz + side.nz * (side.span + 0.52);
                const balY = wy - 1.05;
                // Concrete slab
                pushInst(balconySlabMatrices, balX, balY, balZ, 0, side.ry, 0, 3.2, 0.18, 1.05);
                // Wrought-iron front railing + side rails
                pushInst(
                  balconyRailMatrices,
                  balX + side.nx * 0.48,
                  balY + 0.48,
                  balZ + side.nz * 0.48,
                  0,
                  side.ry,
                  0,
                  3.15,
                  0.82,
                  0.06
                );
              }
            }

            // Ground-floor recessed shopfront display glass
            const gxPos = bx + side.nx * (side.span + 0.05);
            const gzPos = bz + side.nz * (side.span + 0.05);
            pushInst(shopGlassMatrices, gxPos, 1.85, gzPos, 0, side.ry, 0, 7.6, 2.5, 0.1);
          }

          // Ground-floor striped cloth awning & Turkish signboard on primary boulevard face
          const faceSide = Math.abs(bx) < 26
            ? bx < 0
              ? { nx: 1, nz: 0, ry: Math.PI / 2, span: halfW }
              : { nx: -1, nz: 0, ry: -Math.PI / 2, span: halfW }
            : sub.dz > 0
            ? { nx: 0, nz: 1, ry: 0, span: halfD }
            : { nx: 0, nz: -1, ry: Math.PI, span: halfD };

          const awning = new THREE.Mesh(awningGeo, awningMats[seed % awningMats.length]);
          awning.position.set(
            bx + faceSide.nx * (faceSide.span + 0.85),
            3.18,
            bz + faceSide.nz * (faceSide.span + 0.85)
          );
          awning.rotation.order = 'YXZ';
          awning.rotation.y = faceSide.ry;
          awning.rotation.x = 0.24;
          awning.castShadow = true;
          this.scene.add(awning);

          const signMesh = new THREE.Mesh(
            signGeo,
            new THREE.MeshBasicMaterial({ map: signTextures[seed % signTextures.length] })
          );
          signMesh.position.set(
            bx + faceSide.nx * (faceSide.span + 0.14),
            4.12,
            bz + faceSide.nz * (faceSide.span + 0.14)
          );
          signMesh.rotation.y = faceSide.ry;
          this.scene.add(signMesh);

          // Register building AABB collider
          this.colliders.push({
            minX: bx - halfW - 0.28,
            maxX: bx + halfW + 0.28,
            minZ: bz - halfD - 0.28,
            maxZ: bz + halfD + 0.28,
          });
        });

        // Historic street lamps on two block corners
        const lampCorners: Array<[number, number]> = [
          [cx - 15.2, cz - 15.2],
          [cx + 15.2, cz + 15.2],
        ];
        for (const [lx, lz] of lampCorners) {
          const pole = new THREE.Mesh(poleGeo, poleMat);
          pole.position.set(lx, 3.1, lz);
          this.scene.add(pole);
          const bulb = new THREE.Mesh(bulbGeo, this.lampMat);
          bulb.position.set(lx, 6.28, lz);
          this.scene.add(bulb);
          const cap = new THREE.Mesh(lampCapGeo, poleMat);
          cap.position.set(lx, 6.62, lz);
          this.scene.add(cap);
          this.staticCircles.push({ x: lx, z: lz, radius: 0.26, isTraffic: false });
        }

        // Upgraded Multi-Branched Istanbul Plane Trees (Çınar) on opposite corners
        const treeCorners: Array<[number, number]> = [
          [cx + 14.9, cz - 14.9],
          [cx - 14.9, cz + 14.9],
        ];
        treeCorners.forEach(([tx, tz], tIdx) => {
          const tSeed = blockIdx * 13 + tIdx * 29;
          const scale = 0.88 + (tSeed % 5) * 0.08;
          const rotY = (tSeed % 12) * 0.52;

          // Stone planter curb
          pushInst(treePlanterMatrices, tx, 0.34, tz, 0, rotY, 0, 1.1, 1.0, 1.1);

          // Main flared trunk
          pushInst(treeTrunkMatrices, tx, 1.75 * scale, tz, 0, rotY, 0, scale, scale, scale);

          // 3 angled primary branches splitting outward from upper trunk
          const branchAngles = [rotY, rotY + 2.1, rotY + 4.2];
          branchAngles.forEach((ang, bIdx) => {
            const bx = tx + Math.cos(ang) * 0.55 * scale;
            const bz = tz + Math.sin(ang) * 0.55 * scale;
            const by = (2.85 + bIdx * 0.16) * scale;
            const tiltX = Math.sin(ang) * 0.55;
            const tiltZ = -Math.cos(ang) * 0.55;
            pushInst(treeBranchMatrices, bx, by, bz, tiltX, ang, tiltZ, scale, scale, scale);
          });

          // Layered organic foliage clusters (6 clusters across 3 rich green tones)
          pushInst(leafDarkMatrices, tx + Math.cos(rotY) * 0.9 * scale, 4.15 * scale, tz + Math.sin(rotY) * 0.9 * scale, 0.2, rotY, 0.1, 1.35 * scale, 1.05 * scale, 1.35 * scale);
          pushInst(leafDarkMatrices, tx - Math.cos(rotY + 1.1) * 0.95 * scale, 4.05 * scale, tz - Math.sin(rotY + 1.1) * 0.95 * scale, -0.1, rotY + 1, 0.2, 1.28 * scale, 1.0 * scale, 1.28 * scale);

          pushInst(leafMidMatrices, tx + Math.cos(rotY + 2.2) * 0.8 * scale, 4.65 * scale, tz + Math.sin(rotY + 2.2) * 0.8 * scale, 0.1, rotY + 2, -0.1, 1.45 * scale, 1.15 * scale, 1.45 * scale);
          pushInst(leafMidMatrices, tx - Math.cos(rotY + 0.4) * 0.7 * scale, 4.8 * scale, tz - Math.sin(rotY + 0.4) * 0.7 * scale, -0.15, rotY + 0.5, 0.15, 1.38 * scale, 1.12 * scale, 1.38 * scale);

          pushInst(leafLightMatrices, tx + 0.15 * scale, 5.45 * scale, tz - 0.1 * scale, 0.1, rotY + 0.8, 0.1, 1.3 * scale, 1.05 * scale, 1.3 * scale);
          pushInst(leafLightMatrices, tx - 0.45 * scale, 5.1 * scale, tz + 0.5 * scale, -0.1, rotY + 1.6, -0.1, 1.05 * scale, 0.92 * scale, 1.05 * scale);

          // Solid trunk collider
          this.staticCircles.push({ x: tx, z: tz, radius: 0.48, isTraffic: false });
        });
      }
    }

    // Helper to build an InstancedMesh from a list of matrices
    const addInstanced = (
      geo: THREE.BufferGeometry,
      mat: THREE.Material,
      matrices: THREE.Matrix4[],
      castShadow = false,
      receiveShadow = false
    ) => {
      if (matrices.length === 0) return;
      const im = new THREE.InstancedMesh(geo, mat, matrices.length);
      for (let i = 0; i < matrices.length; i++) {
        im.setMatrixAt(i, matrices[i]);
      }
      im.instanceMatrix.needsUpdate = true;
      im.castShadow = castShadow;
      im.receiveShadow = receiveShadow;
      this.scene.add(im);
    };

    // Building architectural instanced layers
    addInstanced(new THREE.BoxGeometry(1, 1, 1), stoneTrimMat, winFrameMatrices);
    addInstanced(new THREE.BoxGeometry(1, 1, 1), this.windowGlassMat, winGlassMatrices);
    addInstanced(new THREE.BoxGeometry(1, 1, 1), stoneTrimMat, winSillMatrices);
    addInstanced(new THREE.BoxGeometry(1, 1, 1), stoneTrimMat, balconySlabMatrices, true, true);
    addInstanced(new THREE.BoxGeometry(1, 1, 1), ironRailMat, balconyRailMatrices);
    addInstanced(new THREE.BoxGeometry(1, 1, 1), this.shopGlassMat, shopGlassMatrices);
    addInstanced(new THREE.BoxGeometry(1, 1, 1), chimneyMat, chimneyMatrices, true);
    addInstanced(new THREE.BoxGeometry(1, 1, 1), stoneTrimMat, corniceMatrices);

    // Tree instanced layers (organic ruffled canopy geometry)
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5d4232, roughness: 0.92 });
    const leafDarkMat = new THREE.MeshStandardMaterial({ color: 0x2f5d34, roughness: 0.84 });
    const leafMidMat = new THREE.MeshStandardMaterial({ color: 0x457d41, roughness: 0.8 });
    const leafLightMat = new THREE.MeshStandardMaterial({ color: 0x629c4d, roughness: 0.78 });

    const foliageGeo = new THREE.IcosahedronGeometry(1.15, 1);
    const fPos = foliageGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < fPos.count; i++) {
      const vx = fPos.getX(i);
      const vy = fPos.getY(i);
      const vz = fPos.getZ(i);
      const jitter = 0.88 + 0.22 * Math.sin(vx * 3.7 + vy * 5.1 + vz * 2.9);
      fPos.setXYZ(i, vx * jitter, vy * jitter, vz * jitter);
    }
    foliageGeo.computeVertexNormals();

    addInstanced(new THREE.CylinderGeometry(0.95, 1.05, 0.36, 8), curbMat, treePlanterMatrices, false, true);
    addInstanced(new THREE.CylinderGeometry(0.22, 0.38, 3.2, 8), trunkMat, treeTrunkMatrices, true, true);
    addInstanced(new THREE.CylinderGeometry(0.11, 0.19, 1.85, 6), trunkMat, treeBranchMatrices, true);
    addInstanced(foliageGeo, leafDarkMat, leafDarkMatrices, true, true);
    addInstanced(foliageGeo, leafMidMat, leafMidMatrices, true, true);
    addInstanced(foliageGeo, leafLightMat, leafLightMatrices, true, true);
  }

  private buildServiceStations(): void {
    const forecourtMat = new THREE.MeshStandardMaterial({ color: 0x525861, roughness: 0.85 });
    const bayPadMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.55,
    });
    const stripeMat = new THREE.MeshBasicMaterial({ color: 0xfbbf24 });
    const canopyMat = new THREE.MeshStandardMaterial({ color: 0x1d4e89, roughness: 0.42, metalness: 0.28 });
    const canopyTrimMat = new THREE.MeshStandardMaterial({
      color: 0xfbbf24,
      emissive: 0x996600,
      emissiveIntensity: 0.35,
      roughness: 0.35,
    });
    const pillarMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.45, metalness: 0.4 });
    const pumpBodyMat = new THREE.MeshStandardMaterial({ color: 0xd62828, roughness: 0.38, metalness: 0.25 });
    const pumpScreenMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.7,
    });
    const garageWallMat = new THREE.MeshStandardMaterial({ color: 0xd9d2c5, roughness: 0.82 });
    const shutterMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5, metalness: 0.55 });
    const ceilingLightMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xfff3d1,
      emissiveIntensity: 1.4,
    });

    const fuelSignTex = createSignTexture('AKARYAKIT & MOTO SERVİS', '#1d4e89', '#fbbf24');
    const fuelSignMat = new THREE.MeshBasicMaterial({ map: fuelSignTex });
    const garageSignTex = createSignTexture('MOTO SERVİS & TAMİR', '#0f172a', '#38bdf8');
    const garageSignMat = new THREE.MeshBasicMaterial({ map: garageSignTex });

    for (const st of SERVICE_STATIONS) {
      const grp = new THREE.Group();
      grp.position.set(st.lotX, 0, st.lotZ);
      grp.rotation.y = st.rotY;

      // Smooth concrete pull-in forecourt apron extending toward the boulevard (+Z in local frame faces road)
      const apron = new THREE.Mesh(new THREE.BoxGeometry(12.2, 0.26, 14.5), forecourtMat);
      apron.position.set(0, 0.13, 1.4);
      apron.receiveShadow = true;
      grp.add(apron);

      // Yellow pull-in lane guide lines on the forecourt
      for (const lx of [-3.4, 3.4]) {
        const line = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 6.2), stripeMat);
        line.rotation.x = -Math.PI / 2;
        line.position.set(lx, 0.275, 4.2);
        grp.add(line);
      }

      // Illuminated pull-in service & refueling pad (in front of pumps, safely off-road)
      const bayRing = new THREE.Mesh(new THREE.RingGeometry(1.75, 2.25, 28), bayPadMat);
      bayRing.rotation.x = -Math.PI / 2;
      bayRing.position.set(0, 0.28, 2.8);
      grp.add(bayRing);

      // Steel canopy over the fuel forecourt
      const canopyRoof = new THREE.Mesh(new THREE.BoxGeometry(10.6, 0.65, 6.8), canopyMat);
      canopyRoof.position.set(0, 4.6, 1.6);
      canopyRoof.castShadow = true;
      grp.add(canopyRoof);

      const canopyStripe = new THREE.Mesh(new THREE.BoxGeometry(10.75, 0.18, 6.95), canopyTrimMat);
      canopyStripe.position.set(0, 4.35, 1.6);
      grp.add(canopyStripe);

      // Front canopy fascia sign facing the boulevard
      const fasciaSign = new THREE.Mesh(new THREE.PlaneGeometry(7.8, 1.05), fuelSignMat);
      fasciaSign.position.set(0, 4.65, 5.05);
      grp.add(fasciaSign);

      // Under-canopy LED light panels
      for (const lx of [-2.8, 0, 2.8]) {
        const lightPanel = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.65), ceilingLightMat);
        lightPanel.rotation.x = Math.PI / 2;
        lightPanel.position.set(lx, 4.26, 1.6);
        grp.add(lightPanel);
      }

      // 4 canopy support columns
      const colPositions: Array<[number, number]> = [
        [-4.4, -0.9],
        [4.4, -0.9],
        [-4.4, 4.1],
        [4.4, 4.1],
      ];
      for (const [px, pz] of colPositions) {
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 4.3, 10), pillarMat);
        col.position.set(px, 2.25, pz);
        col.castShadow = true;
        grp.add(col);
      }

      // 2 roadside fuel pump islands (placed left & right of center lane so motorcycles pull smoothly between them)
      for (const side of [-2.8, 2.8]) {
        const island = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.22, 2.2), pillarMat);
        island.position.set(side, 0.35, 1.6);
        grp.add(island);

        const pump = new THREE.Mesh(new THREE.BoxGeometry(0.72, 1.65, 0.56), pumpBodyMat);
        pump.position.set(side, 1.25, 1.6);
        pump.castShadow = true;
        grp.add(pump);

        const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.48, 0.36), pumpScreenMat);
        screen.position.set(side, 1.55, 1.89);
        grp.add(screen);

        // Register solid collider for each fuel pump island in world coordinates
        const worldPump = new THREE.Vector3(side, 0, 1.6).applyAxisAngle(new THREE.Vector3(0, 1, 0), st.rotY);
        this.staticCircles.push({
          x: st.lotX + worldPump.x,
          z: st.lotZ + worldPump.z,
          radius: 0.72,
          isTraffic: false,
        });
      }

      // Back Moto Service Workshop Building (at local z = -3.8)
      const garage = new THREE.Mesh(new THREE.BoxGeometry(11.4, 4.2, 4.0), garageWallMat);
      garage.position.set(0, 2.22, -3.8);
      garage.castShadow = true;
      garage.receiveShadow = true;
      grp.add(garage);

      // Workshop roll-up bay shutter doors
      for (const sx of [-2.8, 2.8]) {
        const shutter = new THREE.Mesh(new THREE.BoxGeometry(3.4, 2.8, 0.14), shutterMat);
        shutter.position.set(sx, 1.6, -1.78);
        grp.add(shutter);
      }

      const garageSign = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 0.92), garageSignMat);
      garageSign.position.set(0, 3.6, -1.76);
      grp.add(garageSign);

      this.scene.add(grp);

      // Register AABB collider for the back workshop building ONLY (leaving the front forecourt open to ride into!)
      const bCenter = new THREE.Vector3(0, 0, -3.8).applyAxisAngle(new THREE.Vector3(0, 1, 0), st.rotY);
      const isRotatedX = Math.abs(Math.sin(st.rotY)) > 0.5;
      const halfX = isRotatedX ? 2.1 : 5.8;
      const halfZ = isRotatedX ? 5.8 : 2.1;
      this.colliders.push({
        minX: st.lotX + bCenter.x - halfX,
        maxX: st.lotX + bCenter.x + halfX,
        minZ: st.lotZ + bCenter.z - halfZ,
        maxZ: st.lotZ + bCenter.z + halfZ,
      });
    }
  }

  private buildPrecipitation(): void {
    const count = 900;
    const positions = new Float32Array(count * 3);
    this.precipVelocities = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 90;
      positions[i * 3 + 1] = Math.random() * 34;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 90;
      this.precipVelocities[i] = 0.75 + Math.random() * 0.5;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.precipMat = new THREE.PointsMaterial({
      color: 0xdbeafe,
      size: 0.28,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
    });
    this.precipPoints = new THREE.Points(geo, this.precipMat);
    this.precipPoints.frustumCulled = false;
    this.scene.add(this.precipPoints);
  }

  private buildFallbackPlayerBike(): void {
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0xd93829, roughness: 0.35 });
    const boxMat = new THREE.MeshStandardMaterial({ color: 0xd0d5dd, roughness: 0.35, metalness: 0.4 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.7, 1.8), bodyMat);
    body.position.y = 0.65;
    body.castShadow = true;
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.52, 0.54), boxMat);
    box.position.set(0, 1.05, 0.78);
    this.playerThirdPersonGroup.add(body, box);
  }

  /**
   * Builds articulated humanoid pedestrians (head, hair, neck, torso, jacket, optional backpack,
   * swinging arms with hands, striding legs with shoes) using shared geometries for smooth FPS.
   */
  private buildPedestrians(): void {
    const jacketColors = [0x2b59c3, 0xb83b3b, 0x2d6a4f, 0xd97706, 0x5b4b8a, 0x374151, 0x9f3a5b, 0x0f766e];
    const pantsColors = [0x1f2937, 0x2c3e50, 0x3b4252, 0x4b5563, 0x3c2f2f];
    const skinColors = [0xf1c27d, 0xe0ac69, 0xf6d0a4, 0xc68642];
    const hairColors = [0x1c1917, 0x3f2a1d, 0x6b4423, 0x4b5563];

    const jacketMats = jacketColors.map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.78 }));
    const pantsMats = pantsColors.map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.85 }));
    const skinMats = skinColors.map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.68 }));
    const hairMats = hairColors.map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.82 }));
    const shoeMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.7 });
    const bagMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.75 });

    // Shared humanoid limb geometries
    const legGeo = new THREE.CylinderGeometry(0.068, 0.056, 0.68, 7);
    const shoeGeo = new THREE.BoxGeometry(0.11, 0.09, 0.21);
    const armGeo = new THREE.CylinderGeometry(0.052, 0.044, 0.54, 7);
    const handGeo = new THREE.SphereGeometry(0.046, 6, 6);
    const torsoGeo = new THREE.BoxGeometry(0.38, 0.56, 0.21);
    const neckGeo = new THREE.CylinderGeometry(0.05, 0.055, 0.09, 6);
    const headGeo = new THREE.SphereGeometry(0.135, 10, 10);
    const hairGeo = new THREE.SphereGeometry(0.142, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.6);
    const bagGeo = new THREE.BoxGeometry(0.26, 0.34, 0.13);

    for (let i = 0; i < 24; i++) {
      const root = new THREE.Group();
      const jMat = jacketMats[i % jacketMats.length];
      const pMat = pantsMats[i % pantsMats.length];
      const sMat = skinMats[i % skinMats.length];
      const hMat = hairMats[i % hairMats.length];

      // Left & right legs pivoted at hip (y = 0.76)
      const makeLeg = (xOff: number): THREE.Group => {
        const pivot = new THREE.Group();
        pivot.position.set(xOff, 0.76, 0);
        const limb = new THREE.Mesh(legGeo, pMat);
        limb.position.y = -0.34;
        limb.castShadow = true;
        const shoe = new THREE.Mesh(shoeGeo, shoeMat);
        shoe.position.set(0, -0.71, 0.045);
        pivot.add(limb, shoe);
        return pivot;
      };
      const leftLeg = makeLeg(-0.1);
      const rightLeg = makeLeg(0.1);
      root.add(leftLeg, rightLeg);

      // Upper body group
      const torsoGrp = new THREE.Group();
      torsoGrp.position.y = 0.76;

      const torsoMesh = new THREE.Mesh(torsoGeo, jMat);
      torsoMesh.position.y = 0.29;
      torsoMesh.castShadow = true;
      torsoGrp.add(torsoMesh);

      if (i % 3 === 0) {
        const bag = new THREE.Mesh(bagGeo, bagMat);
        bag.position.set(0, 0.3, -0.16);
        torsoGrp.add(bag);
      }

      const neck = new THREE.Mesh(neckGeo, sMat);
      neck.position.y = 0.61;
      torsoGrp.add(neck);

      const head = new THREE.Mesh(headGeo, sMat);
      head.position.y = 0.75;
      head.castShadow = true;
      torsoGrp.add(head);

      const hair = new THREE.Mesh(hairGeo, hMat);
      hair.position.y = 0.76;
      torsoGrp.add(hair);

      // Left & right arms pivoted at shoulders
      const makeArm = (xOff: number): THREE.Group => {
        const pivot = new THREE.Group();
        pivot.position.set(xOff, 0.52, 0);
        const arm = new THREE.Mesh(armGeo, jMat);
        arm.position.y = -0.25;
        arm.castShadow = true;
        const hand = new THREE.Mesh(handGeo, sMat);
        hand.position.y = -0.54;
        pivot.add(arm, hand);
        return pivot;
      };
      const leftArm = makeArm(-0.24);
      const rightArm = makeArm(0.24);
      torsoGrp.add(leftArm, rightArm);

      root.add(torsoGrp);
      this.scene.add(root);

      const axis: 'x' | 'z' = i % 2 === 0 ? 'z' : 'x';
      const roadLine = ROAD_LINES[i % ROAD_LINES.length];
      const side = i % 3 === 0 ? 8.3 : -8.3;
      const startPos = -98 + ((i * 19) % 196);
      this.pedestrians.push({
        mesh: root,
        leftLeg,
        rightLeg,
        leftArm,
        rightArm,
        torso: torsoGrp,
        axis,
        fixedCoord: roadLine + side,
        pos: startPos,
        dir: i % 2 === 0 ? 1 : -1,
        speed: 1.25 + (i % 4) * 0.24,
        phase: i * 1.37,
      });
    }
  }

  private async loadGlbAssets(): Promise<void> {
    const loader = new GLTFLoader();
    const entries: Array<[string, string]> = [
      ['moto', 'assets/models/courier_moto.glb'],
      ['taxi', 'assets/models/istanbul_taxi.glb'],
      ['van', 'assets/models/delivery_van.glb'],
      ['police', 'assets/models/police_car.glb'],
      ['ambulance', 'assets/models/ambulance_112.glb'],
      ['mosque', 'assets/models/istanbul_mosque.glb'],
    ];

    await Promise.all(
      entries.map(async ([key, path]) => {
        try {
          const gltf = await loader.loadAsync(path);
          gltf.scene.traverse((obj) => {
            if ((obj as THREE.Mesh).isMesh) {
              obj.castShadow = true;
              obj.receiveShadow = true;
            }
          });
          this.templates[key] = gltf.scene;
        } catch {
          // Graceful fallback handled
        }
      })
    );

    this.mountPlayerGlb();
    this.mountMosqueLandmark();
    this.spawnTraffic();
    this.spawnRivalCouriers();
    this.mountStreetEvents();
  }

  public setOnMotoLoaded(cb: (tpl: THREE.Object3D) => void): void {
    this.onMotoLoadedCb = cb;
    if (this.templates['moto']) {
      cb(this.templates['moto']);
    }
  }

  private mountPlayerGlb(): void {
    const tpl = this.templates['moto'];
    if (!tpl) return;
    disposeObject3D(this.playerThirdPersonGroup);
    this.playerThirdPersonGroup.clear();
    const bike = tpl.clone(true);
    this.playerBodyMaterials = [];
    this.playerRimMaterials = [];
    this.playerSeatMaterials = [];
    this.playerBagMaterials = [];
    this.playerHelmetMaterials = [];
    this.playerBoxMeshes = [];
    this.playerRiderMeshes = [];

    bike.traverse((obj) => {
      if (obj.name === 'WheelFront') this.playerFrontWheel = obj;
      if (obj.name === 'WheelRear') this.playerRearWheel = obj;
      const lowerName = obj.name.toLowerCase();
      if (
        lowerName.includes('rider') ||
        lowerName.includes('helmet') ||
        lowerName.includes('head') ||
        lowerName.includes('visor') ||
        lowerName.includes('torso') ||
        lowerName.includes('jacket') ||
        lowerName.includes('back')
      ) {
        this.playerRiderMeshes.push(obj);
      }
      const mesh = obj as THREE.Mesh;
      if (mesh.isMesh && mesh.material && !Array.isArray(mesh.material)) {
        const mat = mesh.material as THREE.MeshStandardMaterial;
        if (mat.name === 'MotoBody') {
          const clonedMat = mat.clone();
          mesh.material = clonedMat;
          this.playerBodyMaterials.push(clonedMat);
        } else if (obj.name.includes('_Rim')) {
          const clonedMat = mat.clone();
          mesh.material = clonedMat;
          this.playerRimMaterials.push(clonedMat);
        } else if (mat.name === 'MotoSeat') {
          const clonedMat = mat.clone();
          mesh.material = clonedMat;
          this.playerSeatMaterials.push(clonedMat);
        } else if (mat.name === 'DeliveryBox') {
          const clonedMat = mat.clone();
          mesh.material = clonedMat;
          this.playerBagMaterials.push(clonedMat);
          this.playerBoxMeshes.push(mesh);
        } else if (mat.name === 'RiderHelmet' || mat.name.toLowerCase().includes('rider')) {
          const clonedMat = mat.clone();
          mesh.material = clonedMat;
          if (mat.name === 'RiderHelmet') {
            this.playerHelmetMaterials.push(clonedMat);
          }
          if (!this.playerRiderMeshes.includes(obj)) {
            this.playerRiderMeshes.push(obj);
          }
        } else if (mat.name === 'Windshield') {
          const glassMat = mat.clone();
          glassMat.transparent = true;
          glassMat.opacity = 0.28;
          glassMat.roughness = 0.08;
          mesh.material = glassMat;
        }
      }
    });
    this.playerThirdPersonGroup.add(bike);
    this.setCockpitVisibility(this.cockpitVisible);
    if (this.pendingBikeCosmetics) {
      this.applyBikeCosmetics(this.pendingBikeCosmetics);
    }
    if (this.onMotoLoadedCb) {
      this.onMotoLoadedCb(tpl);
    }
  }

  public setPlayerBikeColor(hex: string): void {
    for (const mat of this.playerBodyMaterials) {
      mat.color.set(hex);
    }
    this.fpsCockpit.setColor(hex);
  }

  public applyBikeCosmetics(bike: BikeState): void {
    this.pendingBikeCosmetics = bike;
    this.setPlayerBikeColor(bike.color);
    for (const mat of this.playerRimMaterials) {
      mat.color.set(bike.rimColor);
    }
    for (const mat of this.playerSeatMaterials) {
      mat.color.set(bike.seatColor);
    }
    for (const mat of this.playerBagMaterials) {
      mat.color.set(bike.bagColor);
    }
    const helmetHex = bike.helmetTier >= 3 ? '#f59e0b' : bike.helmetTier === 2 ? '#38bdf8' : '#334155';
    for (const mat of this.playerHelmetMaterials) {
      mat.color.set(helmetHex);
    }
    const boxScale = 1 + (bike.boxTier - 1) * 0.1;
    for (const bm of this.playerBoxMeshes) {
      bm.scale.setScalar(boxScale);
    }
  }

  public isCockpitVisible(): boolean {
    return this.cockpitVisible;
  }

  public setCockpitVisibility(isFirstPerson: boolean): void {
    this.cockpitVisible = isFirstPerson;
    this.playerThirdPersonGroup.visible = !isFirstPerson;
    for (const riderObj of this.playerRiderMeshes) {
      riderObj.visible = !isFirstPerson;
    }
    this.fpsCockpit.setVisible(isFirstPerson);
  }

  private mountMosqueLandmark(): void {
    const tpl = this.templates['mosque'];
    if (!tpl) return;
    const mosque = tpl.clone(true);
    mosque.position.set(-14, 15.2, -285);
    mosque.scale.setScalar(1.35);
    this.scene.add(mosque);
  }

  private spawnTraffic(): void {
    const taxiTpl = this.templates['taxi'];
    const vanTpl = this.templates['van'];
    if (!taxiTpl && !vanTpl) return;

    const specs: Array<{ axis: 'x' | 'z'; road: number; dir: 1 | -1; pos: number; kind: 'taxi' | 'van' }> = [
      { axis: 'z', road: 0, dir: -1, pos: -18, kind: 'taxi' },
      { axis: 'z', road: 0, dir: 1, pos: -62, kind: 'van' },
      { axis: 'z', road: 0, dir: -1, pos: -102, kind: 'taxi' },
      { axis: 'z', road: -48, dir: 1, pos: -20, kind: 'taxi' },
      { axis: 'z', road: 48, dir: -1, pos: 30, kind: 'van' },
      { axis: 'z', road: 96, dir: 1, pos: -40, kind: 'taxi' },
      { axis: 'z', road: -96, dir: -1, pos: 15, kind: 'van' },
      { axis: 'x', road: 0, dir: 1, pos: -32, kind: 'taxi' },
      { axis: 'x', road: 0, dir: -1, pos: 64, kind: 'van' },
      { axis: 'x', road: -48, dir: 1, pos: 12, kind: 'taxi' },
      { axis: 'x', road: 48, dir: -1, pos: -55, kind: 'taxi' },
      { axis: 'x', road: -96, dir: 1, pos: 25, kind: 'van' },
    ];

    for (const sp of specs) {
      const src = sp.kind === 'taxi' ? (taxiTpl ?? vanTpl) : (vanTpl ?? taxiTpl);
      if (!src) continue;
      const mesh = src.clone(true);
      const laneOffset = sp.dir > 0 ? 3.2 : -3.2;
      this.scene.add(mesh);
      this.traffic.push({
        mesh,
        axis: sp.axis,
        lanePos: sp.road + laneOffset,
        dir: sp.dir,
        pos: sp.pos,
        speed: sp.kind === 'taxi' ? 9.5 : 7.8,
        baseSpeed: sp.kind === 'taxi' ? 9.5 : 7.8,
        halfW: sp.kind === 'van' ? 1.12 : 0.98,
        halfL: sp.kind === 'van' ? 2.55 : 2.18,
        stopTimer: 0,
      });
    }
  }

  private spawnRivalCouriers(): void {
    const motoTpl = this.templates['moto'];
    if (!motoTpl) return;
    const rivalDefs = [
      { name: 'Kurye Baran', color: '#2563eb', x: -48, z: -20 },
      { name: 'Kurye Selim', color: '#16a34a', x: 48, z: 18 },
      { name: 'Kurye Arda', color: '#9333ea', x: 0, z: -72 },
    ];
    for (const rd of rivalDefs) {
      const mesh = motoTpl.clone(true);
      mesh.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh && m.material && !Array.isArray(m.material)) {
          const mat = m.material as THREE.MeshStandardMaterial;
          if (mat.name === 'MotoBody' || mat.name === 'BoxStripe') {
            const c = mat.clone();
            c.color.set(rd.color);
            m.material = c;
          }
        }
      });
      this.scene.add(mesh);
      this.rivals.push({
        mesh,
        x: rd.x,
        z: rd.z,
        targetX: ROAD_LINES[Math.floor(Math.random() * ROAD_LINES.length)],
        targetZ: ROAD_LINES[Math.floor(Math.random() * ROAD_LINES.length)],
        speed: 12.5,
        name: rd.name,
        color: rd.color,
      });
    }
  }

  private mountStreetEvents(): void {
    const coneMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.5 });
    const helpRingMat = new THREE.MeshBasicMaterial({
      color: 0x22c55e,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85,
    });

    for (const ev of this.streetEvents) {
      const grp = new THREE.Group();
      grp.position.set(ev.x, 0, ev.z);

      if (ev.kind === 'crash') {
        const crashedVehicle = new THREE.Group();
        crashedVehicle.name = 'crashedVehicle';
        if (this.templates['taxi']) {
          const wrecked = this.templates['taxi'].clone(true);
          wrecked.position.set(0.2, 0, -0.3);
          wrecked.rotation.y = 0.72;
          wrecked.rotation.z = 0.08;
          crashedVehicle.add(wrecked);
        }
        const hazardBeacon = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.2, 0.45), this.beaconRedMat);
        hazardBeacon.position.set(0.2, 1.5, -0.3);
        crashedVehicle.add(hazardBeacon);
        grp.add(crashedVehicle);

        const policeUnit = new THREE.Group();
        policeUnit.name = 'policeUnit';
        if (this.templates['police']) {
          const pol = this.templates['police'].clone(true);
          pol.position.set(-2.4, 0, 2.2);
          pol.rotation.y = 0.35;
          policeUnit.add(pol);
        }
        const polRed = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.16, 0.2), this.beaconRedMat);
        polRed.position.set(-2.6, 1.68, 2.2);
        const polBlue = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.16, 0.2), this.beaconBlueMat);
        polBlue.position.set(-2.2, 1.68, 2.2);
        policeUnit.add(polRed, polBlue);
        grp.add(policeUnit);

        const ambulanceUnit = new THREE.Group();
        ambulanceUnit.name = 'ambulanceUnit';
        if (this.templates['ambulance']) {
          const amb = this.templates['ambulance'].clone(true);
          amb.position.set(2.8, 0, -2.0);
          amb.rotation.y = -0.45;
          ambulanceUnit.add(amb);
        }
        const ambBlue = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.18, 0.22), this.beaconBlueMat);
        ambBlue.position.set(2.8, 2.28, -2.0);
        ambulanceUnit.add(ambBlue);
        grp.add(ambulanceUnit);

        const coneGroup = new THREE.Group();
        coneGroup.name = 'coneGroup';
        for (let c = -3; c <= 3; c += 2) {
          const cone = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.72, 8), coneMat);
          cone.position.set(c, 0.36, 5.5);
          coneGroup.add(cone);
        }
        grp.add(coneGroup);
      } else if (ev.kind === 'stranded_courier') {
        if (this.templates['moto']) {
          const m = this.templates['moto'].clone(true);
          m.rotation.z = 0.22;
          m.rotation.y = 0.8;
          grp.add(m);
        }
        const ring = new THREE.Mesh(new THREE.RingGeometry(2.2, 2.9, 24), helpRingMat);
        ring.rotation.x = -Math.PI / 2;
        ring.position.y = 0.08;
        grp.add(ring);
      } else if (ev.kind === 'roadwork') {
        for (let c = -3; c <= 3; c += 1.5) {
          const cone = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.78, 8), coneMat);
          cone.position.set(c, 0.39, 0);
          grp.add(cone);
        }
      } else if (ev.kind === 'checkpoint') {
        if (this.templates['police']) {
          const pol = this.templates['police'].clone(true);
          pol.position.set(2.2, 0, 0);
          pol.rotation.y = Math.PI / 2;
          grp.add(pol);
        }
      }

      this.scene.add(grp);
      this.eventMeshes.set(ev.id, grp);
    }
  }

  public applyAtmosphere(weather: WeatherType, timeOfDay: TimeOfDay): void {
    const timeCfg: Record<
      TimeOfDay,
      {
        sky: number;
        fog: number;
        sunCol: number;
        sunInt: number;
        hemiInt: number;
        sunPos: [number, number, number];
        lamp: number;
        winGlow: number;
      }
    > = {
      morning: { sky: 0x9ec8e6, fog: 0xd0e2ef, sunCol: 0xfff0d4, sunInt: 2.9, hemiInt: 1.65, sunPos: [65, 72, 48], lamp: 0.2, winGlow: 0.08 },
      noon: { sky: 0x7cb9e8, fog: 0xc2def4, sunCol: 0xffffff, sunInt: 3.3, hemiInt: 1.85, sunPos: [25, 110, 20], lamp: 0.05, winGlow: 0.04 },
      evening: { sky: 0xe89968, fog: 0xd99b7c, sunCol: 0xff9a52, sunInt: 2.5, hemiInt: 1.35, sunPos: [-75, 34, -40], lamp: 1.4, winGlow: 0.55 },
      night: { sky: 0x162238, fog: 0x1c2b45, sunCol: 0x7aa2d4, sunInt: 1.15, hemiInt: 0.95, sunPos: [-40, 65, -35], lamp: 3.2, winGlow: 0.95 },
    };

    const cfg = timeCfg[timeOfDay];
    const skyColor = new THREE.Color(cfg.sky);
    const fogColor = new THREE.Color(cfg.fog);
    let fogDensity = 0.0038;

    if (weather === 'rainy') {
      skyColor.lerp(new THREE.Color(0x52657a), 0.55);
      fogColor.lerp(new THREE.Color(0x5f7285), 0.6);
      fogDensity = 0.0085;
      this.precipMat.color.set(0xcbe2ff);
      this.precipMat.size = 0.24;
      this.precipMat.opacity = 0.7;
    } else if (weather === 'foggy') {
      skyColor.lerp(new THREE.Color(0xcbd5e1), 0.65);
      fogColor.lerp(new THREE.Color(0xd1dae3), 0.72);
      fogDensity = 0.017;
      this.precipMat.opacity = 0;
    } else if (weather === 'snowy') {
      skyColor.lerp(new THREE.Color(0xc5d6e8), 0.55);
      fogColor.lerp(new THREE.Color(0xdce6f2), 0.65);
      fogDensity = 0.0095;
      this.precipMat.color.set(0xffffff);
      this.precipMat.size = 0.42;
      this.precipMat.opacity = 0.88;
    } else {
      this.precipMat.opacity = 0;
    }

    this.scene.background = skyColor;
    this.scene.fog = new THREE.FogExp2(fogColor.getHex(), fogDensity);
    this.sunLight.color.setHex(cfg.sunCol);
    this.sunLight.intensity = weather === 'rainy' || weather === 'snowy' ? cfg.sunInt * 0.72 : cfg.sunInt;
    this.hemiLight.intensity = cfg.hemiInt;
    this.lampMat.emissiveIntensity = cfg.lamp;
    this.windowGlassMat.emissiveIntensity = cfg.winGlow;
    this.shopGlassMat.emissiveIntensity = 0.04 + cfg.winGlow * 0.72;
    this.sunLight.position.set(...cfg.sunPos);
  }

  public update(
    state: GameState,
    dt: number,
    elapsed: number,
    objective: { x: number; z: number; isPickup: boolean } | null
  ): void {
    const p = state.player;
    this.playerPivot.position.set(p.x, p.y, p.z);
    this.playerPivot.rotation.y = p.yaw;
    this.playerBikeGroup.rotation.z = p.leanAngle;
    this.playerBikeGroup.rotation.x = p.pitchAngle;

    // Update 1st-person cockpit if active
    const nearbyIncident = isIncidentNearRoute(state, this.streetEvents, objective) !== null;
    this.fpsCockpit.update(state, dt, elapsed, objective, nearbyIncident);

    // Spin 3rd-person wheels
    const wheelSpin = (p.speed / 0.32) * dt;
    if (this.playerFrontWheel) this.playerFrontWheel.rotation.x -= wheelSpin;
    if (this.playerRearWheel) this.playerRearWheel.rotation.x -= wheelSpin;

    // Follow shadow frustum with player (texel-snapped to 2m grid to eliminate shadow shimmer)
    const snapX = Math.round(p.x / 2) * 2;
    const snapZ = Math.round(p.z / 2) * 2;
    if (this.sunLight.target.position.x !== snapX || this.sunLight.target.position.z !== snapZ) {
      this.sunLight.target.position.set(snapX, 0, snapZ);
      this.sunLight.target.updateMatrixWorld();
    }

    // Update objective marker
    if (objective) {
      this.objectiveMarker.visible = true;
      this.objectiveMarker.position.set(objective.x, 0, objective.z);
      const pulse = 1 + Math.sin(elapsed * 5) * 0.12;
      this.objectiveRing.scale.set(pulse, pulse, 1);
      const col = objective.isPickup ? 0x38bdf8 : 0xfbbf24;
      (this.objectiveRing.material as THREE.MeshBasicMaterial).color.setHex(col);
    } else {
      this.objectiveMarker.visible = false;
    }

    // Time-of-day traffic & pedestrian atmosphere pacing
    const trafficTimeMult = state.timeOfDay === 'noon' || state.timeOfDay === 'evening' ? 1.12 : state.timeOfDay === 'night' ? 0.78 : 1.0;
    const pedTimeMult = state.timeOfDay === 'night' ? 0.65 : 1.0;

    // Update traffic agents with player yielding, post-collision stop, and vehicle-to-vehicle anti-clipping
    const getTrafficPos = (a: TrafficAgent): [number, number] =>
      a.axis === 'z' ? [a.lanePos, a.pos] : [a.pos, a.lanePos];

    const getTrafficHalfExtents = (a: TrafficAgent): [number, number] =>
      a.axis === 'z' ? [a.halfW, a.halfL] : [a.halfL, a.halfW];

    for (let i = 0; i < this.traffic.length; i++) {
      const tv = this.traffic[i];
      const [tx, tz] = getTrafficPos(tv);
      const fdx = tv.axis === 'x' ? tv.dir : 0;
      const fdz = tv.axis === 'z' ? tv.dir : 0;

      if (tv.stopTimer > 0) {
        tv.stopTimer = Math.max(0, tv.stopTimer - dt);
      }

      let targetSpd = tv.baseSpeed * trafficTimeMult;
      let emergencyBrake = false;

      // 1. Player collision cooldown & proactive braking (never keep ramming the player!)
      const dxP = p.x - tx;
      const dzP = p.z - tz;
      const fwdP = dxP * fdx + dzP * fdz;
      const latP = Math.abs(dxP * -fdz + dzP * fdx);

      if (Math.abs(fwdP) < tv.halfL + 1.05 && latP < tv.halfW + 1.05) {
        // Direct contact or immediate proximity: halt immediately and hold for 2.2s
        tv.speed = 0;
        tv.stopTimer = Math.max(tv.stopTimer, 2.2);
        targetSpd = 0;
        emergencyBrake = true;
      } else if (fwdP > 0 && fwdP < tv.halfL + 7.2 && latP < tv.halfW + 1.45) {
        // Player is directly ahead in our lane: brake to a full stop before touching
        const gapP = fwdP - tv.halfL - 0.85;
        if (gapP < 2.6) {
          targetSpd = 0;
          emergencyBrake = true;
        } else {
          targetSpd = Math.min(targetSpd, tv.baseSpeed * ((gapP - 2.6) / 4.6) * 0.55);
        }
      }

      if (tv.stopTimer > 0) {
        targetSpd = 0;
        emergencyBrake = true;
      }

      // 2. Active crash zones ahead in our lane
      for (const ev of this.streetEvents) {
        if (ev.kind !== 'crash' || ev.phase === 'open') continue;
        const dxE = ev.x - tx;
        const dzE = ev.z - tz;
        const fwdE = dxE * fdx + dzE * fdz;
        const latE = Math.abs(dxE * -fdz + dzE * fdx);
        if (fwdE > 0 && fwdE < 12 && latE < 5.5) {
          targetSpd = fwdE < 7.5 ? 0 : Math.min(targetSpd, tv.baseSpeed * 0.25);
          if (fwdE < 7.5) emergencyBrake = true;
        }
      }

      // 3. Vehicle-to-vehicle spacing & intersection yielding (no clipping into each other!)
      for (let j = 0; j < this.traffic.length; j++) {
        if (i === j) continue;
        const other = this.traffic[j];
        const [ox, oz] = getTrafficPos(other);
        const dxO = ox - tx;
        const dzO = oz - tz;
        const fwdO = dxO * fdx + dzO * fdz;
        const latO = Math.abs(dxO * -fdz + dzO * fdx);

        if (other.axis === tv.axis) {
          // Same-direction lane following
          if (other.dir === tv.dir && latO < tv.halfW + other.halfW + 0.5 && fwdO > 0) {
            const gap = fwdO - tv.halfL - other.halfL;
            if (gap < 2.6) {
              targetSpd = 0;
              emergencyBrake = true;
            } else if (gap < 10.0) {
              const followSpd = Math.min(other.speed, tv.baseSpeed * ((gap - 2.6) / 7.4));
              targetSpd = Math.min(targetSpd, Math.max(0, followSpd));
            }
          }
        } else {
          // Cross-axis intersection right-of-way
          const ofdx = other.axis === 'x' ? other.dir : 0;
          const ofdz = other.axis === 'z' ? other.dir : 0;
          const otherFwd = -dxO * ofdx - dzO * ofdz;
          const clearance = tv.halfL + other.halfW;
          const crossBand = tv.halfW + other.halfL + 1.2;

          if (fwdO > -0.6 && fwdO < clearance + 7.5 && latO < crossBand + 3.5) {
            // Other vehicle is already crossing our path
            if (fwdO > 0 && latO < crossBand) {
              targetSpd = 0;
              emergencyBrake = true;
            } else if (fwdO > 0 && otherFwd > -1.0 && otherFwd < other.halfL + tv.halfW + 7.5) {
              // Both approaching the same intersection: further one yields (tie-breaker: Z yields to X)
              const distTv = fwdO - clearance;
              const distOther = otherFwd - (other.halfL + tv.halfW);
              if (distTv > distOther + 0.4 || (Math.abs(distTv - distOther) <= 0.4 && tv.axis === 'z')) {
                targetSpd = 0;
                emergencyBrake = true;
              }
            }
          }
        }
      }

      const accelRate = emergencyBrake ? 16 : targetSpd < tv.speed ? 9 : 4.2;
      tv.speed += (targetSpd - tv.speed) * Math.min(1, dt * accelRate);
      if (targetSpd === 0 && tv.speed < 0.25) tv.speed = 0;

      // 4. Hard non-overlap guard before advancing position
      const nextPos = tv.pos + tv.dir * tv.speed * dt;
      const nextX = tv.axis === 'z' ? tv.lanePos : nextPos;
      const nextZ = tv.axis === 'z' ? nextPos : tv.lanePos;
      const [hx, hz] = getTrafficHalfExtents(tv);

      let blocked = false;
      // Don't step into player hitbox
      if (
        Math.abs(nextX - p.x) < hx + 0.85 &&
        Math.abs(nextZ - p.z) < hz + 0.85 &&
        fwdP > -0.2
      ) {
        blocked = true;
      }

      // Don't step into any other traffic vehicle's hitbox
      if (!blocked) {
        for (let j = 0; j < this.traffic.length; j++) {
          if (i === j) continue;
          const other = this.traffic[j];
          const [ox, oz] = getTrafficPos(other);
          const [ohx, ohz] = getTrafficHalfExtents(other);
          if (Math.abs(nextX - ox) < hx + ohx + 0.45 && Math.abs(nextZ - oz) < hz + ohz + 0.45) {
            blocked = true;
            break;
          }
        }
      }

      if (blocked) {
        tv.speed = 0;
      } else {
        tv.pos = nextPos;
        // Safe world-edge wrap inside perimeter walls (only wrap if destination end is unoccupied)
        if (tv.pos > 105 || tv.pos < -105) {
          const wrapped = tv.pos > 105 ? -105 : 105;
          const wx = tv.axis === 'z' ? tv.lanePos : wrapped;
          const wz = tv.axis === 'z' ? wrapped : tv.lanePos;
          const wrapOccupied = this.traffic.some((o, idx) => {
            if (idx === i) return false;
            const [ox, oz] = getTrafficPos(o);
            return Math.hypot(wx - ox, wz - oz) < 7.0;
          });
          if (!wrapOccupied) {
            tv.pos = wrapped;
          } else {
            tv.pos = Math.max(-105, Math.min(105, tv.pos));
            tv.speed = 0;
          }
        }
      }

      if (tv.axis === 'z') {
        tv.mesh.position.set(tv.lanePos, 0, tv.pos);
        tv.mesh.rotation.y = tv.dir > 0 ? Math.PI : 0;
      } else {
        tv.mesh.position.set(tv.pos, 0, tv.lanePos);
        tv.mesh.rotation.y = tv.dir > 0 ? -Math.PI / 2 : Math.PI / 2;
      }
    }

    // Update rival AI couriers (with player avoidance so they never clip through the player)
    for (const rv of this.rivals) {
      const dx = rv.targetX - rv.x;
      const dz = rv.targetZ - rv.z;
      const dist = Math.hypot(dx, dz);
      const distToPlayer = Math.hypot(rv.x - p.x, rv.z - p.z);
      const speedMult = distToPlayer < 4.0 ? 0.35 : 1.0;

      if (dist < 4) {
        rv.targetX = ROAD_LINES[Math.floor(Math.random() * ROAD_LINES.length)] + (Math.random() > 0.5 ? 2.8 : -2.8);
        rv.targetZ = ROAD_LINES[Math.floor(Math.random() * ROAD_LINES.length)] + (Math.random() > 0.5 ? 2.8 : -2.8);
      } else {
        if (Math.abs(dx) > Math.abs(dz)) {
          const step = Math.sign(dx) * Math.min(Math.abs(dx), rv.speed * speedMult * dt);
          rv.x += step;
          rv.mesh.rotation.y = dx > 0 ? -Math.PI / 2 : Math.PI / 2;
        } else {
          const step = Math.sign(dz) * Math.min(Math.abs(dz), rv.speed * speedMult * dt);
          rv.z += step;
          rv.mesh.rotation.y = dz > 0 ? Math.PI : 0;
        }
      }

      // Keep rival outside player's collision bubble
      const pdx = rv.x - p.x;
      const pdz = rv.z - p.z;
      const pd = Math.hypot(pdx, pdz);
      if (pd < 1.85 && pd > 0.001) {
        const push = 1.85 - pd;
        rv.x += (pdx / pd) * push;
        rv.z += (pdz / pd) * push;
      }
      rv.mesh.position.set(rv.x, 0, rv.z);
    }

    // Update articulated pedestrians with natural walking limb swing
    for (const ped of this.pedestrians) {
      ped.pos += ped.dir * ped.speed * pedTimeMult * dt;
      if (ped.pos > 104) ped.dir = -1;
      if (ped.pos < -104) ped.dir = 1;

      const stridePhase = elapsed * ped.speed * pedTimeMult * 4.4 + ped.phase;
      const swing = Math.sin(stridePhase);
      const bob = Math.abs(Math.cos(stridePhase)) * 0.045;

      ped.leftLeg.rotation.x = swing * 0.55;
      ped.rightLeg.rotation.x = -swing * 0.55;
      ped.leftArm.rotation.x = -swing * 0.45;
      ped.rightArm.rotation.x = swing * 0.45;
      ped.torso.rotation.y = swing * 0.06;

      if (ped.axis === 'z') {
        ped.mesh.position.set(ped.fixedCoord, 0.24 + bob, ped.pos);
        ped.mesh.rotation.y = ped.dir > 0 ? 0 : Math.PI;
      } else {
        ped.mesh.position.set(ped.pos, 0.24 + bob, ped.fixedCoord);
        ped.mesh.rotation.y = ped.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
      }
    }

    // Update street events visibility according to 6-stage lifecycle
    for (const ev of this.streetEvents) {
      const grp = this.eventMeshes.get(ev.id);
      if (!grp) continue;
      if (ev.kind === 'crash') {
        grp.visible = ev.phase !== 'open';
        const wreck = grp.getObjectByName('crashedVehicle');
        const pol = grp.getObjectByName('policeUnit');
        const amb = grp.getObjectByName('ambulanceUnit');
        const cones = grp.getObjectByName('coneGroup');
        if (wreck) wreck.visible = ev.phase === 'crash' || ev.phase === 'response' || ev.phase === 'secure' || ev.phase === 'removal';
        if (pol) pol.visible = ev.phase === 'response' || ev.phase === 'secure' || ev.phase === 'removal' || ev.phase === 'cleanup';
        if (amb) amb.visible = ev.phase === 'response' || ev.phase === 'secure';
        if (cones) cones.visible = ev.phase === 'secure' || ev.phase === 'removal' || ev.phase === 'cleanup';
      } else {
        grp.visible = !ev.helped;
      }
    }

    // Flashing beacons & synchronized 12-second intersection traffic lights
    const flash = Math.sin(elapsed * 14) > 0;
    this.beaconRedMat.emissiveIntensity = flash ? 3.5 : 0.4;
    this.beaconBlueMat.emissiveIntensity = flash ? 0.4 : 3.5;

    const nsGreen = Math.floor(elapsed / 12) % 2 === 0;
    this.signalNSGreenMat.emissiveIntensity = nsGreen ? 2.4 : 0.08;
    this.signalNSRedMat.emissiveIntensity = nsGreen ? 0.08 : 2.4;
    this.signalEWGreenMat.emissiveIntensity = nsGreen ? 0.08 : 2.4;
    this.signalEWRedMat.emissiveIntensity = nsGreen ? 2.4 : 0.08;

    // Update rain / snow particles centered around player
    if (state.weather === 'rainy' || state.weather === 'snowy') {
      const posAttr = this.precipPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      const fallSpeed = state.weather === 'rainy' ? 32 : 5.2;
      const drift = state.weather === 'snowy' ? Math.sin(elapsed * 1.4) * 1.8 : 0.8;
      for (let i = 0; i < this.precipVelocities.length; i++) {
        arr[i * 3 + 1] -= fallSpeed * this.precipVelocities[i] * dt;
        arr[i * 3] += drift * dt;
        if (arr[i * 3 + 1] < 0) {
          arr[i * 3] = p.x + (Math.random() - 0.5) * 84;
          arr[i * 3 + 1] = 28 + Math.random() * 8;
          arr[i * 3 + 2] = p.z + (Math.random() - 0.5) * 84;
        }
      }
      posAttr.needsUpdate = true;
    }
  }

  /**
   * Oriented bounding boxes for all moving traffic vehicles + active emergency vehicles.
   */
  public getVehicleOBBColliders(): VehicleOBBCollider[] {
    const out: VehicleOBBCollider[] = [];
    for (const tv of this.traffic) {
      out.push({
        x: tv.mesh.position.x,
        z: tv.mesh.position.z,
        halfW: tv.halfW,
        halfL: tv.halfL,
        yaw: tv.mesh.rotation.y,
        isTraffic: true,
      });
    }
    for (const ev of this.streetEvents) {
      if (ev.helped) continue;
      if (ev.kind === 'crash' && ev.phase !== 'open' && ev.phase !== 'cleanup') {
        if (ev.phase === 'response' || ev.phase === 'secure' || ev.phase === 'removal') {
          out.push({
            x: ev.x - 2.4,
            z: ev.z + 2.2,
            halfW: 1.0,
            halfL: 2.2,
            yaw: 0.35,
            isTraffic: true,
          });
        }
        if (ev.phase === 'response' || ev.phase === 'secure') {
          out.push({
            x: ev.x + 2.8,
            z: ev.z - 2.0,
            halfW: 1.15,
            halfL: 2.6,
            yaw: -0.45,
            isTraffic: true,
          });
        }
      } else if (ev.kind === 'checkpoint') {
        out.push({
          x: ev.x + 2.2,
          z: ev.z,
          halfW: 1.0,
          halfL: 2.2,
          yaw: Math.PI / 2,
          isTraffic: true,
        });
      }
    }
    return out;
  }

  /**
   * Solid circular colliders for tree trunks, street lamps, rival couriers, and stranded courier bikes.
   */
  public getCircleColliders(): CircleCollider[] {
    const out: CircleCollider[] = this.staticCircles.slice();
    for (const rv of this.rivals) {
      out.push({ x: rv.x, z: rv.z, radius: 0.82, isTraffic: true });
    }
    for (const ev of this.streetEvents) {
      if (ev.helped) continue;
      if (ev.kind === 'stranded_courier') {
        out.push({ x: ev.x, z: ev.z, radius: 0.9, isTraffic: true });
      }
    }
    return out;
  }
}
