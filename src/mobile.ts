import type { GameState, Lang } from './types';
import { t } from './translations';

export interface MobileTouchCallbacks {
  onCamera: () => void;
  onPhone: () => void;
  onInteract: () => void;
  onRecover: () => void;
  onInteriorLook: (dx: number, dy: number) => void;
  onFirstTouch?: () => void;
}

export interface TouchDrivingState {
  throttle: boolean;
  brake: boolean;
  left: boolean;
  right: boolean;
  boost: boolean;
  steerAxis: number; // -1 (right) to +1 (left)
}

function detectInitialTouchCapability(): boolean {
  try {
    if (window.matchMedia('(pointer: coarse)').matches) return true;
    if ('ontouchstart' in window) return true;
    if (navigator.maxTouchPoints > 0) return true;
  } catch {
    // ignore
  }
  return false;
}

/**
 * Manages MotoKurye's custom game-matched mobile touch controls for both
 * 3D motorcycle driving (left/right buttons or virtual analog joystick +
 * gas/brake/boost pedals + C/P/E/R actions) and 3D interiors (virtual analog
 * walk stick + multi-touch drag-to-look + E exit/interact button).
 */
export class MobileTouchController {
  private root: HTMLElement;
  private driveLayer: HTMLElement;
  private interiorLayer: HTMLElement;
  private steerButtonsEl: HTMLElement;
  private steerJoyEl: HTMLElement;
  private steerKnobEl: HTMLElement;
  private walkJoyEl: HTMLElement;
  private walkKnobEl: HTMLElement;
  private lookHintEl: HTMLElement;

  private btnLeft: HTMLButtonElement;
  private btnRight: HTMLButtonElement;
  private btnGas: HTMLButtonElement;
  private btnBrake: HTMLButtonElement;
  private btnBoost: HTMLButtonElement;
  private btnCam: HTMLButtonElement;
  private btnPhone: HTMLButtonElement;
  private btnInteract: HTMLButtonElement;
  private btnRecover: HTMLButtonElement;
  private btnInteriorExit: HTMLButtonElement;
  private canvas: HTMLCanvasElement;

  private detectedTouch: boolean;
  private drivingVisible = false;
  private interiorVisible = false;
  private interiorLookEnabled = false;
  private lastLang: Lang | null = null;

  // Held driving button states (multi-touch safe via pointerId maps)
  private heldButtons = new Map<string, Set<number>>();
  private steerJoyPointerId: number | null = null;
  private steerJoyX = 0; // -1 (left) to +1 (right) in screen space
  private walkJoyPointerId: number | null = null;
  private walkJoyX = 0;
  private walkJoyY = 0;

  // Interior touch-look / drag-look pointer tracking
  private lookPointerId: number | null = null;
  private lookLastX = 0;
  private lookLastY = 0;

  constructor(private callbacks: MobileTouchCallbacks) {
    this.detectedTouch = detectInitialTouchCapability();
    this.root = document.getElementById('mobile-controls')!;
    this.driveLayer = document.getElementById('touch-drive-layer')!;
    this.interiorLayer = document.getElementById('touch-interior-layer')!;
    this.steerButtonsEl = document.getElementById('touch-steer-buttons')!;
    this.steerJoyEl = document.getElementById('touch-steer-joystick')!;
    this.steerKnobEl = document.getElementById('touch-steer-knob')!;
    this.walkJoyEl = document.getElementById('touch-walk-joystick')!;
    this.walkKnobEl = document.getElementById('touch-walk-knob')!;
    this.lookHintEl = document.getElementById('touch-look-hint')!;

    this.btnLeft = document.getElementById('tbtn-left') as HTMLButtonElement;
    this.btnRight = document.getElementById('tbtn-right') as HTMLButtonElement;
    this.btnGas = document.getElementById('tbtn-gas') as HTMLButtonElement;
    this.btnBrake = document.getElementById('tbtn-brake') as HTMLButtonElement;
    this.btnBoost = document.getElementById('tbtn-boost') as HTMLButtonElement;
    this.btnCam = document.getElementById('tbtn-cam') as HTMLButtonElement;
    this.btnPhone = document.getElementById('tbtn-phone') as HTMLButtonElement;
    this.btnInteract = document.getElementById('tbtn-interact') as HTMLButtonElement;
    this.btnRecover = document.getElementById('tbtn-recover') as HTMLButtonElement;
    this.btnInteriorExit = document.getElementById('tbtn-interior-exit') as HTMLButtonElement;
    this.canvas = document.getElementById('game-canvas') as HTMLCanvasElement;

    this.bindEvents();
  }

