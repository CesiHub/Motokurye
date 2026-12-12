import type {
  GameState,
  BikeState,
  BusinessState,
  UsedBikeListing,
  DistrictId,
  InvestmentPosition,
  RealEstateAsset,
  FinanceState,
  WeatherType,
  TimeOfDay,
  Lang,
  BikeClass,
  AccidentReport,
  MobileSettings,
  TouchControlsMode,
  TouchSteeringType,
} from './types';

export const SAVE_KEY = 'motokurye_istanbul_v2';
export const BACKUP_KEY = 'motokurye_istanbul_v2_backup';
export const ARCHIVE_KEY = 'motokurye_istanbul_v2_archive';

export type AccountBucket = 'personalCash' | 'personalBank' | 'companyBank';

const VALID_LANGS: readonly Lang[] = ['tr', 'en'];
const VALID_WEATHERS: readonly WeatherType[] = ['clear', 'rainy', 'foggy', 'snowy'];
const VALID_TIMES: readonly TimeOfDay[] = ['morning', 'noon', 'evening', 'night'];
const VALID_DISTRICTS: readonly DistrictId[] = ['fatih', 'besiktas', 'kadikoy', 'uskudar'];
const VALID_CLASSES: readonly BikeClass[] = ['50cc', '125cc', '250cc'];
const VALID_TOUCH_MODES: readonly TouchControlsMode[] = ['auto', 'on', 'off'];
const VALID_STEER_TYPES: readonly TouchSteeringType[] = ['buttons', 'joystick'];

export function createDefaultMobileSettings(): MobileSettings {
  return {
    touchMode: 'auto',
    steeringType: 'buttons',
    sensitivity: 1.0,
    buttonSize: 1.0,
    buttonOpacity: 0.85,
  };
}

export function sanitizeMobileSettings(raw: Partial<MobileSettings> | undefined): MobileSettings {
  const d = createDefaultMobileSettings();
  if (!raw || typeof raw !== 'object') return d;
  return {
    touchMode: VALID_TOUCH_MODES.includes(raw.touchMode as TouchControlsMode)
      ? (raw.touchMode as TouchControlsMode)
      : d.touchMode,
    steeringType: VALID_STEER_TYPES.includes(raw.steeringType as TouchSteeringType)
      ? (raw.steeringType as TouchSteeringType)
      : d.steeringType,
    sensitivity: Number.isFinite(raw.sensitivity)
      ? Math.max(0.5, Math.min(2.0, Math.round(raw.sensitivity! * 20) / 20))
      : d.sensitivity,
    buttonSize: Number.isFinite(raw.buttonSize)
      ? Math.max(0.8, Math.min(1.35, Math.round(raw.buttonSize! * 20) / 20))
      : d.buttonSize,
    buttonOpacity: Number.isFinite(raw.buttonOpacity)
      ? Math.max(0.35, Math.min(1.0, Math.round(raw.buttonOpacity! * 20) / 20))
      : d.buttonOpacity,
  };
}

export function roundMoney(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.round(v * 100) / 100;
}

/**
 * Atomically debits `amount` across the specified accounts in priority order,
 * preventing lost cents, double-counting, or negative balances.
 */
export function debitAccounts(
  finance: FinanceState,
  amount: number,
  priority: readonly AccountBucket[]
): boolean {
  const cost = roundMoney(amount);
  if (cost < 0 || !Number.isFinite(cost)) return false;
  if (cost === 0) return true;

  let totalAvail = 0;
  for (const key of priority) {
    totalAvail = roundMoney(totalAvail + Math.max(0, finance[key]));
  }
  if (totalAvail + 0.001 < cost) return false;

  let rem = cost;
  for (const key of priority) {
    if (rem <= 0) break;
    const take = roundMoney(Math.min(Math.max(0, finance[key]), rem));
    finance[key] = roundMoney(Math.max(0, finance[key] - take));
    rem = roundMoney(rem - take);
  }
  return rem <= 0.001;
}

