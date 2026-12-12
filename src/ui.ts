import type {
  GameState,
  PhoneTab,
  BikeParts,
  BikeCosmetics,
  StreetEventState,
  InteriorId,
  MobileSettings,
  TouchControlsMode,
  TouchSteeringType,
} from './types';
import { t } from './translations';
import {
  getActiveObjectivePoint,
  getUnreadMessageCount,
  getInsuranceCoverageRate,
  isIncidentNearRoute,
  SERVICE_STATIONS,
  INTERIOR_VENUES,
} from './systems';
import { getBikeSpec, getWeatherGrip } from './physics';
import type { RivalCourierAgent } from './world';

export interface UIActions {
  onStartGame: () => void;
  onToggleLang: () => void;
  onToggleMute: () => void;
  onToggleMusic: () => void;
  onCycleMusicVol: () => void;
  onToggleCamera: () => void;
  onCycleWeather: () => void;
  onCycleTime: () => void;
  onTogglePhone: (tab?: PhoneTab) => void;
  onSelectTab: (tab: PhoneTab) => void;
  onAcceptOrder: (id: string) => void;
  onCancelOrder: () => void;
  onBankTransfer: (toBank: boolean) => void;
  onCompanyTransfer: (toCompany: boolean) => void;
  onOpenTermDeposit: () => void;
  onTradeInvestment: (assetId: string, buy: boolean) => void;
  onBuyProperty: (propId: string) => void;
  onTakeLoan: () => void;
  onRepayLoan: () => void;
  onPayDebt: () => void;
  onBuyBusiness: (id: string) => void;
  onManageBusiness: (id: string) => void;
  onUpgradeBusiness: (id: string) => void;
  onHireManager: (id: string) => void;
  onHireFleet: () => void;
  onUpgradeInsurance: () => void;
  onAdvanceDay: () => void;
  onRefuel: () => void;
  onRepair: () => void;
  onWashBike: () => void;
  onRoadsideAssist: () => void;
  onUpgradePart: (part: keyof BikeParts) => void;
  onUpgradeGear: (gear: 'boxTier' | 'helmetTier') => void;
  onInspectUsed: (id: string) => void;
  onHaggleUsed: (id: string) => void;
  onBuyUsed: (id: string) => void;
  onSwitchBike: (id: string) => void;
  onChangeCosmetic: (slot: keyof BikeCosmetics, hex: string) => void;
  onUpgradePhone: () => void;
  onEnterInterior: (id: InteriorId) => void;
  onExitInterior: () => void;
  onManualSave: () => void;
  onCreateArchive: () => void;
  onRestoreArchive: () => void;
  onExportReport: () => void;
  onUpdateMobileSettings: (patch: Partial<MobileSettings>) => void;
  onResetMobileSettings: () => void;
}

const PAINT_PALETTE = ['#d93829', '#1e6091', '#2a9d8f', '#f4a261', '#6d28d9', '#1f2937'];
const RIM_PALETTE = ['#cbd5e1', '#f59e0b', '#ef4444', '#38bdf8', '#1f2937'];
const SEAT_PALETTE = ['#232121', '#5c3a21', '#7f1d1d', '#1e3a5f'];
const BAG_PALETTE = ['#e2e8f0', '#f59e0b', '#dc2626', '#0f172a', '#16a34a'];

export class GameUI {
  private titleOverlay: HTMLElement;
  private hudRoot: HTMLElement;
  private phoneModal: HTMLElement;
  private phoneBody: HTMLElement;
  private phoneTabsEl: HTMLElement;
  private interiorOverlay: HTMLElement;
  private interiorPanel: HTMLElement;
  private interiorTitle: HTMLElement;
  private interiorAtmos: HTMLElement;
  private interiorBody: HTMLElement;
  private btnInteriorToggle: HTMLButtonElement;
  private minimapCanvas: HTMLCanvasElement;
  private minimapCtx: CanvasRenderingContext2D;
  private toastContainer: HTMLElement;
  private promptPill: HTMLElement;

  private elDistrict: HTMLElement;
  private elDayTime: HTMLElement;
  private elCash: HTMLElement;
  private elOrderCard: HTMLElement;
  private elStatusPills: HTMLElement;
  private elSpeedVal: HTMLElement;
  private elSpeedUnit: HTMLElement;
  private elSpeedArc: SVGCircleElement;
  private elFuelFill: HTMLElement;
  private elFuelPct: HTMLElement;
  private elCondFill: HTMLElement;
  private elCondPct: HTMLElement;
  private elCamBtn: HTMLButtonElement;
  private elWeatherBtn: HTMLButtonElement;
  private elTimeBtn: HTMLButtonElement;
  private elLangBtn: HTMLButtonElement;
  private elMusicBtn: HTMLButtonElement;
  private elMuteBtn: HTMLButtonElement;
  private elPhoneBtn: HTMLButtonElement;
  private elSettingsBtn: HTMLButtonElement;
  private elTitleSettingsBtn: HTMLButtonElement;

  private lastPhoneRenderKey = '';
  private lastInteriorRenderKey = '';
  private interiorCollapsed = false;
  private musicEnabled = true;
  private musicVolPct = 36;

  constructor(private actions: UIActions) {
    this.titleOverlay = document.getElementById('title-overlay')!;
    this.hudRoot = document.getElementById('hud-root')!;
    this.phoneModal = document.getElementById('courier-phone')!;
    this.phoneBody = document.getElementById('phone-body')!;
    this.phoneTabsEl = document.getElementById('phone-tabs')!;
    this.interiorOverlay = document.getElementById('interior-overlay')!;
    this.interiorPanel = document.getElementById('interior-panel')!;
    this.interiorTitle = document.getElementById('interior-title')!;
    this.interiorAtmos = document.getElementById('interior-atmos')!;
    this.interiorBody = document.getElementById('interior-body')!;
    this.btnInteriorToggle = document.getElementById('btn-interior-toggle') as HTMLButtonElement;
    this.minimapCanvas = document.getElementById('minimap-canvas') as HTMLCanvasElement;
    this.minimapCtx = this.minimapCanvas.getContext('2d')!;
    this.toastContainer = document.getElementById('toast-container')!;
    this.promptPill = document.getElementById('interact-prompt')!;

    this.elDistrict = document.getElementById('hud-district')!;
    this.elDayTime = document.getElementById('hud-daytime')!;
    this.elCash = document.getElementById('hud-cash')!;
    this.elOrderCard = document.getElementById('hud-order-card')!;
    this.elStatusPills = document.getElementById('hud-status-pills')!;
    this.elSpeedVal = document.getElementById('speed-val')!;
    this.elSpeedUnit = document.querySelector('.speed-unit') as HTMLElement;
    this.elSpeedArc = document.getElementById('speed-arc') as unknown as SVGCircleElement;
    this.elFuelFill = document.getElementById('fuel-fill')!;
    this.elFuelPct = document.getElementById('fuel-pct')!;
    this.elCondFill = document.getElementById('cond-fill')!;
    this.elCondPct = document.getElementById('cond-pct')!;
    this.elCamBtn = document.getElementById('btn-cam') as HTMLButtonElement;
    this.elWeatherBtn = document.getElementById('btn-weather') as HTMLButtonElement;
    this.elTimeBtn = document.getElementById('btn-time') as HTMLButtonElement;
    this.elLangBtn = document.getElementById('btn-lang') as HTMLButtonElement;
    this.elMusicBtn = document.getElementById('btn-music') as HTMLButtonElement;
    this.elMuteBtn = document.getElementById('btn-mute') as HTMLButtonElement;
    this.elPhoneBtn = document.getElementById('btn-phone') as HTMLButtonElement;
    this.elSettingsBtn = document.getElementById('btn-settings') as HTMLButtonElement;
    this.elTitleSettingsBtn = document.getElementById('btn-title-settings') as HTMLButtonElement;

    this.bindStaticEvents();
  }