  private bindEvents(): void {
    // Auto-detect touch devices dynamically on first touch input
    window.addEventListener(
      'pointerdown',
      (e) => {
        if (e.pointerType === 'touch' && !this.detectedTouch) {
          this.detectedTouch = true;
          this.callbacks.onFirstTouch?.();
        }
      },
      { passive: true }
    );

    window.addEventListener('blur', () => this.clearInputs());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.clearInputs();
    });

    // Continuous hold buttons
    this.bindHoldButton(this.btnLeft, 'left');
    this.bindHoldButton(this.btnRight, 'right');
    this.bindHoldButton(this.btnGas, 'gas');
    this.bindHoldButton(this.btnBrake, 'brake');
    this.bindHoldButton(this.btnBoost, 'boost');

    // One-shot ergonomic action buttons
    this.bindTapButton(this.btnCam, () => this.callbacks.onCamera());
    this.bindTapButton(this.btnPhone, () => this.callbacks.onPhone());
    this.bindTapButton(this.btnInteract, () => this.callbacks.onInteract());
    this.bindTapButton(this.btnRecover, () => this.callbacks.onRecover());
    this.bindTapButton(this.btnInteriorExit, () => this.callbacks.onInteract());

    // Virtual analog steering joystick (driving)
    this.bindJoystick(
      this.steerJoyEl,
      this.steerKnobEl,
      () => this.steerJoyPointerId,
      (id) => {
        this.steerJoyPointerId = id;
      },
      (nx) => {
        this.steerJoyX = nx;
      },
      true
    );

    // Virtual analog walk joystick (3D interiors)
    this.bindJoystick(
      this.walkJoyEl,
      this.walkKnobEl,
      () => this.walkJoyPointerId,
      (id) => {
        this.walkJoyPointerId = id;
      },
      (nx, ny) => {
        this.walkJoyX = nx;
        this.walkJoyY = ny;
      },
      false
    );

    // Touch-look / drag-look on canvas inside 3D interiors
    this.canvas.addEventListener('pointerdown', (e) => {
      if (!this.interiorLookEnabled || this.lookPointerId !== null) return;
      this.lookPointerId = e.pointerId;
      this.lookLastX = e.clientX;
      this.lookLastY = e.clientY;
      try {
        this.canvas.setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }
    });

    this.canvas.addEventListener('pointermove', (e) => {
      if (!this.interiorLookEnabled || e.pointerId !== this.lookPointerId) return;
      const dx = e.clientX - this.lookLastX;
      const dy = e.clientY - this.lookLastY;
      this.lookLastX = e.clientX;
      this.lookLastY = e.clientY;
      if (dx !== 0 || dy !== 0) {
        this.callbacks.onInteriorLook(dx, dy);
      }
    });

    const releaseLook = (e: PointerEvent) => {
      if (e.pointerId === this.lookPointerId) {
        this.lookPointerId = null;
      }
    };
    this.canvas.addEventListener('pointerup', releaseLook);
    this.canvas.addEventListener('pointercancel', releaseLook);
  }

  private bindHoldButton(btn: HTMLButtonElement, key: string): void {
    const set = new Set<number>();
    this.heldButtons.set(key, set);

    const onDown = (e: PointerEvent) => {
      e.preventDefault();
      e.stopPropagation();
      set.add(e.pointerId);
      btn.classList.add('is-pressed');
      try {
        btn.setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      if (e.pointerType === 'touch') navigator.vibrate?.(8);
    };

    const onUp = (e: PointerEvent) => {
      if (!set.has(e.pointerId)) return;
      set.delete(e.pointerId);
      if (set.size === 0) btn.classList.remove('is-pressed');
    };

    btn.addEventListener('pointerdown', onDown);
    btn.addEventListener('pointerup', onUp);
    btn.addEventListener('pointercancel', onUp);
    btn.addEventListener('lostpointercapture', onUp);
  }

  private bindTapButton(btn: HTMLButtonElement, action: () => void): void {
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      btn.classList.add('is-pressed');
      if (e.pointerType === 'touch') navigator.vibrate?.(12);
      action();
    });
    const clearPress = () => btn.classList.remove('is-pressed');
    btn.addEventListener('pointerup', clearPress);
    btn.addEventListener('pointercancel', clearPress);
    btn.addEventListener('pointerleave', clearPress);
  }

  private bindJoystick(
    padEl: HTMLElement,
    knobEl: HTMLElement,
    getId: () => number | null,
    setId: (id: number | null) => void,
    onVector: (nx: number, ny: number) => void,
    horizontalOnly: boolean
  ): void {
    const updateFromPointer = (e: PointerEvent) => {
      const rect = padEl.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const maxR = Math.max(24, rect.width * 0.36);
      let dx = e.clientX - cx;
      let dy = horizontalOnly ? 0 : e.clientY - cy;
      const dist = Math.hypot(dx, dy);
      if (dist > maxR) {
        dx = (dx / dist) * maxR;
        dy = (dy / dist) * maxR;
      }
      knobEl.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0)`;
      const rawX = dx / maxR;
      const rawY = -dy / maxR; // up = +1 forward
      const deadzone = 0.1;
      const nx = Math.abs(rawX) < deadzone ? 0 : rawX;
      const ny = Math.abs(rawY) < deadzone ? 0 : rawY;
      onVector(nx, ny);
    };

    const reset = () => {
      setId(null);
      padEl.classList.remove('is-pressed');
      knobEl.style.transform = 'translate3d(0, 0, 0)';
      onVector(0, 0);
    };

    padEl.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (getId() !== null) return;
      setId(e.pointerId);
      padEl.classList.add('is-pressed');
      try {
        padEl.setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      updateFromPointer(e);
    });

    padEl.addEventListener('pointermove', (e) => {
      if (e.pointerId !== getId()) return;
      e.preventDefault();
      updateFromPointer(e);
    });

    const onUp = (e: PointerEvent) => {
      if (e.pointerId !== getId()) return;
      reset();
    };
    padEl.addEventListener('pointerup', onUp);
    padEl.addEventListener('pointercancel', onUp);
    padEl.addEventListener('lostpointercapture', onUp);
  }

  public clearInputs(): void {
    for (const set of this.heldButtons.values()) {
      set.clear();
    }
    this.btnLeft.classList.remove('is-pressed');
    this.btnRight.classList.remove('is-pressed');
    this.btnGas.classList.remove('is-pressed');
    this.btnBrake.classList.remove('is-pressed');
    this.btnBoost.classList.remove('is-pressed');

    this.steerJoyPointerId = null;
    this.steerJoyX = 0;
    this.steerJoyEl.classList.remove('is-pressed');
    this.steerKnobEl.style.transform = 'translate3d(0, 0, 0)';

    this.walkJoyPointerId = null;
    this.walkJoyX = 0;
    this.walkJoyY = 0;
    this.walkJoyEl.classList.remove('is-pressed');
    this.walkKnobEl.style.transform = 'translate3d(0, 0, 0)';

    this.lookPointerId = null;
  }

  public isDrivingTouchVisible(): boolean {
    return this.drivingVisible;
  }

  public isInteriorTouchVisible(): boolean {
    return this.interiorVisible;
  }

  public getDrivingInput(sensitivity: number): TouchDrivingState {
    if (!this.drivingVisible) {
      return { throttle: false, brake: false, left: false, right: false, boost: false, steerAxis: 0 };
    }
    const leftHeld = (this.heldButtons.get('left')?.size ?? 0) > 0;
    const rightHeld = (this.heldButtons.get('right')?.size ?? 0) > 0;
    const throttle = (this.heldButtons.get('gas')?.size ?? 0) > 0;
    const brake = (this.heldButtons.get('brake')?.size ?? 0) > 0;
    const boost = (this.heldButtons.get('boost')?.size ?? 0) > 0;

    // Physics expects +1 = left, -1 = right (inverse of screen X)
    let steerAxis = 0;
    if (Math.abs(this.steerJoyX) > 0.01) {
      steerAxis = Math.max(-1, Math.min(1, -this.steerJoyX * sensitivity));
    }

    return {
      throttle,
      brake,
      left: leftHeld,
      right: rightHeld,
      boost,
      steerAxis,
    };
  }

  public getInteriorWalkInput(): { x: number; y: number } {
    if (!this.interiorVisible) return { x: 0, y: 0 };
    return { x: this.walkJoyX, y: this.walkJoyY };
  }

  public sync(state: GameState, hasNearbyPrompt: boolean): void {
    const ms = state.mobileSettings;
    const enabled =
      ms.touchMode === 'on' ? true : ms.touchMode === 'off' ? false : this.detectedTouch;

    const showDriving = enabled && state.screen === 'playing' && !state.phoneOpen && state.activeInterior === null;
    const showInterior = enabled && state.screen === 'playing' && !state.phoneOpen && state.activeInterior !== null;
    this.interiorLookEnabled = state.screen === 'playing' && !state.phoneOpen && state.activeInterior !== null;

    if ((this.drivingVisible && !showDriving) || (this.interiorVisible && !showInterior)) {
      this.clearInputs();
    }

    this.drivingVisible = showDriving;
    this.interiorVisible = showInterior;

    const anyVisible = showDriving || showInterior;
    this.root.classList.toggle('hidden', !anyVisible);
    this.driveLayer.classList.toggle('hidden', !showDriving);
    this.interiorLayer.classList.toggle('hidden', !showInterior);

    document.body.classList.toggle('touch-controls-active', showDriving);
    document.body.classList.toggle('touch-interior-active', showInterior);

    // Apply live size & opacity CSS custom properties
    this.root.style.setProperty('--touch-scale', String(ms.buttonSize));
    this.root.style.setProperty('--touch-opacity', String(ms.buttonOpacity));

    // Steering layout mode: left/right buttons vs virtual analog stick
    const useJoystick = ms.steeringType === 'joystick';
    this.steerButtonsEl.classList.toggle('hidden', useJoystick);
    this.steerJoyEl.classList.toggle('hidden', !useJoystick);

    // Contextual button highlights
    this.btnInteract.classList.toggle('touch-btn-highlight', hasNearbyPrompt);
    this.btnRecover.classList.toggle('touch-btn-warn', state.player.stuckTimer >= 2.0);

    // Update localized labels when language changes
    if (this.lastLang !== state.lang) {
      this.lastLang = state.lang;
      const dict = t(state.lang);
      this.btnGas.querySelector('.tbtn-label')!.textContent = dict.touchGas;
      this.btnBrake.querySelector('.tbtn-label')!.textContent = dict.touchBrakeRev;
      this.btnBoost.querySelector('.tbtn-label')!.textContent = dict.touchBoost;
      this.btnCam.querySelector('.tbtn-label')!.textContent = dict.touchCam;
      this.btnPhone.querySelector('.tbtn-label')!.textContent = dict.touchPhone;
      this.btnInteract.querySelector('.tbtn-label')!.textContent = dict.touchInteract;
      this.btnRecover.querySelector('.tbtn-label')!.textContent = dict.touchRecover;
      this.btnInteriorExit.querySelector('.tbtn-label')!.textContent = dict.touchExit;
      this.walkJoyEl.querySelector('.touch-joy-tag')!.textContent = dict.touchWalkLabel;
      this.lookHintEl.textContent = dict.touchLookHint;
    }
  }
}