/**
 * Debits up to `amount` from available accounts, adding any shortfall to `unpaidDebt`.
 * Returns how much was added to `unpaidDebt` (0 if fully covered).
 */
export function debitOrDebt(
  finance: FinanceState,
  amount: number,
  priority: readonly AccountBucket[]
): number {
  const cost = roundMoney(Math.max(0, amount));
  let rem = cost;
  for (const key of priority) {
    if (rem <= 0) break;
    const take = roundMoney(Math.min(Math.max(0, finance[key]), rem));
    finance[key] = roundMoney(Math.max(0, finance[key] - take));
    rem = roundMoney(rem - take);
  }
  if (rem > 0.001) {
    finance.unpaidDebt = roundMoney(finance.unpaidDebt + rem);
    return rem;
  }
  return 0;
}

export function createStarterBike(): BikeState {
  return {
    id: 'bike_starter_50',
    name: 'Anadolu 50cc Kurye',
    bikeClass: '50cc',
    color: '#d93829',
    rimColor: '#cbd5e1',
    seatColor: '#232121',
    bagColor: '#e2e8f0',
    boxTier: 1,
    helmetTier: 1,
    parts: {
      tires: 1,
      brakes: 1,
      suspension: 1,
      exhaust: 1,
      fuelSystem: 1,
    },
    km: 1240,
    fuel: 92,
    condition: 96,
    accidentCount: 0,
  };
}

export function createInitialBusinesses(): BusinessState[] {
  return [
    {
      id: 'biz_cafe_besiktas',
      type: 'cafe',
      district: 'besiktas',
      owned: false,
      level: 1,
      purchaseCost: 14000,
      dailyIncome: 1900,
      dailyUpkeep: 450,
      managerHired: false,
      managedToday: false,
      x: 64.6,
      z: -57.0,
    },
    {
      id: 'biz_grocery_fatih',
      type: 'grocery',
      district: 'fatih',
      owned: false,
      level: 1,
      purchaseCost: 11000,
      dailyIncome: 1550,
      dailyUpkeep: 380,
      managerHired: false,
      managedToday: false,
      x: -64.6,
      z: -57.0,
    },
    {
      id: 'biz_service_besiktas',
      type: 'service',
      district: 'besiktas',
      owned: false,
      level: 1,
      purchaseCost: 18500,
      dailyIncome: 2450,
      dailyUpkeep: 600,
      managerHired: false,
      managedToday: false,
      x: 64.6,
      z: -9.0,
    },
    {
      id: 'biz_wash_kadikoy',
      type: 'wash',
      district: 'kadikoy',
      owned: false,
      level: 1,
      purchaseCost: 13000,
      dailyIncome: 1750,
      dailyUpkeep: 420,
      managerHired: false,
      managedToday: false,
      x: 64.6,
      z: 57.0,
    },
    {
      id: 'biz_rental_uskudar',
      type: 'rental',
      district: 'uskudar',
      owned: false,
      level: 1,
      purchaseCost: 22000,
      dailyIncome: 3100,
      dailyUpkeep: 850,
      managerHired: false,
      managedToday: false,
      x: -64.6,
      z: 57.0,
    },
  ];
}

export function createInitialInvestments(): InvestmentPosition[] {
  return [
    {
      id: 'inv_gold',
      symbol: 'ALTIN',
      nameTr: 'Gram Altın Fonu',
      nameEn: 'Gold Gram Fund',
      unitPrice: 1200,
      prevPrice: 1180,
      units: 0,
    },
    {
      id: 'inv_bist',
      symbol: 'BIST-L',
      nameTr: 'İstanbul Lojistik Endeksi',
      nameEn: 'Istanbul Logistics Index',
      unitPrice: 850,
      prevPrice: 840,
      units: 0,
    },
    {
      id: 'inv_fx',
      symbol: 'DÖVİZ',
      nameTr: 'Döviz Sepeti (EUR/USD)',
      nameEn: 'FX Basket (EUR/USD)',
      unitPrice: 950,
      prevPrice: 950,
      units: 0,
    },
  ];
}