  public setMusicState(enabled: boolean, volume: number): void {
    this.musicEnabled = enabled;
    this.musicVolPct = Math.round(volume * 100);
    this.invalidatePhone();
  }

  private handleActionClick(e: Event): void {
    const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-act]');
    if (!btn) return;
    if ((btn as HTMLButtonElement).disabled) return;
    const act = btn.dataset.act;
    const id = btn.dataset.id ?? '';
    const slot = btn.dataset.slot ?? '';
    switch (act) {
      case 'tab': this.actions.onSelectTab(id as PhoneTab); break;
      case 'accept-order': this.actions.onAcceptOrder(id); break;
      case 'cancel-order': this.actions.onCancelOrder(); break;
      case 'bank-dep': this.actions.onBankTransfer(true); break;
      case 'bank-wd': this.actions.onBankTransfer(false); break;
      case 'comp-to': this.actions.onCompanyTransfer(true); break;
      case 'comp-from': this.actions.onCompanyTransfer(false); break;
      case 'term-dep': this.actions.onOpenTermDeposit(); break;
      case 'inv-buy': this.actions.onTradeInvestment(id, true); break;
      case 'inv-sell': this.actions.onTradeInvestment(id, false); break;
      case 'buy-prop': this.actions.onBuyProperty(id); break;
      case 'take-loan': this.actions.onTakeLoan(); break;
      case 'repay-loan': this.actions.onRepayLoan(); break;
      case 'pay-debt': this.actions.onPayDebt(); break;
      case 'buy-biz': this.actions.onBuyBusiness(id); break;
      case 'manage-biz': this.actions.onManageBusiness(id); break;
      case 'upg-biz': this.actions.onUpgradeBusiness(id); break;
      case 'hire-mgr': this.actions.onHireManager(id); break;
      case 'hire-fleet': this.actions.onHireFleet(); break;
      case 'upg-ins': this.actions.onUpgradeInsurance(); break;
      case 'advance-day': this.actions.onAdvanceDay(); break;
      case 'refuel': this.actions.onRefuel(); break;
      case 'repair': this.actions.onRepair(); break;
      case 'wash-bike': this.actions.onWashBike(); break;
      case 'roadside-assist': this.actions.onRoadsideAssist(); break;
      case 'upg-part': this.actions.onUpgradePart(id as keyof BikeParts); break;
      case 'upg-gear': this.actions.onUpgradeGear(id as 'boxTier' | 'helmetTier'); break;
      case 'inspect-used': this.actions.onInspectUsed(id); break;
      case 'haggle-used': this.actions.onHaggleUsed(id); break;
      case 'buy-used': this.actions.onBuyUsed(id); break;
      case 'switch-bike': this.actions.onSwitchBike(id); break;
      case 'bike-cosmetic': this.actions.onChangeCosmetic(slot as keyof BikeCosmetics, id); break;
      case 'upg-phone': this.actions.onUpgradePhone(); break;
      case 'toggle-music': this.actions.onToggleMusic(); break;
      case 'cycle-music-vol': this.actions.onCycleMusicVol(); break;
      case 'enter-interior': this.actions.onEnterInterior(id as InteriorId); break;
      case 'manual-save': this.actions.onManualSave(); break;
      case 'create-archive': this.actions.onCreateArchive(); break;
      case 'restore-archive': this.actions.onRestoreArchive(); break;
      case 'export-report': this.actions.onExportReport(); break;
      case 'set-touch-mode':
        this.actions.onUpdateMobileSettings({ touchMode: id as TouchControlsMode });
        break;
      case 'set-steer-type':
        this.actions.onUpdateMobileSettings({ steeringType: id as TouchSteeringType });
        break;
      case 'reset-mobile-settings':
        this.actions.onResetMobileSettings();
        break;
    }
    this.invalidatePhone();
  }

  private handleSettingRangeInput(e: Event): void {
    const input = e.target as HTMLInputElement | null;
    if (!input || input.type !== 'range' || !input.dataset.setting) return;
    const val = parseFloat(input.value);
    if (!Number.isFinite(val)) return;
    const key = input.dataset.setting as 'sensitivity' | 'buttonSize' | 'buttonOpacity';
    const valEl = document.getElementById(`setting-val-${key}`);
    if (valEl) {
      valEl.textContent = `${Math.round(val * 100)}%`;
    }
    this.actions.onUpdateMobileSettings({ [key]: val });
  }

  private bindStaticEvents(): void {
    document.getElementById('btn-start')!.addEventListener('click', () => this.actions.onStartGame());
    document.getElementById('btn-title-lang')!.addEventListener('click', () => this.actions.onToggleLang());
    this.elTitleSettingsBtn.addEventListener('click', () => this.actions.onTogglePhone('settings'));
    document.getElementById('btn-phone-close')!.addEventListener('click', () => this.actions.onTogglePhone());
    document.getElementById('btn-interior-exit')!.addEventListener('click', () => this.actions.onExitInterior());
    this.btnInteriorToggle.addEventListener('click', () => {
      this.interiorCollapsed = !this.interiorCollapsed;
      this.interiorPanel.classList.toggle('is-collapsed', this.interiorCollapsed);
      this.lastInteriorRenderKey = '';
    });
    this.elPhoneBtn.addEventListener('click', () => this.actions.onTogglePhone());
    this.elSettingsBtn.addEventListener('click', () => this.actions.onTogglePhone('settings'));
    this.elCamBtn.addEventListener('click', () => this.actions.onToggleCamera());
    this.elWeatherBtn.addEventListener('click', () => this.actions.onCycleWeather());
    this.elTimeBtn.addEventListener('click', () => this.actions.onCycleTime());
    this.elLangBtn.addEventListener('click', () => this.actions.onToggleLang());
    this.elMusicBtn.addEventListener('click', () => this.actions.onToggleMusic());
    this.elMuteBtn.addEventListener('click', () => this.actions.onToggleMute());

    this.phoneModal.addEventListener('click', (e) => this.handleActionClick(e));
    this.phoneModal.addEventListener('input', (e) => this.handleSettingRangeInput(e));
    this.interiorOverlay.addEventListener('click', (e) => this.handleActionClick(e));
  }

  public invalidatePhone(): void {
    this.lastPhoneRenderKey = '';
    this.lastInteriorRenderKey = '';
  }

  public showToast(msg: string, tone: 'info' | 'good' | 'warn' = 'info'): void {
    while (this.toastContainer.children.length >= 2) {
      this.toastContainer.firstElementChild?.remove();
    }
    const el = document.createElement('div');
    el.className = `toast-item toast-${tone}`;
    el.textContent = msg;
    this.toastContainer.appendChild(el);
    window.setTimeout(() => {
      el.classList.add('toast-out');
      window.setTimeout(() => el.remove(), 320);
    }, 3400);
  }

  private renderCosmeticRows(state: GameState): string {
    const dict = t(state.lang);
    const b = state.activeBike;
    const renderPalette = (label: string, slot: keyof BikeCosmetics, palette: string[], current: string) => `
      <div class="cosmetic-row">
        <span class="p-muted">${label}</span>
        <div class="swatch-row">
          ${palette
            .map(
              (hex) =>
                `<button class="color-dot ${current.toLowerCase() === hex.toLowerCase() ? 'color-dot-active' : ''}" style="background:${hex}" data-act="bike-cosmetic" data-slot="${slot}" data-id="${hex}" title="${hex}"></button>`
            )
            .join('')}
        </div>
      </div>
    `;
    return `
      ${renderPalette(dict.cosmeticPaint, 'color', PAINT_PALETTE, b.color)}
      ${renderPalette(dict.cosmeticRims, 'rimColor', RIM_PALETTE, b.rimColor)}
      ${renderPalette(dict.cosmeticSeat, 'seatColor', SEAT_PALETTE, b.seatColor)}
      ${renderPalette(dict.cosmeticBag, 'bagColor', BAG_PALETTE, b.bagColor)}
    `;
  }

  public update(
    state: GameState,
    rivals: RivalCourierAgent[],
    events: StreetEventState[],
    promptText: string | null
  ): void {
    const dict = t(state.lang);

    const isTitle = state.screen === 'title';
    const inInterior = state.activeInterior !== null;
    this.titleOverlay.classList.toggle('hidden', !isTitle);
    this.hudRoot.classList.toggle('hidden', isTitle || inInterior);
    this.interiorOverlay.classList.toggle('hidden', isTitle || !inInterior);

    if (isTitle) {
      this.syncTitleTexts(state);
      this.phoneModal.classList.toggle('hidden', !state.phoneOpen);
      if (state.phoneOpen) this.renderPhoneIfNeeded(state, events);
      return;
    }

    if (inInterior) {
      this.renderInteriorIfNeeded(state);
      this.phoneModal.classList.toggle('hidden', !state.phoneOpen);
      if (state.phoneOpen) this.renderPhoneIfNeeded(state, events);
      return;
    }

    this.elDistrict.textContent = dict.districts[state.player.district];
    this.elDayTime.textContent = `${dict.dayLabel} ${state.career.day} · ${dict.timeOfDay[state.timeOfDay]}`;
    this.elCash.textContent = `₺${Math.round(state.finance.personalCash).toLocaleString('tr-TR')}`;

    const unread = getUnreadMessageCount(state);
    this.elPhoneBtn.textContent = unread > 0 ? `📱 ${dict.phoneBtn} (${unread})` : `📱 ${dict.phoneBtn}`;
    this.elSettingsBtn.title = dict.settingsBtn;
    this.elCamBtn.textContent = state.cameraMode === 'third' ? `🎥 ${dict.camThird}` : `🏍️ ${dict.camFirst}`;
    this.elWeatherBtn.textContent = `☁️ ${dict.weather[state.weather]}`;
    this.elTimeBtn.textContent = `🕒 ${dict.timeOfDay[state.timeOfDay]}`;
    this.elLangBtn.textContent = state.lang.toUpperCase();
    this.elMusicBtn.textContent = this.musicEnabled && !state.muted ? '🎵' : '🎵✕';
    this.elMusicBtn.title = this.musicEnabled ? dict.musicOn : dict.musicOff;
    this.elMuteBtn.textContent = state.muted ? '🔇' : '🔊';
    if (this.elSpeedUnit) this.elSpeedUnit.textContent = dict.speedUnit;

    const obj = getActiveObjectivePoint(state);
    if (state.activeOrder && obj) {
      const o = state.activeOrder;
      const distM = Math.round(Math.hypot(obj.x - state.player.x, obj.z - state.player.z));
      const phaseLabel = obj.isPickup ? dict.pickupPhase : dict.dropoffPhase;
      const isUrgent = o.remainingSec <= 20;
      this.elOrderCard.classList.toggle('order-urgent', isUrgent);
      this.elOrderCard.innerHTML = `
        <div class="order-top">
          <span class="badge ${obj.isPickup ? 'badge-blue' : 'badge-amber'}">${phaseLabel}</span>
          <span class="badge badge-dark">${dict.orderTypes[o.type]}</span>
          ${o.isVip ? `<span class="badge badge-gold">${dict.vipTag}</span>` : ''}
        </div>
        <div class="order-addr">${obj.label} · <strong>${distM}m</strong></div>
        <div class="order-meta">
          <span>${dict.qualityLabel}: <strong>${Math.round(o.quality)}%</strong></span>
          <span style="color:${isUrgent ? '#f87171' : 'inherit'}">${dict.timeLeft}: <strong>${Math.max(0, Math.ceil(o.remainingSec))}s</strong></span>
          <span>₺${Math.round(o.basePay * o.surgeMult + o.weatherBonus)}</span>
        </div>
      `;
    } else {
      this.elOrderCard.classList.remove('order-urgent');
      this.elOrderCard.innerHTML = `<div class="order-empty">${dict.noOrder}</div>`;
    }

    const pills: string[] = [];
    const grip = Math.round(getWeatherGrip(state.weather, getBikeSpec(state.activeBike).gripBonus) * 100);
    if (state.weather === 'rainy' || state.weather === 'snowy') {
      pills.push(`<span class="status-pill status-pill-info">🌧 ${dict.warnSlippery} · ${dict.gripLabel} %${grip}</span>`);
    } else if (state.weather === 'foggy') {
      pills.push(`<span class="status-pill status-pill-info">🌫 ${dict.warnLowVis}</span>`);
    }
    if (state.activeBike.fuel <= 0.2) {
      pills.push(`<span class="status-pill status-pill-warn">⛽ ${dict.warnOutOfFuel}</span>`);
    } else if (state.activeBike.fuel < 25) {
      pills.push(`<span class="status-pill status-pill-warn">⛽ ${dict.warnLowFuel}</span>`);
    }
    if (state.activeBike.condition < 35) {
      pills.push(`<span class="status-pill status-pill-warn">🔧 ${dict.warnLowCond}</span>`);
    }
    if (state.player.stuckTimer >= 2.0) {
      pills.push(`<span class="status-pill status-pill-warn">🛟 ${dict.warnStuck}</span>`);
    }
    const nearEv = isIncidentNearRoute(state, events, obj);
    if (nearEv) {
      pills.push(`<span class="status-pill status-pill-warn">🚨 ${dict.warnDetour} (${dict.incidentPhases[nearEv.phase]})</span>`);
    }
    this.elStatusPills.innerHTML = pills.join('');

    const kmh = Math.round(Math.abs(state.player.speed) * 3.6);
    this.elSpeedVal.textContent = state.player.isReversing ? `R ${kmh}` : `${kmh}`;
    const maxCircumference = 188.5;
    const ratio = Math.min(1, kmh / 120);
    this.elSpeedArc.style.strokeDashoffset = `${maxCircumference * (1 - ratio)}`;

    const fuelVal = Math.max(0, Math.min(100, Math.round(state.activeBike.fuel)));
    const condVal = Math.max(0, Math.min(100, Math.round(state.activeBike.condition)));
    this.elFuelFill.style.width = `${fuelVal}%`;
    this.elFuelFill.classList.toggle('meter-warn', fuelVal < 25);
    this.elFuelPct.textContent = `${fuelVal}%`;

    this.elCondFill.style.width = `${condVal}%`;
    this.elCondFill.classList.toggle('meter-warn', condVal < 35);
    this.elCondPct.textContent = `${condVal}%`;

    if (promptText && !state.phoneOpen) {
      this.promptPill.textContent = promptText;
      this.promptPill.classList.remove('hidden');
    } else {
      this.promptPill.classList.add('hidden');
    }

    this.drawMinimap(state, obj, rivals, events, nearEv);

    this.phoneModal.classList.toggle('hidden', !state.phoneOpen);
    if (state.phoneOpen) {
      this.renderPhoneIfNeeded(state, events);
    }
  }

  private syncTitleTexts(state: GameState): void {
    const dict = t(state.lang);
    const isTouch = window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
    document.getElementById('title-heading')!.textContent = dict.gameTitle;
    document.getElementById('title-sub')!.textContent = dict.subtitle;
    document.getElementById('btn-start')!.textContent = dict.startShift;
    this.elTitleSettingsBtn.textContent = `⚙️ ${dict.settingsBtn}`;
    document.getElementById('btn-title-lang')!.textContent = state.lang === 'tr' ? 'TR / EN' : 'EN / TR';
    const ctrlEl = document.getElementById('title-controls')!;
    if (isTouch) {
      ctrlEl.innerHTML = `<span>${dict.touchHint}</span>`;
    } else {
      ctrlEl.innerHTML = `
        <span>${dict.ctrlDrive}</span>
        <span>${dict.ctrlBrake}</span>
        <span>${dict.ctrlCam}</span>
        <span>${dict.ctrlPhone}</span>
        <span>${dict.ctrlInteract}</span>
        <span>${dict.ctrlRecover}</span>
      `;
    }
  }

  private drawMinimap(
    state: GameState,
    objective: { x: number; z: number; isPickup: boolean } | null,
    rivals: RivalCourierAgent[],
    events: StreetEventState[],
    nearIncident: StreetEventState | null
  ): void {
    const ctx = this.minimapCtx;
    const w = this.minimapCanvas.width;
    const h = this.minimapCanvas.height;
    ctx.clearRect(0, 0, w, h);

    ctx.fillStyle = '#1b2634';
    ctx.fillRect(0, 0, w, h);

    const scale = w / 310;
    const toMap = (wx: number, wz: number) => ({
      mx: w / 2 + wx * scale,
      my: h / 2 + wz * scale,
    });

    ctx.fillStyle = 'rgba(217, 138, 91, 0.14)';
    ctx.fillRect(0, 0, w / 2, h / 2);
    ctx.fillStyle = 'rgba(87, 164, 161, 0.14)';
    ctx.fillRect(w / 2, 0, w / 2, h / 2);
    ctx.fillStyle = 'rgba(226, 183, 109, 0.14)';
    ctx.fillRect(w / 2, h / 2, w / 2, h / 2);
    ctx.fillStyle = 'rgba(107, 144, 128, 0.14)';
    ctx.fillRect(0, h / 2, w / 2, h / 2);

    ctx.strokeStyle = '#3b4c63';
    ctx.lineWidth = 4;
    for (const rc of [-96, -48, 0, 48, 96]) {
      const a = toMap(rc, -148);
      const b = toMap(rc, 148);
      ctx.beginPath();
      ctx.moveTo(a.mx, a.my);
      ctx.lineTo(b.mx, b.my);
      ctx.stroke();

      const c = toMap(-148, rc);
      const d = toMap(148, rc);
      ctx.beginPath();
      ctx.moveTo(c.mx, c.my);
      ctx.lineTo(d.mx, d.my);
      ctx.stroke();
    }

    for (const v of INTERIOR_VENUES) {
      const p = toMap(v.x, v.z);
      ctx.fillStyle = v.color;
      ctx.fillRect(p.mx - 2.5, p.my - 2.5, 5, 5);
    }

    for (const st of SERVICE_STATIONS) {
      const p = toMap(st.x, st.z);
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.arc(p.mx, p.my, 3, 0, Math.PI * 2);
      ctx.fill();
    }

    for (const ev of events) {
      if (ev.helped || (ev.kind === 'crash' && ev.phase === 'open')) continue;
      const p = toMap(ev.x, ev.z);
      ctx.fillStyle = ev.kind === 'stranded_courier' ? '#22c55e' : '#ef4444';
      ctx.beginPath();
      ctx.arc(p.mx, p.my, 3.5, 0, Math.PI * 2);
      ctx.fill();
      if (ev.kind === 'crash') {
        ctx.strokeStyle = 'rgba(239, 68, 68, 0.65)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(p.mx, p.my, 7, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    for (const rv of rivals) {
      const p = toMap(rv.x, rv.z);
      ctx.fillStyle = '#a855f7';
      ctx.beginPath();
      ctx.arc(p.mx, p.my, 3, 0, Math.PI * 2);
      ctx.fill();
    }

    const pl = toMap(state.player.x, state.player.z);
    if (objective) {
      const ob = toMap(objective.x, objective.z);
      ctx.save();
      ctx.strokeStyle = nearIncident ? '#f97316' : objective.isPickup ? '#38bdf8' : '#fbbf24';
      ctx.lineWidth = 3;
      if (nearIncident) ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.moveTo(pl.mx, pl.my);
      if (nearIncident) {
        ctx.lineTo(ob.mx, pl.my);
      } else {
        ctx.lineTo(pl.mx, ob.my);
      }
      ctx.lineTo(ob.mx, ob.my);
      ctx.stroke();
      ctx.restore();

      ctx.fillStyle = objective.isPickup ? '#38bdf8' : '#fbbf24';
      ctx.beginPath();
      ctx.arc(ob.mx, ob.my, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.save();
    ctx.translate(pl.mx, pl.my);
    ctx.rotate(-state.player.yaw);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(0, -6.5);
    ctx.lineTo(4.5, 5);
    ctx.lineTo(0, 2.5);
    ctx.lineTo(-4.5, 5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  private renderInteriorIfNeeded(state: GameState): void {
    const id = state.activeInterior;
    if (!id) return;
    const f = state.finance;
    const key = `${state.lang}_${id}_${state.stateVersion}_${state.timeOfDay}_${state.weather}_${Math.round(state.activeBike.condition)}_${Math.round(state.activeBike.fuel)}`;
    if (key === this.lastInteriorRenderKey) return;
    this.lastInteriorRenderKey = key;

    const dict = t(state.lang);
    this.interiorTitle.textContent = dict.interiorNames[id];
    this.interiorAtmos.textContent = `${dict.dayLabel} ${state.career.day} · ${dict.timeOfDay[state.timeOfDay]} · ${dict.weather[state.weather]}`;
    document.getElementById('btn-interior-exit')!.textContent = dict.exitInteriorBtn;
    this.btnInteriorToggle.textContent = this.interiorCollapsed ? dict.interiorPanelShow : dict.interiorPanelHide;

    let body = `<div class="p-sub">${dict.interiorDesc[id]}</div>`;
    body += `<div class="p-card"><div class="p-row"><span>${dict.personalAccount}</span><strong class="p-money">₺${Math.round(f.personalCash + f.personalBank).toLocaleString('tr-TR')}</strong></div><div class="p-row" style="margin-top:4px"><span>${dict.companyAccount}</span><strong style="color:#38bdf8">₺${Math.round(f.companyBank).toLocaleString('tr-TR')}</strong></div></div>`;

    const biz = f.businesses.find((b) => b.type === id);
    if (biz) {
      const upgCost = Math.round(biz.purchaseCost * 0.45 * biz.level);
      body += `
        <div class="p-card">
          <div class="p-row">
            <strong>${dict.businessNames[biz.type]}</strong>
            <span>${biz.owned ? `${dict.levelShort}${biz.level}/5 · +₺${biz.dailyIncome * biz.level}` : `₺${biz.purchaseCost.toLocaleString('tr-TR')}`}</span>
          </div>
          <div class="p-actions">
            ${
              !biz.owned
                ? `<button class="p-btn p-btn-primary" data-act="buy-biz" data-id="${biz.id}">${dict.buyBusinessBtn}</button>`
                : `
                  <button class="p-btn p-btn-primary" data-act="manage-biz" data-id="${biz.id}" ${biz.managedToday ? 'disabled' : ''}>${dict.manageTodayBtn}</button>
                  <button class="p-btn" data-act="upg-biz" data-id="${biz.id}" ${biz.level >= 5 ? 'disabled' : ''}>${dict.upgradeBizBtn} (₺${upgCost.toLocaleString('tr-TR')})</button>
                  ${!biz.managerHired ? `<button class="p-btn" data-act="hire-mgr" data-id="${biz.id}">${dict.hireManagerBtn}</button>` : `<span class="badge badge-blue">${dict.managerActiveBadge}</span>`}
                `
            }
          </div>
        </div>
      `;
    }

    if (id === 'home') {
      const tierCost = f.phoneTier === 1 ? 2000 : f.phoneTier === 2 ? 5000 : 0;
      body += `
        <div class="p-actions">
          <button class="p-btn p-btn-gold" data-act="advance-day">${dict.advanceDayBtn}</button>
          ${tierCost > 0 ? `<button class="p-btn p-btn-primary" data-act="upg-phone">${dict.phoneUpgradeBtn} (₺${tierCost.toLocaleString('tr-TR')})</button>` : ''}
          ${state.career.insuranceTier < 3 ? `<button class="p-btn" data-act="upg-ins">${dict.upgradeInsuranceBtn}</button>` : ''}
          <button class="p-btn" data-act="manual-save">${dict.saveNowBtn}</button>
        </div>
      `;
    } else if (id === 'office') {
      body += `
        <div class="p-actions">
          <button class="p-btn" data-act="comp-to">${dict.toCompanyBtn}</button>
          <button class="p-btn" data-act="comp-from">${dict.fromCompanyBtn}</button>
          <button class="p-btn p-btn-primary" data-act="hire-fleet">${dict.hireCourierBtn}</button>
          <button class="p-btn p-btn-gold" data-act="advance-day">${dict.advanceDayBtn}</button>
        </div>
      `;
    } else if (id === 'service') {
      body += `
        <div class="p-card">
          <strong>🎨 ${dict.secCosmetics}</strong>
          ${this.renderCosmeticRows(state)}
        </div>
        <div class="p-actions">
          <button class="p-btn p-btn-primary" data-act="refuel">${dict.refuelBtn}</button>
          <button class="p-btn p-btn-gold" data-act="repair">${dict.repairBtn}</button>
        </div>
      `;
    } else if (id === 'wash') {
      body += `
        <div class="p-actions">
          <button class="p-btn p-btn-primary" data-act="wash-bike">${dict.washBikeBtn}</button>
        </div>
      `;
    } else if (id === 'rental') {
      const spare = Math.max(0, state.garageBikes.length - 1);
      body += `<div class="p-card"><div class="p-sub">${dict.spareBikesRented}: ${spare} · ${dict.todaysRental}: ₺${f.rentalRevenueToday}</div></div>`;
    }

    this.interiorBody.innerHTML = body;
  }

  private renderPhoneIfNeeded(state: GameState, events: StreetEventState[]): void {
    const unread = getUnreadMessageCount(state);
    const ms = state.mobileSettings;
    const renderKey = `${state.screen}_${state.lang}_${state.phoneTab}_${state.stateVersion}_${unread}_${this.musicEnabled}_${this.musicVolPct}_${Math.round(state.activeBike.fuel)}_${Math.round(state.activeBike.condition)}_${ms.touchMode}_${ms.steeringType}`;
    if (renderKey === this.lastPhoneRenderKey) return;
    this.lastPhoneRenderKey = renderKey;

    const dict = t(state.lang);
    document.getElementById('btn-phone-close')!.textContent = dict.closePhone;

    const tabs: Array<{ id: PhoneTab; label: string }> =
      state.screen === 'title'
        ? [{ id: 'settings', label: `⚙️ ${dict.tabSettings}` }]
        : [
            { id: 'orders', label: dict.tabOrders },
            { id: 'navigation', label: dict.tabNav },
            { id: 'messages', label: unread > 0 ? `${dict.tabMessages} (${unread})` : dict.tabMessages },
            { id: 'finance', label: dict.tabFinance },
            { id: 'garage', label: dict.tabGarage },
            { id: 'home', label: dict.tabHome },
            { id: 'career', label: dict.tabCareer },
            { id: 'settings', label: `⚙️ ${dict.tabSettings}` },
          ];
    this.phoneTabsEl.innerHTML = tabs
      .map(
        (tb) =>
          `<button class="phone-tab ${state.phoneTab === tb.id ? 'active' : ''}" data-act="tab" data-id="${tb.id}">${tb.label}</button>`
      )
      .join('');

    if (state.phoneTab === 'settings') {
      this.renderSettingsTab(state);
    } else if (state.phoneTab === 'orders') {
      this.renderOrdersTab(state);
    } else if (state.phoneTab === 'navigation') {
      this.renderNavTab(state, events);
    } else if (state.phoneTab === 'messages') {
      this.renderMessagesTab(state);
    } else if (state.phoneTab === 'finance') {
      this.renderFinanceTab(state);
    } else if (state.phoneTab === 'garage') {
      this.renderGarageTab(state);
    } else if (state.phoneTab === 'home') {
      this.renderHomeTab(state);
    } else {
      this.renderCareerTab(state, events);
    }
  }

  private renderSettingsTab(state: GameState): void {
    const dict = t(state.lang);
    const ms = state.mobileSettings;

    this.phoneBody.innerHTML = `
      <h4 class="p-sec-title">📱 ${dict.secMobileSettings}</h4>

      <div class="p-card setting-group">
        <strong>${dict.settingTouchControls}</strong>
        <div class="p-muted">${dict.settingTouchDesc}</div>
        <div class="setting-seg-row">
          <button class="setting-seg-btn ${ms.touchMode === 'auto' ? 'active' : ''}" data-act="set-touch-mode" data-id="auto">${dict.touchAuto}</button>
          <button class="setting-seg-btn ${ms.touchMode === 'on' ? 'active' : ''}" data-act="set-touch-mode" data-id="on">${dict.touchOn}</button>
          <button class="setting-seg-btn ${ms.touchMode === 'off' ? 'active' : ''}" data-act="set-touch-mode" data-id="off">${dict.touchOff}</button>
        </div>
      </div>

      <div class="p-card setting-group">
        <strong>${dict.settingSteerType}</strong>
        <div class="p-muted">${dict.settingSteerDesc}</div>
        <div class="setting-seg-row">
          <button class="setting-seg-btn ${ms.steeringType === 'buttons' ? 'active' : ''}" data-act="set-steer-type" data-id="buttons">◀ ▶ ${dict.steerButtons}</button>
          <button class="setting-seg-btn ${ms.steeringType === 'joystick' ? 'active' : ''}" data-act="set-steer-type" data-id="joystick">🕹️ ${dict.steerJoystick}</button>
        </div>
      </div>

      <div class="p-card setting-group">
        <div class="p-row">
          <strong>${dict.settingSensitivity}</strong>
          <span id="setting-val-sensitivity" class="setting-val">${Math.round(ms.sensitivity * 100)}%</span>
        </div>
        <div class="p-muted">${dict.settingSensitivityDesc}</div>
        <div class="setting-slider-row">
          <input class="setting-range" type="range" min="0.5" max="2.0" step="0.05" value="${ms.sensitivity}" data-setting="sensitivity" />
        </div>
      </div>

      <div class="p-card setting-group">
        <div class="p-row">
          <strong>${dict.settingBtnSize}</strong>
          <span id="setting-val-buttonSize" class="setting-val">${Math.round(ms.buttonSize * 100)}%</span>
        </div>
        <div class="p-muted">${dict.settingBtnSizeDesc}</div>
        <div class="setting-slider-row">
          <input class="setting-range" type="range" min="0.8" max="1.35" step="0.05" value="${ms.buttonSize}" data-setting="buttonSize" />
        </div>
      </div>

      <div class="p-card setting-group">
        <div class="p-row">
          <strong>${dict.settingBtnOpacity}</strong>
          <span id="setting-val-buttonOpacity" class="setting-val">${Math.round(ms.buttonOpacity * 100)}%</span>
        </div>
        <div class="p-muted">${dict.settingBtnOpacityDesc}</div>
        <div class="setting-slider-row">
          <input class="setting-range" type="range" min="0.35" max="1.0" step="0.05" value="${ms.buttonOpacity}" data-setting="buttonOpacity" />
        </div>
      </div>

      <div class="p-card">
        <div class="p-actions" style="margin-top:0">
          <button class="p-btn p-btn-gold" data-act="reset-mobile-settings">↺ ${dict.settingResetDefaults}</button>
          <button class="p-btn" data-act="toggle-music">🎵 ${this.musicEnabled ? dict.musicOn : dict.musicOff}</button>
          <button class="p-btn" data-act="cycle-music-vol">🔊 ${dict.musicVolume}: %${this.musicVolPct}</button>
        </div>
      </div>
    `;
  }

  private renderNavTab(state: GameState, events: StreetEventState[]): void {
    const dict = t(state.lang);
    const obj = getActiveObjectivePoint(state);
    const nearEv = isIncidentNearRoute(state, events, obj);

    this.phoneBody.innerHTML = `
      <div class="p-card ${nearEv ? 'p-card-highlight' : ''}">
        <strong>🧭 ${dict.secNavigation}</strong>
        <div class="p-sub">${dict.atmosphereNote[state.timeOfDay]} · ${dict.weather[state.weather]}</div>
        ${
          obj
            ? `<div class="p-sub">${dict.activeTarget}: <strong>${obj.label}</strong> (${Math.round(Math.hypot(obj.x - state.player.x, obj.z - state.player.z))}m)</div>`
            : `<div class="p-sub">${dict.noOrder}</div>`
        }
        ${
          nearEv
            ? `<div class="p-warn">⚠ ${dict.incidents[nearEv.kind]} (${dict.districts[nearEv.district]}) — ${dict.incidentPhases[nearEv.phase]} · ${dict.warnDetour}</div>`
            : ''
        }
      </div>

      <h4 class="p-sec-title">${dict.secInteriors}</h4>
      <div class="p-card">
        ${INTERIOR_VENUES.map(
          (v) => `
          <div class="p-row p-part-row">
            <span>${dict.interiorNames[v.id]} (${dict.districts[v.district]})</span>
            <button class="p-btn p-btn-primary" data-act="enter-interior" data-id="${v.id}">${dict.enterInteriorBtn}</button>
          </div>
        `
        ).join('')}
      </div>

      <h4 class="p-sec-title">${dict.secIncidents}</h4>
      <div class="p-card">
        ${events
          .map(
            (ev) => `
          <div class="p-row p-part-row">
            <span>${dict.incidents[ev.kind]} · ${dict.districts[ev.district]}</span>
            <span class="badge ${ev.phase === 'open' || ev.helped ? 'badge-blue' : 'badge-red'}">${ev.kind === 'crash' ? dict.incidentPhases[ev.phase] : ev.helped ? dict.doneBadge : dict.activeBadge}</span>
          </div>
        `
          )
          .join('')}
      </div>
    `;
  }

  private renderMessagesTab(state: GameState): void {
    const dict = t(state.lang);
    this.phoneBody.innerHTML = `
      <h4 class="p-sec-title">💬 ${dict.secMessages}</h4>
      ${state.messages
        .map(
          (m) => `
        <div class="p-card ${m.tone === 'warn' ? 'p-card-highlight' : ''}">
          <div class="p-row">
            <strong>${state.lang === 'tr' ? m.senderTr : m.senderEn}</strong>
            <span class="p-muted">${dict.dayLabel} ${m.day}</span>
          </div>
          <div class="p-sub">${state.lang === 'tr' ? m.bodyTr : m.bodyEn}</div>
        </div>
      `
        )
        .join('')}
    `;
  }

  private renderOrdersTab(state: GameState): void {
    const dict = t(state.lang);
    let html = '';
    if (state.activeOrder) {
      const o = state.activeOrder;
      html += `
        <div class="p-card p-card-highlight">
          <div class="p-row">
            <strong>${o.id} · ${dict.orderTypes[o.type]}</strong>
            <button class="p-btn p-btn-danger" data-act="cancel-order">${dict.cancelOrder}</button>
          </div>
          <div class="p-sub">${o.customerName} · ${dict.pickupPhase}: ${state.lang === 'tr' ? o.pickup.labelTr : o.pickup.labelEn}</div>
          <div class="p-sub">${dict.dropoffPhase}: ${o.dropoffs.map((d) => (state.lang === 'tr' ? d.labelTr : d.labelEn)).join(' → ')}</div>
        </div>
      `;
    }

    html += state.availableOrders
      .map((o) => {
        const pay = Math.round(o.basePay * o.surgeMult + o.weatherBonus);
        return `
          <div class="p-card">
            <div class="p-row">
              <div>
                <span class="badge badge-amber">${dict.orderTypes[o.type]}</span>
                ${o.isVip ? `<span class="badge badge-gold">${dict.vipTag}</span>` : ''}
                ${o.surgeMult > 1.15 ? `<span class="badge badge-blue">x${o.surgeMult}</span>` : ''}
              </div>
              <strong class="p-money">₺${pay}</strong>
            </div>
            <div class="p-sub">📦 ${state.lang === 'tr' ? o.pickup.labelTr : o.pickup.labelEn} (${dict.districts[o.pickup.district]})</div>
            <div class="p-sub">📍 ${o.dropoffs.map((d) => (state.lang === 'tr' ? d.labelTr : d.labelEn)).join(' → ')}</div>
            <div class="p-row" style="margin-top:8px">
              <span class="p-muted">⏱ ${o.timeLimitSec}s · ${o.customerName}</span>
              <button class="p-btn p-btn-primary" data-act="accept-order" data-id="${o.id}" ${state.activeOrder ? 'disabled' : ''}>${dict.acceptOrder}</button>
            </div>
          </div>
        `;
      })
      .join('');

    this.phoneBody.innerHTML = html;
  }

  private renderFinanceTab(state: GameState): void {
    const dict = t(state.lang);
    const f = state.finance;
    const insRate = Math.round(getInsuranceCoverageRate(state.career.insuranceTier) * 100);
    const insCost = state.career.insuranceTier === 1 ? 2500 : state.career.insuranceTier === 2 ? 5500 : 0;

    this.phoneBody.innerHTML = `
      <div class="p-grid-2">
        <div class="p-card">
          <div class="p-muted">${dict.personalAccount}</div>
          <div class="p-big">₺${Math.round(f.personalCash).toLocaleString('tr-TR')} <small>${dict.cashLabel}</small></div>
          <div class="p-sub">${dict.bankLabel}: ₺${Math.round(f.personalBank).toLocaleString('tr-TR')} · ${dict.insuranceLabel}: %${insRate}</div>
          ${f.unpaidDebt > 0 ? `<div class="p-warn">${dict.debtLabel}: ₺${Math.round(f.unpaidDebt).toLocaleString('tr-TR')}</div>` : ''}
          <div class="p-actions">
            <button class="p-btn" data-act="bank-dep">${dict.bankDeposit}</button>
            <button class="p-btn" data-act="bank-wd">${dict.bankWithdraw}</button>
            <button class="p-btn" data-act="term-dep">${dict.termDepositBtn}</button>
            ${insCost > 0 ? `<button class="p-btn" data-act="upg-ins">${dict.upgradeInsuranceBtn} (₺${insCost.toLocaleString('tr-TR')})</button>` : ''}
            ${f.unpaidDebt > 0 ? `<button class="p-btn p-btn-danger" data-act="pay-debt">${dict.payDebtBtn}</button>` : ''}
          </div>
        </div>
        <div class="p-card">
          <div class="p-muted">${dict.companyAccount}</div>
          <div class="p-big">₺${Math.round(f.companyBank).toLocaleString('tr-TR')}</div>
          <div class="p-sub">${dict.fleetLabel}: ${f.fleet.length} · ${dict.depositsLabel}: ${f.termDeposits.length}</div>
          <div class="p-sub">${f.loan.active ? `${dict.loanRemainingLabel}: ₺${Math.round(f.loan.remainingRepayment).toLocaleString('tr-TR')} (${f.loan.shiftsLeft} ${dict.shiftsLeftLabel})` : dict.noActiveLoan}</div>
          <div class="p-actions">
            <button class="p-btn" data-act="comp-to">${dict.toCompanyBtn}</button>
            <button class="p-btn" data-act="comp-from">${dict.fromCompanyBtn}</button>
            ${!f.loan.active ? `<button class="p-btn p-btn-primary" data-act="take-loan">${dict.takeLoanBtn}</button>` : `<button class="p-btn" data-act="repay-loan">${dict.repayLoanBtn}</button>`}
            <button class="p-btn" data-act="hire-fleet">${dict.hireCourierBtn}</button>
            <button class="p-btn p-btn-gold" data-act="advance-day">${dict.advanceDayBtn}</button>
          </div>
        </div>
      </div>

      <h4 class="p-sec-title">${dict.secInvestments}</h4>
      <div class="p-card">
        ${f.investments
          .map((inv) => {
            const diff = inv.unitPrice - inv.prevPrice;
            const pct = inv.prevPrice > 0 ? ((diff / inv.prevPrice) * 100).toFixed(1) : '0.0';
            return `
              <div class="p-row p-part-row">
                <div>
                  <strong>${inv.symbol}</strong> · ${state.lang === 'tr' ? inv.nameTr : inv.nameEn}
                  <div class="p-muted">₺${inv.unitPrice} (<span style="color:${diff >= 0 ? '#4ade80' : '#f87171'}">${diff >= 0 ? '+' : ''}${pct}%</span>) · ${dict.unitsLabel}: <strong>${inv.units}</strong></div>
                </div>
                <div class="p-actions" style="margin-top:0">
                  <button class="p-btn p-btn-primary" data-act="inv-buy" data-id="${inv.id}">${dict.buyAssetBtn}</button>
                  <button class="p-btn" data-act="inv-sell" data-id="${inv.id}" ${inv.units <= 0 ? 'disabled' : ''}>${dict.sellAssetBtn}</button>
                </div>
              </div>
            `;
          })
          .join('')}
      </div>

      <h4 class="p-sec-title">${dict.secRealEstate}</h4>
      <div class="p-card">
        ${f.properties
          .map(
            (pr) => `
          <div class="p-row p-part-row">
            <div>
              <strong>${state.lang === 'tr' ? pr.nameTr : pr.nameEn}</strong> (${dict.districts[pr.district]})
              <div class="p-muted">+₺${pr.dailyRent}/${dict.rentPerDay}</div>
            </div>
            ${
              pr.owned
                ? `<span class="badge badge-gold">${dict.ownedBadge}</span>`
                : `<button class="p-btn p-btn-primary" data-act="buy-prop" data-id="${pr.id}">${dict.buyPropertyBtn} (₺${pr.purchaseCost.toLocaleString('tr-TR')})</button>`
            }
          </div>
        `
          )
          .join('')}
      </div>

      <h4 class="p-sec-title">${dict.secBusinesses}</h4>
      ${f.businesses
        .map((b) => {
          const upgCost = Math.round(b.purchaseCost * 0.45 * b.level);
          return `
          <div class="p-card">
            <div class="p-row">
              <strong>${dict.businessNames[b.type]} (${dict.districts[b.district]})</strong>
              <span>${b.owned ? `${dict.levelShort}${b.level}/5 · +₺${b.dailyIncome * b.level}/${dict.dayUnit}` : `₺${b.purchaseCost.toLocaleString('tr-TR')}`}</span>
            </div>
            <div class="p-actions">
              ${
                !b.owned
                  ? `<button class="p-btn p-btn-primary" data-act="buy-biz" data-id="${b.id}">${dict.buyBusinessBtn}</button>`
                  : `
                    <button class="p-btn" data-act="manage-biz" data-id="${b.id}" ${b.managedToday ? 'disabled' : ''}>${dict.manageTodayBtn}</button>
                    <button class="p-btn" data-act="upg-biz" data-id="${b.id}" ${b.level >= 5 ? 'disabled' : ''}>${dict.upgradeBizBtn} (₺${upgCost.toLocaleString('tr-TR')})</button>
                    ${!b.managerHired ? `<button class="p-btn" data-act="hire-mgr" data-id="${b.id}">${dict.hireManagerBtn}</button>` : `<span class="badge badge-blue">${dict.managerActiveBadge}</span>`}
                  `
              }
              <button class="p-btn" data-act="enter-interior" data-id="${b.type}">${dict.enterInteriorBtn}</button>
            </div>
          </div>
        `;
        })
        .join('')}
    `;
  }

  private renderGarageTab(state: GameState): void {
    const dict = t(state.lang);
    const b = state.activeBike;
    const partNames: Array<{ key: keyof BikeParts; tr: string; en: string }> = [
      { key: 'tires', tr: 'Lastikler (Yol Tutuş)', en: 'Tires (Wet/Snow Grip)' },
      { key: 'brakes', tr: 'Fren Sistemi', en: 'Brake System' },
      { key: 'suspension', tr: 'Süspansiyon', en: 'Suspension' },
      { key: 'exhaust', tr: 'Egzoz & Motor', en: 'Exhaust & Engine' },
      { key: 'fuelSystem', tr: 'Yakıt Sistemi', en: 'Fuel Efficiency' },
    ];
    const boxCost = b.boxTier === 1 ? 1400 : b.boxTier === 2 ? 2800 : 0;
    const helmetCost = b.helmetTier === 1 ? 1400 : b.helmetTier === 2 ? 2800 : 0;

    this.phoneBody.innerHTML = `
      <div class="p-card">
        <div class="p-row">
          <strong>🏍️ ${b.name} (${b.bikeClass})</strong>
          <span>${Math.round(b.km)} km · ${dict.condLabel}: ${Math.round(b.condition)}%</span>
        </div>
        <div class="p-actions">
          <button class="p-btn p-btn-primary" data-act="refuel">${dict.refuelBtn}</button>
          <button class="p-btn" data-act="repair">${dict.repairBtn}</button>
          <button class="p-btn" data-act="wash-bike">${dict.washBikeBtn}</button>
          <button class="p-btn p-btn-gold" data-act="roadside-assist">🛟 ${dict.roadsideAssistBtn}</button>
        </div>
      </div>

      <h4 class="p-sec-title">🎨 ${dict.secCosmetics}</h4>
      <div class="p-card">
        ${this.renderCosmeticRows(state)}
      </div>

      <h4 class="p-sec-title">🎒 ${dict.secGear}</h4>
      <div class="p-card">
        <div class="p-row p-part-row">
          <span>${dict.boxTierLabel} · <strong>${dict.levelShort}${b.boxTier}/3</strong></span>
          <button class="p-btn" data-act="upg-gear" data-id="boxTier" ${b.boxTier >= 3 ? 'disabled' : ''}>${b.boxTier >= 3 ? 'MAX' : `${dict.upgradeBoxBtn} (₺${boxCost.toLocaleString('tr-TR')})`}</button>
        </div>
        <div class="p-row p-part-row">
          <span>${dict.helmetTierLabel} · <strong>${dict.levelShort}${b.helmetTier}/3</strong></span>
          <button class="p-btn" data-act="upg-gear" data-id="helmetTier" ${b.helmetTier >= 3 ? 'disabled' : ''}>${b.helmetTier >= 3 ? 'MAX' : `${dict.upgradeHelmetBtn} (₺${helmetCost.toLocaleString('tr-TR')})`}</button>
        </div>
      </div>

      <h4 class="p-sec-title">${dict.secParts}</h4>
      <div class="p-card">
        ${partNames
          .map((pn) => {
            const lvl = b.parts[pn.key];
            const cost = lvl * 950;
            return `
              <div class="p-row p-part-row">
                <span>${state.lang === 'tr' ? pn.tr : pn.en} · <strong>${dict.levelShort}${lvl}/5</strong></span>
                <button class="p-btn" data-act="upg-part" data-id="${pn.key}" ${lvl >= 5 ? 'disabled' : ''}>${lvl >= 5 ? 'MAX' : `${dict.upgradePart} (₺${cost})`}</button>
              </div>
            `;
          })
          .join('')}
      </div>

      <h4 class="p-sec-title">${dict.secMyBikes} (${state.garageBikes.length})</h4>
      <div class="p-card">
        ${state.garageBikes
          .map(
            (gb) => `
            <div class="p-row p-part-row">
              <span>${gb.name} (${gb.bikeClass}) · ${Math.round(gb.km)} km</span>
              <button class="p-btn" data-act="switch-bike" data-id="${gb.id}" ${gb.id === b.id ? 'disabled' : ''}>${gb.id === b.id ? dict.activeBadge : dict.switchBikeBtn}</button>
            </div>
          `
          )
          .join('')}
      </div>

      <h4 class="p-sec-title">${dict.secUsedMarket}</h4>
      ${state.usedMarket
        .map(
          (u) => `
          <div class="p-card">
            <div class="p-row">
              <strong>${u.name} (${u.bikeClass})</strong>
              <strong class="p-money">₺${u.askingPrice.toLocaleString('tr-TR')}</strong>
            </div>
            <div class="p-sub">${
              u.inspected
                ? `✅ ${u.km.toLocaleString('tr-TR')} km · ${dict.inspectedSummary}: %${u.condition} · ${dict.accidentCountLabel}: ${u.accidentCount}`
                : `❓ ${dict.uninspectedHint}`
            }</div>
            <div class="p-actions">
              ${!u.inspected ? `<button class="p-btn" data-act="inspect-used" data-id="${u.id}">${dict.inspectBtn}</button>` : ''}
              <button class="p-btn" data-act="haggle-used" data-id="${u.id}" ${u.haggleAttempts >= 3 ? 'disabled' : ''}>${dict.haggleBtn} (${3 - u.haggleAttempts})</button>
              <button class="p-btn p-btn-primary" data-act="buy-used" data-id="${u.id}">${dict.buyBikeBtn}</button>
            </div>
          </div>
        `
        )
        .join('')}
    `;
  }

  private renderHomeTab(state: GameState): void {
    const dict = t(state.lang);
    const tierCost = state.finance.phoneTier === 1 ? 2000 : state.finance.phoneTier === 2 ? 5000 : 0;
    const tierName = dict.phoneTierNames[Math.min(2, Math.max(0, state.finance.phoneTier - 1))];

    this.phoneBody.innerHTML = `
      <div class="p-card">
        <strong>🏠 ${dict.interiorNames.home}</strong>
        <div class="p-sub">${dict.atmosphereNote[state.timeOfDay]}</div>
        <div class="p-sub">${dict.phoneTierLabel}: <strong>${tierName} (${state.finance.phoneTier}/3)</strong></div>
        <div class="p-sub">${dict.discoveredDistrictsLabel}: ${state.career.discoveredDistricts.map((d) => dict.districts[d]).join(', ')} (${state.career.discoveredDistricts.length}/4)</div>
        <div class="p-actions">
          <button class="p-btn p-btn-gold" data-act="enter-interior" data-id="home">${dict.enterInteriorBtn}</button>
          <button class="p-btn" data-act="enter-interior" data-id="office">${dict.interiorNames.office}</button>
          ${tierCost > 0 ? `<button class="p-btn p-btn-primary" data-act="upg-phone">${dict.phoneUpgradeBtn} (₺${tierCost.toLocaleString('tr-TR')})</button>` : `<span class="badge badge-gold">${dict.premiumPhoneBadge}</span>`}
          <button class="p-btn" data-act="toggle-music">🎵 ${this.musicEnabled ? dict.musicOn : dict.musicOff}</button>
          <button class="p-btn" data-act="cycle-music-vol">🔊 ${dict.musicVolume}: %${this.musicVolPct}</button>
        </div>
      </div>

      <h4 class="p-sec-title">🛡️ ${dict.secSaveSystem}</h4>
      <div class="p-card">
        <div class="p-actions" style="margin-top:0">
          <button class="p-btn p-btn-primary" data-act="manual-save">💾 ${dict.saveNowBtn}</button>
          <button class="p-btn" data-act="create-archive">📦 ${dict.backupArchiveBtn}</button>
          <button class="p-btn" data-act="restore-archive">♻️ ${dict.restoreArchiveBtn}</button>
          <button class="p-btn" data-act="export-report">🧾 ${dict.exportReportBtn}</button>
          <button class="p-btn p-btn-gold" data-act="roadside-assist">🛟 ${dict.roadsideAssistBtn}</button>
        </div>
      </div>

      <h4 class="p-sec-title">${dict.secTransactions}</h4>
      <div class="p-card">
        ${state.finance.transactions
          .slice(0, 8)
          .map(
            (tx) => `
            <div class="p-row p-part-row">
              <span>${dict.dayShort}${tx.day} · ${state.lang === 'tr' ? tx.labelTr : tx.labelEn}</span>
              <strong style="color:${tx.amount >= 0 ? '#4ade80' : '#f87171'}">${tx.amount >= 0 ? '+' : ''}₺${tx.amount}</strong>
            </div>
          `
          )
          .join('')}
      </div>
    `;
  }

  private renderCareerTab(state: GameState, events: StreetEventState[]): void {
    const dict = t(state.lang);
    const c = state.career;
    const avgStar =
      c.ratings.length > 0
        ? (c.ratings.reduce((a, r) => a + r.stars, 0) / c.ratings.length).toFixed(1)
        : '5.0';
    const insRate = Math.round(getInsuranceCoverageRate(c.insuranceTier) * 100);

    this.phoneBody.innerHTML = `
      <div class="p-grid-2">
        <div class="p-card">
          <div class="p-muted">${dict.secDeliveries}</div>
          <div class="p-big">${c.deliveriesCompleted}</div>
          <div class="p-sub">⭐ ${dict.avgRatingLabel}: ${avgStar} · ${dict.tipsLabel}: ₺${Math.round(c.totalTips)}</div>
          <div class="p-sub">${dict.reputationLabel}: <strong>${c.reputation}/100</strong> · ${dict.violationsLabel}: <strong>${c.violations}</strong></div>
        </div>
        <div class="p-card">
          <div class="p-muted">${dict.secUnion}</div>
          <div class="p-big">${c.unionPoints} pts</div>
          <div class="p-sub">${dict.helpedLabel}: ${c.strandedHelped} · ${dict.totalKmLabel}: ${c.totalKm.toFixed(1)} km</div>
          <div class="p-sub">${dict.insuranceLabel}: <strong>${c.insuranceTier}/3 (%${insRate})</strong></div>
        </div>
      </div>

      <h4 class="p-sec-title">${dict.secIncidents}</h4>
      <div class="p-card">
        ${events
          .map(
            (ev) => `
            <div class="p-row p-part-row">
              <span>${dict.incidents[ev.kind]} · ${dict.districts[ev.district]}</span>
              <span class="badge ${ev.helped || ev.phase === 'open' ? 'badge-blue' : 'badge-amber'}">${ev.kind === 'crash' ? dict.incidentPhases[ev.phase] : ev.helped ? dict.doneBadge : dict.activeBadge}</span>
            </div>
          `
          )
          .join('')}
      </div>

      <h4 class="p-sec-title">${dict.secRatings}</h4>
      <div class="p-card">
        ${c.ratings
          .slice(0, 4)
          .map(
            (r) => `
            <div class="p-sub">⭐${r.stars} (+₺${r.tip}) — "${state.lang === 'tr' ? r.commentTr : r.commentEn}"</div>
          `
          )
          .join('')}
      </div>

      ${
        c.accidents.length > 0
          ? `
        <h4 class="p-sec-title">${dict.secAccidents} (${c.accidents.length})</h4>
        <div class="p-card">
          ${c.accidents
            .slice(0, 5)
            .map(
              (a) =>
                `<div class="p-sub">${dict.dayShort}${a.day} · ${dict.districts[a.district]} · ${dict.damageLabel} ₺${a.repairCost} · ${dict.medicalLabel} ₺${a.medicalCost} · ${dict.insuranceLabel} -₺${a.insuranceCovered} · ${dict.fineLabel} ₺${a.fine} · ${dict.outOfPocketLabel} ₺${a.outOfPocket}</div>`
            )
            .join('')}
        </div>
      `
          : ''
      }
    `;
  }
}
