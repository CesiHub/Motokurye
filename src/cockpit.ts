import * as THREE from 'three';
import type { GameState } from './types';

/**
 * Detailed 1st-person motorcycle cockpit viewmodel attached to playerBikeGroup.
 * Renders handlebars that steer with input, rubber grips, working brake lever,
 * side mirrors, tinted windshield, bike-colored nose fairing, gloved rider hands,
 * a live-updated backlit digital speedometer/RPM dashboard, and a handlebar phone mount.
 */
export class FirstPersonCockpit {
  public readonly group: THREE.Group;
  private readonly steerPivot: THREE.Group;
  private readonly brakeLeverPivot: THREE.Group;
  private readonly throttleGroup: THREE.Group;
  private readonly fairingMaterials: THREE.MeshStandardMaterial[] = [];

  private dashCanvas: HTMLCanvasElement;
  private dashCtx: CanvasRenderingContext2D;
  private dashTex: THREE.CanvasTexture;

  private phoneCanvas: HTMLCanvasElement;
  private phoneCtx: CanvasRenderingContext2D;
  private phoneTex: THREE.CanvasTexture;

  private hudTimer = 0;
  private vibPhase = 0;
  private smoothSteer = 0;

  constructor(initialColor = '#d93829') {
    this.group = new THREE.Group();
    this.group.visible = false;

    // Shared materials
    const darkMetal = new THREE.MeshStandardMaterial({
      color: 0x1e242c,
      roughness: 0.35,
      metalness: 0.78,
    });
    const chromeMat = new THREE.MeshStandardMaterial({
      color: 0xd8e0e8,
      roughness: 0.16,
      metalness: 0.92,
    });
    const rubberMat = new THREE.MeshStandardMaterial({
      color: 0x16181c,
      roughness: 0.92,
      metalness: 0.05,
    });
    const fairingMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(initialColor),
      roughness: 0.28,
      metalness: 0.32,
    });
    this.fairingMaterials.push(fairingMat);

    const plasticMat = new THREE.MeshStandardMaterial({
      color: 0x222831,
      roughness: 0.55,
      metalness: 0.15,
    });
    const mirrorGlassMat = new THREE.MeshStandardMaterial({
      color: 0x89b4d4,
      emissive: 0x26445e,
      emissiveIntensity: 0.35,
      roughness: 0.06,
      metalness: 0.95,
    });
    const windshieldMat = new THREE.MeshStandardMaterial({
      color: 0xcbe4f7,
      transparent: true,
      opacity: 0.26,
      roughness: 0.08,
      metalness: 0.15,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const gloveMat = new THREE.MeshStandardMaterial({
      color: 0x1c2026,
      roughness: 0.72,
      metalness: 0.08,
    });
    const knuckleMat = new THREE.MeshStandardMaterial({
      color: 0x3b4252,
      roughness: 0.38,
      metalness: 0.5,
    });
    const jacketMat = new THREE.MeshStandardMaterial({
      color: 0x283240,
      roughness: 0.8,
      metalness: 0.05,
    });
    const hiVisMat = new THREE.MeshStandardMaterial({
      color: 0xfbbf24,
      emissive: 0x664d08,
      emissiveIntensity: 0.25,
      roughness: 0.55,
    });
    const redSwitchMat = new THREE.MeshStandardMaterial({
      color: 0xdc2626,
      emissive: 0x450a0a,
      emissiveIntensity: 0.35,
      roughness: 0.4,
    });
    const yellowSwitchMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      roughness: 0.4,
    });

    // ==================== 1. FRONT FAIRING & WINDSHIELD (fixed to frame) ====================
    const noseCowl = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.22, 0.32), fairingMat);
    noseCowl.position.set(0, 0.95, -0.66);
    noseCowl.rotation.x = 0.28;
    this.group.add(noseCowl);

    for (const side of [-1, 1]) {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.24, 0.34), fairingMat);
      wing.position.set(side * 0.25, 0.91, -0.56);
      wing.rotation.y = side * -0.22;
      wing.rotation.x = 0.2;
      this.group.add(wing);
    }

    const innerShroud = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.16, 0.22), plasticMat);
    innerShroud.position.set(0, 0.99, -0.54);
    innerShroud.rotation.x = -0.35;
    this.group.add(innerShroud);

    const wsCenter = new THREE.Mesh(new THREE.PlaneGeometry(0.36, 0.32), windshieldMat);
    wsCenter.position.set(0, 1.22, -0.68);
    wsCenter.rotation.x = -0.44;
    this.group.add(wsCenter);

    for (const side of [-1, 1]) {
      const wsSide = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 0.3), windshieldMat);
      wsSide.position.set(side * 0.23, 1.2, -0.64);
      wsSide.rotation.x = -0.44;
      wsSide.rotation.y = side * -0.38;
      this.group.add(wsSide);
    }

    const wsTrim = new THREE.Mesh(new THREE.BoxGeometry(0.37, 0.016, 0.016), rubberMat);
    wsTrim.position.set(0, 1.36, -0.61);
    this.group.add(wsTrim);

    // ==================== 2. LIVE DIGITAL DASHBOARD ====================
    this.dashCanvas = document.createElement('canvas');
    this.dashCanvas.width = 256;
    this.dashCanvas.height = 128;
    this.dashCtx = this.dashCanvas.getContext('2d')!;
    this.dashTex = new THREE.CanvasTexture(this.dashCanvas);
    this.dashTex.colorSpace = THREE.SRGBColorSpace;

    const dashHousing = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.125, 0.04), plasticMat);
    dashHousing.position.set(0, 1.11, -0.56);
    dashHousing.rotation.x = -0.52;
    this.group.add(dashHousing);

    const dashScreenMat = new THREE.MeshStandardMaterial({
      map: this.dashTex,
      emissive: 0xffffff,
      emissiveMap: this.dashTex,
      emissiveIntensity: 0.9,
      roughness: 0.2,
    });
    const dashScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.215, 0.105), dashScreenMat);
    dashScreen.position.set(0, 1.113, -0.538);
    dashScreen.rotation.x = -0.52;
    this.group.add(dashScreen);

    // ==================== 3. STEERING ASSEMBLY (rotates with steerAngle) ====================
    this.steerPivot = new THREE.Group();
    this.steerPivot.position.set(0, 1.03, -0.44);
    this.group.add(this.steerPivot);

    const tripleClamp = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.032, 0.09), darkMetal);
    this.steerPivot.add(tripleClamp);

    const stemNut = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.024, 0.022, 6), chromeMat);
    stemNut.position.set(0, 0.02, 0);
    this.steerPivot.add(stemNut);

    for (const side of [-1, 1]) {
      const forkCap = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.05, 12), chromeMat);
      forkCap.position.set(side * 0.09, 0.01, -0.01);
      this.steerPivot.add(forkCap);

      const riser = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.018, 0.065, 8), darkMetal);
      riser.position.set(side * 0.055, 0.04, 0.015);
      this.steerPivot.add(riser);
    }

    const centerBar = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.24, 10), chromeMat);
    centerBar.rotation.z = Math.PI / 2;
    centerBar.position.set(0, 0.072, 0.015);
    this.steerPivot.add(centerBar);

    const crossBar = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.34, 8), darkMetal);
    crossBar.rotation.z = Math.PI / 2;
    crossBar.position.set(0, 0.092, 0.025);
    this.steerPivot.add(crossBar);

    for (const side of [-1, 1]) {
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.26, 10), chromeMat);
      shaft.rotation.z = Math.PI / 2 - side * 0.08;
      shaft.rotation.y = side * -0.22;
      shaft.position.set(side * 0.22, 0.082, 0.042);
      this.steerPivot.add(shaft);

      const pod = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.055, 0.055), plasticMat);
      pod.position.set(side * 0.21, 0.085, 0.042);
      pod.rotation.y = side * -0.22;
      this.steerPivot.add(pod);

      const sw = new THREE.Mesh(
        new THREE.BoxGeometry(0.018, 0.016, 0.016),
        side > 0 ? redSwitchMat : yellowSwitchMat
      );
      sw.position.set(side * 0.21, 0.095, 0.072);
      this.steerPivot.add(sw);
    }

    const leftGrip = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.13, 12), rubberMat);
    leftGrip.rotation.z = Math.PI / 2 + 0.08;
    leftGrip.rotation.y = 0.22;
    leftGrip.position.set(-0.315, 0.088, 0.068);
    this.steerPivot.add(leftGrip);

    for (const side of [-1, 1]) {
      const barEnd = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.017, 0.025, 10), chromeMat);
      barEnd.rotation.z = Math.PI / 2 - side * 0.08;
      barEnd.rotation.y = side * -0.22;
      barEnd.position.set(side * 0.39, 0.094, 0.085);
      this.steerPivot.add(barEnd);
    }

    this.throttleGroup = new THREE.Group();
    this.throttleGroup.position.set(0.315, 0.088, 0.068);
    this.throttleGroup.rotation.y = -0.22;
    this.throttleGroup.rotation.z = -0.08;
    const rightGrip = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.021, 0.13, 12), rubberMat);
    rightGrip.rotation.z = Math.PI / 2;
    this.throttleGroup.add(rightGrip);
    this.steerPivot.add(this.throttleGroup);

    const clutchLever = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.012, 0.016), chromeMat);
    clutchLever.position.set(-0.30, 0.082, 0.005);
    clutchLever.rotation.y = 0.34;
    this.steerPivot.add(clutchLever);

    this.brakeLeverPivot = new THREE.Group();
    this.brakeLeverPivot.position.set(0.24, 0.082, 0.012);
    const brakeLever = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.012, 0.016), chromeMat);
    brakeLever.position.set(0.055, 0, -0.01);
    brakeLever.rotation.y = -0.28;
    this.brakeLeverPivot.add(brakeLever);
    this.steerPivot.add(this.brakeLeverPivot);

    // ==================== 4. SIDE MIRRORS ====================
    for (const side of [-1, 1]) {
      const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.007, 0.18, 6), darkMetal);
      stalk.position.set(side * 0.25, 0.175, 0.025);
      stalk.rotation.z = side * -0.42;
      stalk.rotation.x = 0.12;
      this.steerPivot.add(stalk);

      const mirrorHousing = new THREE.Group();
      mirrorHousing.position.set(side * 0.315, 0.255, 0.015);
      mirrorHousing.rotation.y = side * -0.28;
      mirrorHousing.rotation.z = side * -0.06;

      const shell = new THREE.Mesh(new THREE.BoxGeometry(0.125, 0.072, 0.022), plasticMat);
      mirrorHousing.add(shell);

      const glass = new THREE.Mesh(new THREE.PlaneGeometry(0.112, 0.06), mirrorGlassMat);
      glass.position.set(0, 0, 0.012);
      mirrorHousing.add(glass);

      this.steerPivot.add(mirrorHousing);
    }

    // ==================== 5. HANDLEBAR COURIER PHONE MOUNT ====================
    this.phoneCanvas = document.createElement('canvas');
    this.phoneCanvas.width = 256;
    this.phoneCanvas.height = 384;
    this.phoneCtx = this.phoneCanvas.getContext('2d')!;
    this.phoneTex = new THREE.CanvasTexture(this.phoneCanvas);
    this.phoneTex.colorSpace = THREE.SRGBColorSpace;

    const phoneMount = new THREE.Group();
    phoneMount.position.set(-0.155, 0.145, 0.015);
    phoneMount.rotation.order = 'YXZ';
    phoneMount.rotation.y = 0.18;
    phoneMount.rotation.x = -0.38;

    const phoneBody = new THREE.Mesh(new THREE.BoxGeometry(0.074, 0.125, 0.014), plasticMat);
    phoneMount.add(phoneBody);

    const phoneScreenMat = new THREE.MeshStandardMaterial({
      map: this.phoneTex,
      emissive: 0xffffff,
      emissiveMap: this.phoneTex,
      emissiveIntensity: 0.9,
      roughness: 0.15,
    });
    const phoneScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.064, 0.112), phoneScreenMat);
    phoneScreen.position.set(0, 0, 0.008);
    phoneMount.add(phoneScreen);
    this.steerPivot.add(phoneMount);

    // ==================== 6. RIDER GLOVED HANDS & FOREARMS ====================
    for (const side of [-1, 1]) {
      const handGroup = new THREE.Group();
      handGroup.position.set(side * 0.315, 0.095, 0.072);
      handGroup.rotation.y = side * -0.22;

      const palm = new THREE.Mesh(new THREE.BoxGeometry(0.092, 0.052, 0.076), gloveMat);
      palm.position.set(0, 0.012, 0.012);
      handGroup.add(palm);

      const knuckle = new THREE.Mesh(new THREE.BoxGeometry(0.082, 0.022, 0.028), knuckleMat);
      knuckle.position.set(0, 0.036, -0.012);
      handGroup.add(knuckle);

      const fingers = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.082, 8), gloveMat);
      fingers.rotation.z = Math.PI / 2;
      fingers.position.set(0, 0.004, -0.026);
      handGroup.add(fingers);

      const thumb = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.022, 0.048), gloveMat);
      thumb.position.set(side * -0.048, -0.006, 0.006);
      thumb.rotation.y = side * 0.35;
      handGroup.add(thumb);

      const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.044, 0.055, 8), hiVisMat);
      cuff.rotation.x = Math.PI / 2 + 0.12;
      cuff.position.set(side * 0.012, -0.005, 0.075);
      handGroup.add(cuff);

      const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.054, 0.28, 8), jacketMat);
      forearm.rotation.x = Math.PI / 2 + 0.18;
      forearm.rotation.z = side * 0.22;
      forearm.position.set(side * 0.045, -0.038, 0.22);
      handGroup.add(forearm);

      this.steerPivot.add(handGroup);
    }

    // Initial dashboard draw
    this.redrawDashboard(0, 92, 96, false, false, 'morning', 'clear');
    this.redrawPhone(0, 0, 0, null, 0, false, 'tr', 0);
  }

  public setColor(hex: string): void {
    for (const mat of this.fairingMaterials) {
      mat.color.set(hex);
    }
  }

  public setVisible(visible: boolean): void {
    this.group.visible = visible;
    if (visible) {
      // Force immediate redraw on the first visible frame so GPS/dash are never stale
      this.hudTimer = 1;
    }
  }

  public update(
    state: GameState,
    dt: number,
    elapsed: number,
    objective: { x: number; z: number; isPickup: boolean } | null,
    hasNearbyIncident = false
  ): void {
    if (!this.group.visible) return;
    const p = state.player;

    // Smoothly damped handlebar steering (zero snapping)
    const steerLerp = 1 - Math.exp(-dt * 12);
    this.smoothSteer += (p.steerAngle - this.smoothSteer) * steerLerp;
    this.steerPivot.rotation.y = this.smoothSteer * 0.68;

    // Squeeze right brake lever when braking
    const targetBrake = p.isBraking ? 0.32 : 0;
    this.brakeLeverPivot.rotation.y += (targetBrake - this.brakeLeverPivot.rotation.y) * Math.min(1, dt * 16);

    // Subtle throttle wrist twist when accelerating
    const targetTwist = p.speed > 0.5 && !p.isBraking ? -0.22 : 0;
    this.throttleGroup.rotation.x += (targetTwist - this.throttleGroup.rotation.x) * Math.min(1, dt * 10);

    // Monotonic phase accumulator for ultra-gentle engine hum (eliminates FM frequency-jump jitter!)
    const speedRatio = Math.min(1, Math.abs(p.speed) / 24);
    this.vibPhase = (this.vibPhase + dt * (12 + speedRatio * 10)) % (Math.PI * 200);
    const vibY = Math.sin(this.vibPhase) * (0.00035 + speedRatio * 0.00065);
    this.steerPivot.position.set(0, 1.03 + vibY, -0.44);

    // Throttle live dashboard & phone canvas updates to ~20 Hz for smooth GPS scrolling
    this.hudTimer += dt;
    if (this.hudTimer >= 0.05) {
      this.hudTimer = 0;
      const kmh = Math.round(Math.abs(p.speed) * 3.6);
      this.redrawDashboard(
        kmh,
        state.activeBike.fuel,
        state.activeBike.condition,
        p.isBoosting,
        p.isReversing,
        state.timeOfDay,
        state.weather,
        state.lang
      );
      const distM = objective ? Math.round(Math.hypot(objective.x - p.x, objective.z - p.z)) : 0;
      this.redrawPhone(p.x, p.z, p.yaw, objective, distM, hasNearbyIncident, state.lang, elapsed);
    }
  }

  private redrawDashboard(
    kmh: number,
    fuel: number,
    condition: number,
    isBoosting: boolean,
    isReversing: boolean,
    timeOfDay: string,
    weather: string,
    lang: 'tr' | 'en' = 'tr'
  ): void {
    const ctx = this.dashCtx;
    ctx.fillStyle = '#09111d';
    ctx.fillRect(0, 0, 256, 128);

    const borderCol =
      condition < 35 || fuel < 20 ? '#ef4444' : isBoosting ? '#f97316' : '#38bdf8';
    ctx.strokeStyle = borderCol;
    ctx.lineWidth = 4;
    ctx.strokeRect(4, 4, 248, 120);

    const rpmBlocks = 14;
    const filled = Math.min(rpmBlocks, Math.max(1, Math.round((kmh / 105) * rpmBlocks)));
    for (let i = 0; i < rpmBlocks; i++) {
      const bx = 14 + i * 16.5;
      if (i < filled) {
        ctx.fillStyle = i > 10 ? '#ef4444' : i > 7 ? '#fbbf24' : '#22c55e';
      } else {
        ctx.fillStyle = '#1e293b';
      }
      ctx.fillRect(bx, 12, 12, 16);
    }

    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 54px "Chakra Petch", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(kmh), 124, 68);

    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 13px "Chakra Petch", sans-serif';
    const unitTag = lang === 'tr' ? 'KM/S' : 'KM/H';
    const weatherTag = weather === 'rainy' ? (lang === 'tr' ? 'ISLAK' : 'WET') : weather === 'snowy' ? (lang === 'tr' ? 'BUZ' : 'ICE') : weather === 'foggy' ? (lang === 'tr' ? 'SİS' : 'FOG') : unitTag;
    ctx.fillText(weatherTag, 124, 102);

    const gear = isReversing ? 'R' : kmh < 2 ? 'N' : String(Math.min(5, Math.ceil(kmh / 20)));
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(16, 42, 42, 46);
    ctx.fillStyle = isReversing ? '#f87171' : '#fbbf24';
    ctx.font = 'bold 30px "Chakra Petch", monospace';
    ctx.fillText(gear, 37, 67);

    if (condition < 45) {
      ctx.fillStyle = condition < 25 ? '#ef4444' : '#f59e0b';
      ctx.font = 'bold 11px sans-serif';
      ctx.fillText(`! ${Math.round(condition)}%`, 37, 104);
    }

    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 11px sans-serif';
    ctx.fillText(lang === 'tr' ? 'YAKIT' : 'FUEL', 216, 46);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(194, 56, 44, 14);
    const fuelPct = Math.max(0, Math.min(1, fuel / 100));
    ctx.fillStyle = fuelPct < 0.25 ? '#ef4444' : '#38bdf8';
    ctx.fillRect(196, 58, Math.round(40 * fuelPct), 10);

    // Headlight indicator
    ctx.fillStyle = timeOfDay === 'night' || timeOfDay === 'evening' ? '#38bdf8' : '#334155';
    ctx.beginPath();
    ctx.arc(216, 92, 8, 0, Math.PI * 2);
    ctx.fill();

    this.dashTex.needsUpdate = true;
  }

  private redrawPhone(
    px: number,
    pz: number,
    yaw: number,
    objective: { x: number; z: number; isPickup: boolean } | null,
    distM: number,
    hasNearbyIncident: boolean,
    lang: 'tr' | 'en',
    elapsed: number
  ): void {
    const ctx = this.phoneCtx;
    const W = 256;
    const H = 384;
    const mapTop = 64;
    const mapBottom = 308;
    const mapH = mapBottom - mapTop;
    const playerSX = W / 2;
    const playerSY = mapTop + mapH * 0.72; // Player arrow sits in lower third (heading-up GPS)
    const mapScale = 1.65; // Pixels per world meter (~150m visible span)

    // Transform any world (wx, wz) into heading-up screen coordinates
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    const worldToScreen = (wx: number, wz: number): { x: number; y: number } => {
      const dx = wx - px;
      const dz = wz - pz;
      const localRight = dx * cosY - dz * sinY;
      const localForward = -dx * sinY - dz * cosY;
      return {
        x: playerSX + localRight * mapScale,
        y: playerSY - localForward * mapScale,
      };
    };

    // Base dark map background
    ctx.fillStyle = '#0c1524';
    ctx.fillRect(0, 0, W, H);

    // ==================== MAP VIEWPORT (CLIPPED) ====================
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, mapTop, W, mapH);
    ctx.clip();

    ctx.fillStyle = '#111c2e';
    ctx.fillRect(0, mapTop, W, mapH);

    // Subtle city block fills between roads
    const roadLines = [-96, -48, 0, 48, 96];
    ctx.fillStyle = '#19273d';
    for (let i = 0; i < roadLines.length - 1; i++) {
      for (let j = 0; j < roadLines.length - 1; j++) {
        const x0 = roadLines[i] + 8;
        const x1 = roadLines[i + 1] - 8;
        const z0 = roadLines[j] + 8;
        const z1 = roadLines[j + 1] - 8;
        const p0 = worldToScreen(x0, z0);
        const p1 = worldToScreen(x1, z0);
        const p2 = worldToScreen(x1, z1);
        const p3 = worldToScreen(x0, z1);
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.lineTo(p3.x, p3.y);
        ctx.closePath();
        ctx.fill();
      }
    }

    // Live scrolling & rotating Istanbul road grid
    ctx.strokeStyle = '#334863';
    ctx.lineWidth = 18;
    ctx.lineCap = 'round';
    for (const rc of roadLines) {
      const a = worldToScreen(rc, -148);
      const b = worldToScreen(rc, 148);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();

      const c = worldToScreen(-148, rc);
      const d = worldToScreen(148, rc);
      ctx.beginPath();
      ctx.moveTo(c.x, c.y);
      ctx.lineTo(d.x, d.y);
      ctx.stroke();
    }

    // Road center lane dashes
    ctx.strokeStyle = 'rgba(244, 196, 48, 0.35)';
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 10]);
    for (const rc of roadLines) {
      const a = worldToScreen(rc, -148);
      const b = worldToScreen(rc, 148);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();

      const c = worldToScreen(-148, rc);
      const d = worldToScreen(148, rc);
      ctx.beginPath();
      ctx.moveTo(c.x, c.y);
      ctx.lineTo(d.x, d.y);
      ctx.stroke();
    }
    ctx.setLineDash([]);

    // Active GPS route polyline + pulsing target pin
    let relAngle = 0;
    if (objective) {
      const dx = objective.x - px;
      const dz = objective.z - pz;
      const localRight = dx * cosY - dz * sinY;
      const localForward = -dx * sinY - dz * cosY;
      relAngle = Math.atan2(localRight, localForward);

      const routeCol = objective.isPickup ? '#38bdf8' : '#fbbf24';
      const targetPt = worldToScreen(objective.x, objective.z);

      // Snap intermediate corner to nearest road axis for clean turn-by-turn L-route
      const nearestRoad = (v: number) =>
        roadLines.reduce((best, r) => (Math.abs(r - v) < Math.abs(best - v) ? r : best), roadLines[0]);
      const pRoadX = nearestRoad(px);
      const pRoadZ = nearestRoad(pz);
      const cornerWorld =
        Math.abs(px - pRoadX) <= Math.abs(pz - pRoadZ)
          ? { x: pRoadX, z: objective.z }
          : { x: objective.x, z: pRoadZ };
      const cornerPt = worldToScreen(cornerWorld.x, cornerWorld.z);

      // Outer route glow
      ctx.strokeStyle = objective.isPickup ? 'rgba(56, 189, 248, 0.35)' : 'rgba(251, 191, 36, 0.35)';
      ctx.lineWidth = 14;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(playerSX, playerSY);
      if (distM > 22) ctx.lineTo(cornerPt.x, cornerPt.y);
      ctx.lineTo(targetPt.x, targetPt.y);
      ctx.stroke();

      // Core route line
      ctx.strokeStyle = routeCol;
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(playerSX, playerSY);
      if (distM > 22) ctx.lineTo(cornerPt.x, cornerPt.y);
      ctx.lineTo(targetPt.x, targetPt.y);
      ctx.stroke();

      // Target marker if inside map bounds, or clamped directional pointer on the viewport edge
      const pad = 18;
      const onScreen =
        targetPt.x >= pad &&
        targetPt.x <= W - pad &&
        targetPt.y >= mapTop + pad &&
        targetPt.y <= mapBottom - pad;

      const pulse = 1 + Math.sin(elapsed * 6) * 0.22;
      if (onScreen) {
        ctx.strokeStyle = routeCol;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(targetPt.x, targetPt.y, 13 * pulse, 0, Math.PI * 2);
        ctx.stroke();

        ctx.fillStyle = routeCol;
        ctx.beginPath();
        ctx.arc(targetPt.x, targetPt.y, 9, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#0f172a';
        ctx.beginPath();
        ctx.arc(targetPt.x, targetPt.y, 3.5, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Clamp indicator to viewport border along bearing vector from player
        const vx = targetPt.x - playerSX;
        const vy = targetPt.y - playerSY;
        const tX = vx !== 0 ? ((vx > 0 ? W - pad : pad) - playerSX) / vx : 1e9;
        const tY = vy !== 0 ? ((vy > 0 ? mapBottom - pad : mapTop + pad) - playerSY) / vy : 1e9;
        const tEdge = Math.min(tX, tY);
        const ex = playerSX + vx * tEdge;
        const ey = playerSY + vy * tEdge;
        const ang = Math.atan2(vy, vx);

        ctx.save();
        ctx.translate(ex, ey);
        ctx.rotate(ang);
        ctx.fillStyle = routeCol;
        ctx.beginPath();
        ctx.moveTo(11, 0);
        ctx.lineTo(-8, -8);
        ctx.lineTo(-4, 0);
        ctx.lineTo(-8, 8);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }

    // Player heading-up arrow (always pointing straight up at playerSX, playerSY)
    ctx.fillStyle = 'rgba(15, 23, 42, 0.75)';
    ctx.beginPath();
    ctx.arc(playerSX, playerSY + 2, 16, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(playerSX, playerSY - 14);
    ctx.lineTo(playerSX + 11, playerSY + 10);
    ctx.lineTo(playerSX, playerSY + 5);
    ctx.lineTo(playerSX - 11, playerSY + 10);
    ctx.closePath();
    ctx.fill();

    // Small North compass pill in top-right of map
    const northX = W - 26;
    const northY = mapTop + 24;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.8)';
    ctx.beginPath();
    ctx.arc(northX, northY, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.save();
    ctx.translate(northX, northY);
    // World North is -Z -> in player local frame: right = -sin(yaw), forward = cos(yaw)
    const northAng = Math.atan2(-sinY, cosY);
    ctx.rotate(northAng);
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.moveTo(0, -10);
    ctx.lineTo(4, 2);
    ctx.lineTo(-4, 2);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    ctx.restore(); // End map viewport clip

    // ==================== TOP TURN-BY-TURN BANNER ====================
    const bannerBg = hasNearbyIncident
      ? '#991b1b'
      : objective
      ? objective.isPickup
        ? '#0c4a6e'
        : '#78350f'
      : '#1e293b';
    ctx.fillStyle = bannerBg;
    ctx.fillRect(0, 0, W, mapTop);

    ctx.textBaseline = 'middle';
    if (objective) {
      // Draw live turn direction arrow on left of banner
      const absDeg = Math.abs((relAngle * 180) / Math.PI);
      let dirIcon = '↑';
      let dirText = lang === 'tr' ? 'DÜZ DEVAM' : 'STRAIGHT';
      if (absDeg > 135) {
        dirIcon = '↻';
        dirText = lang === 'tr' ? 'GERİ DÖN' : 'U-TURN';
      } else if (relAngle > 0.45) {
        dirIcon = absDeg > 60 ? '→' : '↗';
        dirText = lang === 'tr' ? 'SAĞA DÖN' : 'TURN RIGHT';
      } else if (relAngle < -0.45) {
        dirIcon = absDeg > 60 ? '←' : '↖';
        dirText = lang === 'tr' ? 'SOLA DÖN' : 'TURN LEFT';
      }

      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 34px "Chakra Petch", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(dirIcon, 34, 33);

      ctx.fillStyle = hasNearbyIncident ? '#fef08a' : '#f8fafc';
      ctx.font = 'bold 20px "Chakra Petch", sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(hasNearbyIncident ? (lang === 'tr' ? '⚠ TRAFİK' : '⚠ TRAFFIC') : dirText, 64, 25);

      ctx.fillStyle = objective.isPickup ? '#7dd3fc' : '#fde68a';
      ctx.font = 'bold 14px "Chakra Petch", sans-serif';
      const phaseTag = objective.isPickup
        ? lang === 'tr' ? 'PAKET ALIM' : 'PICKUP'
        : lang === 'tr' ? 'TESLİMAT' : 'DELIVERY';
      ctx.fillText(phaseTag, 64, 48);
    } else {
      ctx.fillStyle = '#fbbf24';
      ctx.font = 'bold 20px "Chakra Petch", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('MOTOKURYE GPS', W / 2, 33);
    }

    // ==================== BOTTOM DISTANCE FOOTER ====================
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, mapBottom, W, H - mapBottom);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, mapBottom);
    ctx.lineTo(W, mapBottom);
    ctx.stroke();

    ctx.textAlign = 'center';
    if (objective) {
      ctx.fillStyle = '#f8fafc';
      ctx.font = 'bold 34px "Chakra Petch", monospace';
      ctx.fillText(`${distM} m`, W / 2, mapBottom + 36);

      ctx.fillStyle = objective.isPickup ? '#38bdf8' : '#fbbf24';
      ctx.font = 'bold 13px "Chakra Petch", sans-serif';
      ctx.fillText(
        lang === 'tr' ? 'CANLI ROTA AKTİF' : 'LIVE ROUTE ACTIVE',
        W / 2,
        mapBottom + 62
      );
    } else {
      ctx.fillStyle = '#94a3b8';
      ctx.font = 'bold 22px "Chakra Petch", sans-serif';
      ctx.fillText(lang === 'tr' ? 'SİPARİŞ BEKLENİYOR' : 'READY', W / 2, mapBottom + 40);
    }

    this.phoneTex.needsUpdate = true;
  }
}