export function createInitialProperties(): RealEstateAsset[] {
  return [
    {
      id: 'prop_fatih_studio',
      nameTr: 'Fatih Stüdyo Daire',
      nameEn: 'Fatih Studio Flat',
      district: 'fatih',
      purchaseCost: 28000,
      dailyRent: 950,
      owned: false,
    },
    {
      id: 'prop_besiktas_office',
      nameTr: 'Beşiktaş Ofis Katı',
      nameEn: 'Besiktas Office Floor',
      district: 'besiktas',
      purchaseCost: 42000,
      dailyRent: 1550,
      owned: false,
    },
    {
      id: 'prop_kadikoy_depot',
      nameTr: 'Kadıköy Garaj & Depo',
      nameEn: 'Kadikoy Garage & Depot',
      district: 'kadikoy',
      purchaseCost: 34000,
      dailyRent: 1250,
      owned: false,
    },
  ];
}

export function generateUsedMarket(): UsedBikeListing[] {
  return [
    {
      id: 'used_125_marmara',
      name: 'Marmara 125cc Maxi',
      bikeClass: '125cc',
      color: '#1e6091',
      rimColor: '#cbd5e1',
      seatColor: '#1f2937',
      bagColor: '#e2e8f0',
      askingPrice: 12500,
      minPrice: 9800,
      km: 14800,
      condition: 78,
      accidentCount: 1,
      parts: { tires: 2, brakes: 2, suspension: 2, exhaust: 1, fuelSystem: 2 },
      inspected: false,
      haggleAttempts: 0,
      sellerMood: 80,
    },
    {
      id: 'used_125_bosphorus',
      name: 'Boğaz 125cc Sport',
      bikeClass: '125cc',
      color: '#2a9d8f',
      rimColor: '#f59e0b',
      seatColor: '#232121',
      bagColor: '#0f172a',
      askingPrice: 15800,
      minPrice: 13200,
      km: 6200,
      condition: 91,
      accidentCount: 0,
      parts: { tires: 3, brakes: 2, suspension: 2, exhaust: 2, fuelSystem: 2 },
      inspected: false,
      haggleAttempts: 0,
      sellerMood: 75,
    },
    {
      id: 'used_250_galata',
      name: 'Galata 250cc GT',
      bikeClass: '250cc',
      color: '#e76f51',
      rimColor: '#1f2937',
      seatColor: '#5c3a21',
      bagColor: '#f59e0b',
      askingPrice: 28500,
      minPrice: 23500,
      km: 21400,
      condition: 72,
      accidentCount: 2,
      parts: { tires: 2, brakes: 3, suspension: 3, exhaust: 3, fuelSystem: 2 },
      inspected: false,
      haggleAttempts: 0,
      sellerMood: 70,
    },
    {
      id: 'used_250_halic',
      name: 'Haliç 250cc Pro',
      bikeClass: '250cc',
      color: '#f4a261',
      rimColor: '#ef4444',
      seatColor: '#1f2937',
      bagColor: '#1e293b',
      askingPrice: 36000,
      minPrice: 31500,
      km: 4900,
      condition: 95,
      accidentCount: 0,
      parts: { tires: 4, brakes: 4, suspension: 3, exhaust: 3, fuelSystem: 3 },
      inspected: false,
      haggleAttempts: 0,
      sellerMood: 65,
    },
  ];
}

