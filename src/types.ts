export type Lang = 'tr' | 'en';
export type DistrictId = 'fatih' | 'besiktas' | 'kadikoy' | 'uskudar';
export type WeatherType = 'clear' | 'rainy' | 'foggy' | 'snowy';
export type TimeOfDay = 'morning' | 'noon' | 'evening' | 'night';
export type BikeClass = '50cc' | '125cc' | '250cc';
export type CameraMode = 'third' | 'first';
export type OrderType = 'express' | 'fragile' | 'hot_food' | 'multi_drop' | 'pharmacy_urgent';
export type PhoneTab = 'home' | 'navigation' | 'messages' | 'orders' | 'finance' | 'garage' | 'career' | 'settings';
export type BusinessType = 'cafe' | 'grocery' | 'service' | 'wash' | 'rental';
export type InteriorId = 'home' | 'office' | 'cafe' | 'grocery' | 'service' | 'rental' | 'wash';
export type IncidentKind = 'crash' | 'roadwork' | 'checkpoint' | 'stranded_courier';
export type IncidentPhase = 'crash' | 'response' | 'secure' | 'removal' | 'cleanup' | 'open';
export type TouchControlsMode = 'auto' | 'on' | 'off';
export type TouchSteeringType = 'buttons' | 'joystick';

export interface MobileSettings {
  touchMode: TouchControlsMode;
  steeringType: TouchSteeringType;
  sensitivity: number;    // 0.5 - 2.0
  buttonSize: number;     // 0.8 - 1.35
  buttonOpacity: number;  // 0.35 - 1.0
}

export interface Vec2 {
  x: number;
  z: number;
}

export interface BikeParts {
  tires: number;      // 1-5
  brakes: number;     // 1-5
  suspension: number; // 1-5
  exhaust: number;    // 1-5
  fuelSystem: number; // 1-5
}

export interface BikeCosmetics {
  color: string;
  rimColor: string;
  seatColor: string;
  bagColor: string;
}

export interface BikeState extends BikeCosmetics {
  id: string;
  name: string;
  bikeClass: BikeClass;
  boxTier: number;       // 1-3 (affects multi-drop & thermal quality retention + 3D box visual)
  helmetTier: number;    // 1-3 (reduces injury/medical & accident penalty + 3D helmet tint)
  parts: BikeParts;
  km: number;
  fuel: number;          // 0-100
  condition: number;     // 0-100
  accidentCount: number;
}

export interface UsedBikeListing {
  id: string;
  name: string;
  bikeClass: BikeClass;
  color: string;
  rimColor?: string;
  seatColor?: string;
  bagColor?: string;
  askingPrice: number;
  minPrice: number;
  km: number;
  condition: number;
  accidentCount: number;
  parts: BikeParts;
  inspected: boolean;
  haggleAttempts: number;
  sellerMood: number; // 0-100
}

export interface OrderStop {
  labelTr: string;
  labelEn: string;
  district: DistrictId;
  x: number;
  z: number;
  completed: boolean;
}

export interface Order {
  id: string;
  type: OrderType;
  customerName: string;
  isVip: boolean;
  pickup: OrderStop;
  dropoffs: OrderStop[];
  basePay: number;
  surgeMult: number;
  weatherBonus: number;
  tipEstimate: number;
  timeLimitSec: number;
  remainingSec: number;
  quality: number; // 0-100
  status: 'available' | 'picked_up' | 'delivering' | 'completed' | 'failed';
  expiresInSec: number;
  delayNotified?: boolean;
}

export interface BusinessState {
  id: string;
  type: BusinessType;
  district: DistrictId;
  owned: boolean;
  level: number;
  purchaseCost: number;
  dailyIncome: number;
  dailyUpkeep: number;
  managerHired: boolean;
  managedToday: boolean;
  x: number;
  z: number;
}

export interface TermDeposit {
  id: string;
  principal: number;
  rate: number;
  daysLeft: number;
  totalDays: number;
}

export interface InvestmentPosition {
  id: string;
  symbol: string;
  nameTr: string;
  nameEn: string;
  unitPrice: number;
  prevPrice: number;
  units: number;
}

export interface RealEstateAsset {
  id: string;
  nameTr: string;
  nameEn: string;
  district: DistrictId;
  purchaseCost: number;
  dailyRent: number;
  owned: boolean;
}

export interface CompanyLoan {
  active: boolean;
  principal: number;
  totalRepayment: number;
  remainingRepayment: number;
  shiftsLeft: number;
}

export interface FleetCourier {
  id: string;
  name: string;
  bikeClass: BikeClass;
  efficiency: number; // 0.7 - 1.3
  dailyWage: number;
  condition: number;
}

export interface TransactionRecord {
  id: string;
  day: number;
  labelTr: string;
  labelEn: string;
  amount: number;
  account: 'personal' | 'company';
}

