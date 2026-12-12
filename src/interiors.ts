import * as THREE from 'three';
import type { GameState, InteriorId, BikeState } from './types';
import { t } from './translations';
import { disposeObject3D } from './perf';

/**
 * Dedicated 3D Interior Scene Renderer for all 7 MotoKurye: Istanbul venues:
 * home, office, cafe, grocery, service, rental, wash.
 * Syncs window light & exterior tint with outdoor timeOfDay/weather, displays the
 * player's live-customized 3D motorcycle on the service lift & rental podium, and
 * disposes previous room geometries/materials cleanly on every transition.
 */
export class InteriorRenderer {
  public readonly scene: THREE.Scene;
  public readonly camera: THREE.PerspectiveCamera;

  private hemiLight: THREE.HemisphereLight;
  private windowLight: THREE.DirectionalLight;
  private warmLamp: THREE.PointLight;
  private windowGlassMat: THREE.MeshBasicMaterial;
  private wallMat: THREE.MeshStandardMaterial;
  private floorMat: THREE.MeshStandardMaterial;
  private accentMat: THREE.MeshStandardMaterial;
  private propsRoot: THREE.Group;

  private screenCanvas: HTMLCanvasElement;
  private screenCtx: CanvasRenderingContext2D;
  private screenTex: THREE.CanvasTexture;
  private sharedTextures: Set<THREE.Texture>;

  private motoTemplate: THREE.Object3D | null = null;
  private previewBike: THREE.Object3D | null = null;
  private previewBodyMats: THREE.MeshStandardMaterial[] = [];
  private previewRimMats: THREE.MeshStandardMaterial[] = [];
  private previewSeatMats: THREE.MeshStandardMaterial[] = [];
  private previewBagMats: THREE.MeshStandardMaterial[] = [];
  private previewHelmetMats: THREE.MeshStandardMaterial[] = [];
  private previewBoxMeshes: THREE.Mesh[] = [];

  private builtFor: InteriorId | null = null;
  private screenTimer = 0;

  // Interactive 1st-person walk & touch-look state inside 3D interiors
  private camX = 0;
  private camZ = 3.85;
  private camYaw = 0;
  private camPitch = -0.06;
  private walkBobPhase = 0;