export function createInitialState(): GameState {
  const starterBike = createStarterBike();
  return {
    schemaVersion: 4,
    stateVersion: 1,
    lang: 'tr',
    screen: 'title',
    weather: 'clear',
    timeOfDay: 'morning',
    cameraMode: 'third',
    muted: false,
    phoneOpen: false,
    phoneTab: 'orders',
    activeInterior: null,
    radioChannel: 0,
    activeBike: starterBike,
    garageBikes: [structuredClone(starterBike)],
    usedMarket: generateUsedMarket(),
    availableOrders: [],
    activeOrder: null,
    finance: {
      personalCash: 2850,
      personalBank: 3500,
      companyBank: 1200,
      unpaidDebt: 0,
      dailyIncome: 0,
      dailyFuelSpend: 0,
      dailyServiceSpend: 0,
      dailyOtherSpend: 0,
      companyDailyNet: 0,
      rentalRevenueToday: 0,
      termDeposits: [],
      investments: createInitialInvestments(),
      properties: createInitialProperties(),
      loan: {
        active: false,
        principal: 50000,
        totalRepayment: 55000,
        remainingRepayment: 0,
        shiftsLeft: 0,
      },
      phoneTier: 1,
      fleet: [],
      businesses: createInitialBusinesses(),
      transactions: [
        {
          id: 'tx_init',
          day: 1,
          labelTr: 'Vardiya Başlangıç Sermayesi',
          labelEn: 'Shift Starting Capital',
          amount: 2850,
          account: 'personal',
        },
      ],
    },
    career: {
      day: 1,
      shiftTimeSec: 0,
      deliveriesCompleted: 0,
      deliveriesFailed: 0,
      expressCompleted: 0,
      multiDropCompleted: 0,
      totalKm: 0,
      totalTips: 0,
      unionPoints: 10,
      reputation: 78,
      insuranceTier: 1,
      strandedHelped: 0,
      violations: 0,
      discoveredDistricts: ['fatih'],
      ratings: [
        {
          id: 'r_init',
          stars: 5,
          tip: 35,
          orderType: 'hot_food',
          commentTr: 'Sıcacık ve çok hızlı geldi, teşekkürler!',
          commentEn: 'Arrived piping hot and super fast, thanks!',
        },
      ],
      accidents: [],
      news: [
        {
          id: 'news_1',
          day: 1,
          titleTr: 'Beşiktaş & Kadıköy Öğle Yoğunluğu',
          titleEn: 'Besiktas & Kadikoy Noon Rush',
          effectTr: 'Sıcak yemek ve ekspres siparişlerde %25 yoğunluk bonusu aktif.',
          effectEn: '25% surge bonus active on hot food and express orders.',
        },
      ],
    },
    messages: [
      {
        id: 'msg_welcome',
        day: 1,
        senderTr: 'MotoKurye Sendika',
        senderEn: 'MotoKurye Union',
        bodyTr: 'İstanbul vardiyana hoş geldin! Beşiktaş kavşağında trafik kazası bildirildi — alternatif rotayı kullan.',
        bodyEn: 'Welcome to your Istanbul shift! A traffic crash was reported at Besiktas junction — take an alternate route.',
        tone: 'info',
        unread: true,
      },
    ],
    player: {
      x: 0,
      y: 0,
      z: 36,
      yaw: 0,
      speed: 0,
      steerAngle: 0,
      leanAngle: 0,
      pitchAngle: 0,
      slipAmount: 0,
      isReversing: false,
      isBraking: false,
      isBoosting: false,
      isPushing: false,
      stuckTimer: 0,
      district: 'fatih',
    },
    score: 0,
    lives: 3,
    districtDemand: {
      fatih: 1.05,
      besiktas: 1.25,
      kadikoy: 1.2,
      uskudar: 1.0,
    },
    mobileSettings: createDefaultMobileSettings(),
  };
}