export interface AccidentReport {
  id: string;
  day: number;
  district: DistrictId;
  fault: 'player' | 'other' | 'shared';
  repairCost: number;
  medicalCost: number;
  fine: number;
  insuranceCovered: number;
  outOfPocket: number;
  debtAdded: number;
  repLoss: number;
}

export interface CustomerRating {
  id: string;
  stars: number; // 1-5
  tip: number;
  orderType: OrderType;
  commentTr: string;
  commentEn: string;
}

export interface NewsItem {
  id: string;
  day: number;
  titleTr: string;
  titleEn: string;
  effectTr: string;
  effectEn: string;
}

export interface PhoneMessage {
  id: string;
  day: number;
  senderTr: string;
  senderEn: string;
  bodyTr: string;
  bodyEn: string;
  tone: 'info' | 'warn' | 'good';
  unread: boolean;
}

export interface StreetEventState {
  id: string;
  kind: IncidentKind;
  district: DistrictId;
  x: number;
  z: number;
  phase: IncidentPhase;
  phaseTimer: number;
  timer: number;
  helped: boolean;
}

export interface FinanceState {
  personalCash: number;
  personalBank: number;
  companyBank: number;
  unpaidDebt: number;
  dailyIncome: number;
  dailyFuelSpend: number;
  dailyServiceSpend: number;
  dailyOtherSpend: number;
  companyDailyNet: number;
  rentalRevenueToday: number;
  termDeposits: TermDeposit[];
  investments: InvestmentPosition[];
  properties: RealEstateAsset[];
  loan: CompanyLoan;
  phoneTier: number; // 1: Basic, 2: Mid (2000), 3: Premium (5000)
  fleet: FleetCourier[];
  businesses: BusinessState[];
  transactions: TransactionRecord[];
}

export interface CareerState {
  day: number;
  shiftTimeSec: number;
  deliveriesCompleted: number;
  deliveriesFailed: number;
  expressCompleted: number;
  multiDropCompleted: number;
  totalKm: number;
  totalTips: number;
  unionPoints: number;
  reputation: number;     // 0-100
  insuranceTier: number;  // 1-3 (45% / 65% / 85% coverage)
  strandedHelped: number;
  violations: number;
  discoveredDistricts: DistrictId[];
  ratings: CustomerRating[];
  accidents: AccidentReport[];
  news: NewsItem[];
}

export interface PlayerVehicleRuntime {
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;       // m/s
  steerAngle: number;
  leanAngle: number;
  pitchAngle: number;
  slipAmount: number;
  isReversing: boolean;
  isBraking: boolean;
  isBoosting: boolean;
  isPushing: boolean;
  stuckTimer: number;
  district: DistrictId;
}

export interface GameState {
  schemaVersion: number;
  stateVersion: number;
  lang: Lang;
  screen: 'title' | 'playing' | 'gameover';
  weather: WeatherType;
  timeOfDay: TimeOfDay;
  cameraMode: CameraMode;
  muted: boolean;
  phoneOpen: boolean;
  phoneTab: PhoneTab;
  activeInterior: InteriorId | null;
  radioChannel: number; // 0: Boğaz Lo-Fi, 1: İstanbul Akustik, 2: Kapalı
  activeBike: BikeState;
  garageBikes: BikeState[];
  usedMarket: UsedBikeListing[];
  availableOrders: Order[];
  activeOrder: Order | null;
  finance: FinanceState;
  career: CareerState;
  messages: PhoneMessage[];
  player: PlayerVehicleRuntime;
  score: number;
  lives: number;
  districtDemand: Record<DistrictId, number>;
  mobileSettings: MobileSettings;
}

export interface GameHandle {
  state: {
    screen: string;
    score: number;
    lives: number;
    player: PlayerVehicleRuntime;
    cash: number;
    district: DistrictId;
    weather: WeatherType;
    timeOfDay: TimeOfDay;
    cameraMode: CameraMode;
    phoneOpen: boolean;
    activeInterior: InteriorId | null;
    deliveries: number;
    reputation: number;
    fps: number;
    [key: string]: unknown;
  };
  sim(seconds: number): void;
  pause(): void;
  resume(): void;
  setWeather(w: WeatherType): void;
  setTimeOfDay(t: TimeOfDay): void;
  toggleCamera(): void;
  togglePhone(tab?: PhoneTab): void;
  enterInterior(id: InteriorId | null): void;
  teleportToObjective(): void;
}

declare global {
  interface Window {
    game?: GameHandle;
    pillowfort?: {
      storage?: {
        get<T = unknown>(key: string, defaultValue?: T): Promise<T | null>;
        set<T>(key: string, value: T): Promise<T>;
        delete(key: string): Promise<void>;
        clear(): Promise<void>;
        keys(): Promise<string[]>;
        onAutoSave(
          callback: (reason: string) => Record<string, unknown> | unknown | void | Promise<Record<string, unknown> | unknown | void>,
          options?: { intervalMs?: number; key?: string }
        ): () => void;
      };
      gamepad?: {
        setControls(controls: Record<string, unknown> | null): void;
      };
    };
  }
}
