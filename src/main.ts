import * as THREE from 'three';
import type { GameState, WeatherType, TimeOfDay, PhoneTab, InteriorId, MobileSettings } from './types';
import { t } from './translations';
import {
  SAVE_KEY,
  BACKUP_KEY,
  ARCHIVE_KEY,
  createInitialState,
  createDefaultMobileSettings,
  sanitizeMobileSettings,
  hydrateState,
  runTransaction,
  debitAccounts,
  syncActiveBikeToGarage,
} from './state';
import {
  storageGet,
  storageSet,
  registerAutoSave,
  setTouchGamepad,
  createAutosaveQueue,
  wrapSaveEnvelope,
  unwrapSaveEnvelope,
  recordDiagnosticError,
  getDiagnosticErrors,
  exportDiagnosticReport,
} from './platform';
import { FramePacer, RenderBudget } from './perf';
import { AudioManager } from './audio';
import { IstanbulWorld } from './world';
import { InteriorRenderer } from './interiors';
import { MobileTouchController } from './mobile';
import { stepMotorcyclePhysics, recoverVehicleToRoad, type InputControls } from './physics';
import {
  ensureOrderPool,
  getActiveObjectivePoint,
  acceptOrder,
  completeActiveStop,
  fileAccidentReport,
  recordTrafficViolation,
  callRoadsideAssist,
  stepStreetEvents,
  pushMessage,
  markAllMessagesRead,
  bankTransfer,
  companyBankTransfer,
  openTermDeposit,
  tradeInvestment,
  purchaseProperty,
  takeCompanyLoan,
  repayLoanInstallment,
  payUnpaidDebt,
  purchaseBusiness,
  manageBusinessToday,
  upgradeBusinessLevel,
  hireBusinessManager,
  hireFleetCourier,
  upgradeInsuranceTier,
  refuelAndServiceBike,
  washBikeAtInterior,
  upgradeBikePart,
  upgradeBikeGear,
  applyBikeCosmetic,
  inspectUsedBike,
  haggleUsedBike,
  buyUsedBike,
  settleFinanceDay,
  createInitialStreetEvents,
  SERVICE_STATIONS,
  INTERIOR_VENUES,
} from './systems';
import { GameUI } from './ui';

const WEATHERS: WeatherType[] = ['clear', 'rainy', 'foggy', 'snowy'];
const TIMES: TimeOfDay[] = ['morning', 'noon', 'evening', 'night'];