function sanitizeBike(raw: Partial<BikeState> | undefined, fallback: BikeState): BikeState {
  const b = raw && typeof raw === 'object' ? raw : {};
  const p: Partial<BikeState['parts']> = b.parts && typeof b.parts === 'object' ? b.parts : {};
  const clampPart = (v: unknown, fb: number) =>
    Number.isFinite(v) ? Math.max(1, Math.min(5, Math.round(v as number))) : fb;
  return {
    id: typeof b.id === 'string' && b.id ? b.id : fallback.id,
    name: typeof b.name === 'string' && b.name ? b.name : fallback.name,
    bikeClass: VALID_CLASSES.includes(b.bikeClass as BikeClass) ? (b.bikeClass as BikeClass) : fallback.bikeClass,
    color: typeof b.color === 'string' && b.color.startsWith('#') ? b.color : fallback.color,
    rimColor: typeof b.rimColor === 'string' && b.rimColor.startsWith('#') ? b.rimColor : fallback.rimColor,
    seatColor: typeof b.seatColor === 'string' && b.seatColor.startsWith('#') ? b.seatColor : fallback.seatColor,
    bagColor: typeof b.bagColor === 'string' && b.bagColor.startsWith('#') ? b.bagColor : fallback.bagColor,
    boxTier: Number.isFinite(b.boxTier) ? Math.max(1, Math.min(3, Math.round(b.boxTier!))) : fallback.boxTier,
    helmetTier: Number.isFinite(b.helmetTier) ? Math.max(1, Math.min(3, Math.round(b.helmetTier!))) : fallback.helmetTier,
    parts: {
      tires: clampPart(p.tires, fallback.parts.tires),
      brakes: clampPart(p.brakes, fallback.parts.brakes),
      suspension: clampPart(p.suspension, fallback.parts.suspension),
      exhaust: clampPart(p.exhaust, fallback.parts.exhaust),
      fuelSystem: clampPart(p.fuelSystem, fallback.parts.fuelSystem),
    },
    km: Number.isFinite(b.km) && b.km! >= 0 ? b.km! : fallback.km,
    fuel: Number.isFinite(b.fuel) ? Math.max(0, Math.min(100, b.fuel!)) : fallback.fuel,
    condition: Number.isFinite(b.condition) ? Math.max(5, Math.min(100, b.condition!)) : fallback.condition,
    accidentCount: Number.isFinite(b.accidentCount) && b.accidentCount! >= 0 ? Math.round(b.accidentCount!) : fallback.accidentCount,
  };
}

/**
 * Single Source of Truth helper: keeps `garageBikes` entry in sync with `activeBike`.
 */
export function syncActiveBikeToGarage(state: GameState): void {
  const idx = state.garageBikes.findIndex((b) => b.id === state.activeBike.id);
  if (idx >= 0) {
    state.garageBikes[idx] = structuredClone(state.activeBike);
  } else {
    state.garageBikes.unshift(structuredClone(state.activeBike));
  }
}