  constructor() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x1b2432);
    this.camera = new THREE.PerspectiveCamera(56, window.innerWidth / window.innerHeight, 0.1, 60);
    this.camera.rotation.order = 'YXZ';
    this.camera.position.set(this.camX, 1.85, this.camZ);
    this.camera.rotation.set(this.camPitch, this.camYaw, 0);

    this.hemiLight = new THREE.HemisphereLight(0xfff5e6, 0x3b4252, 1.35);
    this.scene.add(this.hemiLight);

    this.windowLight = new THREE.DirectionalLight(0xffe6ba, 2.2);
    this.windowLight.position.set(-4, 4.5, -3);
    this.scene.add(this.windowLight);

    this.warmLamp = new THREE.PointLight(0xffcf88, 12, 16, 1.6);
    this.warmLamp.position.set(0, 3.1, 0.5);
    this.scene.add(this.warmLamp);

    this.wallMat = new THREE.MeshStandardMaterial({ color: 0xe6dccb, roughness: 0.82 });
    this.floorMat = new THREE.MeshStandardMaterial({ color: 0x7c5c43, roughness: 0.72 });
    this.accentMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.45, metalness: 0.2 });
    this.windowGlassMat = new THREE.MeshBasicMaterial({ color: 0x9ec8e6 });

    this.screenCanvas = document.createElement('canvas');
    this.screenCanvas.width = 512;
    this.screenCanvas.height = 288;
    this.screenCtx = this.screenCanvas.getContext('2d')!;
    this.screenTex = new THREE.CanvasTexture(this.screenCanvas);
    this.screenTex.colorSpace = THREE.SRGBColorSpace;
    this.sharedTextures = new Set([this.screenTex]);

    const floor = new THREE.Mesh(new THREE.PlaneGeometry(10, 9), this.floorMat);
    floor.rotation.x = -Math.PI / 2;
    this.scene.add(floor);

    const backWall = new THREE.Mesh(new THREE.PlaneGeometry(10, 4.2), this.wallMat);
    backWall.position.set(0, 2.1, -3.5);
    this.scene.add(backWall);

    const leftWall = new THREE.Mesh(new THREE.PlaneGeometry(9, 4.2), this.wallMat);
    leftWall.rotation.y = Math.PI / 2;
    leftWall.position.set(-5, 2.1, 1);
    this.scene.add(leftWall);

    const rightWall = new THREE.Mesh(new THREE.PlaneGeometry(9, 4.2), this.wallMat);
    rightWall.rotation.y = -Math.PI / 2;
    rightWall.position.set(5, 2.1, 1);
    this.scene.add(rightWall);

    const ceiling = new THREE.Mesh(
      new THREE.PlaneGeometry(10, 9),
      new THREE.MeshStandardMaterial({ color: 0xf4efe6, roughness: 0.9 })
    );
    ceiling.rotation.x = Math.PI / 2;
    ceiling.position.set(0, 4.2, 1);
    this.scene.add(ceiling);

    const winFrameMat = new THREE.MeshStandardMaterial({ color: 0x2c3540, roughness: 0.45 });
    const winFrame = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.1, 3.2), winFrameMat);
    winFrame.position.set(-4.92, 2.2, -0.8);
    this.scene.add(winFrame);

    const winPane = new THREE.Mesh(new THREE.PlaneGeometry(2.9, 1.85), this.windowGlassMat);
    winPane.rotation.y = Math.PI / 2;
    winPane.position.set(-4.83, 2.2, -0.8);
    this.scene.add(winPane);

    const lampCord = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.9, 6), winFrameMat);
    lampCord.position.set(0, 3.75, 0.2);
    this.scene.add(lampCord);
    const lampShade = new THREE.Mesh(
      new THREE.ConeGeometry(0.45, 0.28, 12, 1, true),
      new THREE.MeshStandardMaterial({ color: 0x24303f, side: THREE.DoubleSide, roughness: 0.4 })
    );
    lampShade.position.set(0, 3.28, 0.2);
    this.scene.add(lampShade);

    this.propsRoot = new THREE.Group();
    this.scene.add(this.propsRoot);
  }

  public setMotoTemplate(tpl: THREE.Object3D | null): void {
    this.motoTemplate = tpl;
    if (this.builtFor === 'service' || this.builtFor === 'rental' || this.builtFor === 'wash') {
      this.builtFor = null; // Rebuild on next update to mount live bike preview
    }
  }

  public resize(width: number, height: number): void {
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
  }

  public clearRoom(): void {
    this.clearPropsSafely();
    this.builtFor = null;
  }

  private clearPropsSafely(): void {
    // Dispose transient room geometries/materials while keeping shared room materials/textures intact
    const sharedMats = new Set<THREE.Material>([this.wallMat, this.floorMat, this.accentMat, this.windowGlassMat]);
    this.propsRoot.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.geometry && !this.isSharedTemplateGeometry(mesh.geometry)) {
        mesh.geometry.dispose();
      }
      if (mesh.material) {
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of mats) {
          if (!sharedMats.has(m)) {
            m.dispose();
          }
        }
      }
    });
    this.propsRoot.clear();
    this.previewBike = null;
    this.previewBodyMats = [];
    this.previewRimMats = [];
    this.previewSeatMats = [];
    this.previewBagMats = [];
    this.previewHelmetMats = [];
    this.previewBoxMeshes = [];
  }

  private isSharedTemplateGeometry(geo: THREE.BufferGeometry): boolean {
    if (!this.motoTemplate) return false;
    let found = false;
    this.motoTemplate.traverse((o) => {
      if ((o as THREE.Mesh).geometry === geo) found = true;
    });
    return found;
  }

  private mountPreviewBike(yOffset: number, zOffset: number, bikeState: BikeState): void {
    if (!this.motoTemplate) return;
    const bike = this.motoTemplate.clone(true);
    bike.position.set(0, yOffset, zOffset);
    bike.rotation.y = Math.PI * 0.25;
    bike.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh || !mesh.material || Array.isArray(mesh.material)) return;
      const mat = mesh.material as THREE.MeshStandardMaterial;
      const cloned = mat.clone();
      mesh.material = cloned;
      if (mat.name === 'MotoBody') {
        this.previewBodyMats.push(cloned);
      } else if (obj.name.includes('_Rim') || mat.name === 'MotoChrome') {
        if (obj.name.includes('_Rim')) this.previewRimMats.push(cloned);
      } else if (mat.name === 'MotoSeat') {
        this.previewSeatMats.push(cloned);
      } else if (mat.name === 'DeliveryBox') {
        this.previewBagMats.push(cloned);
        this.previewBoxMeshes.push(mesh);
      } else if (mat.name === 'RiderHelmet') {
        this.previewHelmetMats.push(cloned);
      } else if (mat.name === 'Windshield') {
        cloned.transparent = true;
        cloned.opacity = 0.28;
        cloned.roughness = 0.08;
      }
    });
    this.previewBike = bike;
    this.propsRoot.add(bike);
    this.syncPreviewCosmetics(bikeState);
  }

  public syncPreviewCosmetics(bike: BikeState): void {
    if (!this.previewBike) return;
    for (const m of this.previewBodyMats) m.color.set(bike.color);
    for (const m of this.previewRimMats) m.color.set(bike.rimColor);
    for (const m of this.previewSeatMats) m.color.set(bike.seatColor);
    for (const m of this.previewBagMats) m.color.set(bike.bagColor);
    const helmetHex = bike.helmetTier >= 3 ? '#f59e0b' : bike.helmetTier === 2 ? '#38bdf8' : '#334155';
    for (const m of this.previewHelmetMats) m.color.set(helmetHex);
    const boxScale = 1 + (bike.boxTier - 1) * 0.1;
    for (const bm of this.previewBoxMeshes) bm.scale.setScalar(boxScale);
  }

  private buildRoomProps(id: InteriorId, state: GameState): void {
    this.clearPropsSafely();
    this.builtFor = id;

    const palette: Record<InteriorId, { wall: number; floor: number; accent: number }> = {
      home: { wall: 0xeadfce, floor: 0x8b6242, accent: 0xd97706 },
      office: { wall: 0xdbe4ee, floor: 0x475569, accent: 0x1d4e89 },
      cafe: { wall: 0xe6ccb2, floor: 0x6f4e37, accent: 0x9c4221 },
      grocery: { wall: 0xedf2e8, floor: 0x94a3b8, accent: 0x2d6a4f },
      service: { wall: 0xd1d5db, floor: 0x4b5563, accent: 0xdc2626 },
      rental: { wall: 0xe2e8f0, floor: 0x334155, accent: 0x0284c7 },
      wash: { wall: 0xdbeafe, floor: 0x3b82f6, accent: 0x0369a1 },
    };
    const pal = palette[id];
    this.wallMat.color.setHex(pal.wall);
    this.floorMat.color.setHex(pal.floor);
    this.accentMat.color.setHex(pal.accent);

    const woodMat = new THREE.MeshStandardMaterial({ color: 0x6b4423, roughness: 0.65 });
    const darkMetal = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4, metalness: 0.65 });
    const screenMat = new THREE.MeshStandardMaterial({
      map: this.screenTex,
      emissive: 0xffffff,
      emissiveMap: this.screenTex,
      emissiveIntensity: 0.85,
      roughness: 0.18,
    });

    const desk = new THREE.Mesh(
      new THREE.BoxGeometry(3.4, 0.92, 1.05),
      id === 'service' || id === 'wash' ? darkMetal : woodMat
    );
    desk.position.set(0.1, 0.46, -1.6);
    this.propsRoot.add(desk);

    const deskStripe = new THREE.Mesh(new THREE.BoxGeometry(3.44, 0.14, 1.08), this.accentMat);
    deskStripe.position.set(0.1, 0.86, -1.6);
    this.propsRoot.add(deskStripe);

    const monitorFrame = new THREE.Mesh(new THREE.BoxGeometry(2.15, 1.24, 0.09), darkMetal);
    monitorFrame.position.set(0.1, 1.95, -2.9);
    this.propsRoot.add(monitorFrame);

    const monitorScreen = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 1.12), screenMat);
    monitorScreen.position.set(0.1, 1.95, -2.84);
    this.propsRoot.add(monitorScreen);

    if (id === 'home') {
      const rug = new THREE.Mesh(
        new THREE.BoxGeometry(3.8, 0.04, 2.4),
        new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.95 })
      );
      rug.position.set(0, 0.02, 0.5);
      this.propsRoot.add(rug);

      const couch = new THREE.Mesh(
        new THREE.BoxGeometry(2.2, 0.72, 0.9),
        new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.85 })
      );
      couch.position.set(-2.6, 0.36, -0.4);
      couch.rotation.y = Math.PI / 4;
      this.propsRoot.add(couch);
    } else if (id === 'office') {
      for (const sx of [-2.8, 2.9]) {
        const cab = new THREE.Mesh(new THREE.BoxGeometry(0.85, 1.85, 0.65), darkMetal);
        cab.position.set(sx, 0.92, -2.8);
        this.propsRoot.add(cab);
      }
    } else if (id === 'cafe') {
      const espresso = new THREE.Mesh(
        new THREE.BoxGeometry(0.85, 0.65, 0.55),
        new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.2, metalness: 0.85 })
      );
      espresso.position.set(-0.9, 1.24, -1.55);
      this.propsRoot.add(espresso);

      const display = new THREE.Mesh(
        new THREE.BoxGeometry(1.0, 0.55, 0.55),
        new THREE.MeshStandardMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.45, roughness: 0.1 })
      );
      display.position.set(1.05, 1.2, -1.55);
      this.propsRoot.add(display);
    } else if (id === 'grocery') {
      const colors = [0xef4444, 0xf59e0b, 0x22c55e, 0x38bdf8];
      for (let s = 0; s < 2; s++) {
        const sx = s === 0 ? -2.9 : 3.0;
        const shelf = new THREE.Mesh(new THREE.BoxGeometry(0.75, 2.2, 2.4), woodMat);
        shelf.position.set(sx, 1.1, -0.9);
        this.propsRoot.add(shelf);
        for (let r = 0; r < 3; r++) {
          const box = new THREE.Mesh(
            new THREE.BoxGeometry(0.6, 0.28, 1.9),
            new THREE.MeshStandardMaterial({ color: colors[(s * 2 + r) % colors.length], roughness: 0.6 })
          );
          box.position.set(sx + (s === 0 ? 0.18 : -0.18), 0.65 + r * 0.6, -0.9);
          this.propsRoot.add(box);
        }
      }
    } else if (id === 'service') {
      const lift = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.28, 1.1), this.accentMat);
      lift.position.set(0, 0.14, 0.7);
      this.propsRoot.add(lift);

      const toolChest = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.15, 0.6), this.accentMat);
      toolChest.position.set(-2.7, 0.58, -1.5);
      this.propsRoot.add(toolChest);

      const tireGeo = new THREE.TorusGeometry(0.32, 0.1, 10, 18);
      const tireMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.9 });
      for (let i = 0; i < 3; i++) {
        const tire = new THREE.Mesh(tireGeo, tireMat);
        tire.rotation.x = Math.PI / 2;
        tire.position.set(2.9, 0.12 + i * 0.22, -1.3);
        this.propsRoot.add(tire);
      }

      // Live customized motorcycle on the hydraulic service lift
      this.mountPreviewBike(0.28, 0.7, state.activeBike);
    } else if (id === 'rental') {
      const podium = new THREE.Mesh(
        new THREE.CylinderGeometry(1.35, 1.45, 0.22, 24),
        new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.35, metalness: 0.5 })
      );
      podium.position.set(0, 0.11, 0.8);
      this.propsRoot.add(podium);

      // Live customized motorcycle rotating on the showroom podium
      this.mountPreviewBike(0.22, 0.8, state.activeBike);
    } else if (id === 'wash') {
      const archL = new THREE.Mesh(new THREE.BoxGeometry(0.26, 2.8, 0.35), this.accentMat);
      archL.position.set(-2.2, 1.4, 0.4);
      const archR = archL.clone();
      archR.position.x = 2.2;
      const archTop = new THREE.Mesh(new THREE.BoxGeometry(4.7, 0.28, 0.35), this.accentMat);
      archTop.position.set(0, 2.8, 0.4);
      this.propsRoot.add(archL, archR, archTop);

      // Live customized motorcycle under the wash arch
      this.mountPreviewBike(0.0, 0.6, state.activeBike);
    }
  }

  public resetView(): void {
    this.camX = 0;
    this.camZ = 3.85;
    this.camYaw = 0;
    this.camPitch = -0.06;
    this.walkBobPhase = 0;
  }

  public applyLookDelta(dx: number, dy: number, sensitivity = 1.0): void {
    const scale = 0.0042 * Math.max(0.5, Math.min(2.0, sensitivity));
    this.camYaw -= dx * scale;
    this.camPitch = Math.max(-0.55, Math.min(0.55, this.camPitch - dy * scale));
  }

  public update(
    state: GameState,
    dt: number,
    elapsed: number,
    moveInput?: { x: number; y: number }
  ): void {
    const id = state.activeInterior;
    if (!id) return;
    if (this.builtFor !== id) {
      this.buildRoomProps(id, state);
      this.resetView();
      this.redrawScreen(state, id);
    }

    if (this.previewBike && (id === 'service' || id === 'rental')) {
      this.previewBike.rotation.y += dt * 0.45;
    }

    // First-person interior walking (virtual analog stick on mobile or WASD on desktop)
    const mx = moveInput ? Math.max(-1, Math.min(1, moveInput.x)) : 0;
    const my = moveInput ? Math.max(-1, Math.min(1, moveInput.y)) : 0;
    const mag = Math.hypot(mx, my);
    if (mag > 0.05) {
      const walkSpeed = 2.85;
      const fwdX = -Math.sin(this.camYaw);
      const fwdZ = -Math.cos(this.camYaw);
      const rightX = Math.cos(this.camYaw);
      const rightZ = -Math.sin(this.camYaw);

      const norm = mag > 1 ? 1 / mag : 1;
      const vx = (rightX * mx + fwdX * my) * norm * walkSpeed;
      const vz = (rightZ * mx + fwdZ * my) * norm * walkSpeed;

      this.camX = Math.max(-4.1, Math.min(4.1, this.camX + vx * dt));
      this.camZ = Math.max(-0.45, Math.min(4.35, this.camZ + vz * dt));
      this.walkBobPhase += dt * 9.5 * Math.min(1, mag);
    }

    const skyColors = {
      morning: 0x9ec8e6,
      noon: 0x7cb9e8,
      evening: 0xe89968,
      night: 0x162238,
    };
    const sunColor = new THREE.Color(skyColors[state.timeOfDay]);
    if (state.weather === 'rainy') sunColor.lerp(new THREE.Color(0x52657a), 0.55);
    if (state.weather === 'foggy') sunColor.lerp(new THREE.Color(0xcbd5e1), 0.6);
    if (state.weather === 'snowy') sunColor.lerp(new THREE.Color(0xdce6f2), 0.5);

    this.windowGlassMat.color.copy(sunColor);
    this.windowLight.color.copy(sunColor);
    this.windowLight.intensity = state.timeOfDay === 'night' ? 0.65 : state.timeOfDay === 'evening' ? 1.8 : 2.3;
    this.warmLamp.intensity = state.timeOfDay === 'night' || state.timeOfDay === 'evening' ? 18 : 10;

    const bobY = mag > 0.05 ? Math.sin(this.walkBobPhase) * 0.045 : Math.cos(elapsed * 0.8) * 0.015;
    this.camera.position.set(this.camX, 1.85 + bobY, this.camZ);
    this.camera.rotation.set(this.camPitch, this.camYaw, 0);

    this.screenTimer += dt;
    if (this.screenTimer >= 0.25) {
      this.screenTimer = 0;
      this.redrawScreen(state, id);
    }
  }

  private redrawScreen(state: GameState, id: InteriorId): void {
    const ctx = this.screenCtx;
    const dict = t(state.lang);

    ctx.fillStyle = '#0b1220';
    ctx.fillRect(0, 0, 512, 288);

    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 6;
    ctx.strokeRect(6, 6, 500, 276);

    ctx.fillStyle = '#1e293b';
    ctx.fillRect(10, 10, 492, 48);
    ctx.fillStyle = '#fbbf24';
    ctx.font = 'bold 22px "Chakra Petch", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(dict.interiorNames[id].toUpperCase(), 24, 42);

    ctx.fillStyle = '#38bdf8';
    ctx.font = 'bold 16px "Chakra Petch", sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(
      `${dict.dayLabel} ${state.career.day} · ${dict.timeOfDay[state.timeOfDay]} · ${dict.weather[state.weather]}`,
      488,
      40
    );

    ctx.textAlign = 'left';
    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 15px sans-serif';
    ctx.fillText(`${dict.personalAccount}:`, 24, 92);
    ctx.fillStyle = '#4ade80';
    ctx.font = 'bold 24px "Chakra Petch", monospace';
    ctx.fillText(
      `₺${Math.round(state.finance.personalCash + state.finance.personalBank).toLocaleString('tr-TR')}`,
      24,
      122
    );

    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 15px sans-serif';
    ctx.fillText(`${dict.companyAccount}:`, 265, 92);
    ctx.fillStyle = '#38bdf8';
    ctx.font = 'bold 24px "Chakra Petch", monospace';
    ctx.fillText(`₺${Math.round(state.finance.companyBank).toLocaleString('tr-TR')}`, 265, 122);

    ctx.fillStyle = '#172033';
    ctx.fillRect(20, 146, 472, 118);

    const biz = state.finance.businesses.find((b) => b.type === id);
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 18px "Chakra Petch", sans-serif';
    if (biz) {
      const statusText = biz.owned
        ? `${dict.ownedBusinessStatus} · ${dict.levelShort}${biz.level} · +₺${biz.dailyIncome * biz.level}/${dict.dayUnit}`
        : `${dict.forSaleStatus} · ₺${biz.purchaseCost.toLocaleString('tr-TR')}`;
      ctx.fillText(statusText, 34, 182);
      ctx.fillStyle = '#cbd5e1';
      ctx.font = '15px sans-serif';
      const mgr = biz.managerHired
        ? dict.managerEffActive
        : biz.managedToday
        ? dict.managedTodayEff
        : dict.awaitingManagement;
      ctx.fillText(mgr, 34, 214);
    } else if (id === 'home') {
      ctx.fillText(
        `${dict.reputationLabel}: ${state.career.reputation}/100 · ${dict.insuranceLabel}: ${state.career.insuranceTier}/3`,
        34,
        182
      );
      ctx.fillStyle = '#cbd5e1';
      ctx.font = '15px sans-serif';
      ctx.fillText(
        `${state.activeBike.name} · ${dict.fuelLabel}: ${Math.round(state.activeBike.fuel)}% · ${dict.condLabel}: ${Math.round(state.activeBike.condition)}%`,
        34,
        214
      );
    } else {
      ctx.fillText(
        `${dict.fleetLabel}: ${state.finance.fleet.length} · ${dict.propertiesLabel}: ${state.finance.properties.filter((p) => p.owned).length}/${state.finance.properties.length}`,
        34,
        182
      );
      ctx.fillStyle = '#cbd5e1';
      ctx.font = '15px sans-serif';
      ctx.fillText(
        `${dict.dailyCompanyNetLabel}: ₺${Math.round(state.finance.companyDailyNet)}`,
        34,
        214
      );
    }

    ctx.fillStyle = '#94a3b8';
    ctx.font = '14px sans-serif';
    ctx.fillText(dict.atmosphereNote[state.timeOfDay], 34, 246);

    this.screenTex.needsUpdate = true;
  }

  public dispose(): void {
    this.clearPropsSafely();
    disposeObject3D(this.scene, this.sharedTextures);
    this.screenTex.dispose();
  }
}