async function bootstrap(): Promise<void> {
  // Capture unexpected runtime errors into bounded diagnostic ring buffer
  window.addEventListener('error', (ev) => {
    recordDiagnosticError('window.error', ev.message || 'Unknown error');
  });
  window.addEventListener('unhandledrejection', (ev) => {
    recordDiagnosticError('unhandledrejection', String(ev.reason));
  });

  try {
    await Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 400))]);
  } catch {
    // ignore
  }

  let state: GameState = createInitialState();
  const streetEvents = createInitialStreetEvents();
  ensureOrderPool(state);

  const buildSavePayload = () => {
    syncActiveBikeToGarage(state);
    return wrapSaveEnvelope({
      ...state,
      screen: 'title' as const,
      phoneOpen: false,
      activeInterior: null,
    });
  };

  async function persistSafeSave(): Promise<void> {
    const prev = await storageGet<unknown>(SAVE_KEY, null);
    if (prev && unwrapSaveEnvelope<Partial<GameState>>(prev).ok) {
      await storageSet(BACKUP_KEY, prev);
    }
    await storageSet(SAVE_KEY, buildSavePayload());
  }

  // Renderer & Camera
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.15, 420);

  const pacer = new FramePacer();
  const budget = new RenderBudget(renderer);
  const audio = new AudioManager();
  const world = new IstanbulWorld(streetEvents);
  const interiors = new InteriorRenderer();
  world.applyAtmosphere(state.weather, state.timeOfDay);
  world.applyBikeCosmetics(state.activeBike);
  world.setOnMotoLoaded((tpl) => {
    interiors.setMotoTemplate(tpl);
  });

  const autosave = createAutosaveQueue(persistSafeSave);

  registerAutoSave(() => ({
    [SAVE_KEY]: buildSavePayload(),
  }));

  function handleResize(): void {
    const w = window.innerWidth || 1280;
    const h = window.innerHeight || 720;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    interiors.resize(w, h);
    renderer.setSize(w, h, false);
    budget.apply();
  }
  handleResize();
  window.addEventListener('resize', handleResize);

  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    recordDiagnosticError('webgl', 'webglcontextlost');
  });

  // Input & simulation timers
  const keys = new Set<string>();
  let paused = false;
  let elapsed = 0;
  let collisionCooldown = 0;
  let hardBrakeCooldown = 0;
  let violationCooldown = 0;
  let rivalSnatchTimer = 42;
  let prevPadButtons = [false, false, false, false];

  const smoothCamPos = new THREE.Vector3(0, 4.5, 44);
  const smoothCamLook = new THREE.Vector3(0, 1.4, 24);

  let fpsAccelPull = 0;
  let fpsLookSteer = 0;
  let fpsLeanRoll = 0;
  let fpsFov = 62;

  function clearInputs(): void {
    keys.clear();
    mobileControls.clearInputs();
  }

  window.addEventListener('blur', clearInputs);

  const mobileControls = new MobileTouchController({
    onCamera: () => {
      if (state.screen === 'playing' && !state.phoneOpen && state.activeInterior === null) {
        toggleCamera();
      }
    },
    onPhone: () => {
      if (state.screen === 'playing') togglePhone();
    },
    onInteract: () => {
      if (state.screen === 'playing' && !state.phoneOpen) handleInteract();
    },
    onRecover: () => {
      if (state.screen === 'playing' && !state.phoneOpen && state.activeInterior === null) {
        recoverVehicleToRoad(state, world.colliders, world.getVehicleOBBColliders());
        ui.showToast(t(state.lang).toastRecovered, 'info');
      }
    },
    onInteriorLook: (dx, dy) => {
      if (state.activeInterior !== null && !state.phoneOpen) {
        interiors.applyLookDelta(dx, dy, state.mobileSettings.sensitivity);
      }
    },
    onFirstTouch: () => {
      syncTouchControls();
    },
  });

  function syncTouchControls(): void {
    // Keep generic platform touch gamepad disabled so our custom MotoKurye touch controls never duplicate it
    setTouchGamepad(false, state.lang);
    const hasPrompt = state.screen === 'playing' && !state.phoneOpen && state.activeInterior === null && findNearbyInteraction() !== null;
    mobileControls.sync(state, hasPrompt);
  }

  function getControls(): InputControls {
    let throttle = keys.has('KeyW') || keys.has('ArrowUp');
    let brake = keys.has('KeyS') || keys.has('ArrowDown') || keys.has('Space');
    let left = keys.has('KeyA') || keys.has('ArrowLeft');
    let right = keys.has('KeyD') || keys.has('ArrowRight');
    let boost = keys.has('ShiftLeft') || keys.has('ShiftRight');
    let steerAxis = 0;

    // Custom mobile touch driving controls
    const touch = mobileControls.getDrivingInput(state.mobileSettings.sensitivity);
    if (touch.throttle) throttle = true;
    if (touch.brake) brake = true;
    if (touch.left) left = true;
    if (touch.right) right = true;
    if (touch.boost) boost = true;
    if (Math.abs(touch.steerAxis) > 0.01) steerAxis = touch.steerAxis;

    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const pad = pads && pads[0];
    if (pad) {
      if (Math.abs(pad.axes[0]) > 0.15) {
        steerAxis = -pad.axes[0];
      }
      if (pad.axes[0] < -0.25) left = true;
      if (pad.axes[0] > 0.25) right = true;
      if (pad.buttons[7]?.pressed || pad.axes[1] < -0.25) throttle = true;
      if (pad.buttons[6]?.pressed || pad.buttons[0]?.pressed || pad.axes[1] > 0.25) brake = true;
      if (pad.buttons[1]?.pressed) boost = true;
    }

    return { throttle, brake, left, right, boost, steerAxis: Math.abs(steerAxis) > 0.01 ? steerAxis : undefined };
  }

  function getInteriorWalkInput(): { x: number; y: number } {
    let x = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
    let y = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
    const touchWalk = mobileControls.getInteriorWalkInput();
    if (Math.hypot(touchWalk.x, touchWalk.y) > 0.05) {
      x = touchWalk.x;
      y = touchWalk.y;
    }
    return { x, y };
  }

  function pollGamepadEdgeButtons(): void {
    if (state.screen !== 'playing') return;
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const pad = pads && pads[0];
    if (!pad) return;
    // Standard mapping: 2=X (Interact), 3=Y (Camera), 8=Back/Select, 9=Start (Phone)
    const cur = [
      Boolean(pad.buttons[2]?.pressed),
      Boolean(pad.buttons[3]?.pressed),
      Boolean(pad.buttons[9]?.pressed),
      Boolean(pad.buttons[8]?.pressed),
    ];
    if (cur[0] && !prevPadButtons[0] && !state.phoneOpen) handleInteract();
    if (cur[1] && !prevPadButtons[1] && !state.phoneOpen && state.activeInterior === null) toggleCamera();
    if (cur[2] && !prevPadButtons[2]) togglePhone();
    if (cur[3] && !prevPadButtons[3] && !state.phoneOpen && state.activeInterior === null) {
      recoverVehicleToRoad(state, world.colliders, world.getVehicleOBBColliders());
      ui.showToast(t(state.lang).toastRecovered, 'info');
    }
    prevPadButtons = cur;
  }

  function findNearbyInteraction(): {
    kind: 'pickup' | 'deliver' | 'stranded' | 'service' | 'interior';
    id?: string;
    prompt: string;
  } | null {
    const dict = t(state.lang);
    const p = state.player;

    const obj = getActiveObjectivePoint(state);
    if (obj && Math.hypot(obj.x - p.x, obj.z - p.z) < 7.5) {
      return {
        kind: obj.isPickup ? 'pickup' : 'deliver',
        prompt: obj.isPickup ? dict.promptPickup : dict.promptDeliver,
      };
    }

    for (const ev of streetEvents) {
      if (ev.kind === 'stranded_courier' && !ev.helped && Math.hypot(ev.x - p.x, ev.z - p.z) < 7.5) {
        return { kind: 'stranded', id: ev.id, prompt: dict.promptHelpCourier };
      }
    }

    for (const st of SERVICE_STATIONS) {
      if (Math.hypot(st.x - p.x, st.z - p.z) < 7.5) {
        return { kind: 'service', prompt: dict.promptService };
      }
    }

    for (const v of INTERIOR_VENUES) {
      if (Math.hypot(v.x - p.x, v.z - p.z) < 6.0) {
        return {
          kind: 'interior',
          id: v.id,
          prompt: `${dict.promptEnterInterior} ${dict.interiorNames[v.id]}`,
        };
      }
    }

    return null;
  }

  function enterInterior(id: InteriorId | null): void {
    clearInputs();
    if (id === null) {
      state.activeInterior = null;
      interiors.clearRoom();
      // Re-enable outdoor shadow map updates cleanly on exit
      renderer.shadowMap.autoUpdate = true;
      renderer.shadowMap.needsUpdate = true;
      syncTouchControls();
      ui.invalidatePhone();
      return;
    }
    state.activeInterior = id;
    state.phoneOpen = false;
    state.player.speed = 0;
    // Pause outdoor shadow map passes while inside a 3D interior
    renderer.shadowMap.autoUpdate = false;
    syncTouchControls();
    audio.playNotification();
    ui.showToast(`${t(state.lang).toastInteriorEntered} ${t(state.lang).interiorNames[id]}`, 'info');
    ui.invalidatePhone();
  }

  function handleInteract(): void {
    if (state.activeInterior !== null) {
      enterInterior(null);
      return;
    }

    const hit = findNearbyInteraction();
    if (!hit) return;
    const dict = t(state.lang);

    if (hit.kind === 'pickup' || hit.kind === 'deliver') {
      const res = completeActiveStop(state);
      if (res.phase === 'picked_up') {
        audio.playNotification();
        ui.showToast(dict.toastPickedUp, 'info');
      } else if (res.phase === 'next_stop') {
        audio.playNotification();
        ui.showToast(dict.toastNextStop, 'info');
      } else if (res.phase === 'completed') {
        audio.playCash();
        ui.showToast(`${dict.toastDelivered} +₺${res.payout} (⭐${res.stars})`, 'good');
      }
      autosave.markDirty();
      ui.invalidatePhone();
    } else if (hit.kind === 'stranded') {
      const ev = streetEvents.find((e) => e.id === hit.id);
      if (ev && !ev.helped) {
        ev.helped = true;
        runTransaction(
          state,
          { tr: 'Yolda Kalan Kurye Yardım Ödülü', en: 'Stranded Courier Assistance Reward', amount: 300, account: 'personal' },
          (draft) => {
            draft.finance.personalCash += 300;
            draft.career.unionPoints += 25;
            draft.career.reputation = Math.min(100, draft.career.reputation + 4);
            draft.career.strandedHelped += 1;
            draft.score += 350;
            return true;
          }
        );
        audio.playCash();
        ui.showToast(dict.toastStrandedHelped, 'good');
        autosave.markDirty();
        ui.invalidatePhone();
      }
    } else if (hit.kind === 'service') {
      const ok = refuelAndServiceBike(state, 120, 'both');
      if (ok) {
        audio.playCash();
        ui.showToast(dict.toastServiceDone, 'good');
      } else {
        ui.showToast(dict.toastRollback, 'warn');
      }
      autosave.markDirty();
    } else if (hit.kind === 'interior' && hit.id) {
      enterInterior(hit.id as InteriorId);
    }
  }

  function togglePhone(tab?: PhoneTab): void {
    if (state.screen !== 'playing') {
      if (tab === 'settings') {
        state.phoneTab = 'settings';
        state.phoneOpen = true;
        ui.invalidatePhone();
      } else if (state.phoneOpen) {
        state.phoneOpen = false;
        ui.invalidatePhone();
      }
      syncTouchControls();
      return;
    }
    clearInputs();
    if (tab) {
      state.phoneTab = tab;
      state.phoneOpen = true;
    } else {
      state.phoneOpen = !state.phoneOpen;
    }
    if (state.phoneOpen && state.phoneTab === 'messages') {
      markAllMessagesRead(state);
    }
    syncTouchControls();
    ui.invalidatePhone();
  }

  function toggleCamera(): void {
    state.cameraMode = state.cameraMode === 'third' ? 'first' : 'third';
    world.setCockpitVisibility(state.screen === 'playing' && state.cameraMode === 'first' && state.activeInterior === null);
    if (state.cameraMode === 'third') {
      camera.fov = 62;
      camera.updateProjectionMatrix();
    }
  }

  function cycleWeather(): void {
    const idx = (WEATHERS.indexOf(state.weather) + 1) % WEATHERS.length;
    state.weather = WEATHERS[idx];
    world.applyAtmosphere(state.weather, state.timeOfDay);
    ui.showToast(`${t(state.lang).weather[state.weather]}`, 'info');
  }

  function cycleTime(): void {
    const idx = (TIMES.indexOf(state.timeOfDay) + 1) % TIMES.length;
    state.timeOfDay = TIMES[idx];
    world.applyAtmosphere(state.weather, state.timeOfDay);
    ui.showToast(`${t(state.lang).timeOfDay[state.timeOfDay]} — ${t(state.lang).atmosphereNote[state.timeOfDay]}`, 'info');
  }

  const ui = new GameUI({
    onStartGame: () => {
      audio.unlock();
      state.screen = 'playing';
      state.phoneOpen = false;
      world.setCockpitVisibility(state.cameraMode === 'first');
      if (!state.activeOrder && state.availableOrders.length > 0) {
        acceptOrder(state, state.availableOrders[0].id);
      }
      syncTouchControls();
      audio.playNotification();
      ui.showToast(t(state.lang).toastOrderAccepted, 'info');
    },
    onToggleLang: () => {
      state.lang = state.lang === 'tr' ? 'en' : 'tr';
      state.stateVersion += 1;
      syncTouchControls();
      ui.invalidatePhone();
    },
    onToggleMute: () => {
      audio.unlock();
      state.muted = !state.muted;
      audio.setMuted(state.muted);
    },
    onToggleMusic: () => {
      audio.unlock();
      audio.setMusicEnabled(!audio.musicEnabled);
      ui.setMusicState(audio.musicEnabled, audio.musicVolume);
      const dict = t(state.lang);
      ui.showToast(audio.musicEnabled ? dict.musicOn : dict.musicOff, 'info');
    },
    onCycleMusicVol: () => {
      audio.unlock();
      const levels = [0.18, 0.36, 0.56];
      const nextIdx = (levels.findIndex((v) => Math.abs(v - audio.musicVolume) < 0.05) + 1) % levels.length;
      audio.setMusicVolume(levels[nextIdx]);
      if (!audio.musicEnabled) audio.setMusicEnabled(true);
      ui.setMusicState(audio.musicEnabled, audio.musicVolume);
    },
    onToggleCamera: () => toggleCamera(),
    onCycleWeather: () => cycleWeather(),
    onCycleTime: () => cycleTime(),
    onTogglePhone: (tab) => togglePhone(tab),
    onSelectTab: (tab) => {
      state.phoneTab = tab;
      if (tab === 'messages') markAllMessagesRead(state);
      ui.invalidatePhone();
    },
    onAcceptOrder: (id) => {
      if (acceptOrder(state, id)) {
        audio.playNotification();
        ui.showToast(t(state.lang).toastOrderAccepted, 'good');
        state.phoneOpen = false;
        syncTouchControls();
      }
    },
    onCancelOrder: () => {
      if (state.activeOrder) {
        state.activeOrder = null;
        state.career.deliveriesFailed += 1;
        state.career.reputation = Math.max(0, state.career.reputation - 3);
        state.stateVersion += 1;
        ensureOrderPool(state);
        ui.showToast(t(state.lang).cancelOrder, 'warn');
      }
    },
    onBankTransfer: (toBank) => {
      const ok = bankTransfer(state, toBank, 500);
      ui.showToast(ok ? t(state.lang).toastCommit : t(state.lang).toastRollback, ok ? 'good' : 'warn');
      if (ok) { audio.playCash(); autosave.markDirty(); }
    },
    onCompanyTransfer: (toCompany) => {
      const ok = companyBankTransfer(state, toCompany, 1000);
      ui.showToast(ok ? t(state.lang).toastCommit : t(state.lang).toastRollback, ok ? 'good' : 'warn');
      if (ok) { audio.playCash(); autosave.markDirty(); }
    },
    onOpenTermDeposit: () => {
      const ok = openTermDeposit(state, 1000);
      ui.showToast(ok ? t(state.lang).toastCommit : t(state.lang).toastRollback, ok ? 'good' : 'warn');
      if (ok) { audio.playCash(); autosave.markDirty(); }
    },
    onTradeInvestment: (assetId, buy) => {
      const ok = tradeInvestment(state, assetId, buy);
      ui.showToast(ok ? t(state.lang).toastCommit : t(state.lang).toastRollback, ok ? 'good' : 'warn');
      if (ok) { audio.playCash(); autosave.markDirty(); }
    },
    onBuyProperty: (propId) => {
      const ok = purchaseProperty(state, propId);
      ui.showToast(ok ? t(state.lang).toastCommit : t(state.lang).toastRollback, ok ? 'good' : 'warn');
      if (ok) { audio.playCash(); autosave.markDirty(); }
    },
    onTakeLoan: () => {
      const ok = takeCompanyLoan(state);
      ui.showToast(ok ? t(state.lang).toastCommit : t(state.lang).toastRollback, ok ? 'good' : 'warn');
      if (ok) { audio.playCash(); autosave.markDirty(); }
    },
    onRepayLoan: () => {
      const ok = repayLoanInstallment(state);
      ui.showToast(ok ? t(state.lang).toastCommit : t(state.lang).toastRollback, ok ? 'good' : 'warn');
      if (ok) { audio.playCash(); autosave.markDirty(); }
    },
    onPayDebt: () => {
      const ok = payUnpaidDebt(state);
      ui.showToast(ok ? t(state.lang).toastCommit : t(state.lang).toastRollback, ok ? 'good' : 'warn');
      if (ok) { audio.playCash(); autosave.markDirty(); }
    },
    onBuyBusiness: (id) => {
      const ok = purchaseBusiness(state, id);
      ui.showToast(ok ? t(state.lang).toastCommit : t(state.lang).toastRollback, ok ? 'good' : 'warn');
      if (ok) { audio.playCash(); autosave.markDirty(); }
    },
    onManageBusiness: (id) => {
      const ok = manageBusinessToday(state, id);
      ui.showToast(ok ? t(state.lang).toastCommit : t(state.lang).toastRollback, ok ? 'good' : 'warn');
      if (ok) { audio.playCash(); autosave.markDirty(); }
    },
    onUpgradeBusiness: (id) => {
      const ok = upgradeBusinessLevel(state, id);
      ui.showToast(ok ? t(state.lang).toastCommit : t(state.lang).toastRollback, ok ? 'good' : 'warn');
      if (ok) { audio.playCash(); autosave.markDirty(); }
    },
    onHireManager: (id) => {
      const ok = hireBusinessManager(state, id);
      ui.showToast(ok ? t(state.lang).toastCommit : t(state.lang).toastRollback, ok ? 'good' : 'warn');
      if (ok) { audio.playCash(); autosave.markDirty(); }
    },
    onHireFleet: () => {
      const ok = hireFleetCourier(state);
      ui.showToast(ok ? t(state.lang).toastCommit : t(state.lang).toastRollback, ok ? 'good' : 'warn');
      if (ok) { audio.playCash(); autosave.markDirty(); }
    },
    onUpgradeInsurance: () => {
      const ok = upgradeInsuranceTier(state);
      ui.showToast(ok ? t(state.lang).toastCommit : t(state.lang).toastRollback, ok ? 'good' : 'warn');
      if (ok) { audio.playCash(); autosave.markDirty(); }
    },
    onAdvanceDay: () => {
      const ok = settleFinanceDay(state);
      if (ok) {
        audio.playCash();
        ui.showToast(t(state.lang).toastDayAdvanced, 'good');
        autosave.markDirty();
      }
    },
    onRefuel: () => {
      const ok = refuelAndServiceBike(state, 150, 'fuel');
      ui.showToast(ok ? t(state.lang).toastServiceDone : t(state.lang).toastRollback, ok ? 'good' : 'warn');
      if (ok) { audio.playCash(); autosave.markDirty(); }
    },
    onRepair: () => {
      const ok = refuelAndServiceBike(state, 250, 'repair');
      ui.showToast(ok ? t(state.lang).toastServiceDone : t(state.lang).toastRollback, ok ? 'good' : 'warn');
      if (ok) { audio.playCash(); autosave.markDirty(); }
    },
    onWashBike: () => {
      const ok = washBikeAtInterior(state);
      ui.showToast(ok ? t(state.lang).toastWashDone : t(state.lang).toastRollback, ok ? 'good' : 'warn');
      if (ok) { audio.playCash(); autosave.markDirty(); }
    },
    onRoadsideAssist: () => {
      if (callRoadsideAssist(state)) {
        recoverVehicleToRoad(state, world.colliders, world.getVehicleOBBColliders());
        state.phoneOpen = false;
        syncTouchControls();
        audio.playNotification();
        ui.showToast(t(state.lang).toastRoadsideAssist, 'good');
        autosave.markDirty();
      }
    },
    onUpgradePart: (part) => {
      const ok = upgradeBikePart(state, part);
      ui.showToast(ok ? t(state.lang).toastCommit : t(state.lang).toastRollback, ok ? 'good' : 'warn');
      if (ok) { audio.playCash(); autosave.markDirty(); }
    },
    onUpgradeGear: (gear) => {
      const ok = upgradeBikeGear(state, gear);
      if (ok) {
        world.applyBikeCosmetics(state.activeBike);
        interiors.syncPreviewCosmetics(state.activeBike);
        audio.playCash();
        autosave.markDirty();
      }
      ui.showToast(ok ? t(state.lang).toastCommit : t(state.lang).toastRollback, ok ? 'good' : 'warn');
    },
    onInspectUsed: (id) => {
      const ok = inspectUsedBike(state, id);
      ui.showToast(ok ? t(state.lang).toastCommit : t(state.lang).toastRollback, ok ? 'info' : 'warn');
    },
    onHaggleUsed: (id) => {
      const res = haggleUsedBike(state, id);
      const dict = t(state.lang);
      ui.showToast(
        res.accepted ? `${dict.toastHaggleSuccess} ₺${res.newPrice.toLocaleString('tr-TR')}` : dict.toastHaggleDeclined,
        res.accepted ? 'good' : 'warn'
      );
    },
    onBuyUsed: (id) => {
      const ok = buyUsedBike(state, id);
      if (ok) {
        world.applyBikeCosmetics(state.activeBike);
        interiors.syncPreviewCosmetics(state.activeBike);
        audio.playCash();
        ui.showToast(t(state.lang).toastCommit, 'good');
        autosave.markDirty();
      } else {
        ui.showToast(t(state.lang).toastRollback, 'warn');
      }
    },
    onSwitchBike: (id) => {
      syncActiveBikeToGarage(state);
      const found = state.garageBikes.find((b) => b.id === id);
      if (found) {
        state.activeBike = structuredClone(found);
        state.stateVersion += 1;
        world.applyBikeCosmetics(state.activeBike);
        interiors.syncPreviewCosmetics(state.activeBike);
        ui.showToast(`${found.name}`, 'info');
        autosave.markDirty();
      }
    },
    onChangeCosmetic: (slot, hex) => {
      if (applyBikeCosmetic(state, slot, hex)) {
        world.applyBikeCosmetics(state.activeBike);
        interiors.syncPreviewCosmetics(state.activeBike);
        ui.showToast(t(state.lang).toastCosmeticApplied, 'info');
        autosave.markDirty();
      }
    },
    onUpgradePhone: () => {
      const cost = state.finance.phoneTier === 1 ? 2000 : state.finance.phoneTier === 2 ? 5000 : 0;
      if (cost <= 0) return;
      const ok = runTransaction(
        state,
        { tr: 'Kurye Telefonu Yükseltme', en: 'Courier Phone Upgrade', amount: -cost, account: 'personal' },
        (draft) => {
          if (!debitAccounts(draft.finance, cost, ['personalCash', 'personalBank'])) return false;
          draft.finance.phoneTier += 1;
          return true;
        }
      );
      ui.showToast(ok ? t(state.lang).toastCommit : t(state.lang).toastRollback, ok ? 'good' : 'warn');
      if (ok) { audio.playCash(); autosave.markDirty(); }
    },
    onEnterInterior: (id) => enterInterior(id),
    onExitInterior: () => enterInterior(null),
    onManualSave: () => {
      void persistSafeSave().then(() => {
        ui.showToast(t(state.lang).toastSaveOk, 'good');
      });
    },
    onCreateArchive: () => {
      void storageSet(ARCHIVE_KEY, buildSavePayload()).then(() => {
        ui.showToast(t(state.lang).toastBackupOk, 'good');
      });
    },
    onRestoreArchive: () => {
      void storageGet<unknown>(ARCHIVE_KEY, null).then((raw) => {
        const parsed = unwrapSaveEnvelope<Partial<GameState>>(raw);
        if (parsed.ok && parsed.data) {
          state = hydrateState(parsed.data);
          state.screen = 'playing';
          ensureOrderPool(state);
          world.applyAtmosphere(state.weather, state.timeOfDay);
          world.applyBikeCosmetics(state.activeBike);
          world.setCockpitVisibility(state.cameraMode === 'first');
          interiors.syncPreviewCosmetics(state.activeBike);
          syncTouchControls();
          ui.invalidatePhone();
          ui.showToast(t(state.lang).toastRestoreOk, 'good');
        } else {
          ui.showToast(t(state.lang).toastRestoreFail, 'warn');
        }
      });
    },
    onExportReport: () => {
      const report = {
        app: 'MotoKurye: Istanbul',
        schemaVersion: state.schemaVersion,
        exportedAt: new Date().toISOString(),
        frameStats: pacer.getStats(budget.getScale()),
        summary: {
          day: state.career.day,
          district: state.player.district,
          deliveries: state.career.deliveriesCompleted,
          accidents: state.career.accidents.length,
          violations: state.career.violations,
          cash: state.finance.personalCash,
          bank: state.finance.personalBank,
          companyBank: state.finance.companyBank,
          unpaidDebt: state.finance.unpaidDebt,
        },
        errors: getDiagnosticErrors(),
      };
      exportDiagnosticReport(report);
      ui.showToast(t(state.lang).toastReportExported, 'info');
    },
    onUpdateMobileSettings: (patch: Partial<MobileSettings>) => {
      state.mobileSettings = sanitizeMobileSettings({
        ...state.mobileSettings,
        ...patch,
      });
      syncTouchControls();
      autosave.markDirty();
    },
    onResetMobileSettings: () => {
      state.mobileSettings = createDefaultMobileSettings();
      state.stateVersion += 1;
      syncTouchControls();
      ui.invalidatePhone();
      ui.showToast(t(state.lang).toastSettingsSaved, 'info');
      autosave.markDirty();
    },
  });

  // Hydrate saved state asynchronously with automatic backup fallback if primary is corrupt
  void (async () => {
    const rawPrimary = await storageGet<unknown>(SAVE_KEY, null);
    const parsedPrimary = unwrapSaveEnvelope<Partial<GameState>>(rawPrimary);
    let restoredFromBackup = false;
    let loadedData: Partial<GameState> | null = null;

    if (parsedPrimary.ok && parsedPrimary.data) {
      loadedData = parsedPrimary.data;
    } else if (rawPrimary !== null) {
      const rawBackup = await storageGet<unknown>(BACKUP_KEY, null);
      const parsedBackup = unwrapSaveEnvelope<Partial<GameState>>(rawBackup);
      if (parsedBackup.ok && parsedBackup.data) {
        loadedData = parsedBackup.data;
        restoredFromBackup = true;
      }
    }

    if (loadedData) {
      state = hydrateState(loadedData);
      ensureOrderPool(state);
      world.applyAtmosphere(state.weather, state.timeOfDay);
      world.applyBikeCosmetics(state.activeBike);
      world.setCockpitVisibility(state.screen === 'playing' && state.cameraMode === 'first');
      interiors.syncPreviewCosmetics(state.activeBike);
      syncTouchControls();
      ui.invalidatePhone();
      if (restoredFromBackup) {
        ui.showToast(t(state.lang).toastBackupRecovered, 'warn');
      }
    }
  })();

  // Keyboard listeners
  window.addEventListener('keydown', (e) => {
    keys.add(e.code);
    if (state.screen === 'title' && e.code === 'Escape' && state.phoneOpen) {
      e.preventDefault();
      togglePhone();
      return;
    }
    if (state.screen === 'title' && !state.phoneOpen && (e.code === 'Enter' || e.code === 'Space')) {
      e.preventDefault();
      document.getElementById('btn-start')?.click();
      return;
    }
    if (state.screen !== 'playing') return;

    if (e.code === 'KeyP' || e.code === 'KeyM' || e.code === 'Tab') {
      e.preventDefault();
      togglePhone();
    } else if (e.code === 'Escape') {
      if (state.phoneOpen) togglePhone();
      else if (state.activeInterior !== null) enterInterior(null);
    } else if (e.code === 'KeyC' && !state.phoneOpen && state.activeInterior === null) {
      toggleCamera();
    } else if (e.code === 'KeyR' && !state.phoneOpen && state.activeInterior === null) {
      recoverVehicleToRoad(state, world.colliders, world.getVehicleOBBColliders());
      ui.showToast(t(state.lang).toastRecovered, 'info');
    } else if (e.code === 'KeyE' && !state.phoneOpen) {
      handleInteract();
    } else if (e.code === 'KeyH' && !state.phoneOpen && state.activeInterior === null) {
      audio.unlock();
      audio.playHorn();
    }
  });

  window.addEventListener('keyup', (e) => {
    keys.delete(e.code);
  });

  window.addEventListener('pointerdown', () => audio.unlock());
  window.addEventListener('keydown', () => audio.unlock());

  function stepSimulation(dt: number): void {
    elapsed += dt;
    if (collisionCooldown > 0) collisionCooldown -= dt;
    if (hardBrakeCooldown > 0) hardBrakeCooldown -= dt;
    if (violationCooldown > 0) violationCooldown -= dt;

    pollGamepadEdgeButtons();

    const objective = getActiveObjectivePoint(state);
    const isDriving = state.screen === 'playing' && !state.phoneOpen && state.activeInterior === null && !paused;

    if (state.screen === 'playing' && !paused) {
      stepStreetEvents(streetEvents, state, dt);
    }

    if (isDriving) {
      state.career.shiftTimeSec += dt;

      if (state.activeOrder) {
        state.activeOrder.remainingSec -= dt;
        if (state.activeOrder.remainingSec <= 20 && !state.activeOrder.delayNotified) {
          state.activeOrder.delayNotified = true;
          pushMessage(state, {
            senderTr: `Müşteri · ${state.activeOrder.customerName}`,
            senderEn: `Customer · ${state.activeOrder.customerName}`,
            bodyTr: 'Sipariş gecikiyor gibi, lütfen en kısa alternatif rotadan hızlıca getirebilir misiniz?',
            bodyEn: 'Order seems delayed — could you please take the fastest alternate route?',
            tone: 'warn',
          });
          audio.playNotification();
          ui.showToast(t(state.lang).toastOrderUrgent, 'warn');
        }
        if (state.activeOrder.remainingSec <= 0) {
          state.activeOrder = null;
          state.career.deliveriesFailed += 1;
          state.career.reputation = Math.max(0, state.career.reputation - 5);
          state.stateVersion += 1;
          ensureOrderPool(state);
          ui.showToast(t(state.lang).toastOrderExpired, 'warn');
        }
      }

      rivalSnatchTimer -= dt;
      if (rivalSnatchTimer <= 0) {
        rivalSnatchTimer = 35 + Math.random() * 25;
        if (state.availableOrders.length > 2) {
          state.availableOrders.shift();
          ensureOrderPool(state);
          state.stateVersion += 1;
          ui.showToast(t(state.lang).toastRivalSnatched, 'info');
        }
      }

      stepMotorcyclePhysics(
        state,
        getControls(),
        dt,
        world.colliders,
        world.getVehicleOBBColliders(),
        world.getCircleColliders(),
        {
          onCollision: (severity, withTraffic) => {
            if (collisionCooldown > 0) return;
            collisionCooldown = 1.6;
            audio.playCrash();
            const rep = fileAccidentReport(state, severity, withTraffic);
            const dict = t(state.lang);
            ui.showToast(
              `${dict.toastCrash} ${dict.damageLabel} ₺${rep.repairCost} · ${dict.medicalLabel} ₺${rep.medicalCost} · ${dict.fineLabel} ₺${rep.fine}`,
              'warn'
            );
            navigator.vibrate?.(30);
          },
          onHardBrake: () => {
            if (hardBrakeCooldown > 0) return;
            hardBrakeCooldown = 1.2;
            audio.playBrakeScreech();
            if (state.activeOrder) {
              const boxProtection = 1 - (state.activeBike.boxTier - 1) * 0.22;
              state.activeOrder.quality = Math.max(20, state.activeOrder.quality - Math.round(4 * boxProtection));
            }
          },
          onDistrictChanged: (district) => {
            if (!state.career.discoveredDistricts.includes(district)) {
              state.career.discoveredDistricts.push(district);
              runTransaction(
                state,
                { tr: `Semt Keşif Ödülü (${district})`, en: `District Discovery (${district})`, amount: 400, account: 'personal' },
                (draft) => {
                  draft.finance.personalCash += 400;
                  draft.score += 300;
                  return true;
                }
              );
              audio.playCash();
              ui.showToast(`${t(state.lang).toastDistrictDiscovered} ${t(state.lang).districts[district]} (+₺400)`, 'good');
            }
          },
        }
      );

      // Traffic violation checks: speeding at police checkpoint, red light, and pedestrian near-miss
      if (violationCooldown <= 0) {
        const kmh = Math.abs(state.player.speed) * 3.6;
        for (const ev of streetEvents) {
          if (ev.kind === 'checkpoint' && kmh > 55 && Math.hypot(ev.x - state.player.x, ev.z - state.player.z) < 9) {
            violationCooldown = 8.0;
            const res = recordTrafficViolation(state, 'speed_checkpoint');
            audio.playNotification();
            ui.showToast(`${t(state.lang).toastViolationSpeed} (-₺${res.fine})`, 'warn');
            break;
          }
        }
        if (violationCooldown <= 0 && kmh > 42 && world.isRunningRedLight(state.player.x, state.player.z, state.player.yaw, elapsed)) {
          violationCooldown = 8.0;
          const res = recordTrafficViolation(state, 'red_light');
          audio.playNotification();
          ui.showToast(`${t(state.lang).toastViolationRedLight} (-₺${res.fine})`, 'warn');
        }
        if (violationCooldown <= 0 && kmh > 36) {
          for (const ped of world.pedestrians) {
            const px = ped.mesh.position.x;
            const pz = ped.mesh.position.z;
            if (Math.hypot(px - state.player.x, pz - state.player.z) < 1.85) {
              violationCooldown = 6.5;
              const res = recordTrafficViolation(state, 'pedestrian_risk');
              audio.playHorn();
              ui.showToast(`${t(state.lang).toastViolationPed} (-₺${res.fine})`, 'warn');
              break;
            }
          }
        }
      }
    }

    const shouldShowCockpit = state.screen === 'playing' && state.cameraMode === 'first' && state.activeInterior === null;
    if (world.isCockpitVisible() !== shouldShowCockpit) {
      world.setCockpitVisibility(shouldShowCockpit);
    }

    if (state.activeInterior !== null) {
      interiors.update(state, dt, elapsed, getInteriorWalkInput());
    } else {
      world.update(state, dt, elapsed, objective);
      updateCamera(dt);
    }

    audio.updateContinuous(
      state.player.speed,
      state.activeBike.bikeClass,
      state.weather,
      isDriving
    );

    const prompt = state.screen === 'playing' && state.activeInterior === null ? findNearbyInteraction()?.prompt ?? null : null;
    mobileControls.sync(state, prompt !== null);
    ui.update(state, world.rivals, streetEvents, prompt);
    syncWindowHandle();
  }

  const fpsEyeLocal = new THREE.Vector3();
  const fpsLookLocal = new THREE.Vector3();

  function updateCamera(dt: number): void {
    const p = state.player;
    const fx = -Math.sin(p.yaw);
    const fz = -Math.cos(p.yaw);

    if (state.screen === 'title') {
      const sway = Math.sin(elapsed * 0.35) * 0.6;
      camera.position.set(p.x + 1.4 + sway, 2.55, p.z + 5.6);
      camera.lookAt(p.x - 0.5, 2.2, p.z - 22);
      camera.rotation.z = 0;
      return;
    }

    if (state.cameraMode === 'first') {
      world.playerPivot.updateMatrixWorld(true);

      const targetPull = p.isBraking ? -0.025 : p.isBoosting ? 0.022 : 0;
      const pullLerp = 1 - Math.exp(-dt * 7.0);
      fpsAccelPull += (targetPull - fpsAccelPull) * pullLerp;

      const steerLerp = 1 - Math.exp(-dt * 9.0);
      fpsLookSteer += (p.steerAngle * 1.15 - fpsLookSteer) * steerLerp;

      const rollLerp = 1 - Math.exp(-dt * 10.0);
      fpsLeanRoll += (p.leanAngle * 0.52 - fpsLeanRoll) * rollLerp;

      const speedNorm = Math.min(1, Math.abs(p.speed) / 26);
      const targetFov = 62 + speedNorm * 5.0;
      fpsFov += (targetFov - fpsFov) * (1 - Math.exp(-dt * 5.0));
      if (Math.abs(camera.fov - fpsFov) > 0.04) {
        camera.fov = fpsFov;
        camera.updateProjectionMatrix();
      }

      fpsEyeLocal.set(0, 1.43, 0.22 + fpsAccelPull);
      fpsLookLocal.set(fpsLookSteer, 1.16, -16);

      world.playerBikeGroup.localToWorld(fpsEyeLocal);
      world.playerBikeGroup.localToWorld(fpsLookLocal);

      camera.position.copy(fpsEyeLocal);
      camera.lookAt(fpsLookLocal);
      camera.rotateZ(fpsLeanRoll);
    } else {
      const speedPull = Math.min(1.6, Math.abs(p.speed) * 0.06);
      const dist = 5.4 + speedPull;
      const height = 2.45 + speedPull * 0.25;
      const targetPos = new THREE.Vector3(p.x - fx * dist, height, p.z - fz * dist);
      const targetLook = new THREE.Vector3(p.x + fx * 9.5, 1.45, p.z + fz * 9.5);

      smoothCamPos.lerp(targetPos, Math.min(1, dt * 8.5));
      smoothCamLook.lerp(targetLook, Math.min(1, dt * 11.0));
      camera.position.copy(smoothCamPos);
      camera.lookAt(smoothCamLook);
      camera.rotateZ(p.leanAngle * 0.16);
    }
  }

  const gameHandle = {
    state: {
      screen: state.screen,
      score: state.score,
      lives: state.lives,
      player: state.player,
      cash: state.finance.personalCash,
      district: state.player.district,
      weather: state.weather,
      timeOfDay: state.timeOfDay,
      cameraMode: state.cameraMode,
      phoneOpen: state.phoneOpen,
      activeInterior: state.activeInterior,
      deliveries: state.career.deliveriesCompleted,
      reputation: state.career.reputation,
      fps: pacer.fps,
      mobileSettings: state.mobileSettings,
      touchControlsVisible: false,
    },
    sim(seconds: number) {
      const steps = Math.max(1, Math.round(seconds * 60));
      const stepDt = 1 / 60;
      for (let i = 0; i < steps; i++) {
        stepSimulation(stepDt);
      }
      if (state.activeInterior !== null) {
        renderer.render(interiors.scene, interiors.camera);
      } else {
        renderer.render(world.scene, camera);
      }
    },
    pause() {
      paused = true;
    },
    resume() {
      paused = false;
    },
    setWeather(w: WeatherType) {
      state.weather = w;
      world.applyAtmosphere(state.weather, state.timeOfDay);
    },
    setTimeOfDay(tod: TimeOfDay) {
      state.timeOfDay = tod;
      world.applyAtmosphere(state.weather, state.timeOfDay);
    },
    toggleCamera,
    togglePhone,
    enterInterior,
    teleportToObjective() {
      const obj = getActiveObjectivePoint(state);
      if (obj) {
        state.player.x = obj.x;
        state.player.z = obj.z;
        state.player.speed = 0;
      }
    },
  };
  window.game = gameHandle;

  function syncWindowHandle(): void {
    gameHandle.state.screen = state.screen;
    gameHandle.state.score = state.score;
    gameHandle.state.lives = state.lives;
    gameHandle.state.player = state.player;
    gameHandle.state.cash = Math.round(state.finance.personalCash);
    gameHandle.state.district = state.player.district;
    gameHandle.state.weather = state.weather;
    gameHandle.state.timeOfDay = state.timeOfDay;
    gameHandle.state.cameraMode = state.cameraMode;
    gameHandle.state.phoneOpen = state.phoneOpen;
    gameHandle.state.activeInterior = state.activeInterior;
    gameHandle.state.deliveries = state.career.deliveriesCompleted;
    gameHandle.state.reputation = state.career.reputation;
    gameHandle.state.fps = pacer.fps;
    gameHandle.state.mobileSettings = state.mobileSettings;
    gameHandle.state.touchControlsVisible = mobileControls.isDrivingTouchVisible() || mobileControls.isInteriorTouchVisible();
  }

  const timer = new THREE.Timer();
  function animate(now: number): void {
    requestAnimationFrame(animate);
    timer.update(now);
    const dt = Math.min(0.05, Math.max(0.001, timer.getDelta()));
    pacer.record(dt);
    budget.update(dt, pacer.fps, state.screen === 'playing' && !state.phoneOpen && state.activeInterior === null);
    stepSimulation(dt);
    if (state.activeInterior !== null) {
      renderer.render(interiors.scene, interiors.camera);
    } else {
      renderer.render(world.scene, camera);
    }
  }
  requestAnimationFrame(animate);
}

void bootstrap();