export function hydrateState(raw: Partial<GameState> | null): GameState {
  const base = createInitialState();
  if (!raw || typeof raw !== 'object') return base;

  const activeBike = sanitizeBike(raw.activeBike, base.activeBike);
  const rawGarage = Array.isArray(raw.garageBikes) && raw.garageBikes.length > 0
    ? raw.garageBikes.map((gb) => sanitizeBike(gb, base.activeBike))
    : [structuredClone(activeBike)];

  const rf = raw.finance && typeof raw.finance === 'object' ? raw.finance : ({} as Partial<FinanceState>);
  const rc = raw.career && typeof raw.career === 'object' ? raw.career : ({} as Partial<GameState['career']>);
  const rp = raw.player && typeof raw.player === 'object' ? raw.player : ({} as Partial<GameState['player']>);

  const safeNum = (v: unknown, fb: number, min = 0, max = Number.MAX_SAFE_INTEGER) =>
    Number.isFinite(v) ? Math.max(min, Math.min(max, v as number)) : fb;

  const hydratedAccidents: AccidentReport[] = Array.isArray(rc.accidents)
    ? rc.accidents.map((a) => ({
        id: typeof a?.id === 'string' ? a.id : `acc_${Math.random()}`,
        day: safeNum(a?.day, 1, 1),
        district: VALID_DISTRICTS.includes(a?.district) ? a.district : 'fatih',
        fault: a?.fault === 'other' || a?.fault === 'shared' ? a.fault : 'player',
        repairCost: safeNum(a?.repairCost, 0),
        medicalCost: safeNum(a?.medicalCost, 0),
        fine: safeNum(a?.fine, 0),
        insuranceCovered: safeNum(a?.insuranceCovered, 0),
        outOfPocket: safeNum(a?.outOfPocket, 0),
        debtAdded: safeNum(a?.debtAdded, 0),
        repLoss: safeNum(a?.repLoss, 0),
      }))
    : [];

  const merged: GameState = {
    ...base,
    schemaVersion: base.schemaVersion,
    stateVersion: 1,
    lang: VALID_LANGS.includes(raw.lang as Lang) ? (raw.lang as Lang) : base.lang,
    screen: 'title',
    weather: VALID_WEATHERS.includes(raw.weather as WeatherType) ? (raw.weather as WeatherType) : base.weather,
    timeOfDay: VALID_TIMES.includes(raw.timeOfDay as TimeOfDay) ? (raw.timeOfDay as TimeOfDay) : base.timeOfDay,
    cameraMode: raw.cameraMode === 'first' ? 'first' : 'third',
    muted: Boolean(raw.muted),
    phoneOpen: false,
    phoneTab: base.phoneTab,
    activeInterior: null,
    radioChannel: safeNum(raw.radioChannel, 0, 0, 2),
    activeBike,
    garageBikes: rawGarage,
    usedMarket: Array.isArray(raw.usedMarket) && raw.usedMarket.length > 0 ? raw.usedMarket : base.usedMarket,
    availableOrders: Array.isArray(raw.availableOrders) ? raw.availableOrders : [],
    activeOrder: raw.activeOrder && typeof raw.activeOrder === 'object' ? raw.activeOrder : null,
    finance: {
      ...base.finance,
      personalCash: roundMoney(safeNum(rf.personalCash, base.finance.personalCash)),
      personalBank: roundMoney(safeNum(rf.personalBank, base.finance.personalBank)),
      companyBank: roundMoney(safeNum(rf.companyBank, base.finance.companyBank)),
      unpaidDebt: roundMoney(safeNum(rf.unpaidDebt, 0)),
      dailyIncome: roundMoney(safeNum(rf.dailyIncome, 0)),
      dailyFuelSpend: roundMoney(safeNum(rf.dailyFuelSpend, 0)),
      dailyServiceSpend: roundMoney(safeNum(rf.dailyServiceSpend, 0)),
      dailyOtherSpend: roundMoney(safeNum(rf.dailyOtherSpend, 0)),
      companyDailyNet: roundMoney(Number.isFinite(rf.companyDailyNet) ? rf.companyDailyNet! : 0),
      rentalRevenueToday: roundMoney(safeNum(rf.rentalRevenueToday, 0)),
      termDeposits: Array.isArray(rf.termDeposits) ? rf.termDeposits : [],
      investments:
        Array.isArray(rf.investments) && rf.investments.length === base.finance.investments.length
          ? rf.investments.map((inv, idx) => ({
              ...base.finance.investments[idx],
              ...inv,
              unitPrice: safeNum(inv?.unitPrice, base.finance.investments[idx].unitPrice, 100),
              prevPrice: safeNum(inv?.prevPrice, base.finance.investments[idx].prevPrice, 100),
              units: Math.round(safeNum(inv?.units, 0, 0)),
            }))
          : base.finance.investments,
      properties:
        Array.isArray(rf.properties) && rf.properties.length === base.finance.properties.length
          ? rf.properties.map((pr, idx) => ({ ...base.finance.properties[idx], ...pr, owned: Boolean(pr?.owned) }))
          : base.finance.properties,
      loan: {
        ...base.finance.loan,
        ...(rf.loan && typeof rf.loan === 'object' ? rf.loan : {}),
        active: Boolean(rf.loan?.active),
        remainingRepayment: roundMoney(safeNum(rf.loan?.remainingRepayment, 0)),
        shiftsLeft: Math.round(safeNum(rf.loan?.shiftsLeft, 0)),
      },
      phoneTier: Math.round(safeNum(rf.phoneTier, 1, 1, 3)),
      fleet: Array.isArray(rf.fleet) ? rf.fleet : [],
      businesses:
        Array.isArray(rf.businesses) && rf.businesses.length === base.finance.businesses.length
          ? rf.businesses.map((b, idx) => ({
              ...base.finance.businesses[idx],
              ...b,
              x: base.finance.businesses[idx].x,
              z: base.finance.businesses[idx].z,
              owned: Boolean(b?.owned),
              level: Math.round(safeNum(b?.level, 1, 1, 5)),
              managerHired: Boolean(b?.managerHired),
              managedToday: Boolean(b?.managedToday),
            }))
          : base.finance.businesses,
      transactions: Array.isArray(rf.transactions) && rf.transactions.length > 0 ? rf.transactions.slice(0, 40) : base.finance.transactions,
    },
    career: {
      ...base.career,
      day: Math.round(safeNum(rc.day, 1, 1)),
      shiftTimeSec: safeNum(rc.shiftTimeSec, 0),
      deliveriesCompleted: Math.round(safeNum(rc.deliveriesCompleted, 0)),
      deliveriesFailed: Math.round(safeNum(rc.deliveriesFailed, 0)),
      expressCompleted: Math.round(safeNum(rc.expressCompleted, 0)),
      multiDropCompleted: Math.round(safeNum(rc.multiDropCompleted, 0)),
      totalKm: safeNum(rc.totalKm, 0),
      totalTips: roundMoney(safeNum(rc.totalTips, 0)),
      unionPoints: Math.round(safeNum(rc.unionPoints, base.career.unionPoints)),
      reputation: Math.round(safeNum(rc.reputation, base.career.reputation, 0, 100)),
      insuranceTier: Math.round(safeNum(rc.insuranceTier, base.career.insuranceTier, 1, 3)),
      strandedHelped: Math.round(safeNum(rc.strandedHelped, 0)),
      violations: Math.round(safeNum(rc.violations, 0)),
      discoveredDistricts:
        Array.isArray(rc.discoveredDistricts) && rc.discoveredDistricts.length > 0
          ? rc.discoveredDistricts.filter((d) => VALID_DISTRICTS.includes(d))
          : base.career.discoveredDistricts,
      ratings: Array.isArray(rc.ratings) && rc.ratings.length > 0 ? rc.ratings.slice(0, 20) : base.career.ratings,
      accidents: hydratedAccidents.slice(0, 15),
      news: Array.isArray(rc.news) && rc.news.length > 0 ? rc.news : base.career.news,
    },
    messages: Array.isArray(raw.messages) && raw.messages.length > 0 ? raw.messages.slice(0, 25) : base.messages,
    player: {
      ...base.player,
      x: safeNum(rp.x, base.player.x, -106, 106),
      y: 0,
      z: safeNum(rp.z, base.player.z, -106, 106),
      yaw: Number.isFinite(rp.yaw) ? rp.yaw! : base.player.yaw,
      speed: 0,
      isPushing: false,
      stuckTimer: 0,
      district: VALID_DISTRICTS.includes(rp.district as DistrictId)
        ? (rp.district as DistrictId)
        : getDistrictAt(safeNum(rp.x, base.player.x, -106, 106), safeNum(rp.z, base.player.z, -106, 106)),
    },
    score: Math.round(safeNum(raw.score, 0)),
    lives: Math.round(safeNum(raw.lives, 3, 1, 9)),
    districtDemand: raw.districtDemand && typeof raw.districtDemand === 'object' ? { ...base.districtDemand, ...raw.districtDemand } : base.districtDemand,
    mobileSettings: sanitizeMobileSettings(raw.mobileSettings),
  };
  syncActiveBikeToGarage(merged);
  return merged;
}

/**
 * Snapshot / Commit / Rollback State Transaction Manager.
 * Guarantees financial, career, property, investment & fleet integrity:
 * if the mutation returns false, throws, or violates numeric invariants,
 * the entire state reverts to the pre-transaction snapshot.
 */
export function runTransaction(
  state: GameState,
  txLabel: { tr: string; en: string; amount?: number; account?: 'personal' | 'company' },
  mutate: (draft: GameState) => boolean
): boolean {
  const snapshot = structuredClone({
    activeBike: state.activeBike,
    garageBikes: state.garageBikes,
    usedMarket: state.usedMarket,
    finance: state.finance,
    career: state.career,
    messages: state.messages,
    score: state.score,
  });

  try {
    const ok = mutate(state);
    if (!ok) {
      rollback(state, snapshot);
      return false;
    }

    // Invariant checks
    const f = state.finance;
    const validNumbers =
      Number.isFinite(f.personalCash) &&
      Number.isFinite(f.personalBank) &&
      Number.isFinite(f.companyBank) &&
      Number.isFinite(f.unpaidDebt) &&
      f.personalCash >= -0.01 &&
      f.personalBank >= -0.01 &&
      f.companyBank >= -0.01 &&
      f.unpaidDebt >= -0.01 &&
      f.investments.every((inv) => Number.isFinite(inv.units) && inv.units >= 0 && Number.isFinite(inv.unitPrice) && inv.unitPrice > 0);

    if (!validNumbers) {
      rollback(state, snapshot);
      return false;
    }

    // Clamp tiny floating-point dust
    f.personalCash = Math.max(0, roundMoney(f.personalCash));
    f.personalBank = Math.max(0, roundMoney(f.personalBank));
    f.companyBank = Math.max(0, roundMoney(f.companyBank));
    f.unpaidDebt = Math.max(0, roundMoney(f.unpaidDebt));

    // Keep garage entry synchronized with activeBike
    syncActiveBikeToGarage(state);

    // Commit: record transaction if amount is provided
    if (txLabel.amount !== undefined && txLabel.amount !== 0) {
      state.finance.transactions.unshift({
        id: `tx_${Date.now()}_${Math.floor(Math.random() * 999)}`,
        day: state.career.day,
        labelTr: txLabel.tr,
        labelEn: txLabel.en,
        amount: roundMoney(txLabel.amount),
        account: txLabel.account ?? 'personal',
      });
      if (state.finance.transactions.length > 40) {
        state.finance.transactions.length = 40;
      }
    }
    state.stateVersion += 1;
    return true;
  } catch {
    rollback(state, snapshot);
    return false;
  }
}

function rollback(
  state: GameState,
  snapshot: {
    activeBike: BikeState;
    garageBikes: BikeState[];
    usedMarket: UsedBikeListing[];
    finance: GameState['finance'];
    career: GameState['career'];
    messages: GameState['messages'];
    score: number;
  }
): void {
  state.activeBike = snapshot.activeBike;
  state.garageBikes = snapshot.garageBikes;
  state.usedMarket = snapshot.usedMarket;
  state.finance = snapshot.finance;
  state.career = snapshot.career;
  state.messages = snapshot.messages;
  state.score = snapshot.score;
}

export function getDistrictAt(x: number, z: number): DistrictId {
  if (x <= 0 && z <= 0) return 'fatih';
  if (x > 0 && z <= 0) return 'besiktas';
  if (x > 0 && z > 0) return 'kadikoy';
  return 'uskudar';
}
