import type {
  GameState,
  Order,
  OrderType,
  DistrictId,
  BikeParts,
  BikeCosmetics,
  StreetEventState,
  IncidentPhase,
  InteriorId,
  PhoneMessage,
  AccidentReport,
} from './types';
import {
  runTransaction,
  generateUsedMarket,
  debitAccounts,
  debitOrDebt,
  roundMoney,
  syncActiveBikeToGarage,
} from './state';

export interface LandmarkPoint {
  labelTr: string;
  labelEn: string;
  district: DistrictId;
  x: number;
  z: number;
  isPickup: boolean;
}

export interface InteriorVenue {
  id: InteriorId;
  district: DistrictId;
  x: number;
  z: number;
  color: string;
}

export const INTERIOR_VENUES: InteriorVenue[] = [
  { id: 'home', district: 'fatih', x: -9.0, z: 31.4, color: '#f59e0b' },
  { id: 'office', district: 'besiktas', x: 9.0, z: -16.6, color: '#38bdf8' },
  { id: 'cafe', district: 'besiktas', x: 64.6, z: -57.0, color: '#d97706' },
  { id: 'grocery', district: 'fatih', x: -64.6, z: -57.0, color: '#22c55e' },
  { id: 'service', district: 'besiktas', x: 64.6, z: -9.0, color: '#ef4444' },
  { id: 'wash', district: 'kadikoy', x: 64.6, z: 57.0, color: '#0ea5e9' },
  { id: 'rental', district: 'uskudar', x: -64.6, z: 57.0, color: '#a855f7' },
];

export const ISTANBUL_POINTS: LandmarkPoint[] = [
  { labelTr: 'Fatih Döner & Kebap', labelEn: 'Fatih Doner & Kebab', district: 'fatih', x: -39.0, z: -31.4, isPickup: true },
  { labelTr: 'Vefa Bakkal & Market', labelEn: 'Vefa Corner Market', district: 'fatih', x: -79.4, z: -57.0, isPickup: true },
  { labelTr: 'Beşiktaş Kahve Evi', labelEn: 'Besiktas Coffee House', district: 'besiktas', x: 39.0, z: -31.4, isPickup: true },
  { labelTr: 'Çarşı Eczanesi', labelEn: 'Carsi Pharmacy', district: 'besiktas', x: 79.4, z: -57.0, isPickup: true },
  { labelTr: 'Moda Fırın & Kafe', labelEn: 'Moda Bakery & Cafe', district: 'kadikoy', x: 39.0, z: 31.4, isPickup: true },
  { labelTr: 'Kadıköy Balık Pazarı', labelEn: 'Kadikoy Fish Market', district: 'kadikoy', x: 79.4, z: 57.0, isPickup: true },
  { labelTr: 'Üsküdar Sahil Lokantası', labelEn: 'Uskudar Pier Bistro', district: 'uskudar', x: -39.0, z: 31.4, isPickup: true },
  { labelTr: 'Kuzguncuk Eczanesi', labelEn: 'Kuzguncuk Pharmacy', district: 'uskudar', x: -79.4, z: 57.0, isPickup: true },
  { labelTr: 'Süleymaniye Konağı Apt.', labelEn: 'Suleymaniye Residence', district: 'fatih', x: -39.0, z: -79.4, isPickup: false },
  { labelTr: 'Balat Renkli Evler No:14', labelEn: 'Balat Historic Houses #14', district: 'fatih', x: -87.0, z: -16.6, isPickup: false },
  { labelTr: 'Akaretler Plaza Kat:3', labelEn: 'Akaretler Plaza Fl.3', district: 'besiktas', x: 39.0, z: -79.4, isPickup: false },
  { labelTr: 'Ortaköy Sahil Sitesi', labelEn: 'Ortakoy Waterfront Apts', district: 'besiktas', x: 87.0, z: -16.6, isPickup: false },
  { labelTr: 'Bahariye Ofis Merkezi', labelEn: 'Bahariye Office Center', district: 'kadikoy', x: 39.0, z: 79.4, isPickup: false },
  { labelTr: 'Fenerbahçe Marina Kapısı', labelEn: 'Fenerbahce Marina Gate', district: 'kadikoy', x: 87.0, z: 16.6, isPickup: false },
  { labelTr: 'Salacak Sahil Apartmanı', labelEn: 'Salacak Coast Apt.', district: 'uskudar', x: -39.0, z: 79.4, isPickup: false },
  { labelTr: 'Çengelköy Çınar Sitesi', labelEn: 'Cengelkoy Plane Tree Apts', district: 'uskudar', x: -87.0, z: 16.6, isPickup: false },
];

export const SERVICE_STATIONS = [
  {
    x: 13.8,
    z: -31.4,
    lotX: 16.6,
    lotZ: -31.4,
    rotY: -Math.PI / 2,
    district: 'besiktas' as DistrictId,
    labelTr: 'Beşiktaş Akaryakıt & Moto Servis',
    labelEn: 'Besiktas Fuel & Moto Service',
  },
  {
    x: -13.8,
    z: 16.6,
    lotX: -16.6,
    lotZ: 16.6,
    rotY: Math.PI / 2,
    district: 'uskudar' as DistrictId,
    labelTr: 'Üsküdar Akaryakıt & Moto Servis',
    labelEn: 'Uskudar Fuel & Moto Service',
  },
  {
    x: 61.8,
    z: 31.4,
    lotX: 64.6,
    lotZ: 31.4,
    rotY: -Math.PI / 2,
    district: 'kadikoy' as DistrictId,
    labelTr: 'Kadıköy Akaryakıt & Bakım İstasyonu',
    labelEn: 'Kadikoy Fuel & Service Station',
  },
];

const CUSTOMER_NAMES = [
  'Ahmet Y.', 'Zeynep K.', 'Mehmet A.', 'Elif S.', 'Caner D.',
  'Selin T.', 'Burak M.', 'Defne Ö.', 'Emre B.', 'Merve Ç.',
];

let orderSeq = 1;

export function pushMessage(
  state: GameState,
  msg: Omit<PhoneMessage, 'id' | 'day' | 'unread'>
): void {
  state.messages.unshift({
    id: `msg_${Date.now()}_${Math.floor(Math.random() * 999)}`,
    day: state.career.day,
    unread: true,
    ...msg,
  });
  if (state.messages.length > 25) {
    state.messages.length = 25;
  }
  state.stateVersion += 1;
}

export function getUnreadMessageCount(state: GameState): number {
  let count = 0;
  for (const m of state.messages) {
    if (m.unread) count++;
  }
  return count;
}

export function markAllMessagesRead(state: GameState): void {
  let changed = false;
  for (const m of state.messages) {
    if (m.unread) {
      m.unread = false;
      changed = true;
    }
  }
  if (changed) state.stateVersion += 1;
}

export function generateOrder(state: GameState): Order {
  const pickups = ISTANBUL_POINTS.filter((p) => p.isPickup);
  const dropoffs = ISTANBUL_POINTS.filter((p) => !p.isPickup);

  const pickup = pickups[Math.floor(Math.random() * pickups.length)];
  const drop1 = dropoffs[Math.floor(Math.random() * dropoffs.length)];

  const types: OrderType[] = ['express', 'fragile', 'hot_food', 'multi_drop', 'pharmacy_urgent'];
  const type = types[Math.floor(Math.random() * types.length)];
  const isVip = Math.random() < (state.career.unionPoints > 40 || state.career.reputation > 85 ? 0.34 : 0.18);

  const stops = [{ ...drop1, completed: false }];
  if (type === 'multi_drop') {
    const drop2 = dropoffs.find((d) => d.labelTr !== drop1.labelTr) ?? dropoffs[0];
    stops.push({ ...drop2, completed: false });
  }

  const dist =
    Math.hypot(pickup.x - drop1.x, pickup.z - drop1.z) +
    (stops.length > 1 ? Math.hypot(drop1.x - stops[1].x, drop1.z - stops[1].z) : 0);

  const peakSurge = state.timeOfDay === 'noon' || state.timeOfDay === 'evening' ? 1.25 : 1.0;
  const districtMult = state.districtDemand[pickup.district] ?? 1.0;
  const surgeMult = +(peakSurge * districtMult).toFixed(2);
  const weatherBonus =
    state.weather === 'snowy' ? 95 : state.weather === 'rainy' ? 70 : state.weather === 'foggy' ? 40 : 0;

  const basePay = Math.round((130 + dist * 1.15) * (isVip ? 1.35 : 1.0) * (type === 'multi_drop' ? 1.4 : 1.0));
  const timeLimitSec = Math.max(55, Math.round(75 + dist * 0.55 - (type === 'express' ? 18 : 0)));

  return {
    id: `ORD-${100 + orderSeq++}`,
    type,
    customerName: CUSTOMER_NAMES[Math.floor(Math.random() * CUSTOMER_NAMES.length)],
    isVip,
    pickup: { ...pickup, completed: false },
    dropoffs: stops,
    basePay,
    surgeMult,
    weatherBonus,
    tipEstimate: Math.round(basePay * (isVip ? 0.25 : 0.14)),
    timeLimitSec,
    remainingSec: timeLimitSec,
    quality: 100,
    status: 'available',
    expiresInSec: 90,
    delayNotified: false,
  };
}

export function ensureOrderPool(state: GameState): void {
  while (state.availableOrders.length < 4) {
    state.availableOrders.push(generateOrder(state));
  }
}

export function getActiveObjectivePoint(state: GameState): { x: number; z: number; label: string; isPickup: boolean } | null {
  const o = state.activeOrder;
  if (!o) return null;
  if (o.status === 'picked_up') {
    return {
      x: o.pickup.x,
      z: o.pickup.z,
      label: state.lang === 'tr' ? o.pickup.labelTr : o.pickup.labelEn,
      isPickup: true,
    };
  }
  if (o.status === 'delivering') {
    const nextStop = o.dropoffs.find((s) => !s.completed);
    if (nextStop) {
      return {
        x: nextStop.x,
        z: nextStop.z,
        label: state.lang === 'tr' ? nextStop.labelTr : nextStop.labelEn,
        isPickup: false,
      };
    }
  }
  return null;
}

export function acceptOrder(state: GameState, orderId: string): boolean {
  if (state.activeOrder) return false;
  const idx = state.availableOrders.findIndex((o) => o.id === orderId);
  if (idx === -1) return false;
  const [order] = state.availableOrders.splice(idx, 1);
  order.status = 'picked_up';
  state.activeOrder = order;
  ensureOrderPool(state);
  state.stateVersion += 1;
  return true;
}

export function completeActiveStop(state: GameState): {
  phase: 'picked_up' | 'next_stop' | 'completed';
  payout?: number;
  tip?: number;
  stars?: number;
} {
  const o = state.activeOrder;
  if (!o) return { phase: 'picked_up' };

  if (o.status === 'picked_up') {
    o.pickup.completed = true;
    o.status = 'delivering';
    state.stateVersion += 1;
    return { phase: 'picked_up' };
  }

  const nextStop = o.dropoffs.find((s) => !s.completed);
  if (nextStop) {
    nextStop.completed = true;
  }
  const remaining = o.dropoffs.find((s) => !s.completed);
  if (remaining) {
    state.stateVersion += 1;
    return { phase: 'next_stop' };
  }

  const timeRatio = Math.max(0, o.remainingSec / o.timeLimitSec);
  const qualityRatio = Math.max(0.2, o.quality / 100);
  const stars = Math.min(5, Math.max(1, Math.round(2.0 + qualityRatio * 2.1 + timeRatio * 1.1)));
  const totalPay = Math.round(o.basePay * o.surgeMult + o.weatherBonus);
  const repMult = 0.85 + (state.career.reputation / 100) * 0.3;
  const boxTipBonus = 1 + (state.activeBike.boxTier - 1) * 0.1;
  const tip = Math.round(o.tipEstimate * qualityRatio * repMult * boxTipBonus * (stars >= 4 ? 1.25 : 0.55));

  const ownedFoodBiz = state.finance.businesses.filter(
    (b) => b.owned && (b.type === 'cafe' || b.type === 'grocery')
  ).length;
  const synergyBonus = Math.round(totalPay * ownedFoodBiz * 0.08);
  const grandTotal = roundMoney(totalPay + tip + synergyBonus);

  runTransaction(
    state,
    {
      tr: `Teslimat Kazancı (${o.id})`,
      en: `Delivery Payout (${o.id})`,
      amount: grandTotal,
      account: 'personal',
    },
    (draft) => {
      draft.finance.personalCash = roundMoney(draft.finance.personalCash + grandTotal);
      draft.finance.dailyIncome = roundMoney(draft.finance.dailyIncome + grandTotal);
      draft.career.deliveriesCompleted += 1;
      if (o.type === 'express') draft.career.expressCompleted += 1;
      if (o.type === 'multi_drop') draft.career.multiDropCompleted += 1;
      draft.career.totalTips = roundMoney(draft.career.totalTips + tip);
      draft.career.unionPoints += stars >= 4 ? 5 : 2;
      draft.career.reputation = Math.min(100, Math.max(0, draft.career.reputation + (stars >= 4 ? 2 : stars <= 2 ? -3 : 0)));
      draft.score += Math.round(grandTotal) + stars * 40;
      draft.career.ratings.unshift({
        id: `rat_${Date.now()}`,
        stars,
        tip,
        orderType: o.type,
        commentTr:
          stars === 5
            ? 'Kusursuz hız ve özenli paket, 5 yıldız!'
            : stars >= 4
            ? 'Zamanında ve sağlam ulaştı, elinize sağlık.'
            : qualityRatio < 0.65
            ? 'Yolda kaza/sarsıntı olmuş gibi, paket biraz hasarlıydı.'
            : 'Biraz gecikti ama yine de teşekkürler.',
        commentEn:
          stars === 5
            ? 'Flawless speed and pristine package, 5 stars!'
            : stars >= 4
            ? 'Arrived on time and intact, thank you.'
            : qualityRatio < 0.65
            ? 'Package looked shaken from a rough ride or incident.'
            : 'Arrived a little late, but thanks.',
      });
      if (draft.career.ratings.length > 20) draft.career.ratings.length = 20;
      return true;
    }
  );

  state.activeOrder = null;
  ensureOrderPool(state);
  state.stateVersion += 1;
  return { phase: 'completed', payout: grandTotal, tip, stars };
}

// =========================================================================
// TRAFFIC INCIDENT LIFECYCLE (crash -> response -> secure -> removal -> cleanup -> open)
// & ACCIDENTS / VIOLATIONS -> CAREER, FINANCE & PHONE MESSAGES
// =========================================================================

const INCIDENT_SEQUENCE: IncidentPhase[] = ['crash', 'response', 'secure', 'removal', 'cleanup', 'open'];
const PHASE_DURATIONS: Record<IncidentPhase, number> = {
  crash: 18,
  response: 22,
  secure: 24,
  removal: 20,
  cleanup: 16,
  open: 22,
};

export function stepStreetEvents(events: StreetEventState[], state: GameState, dt: number): void {
  for (const ev of events) {
    if (ev.kind !== 'crash') continue;
    ev.phaseTimer -= dt;
    if (ev.phaseTimer <= 0) {
      const idx = INCIDENT_SEQUENCE.indexOf(ev.phase);
      const nextPhase = INCIDENT_SEQUENCE[(idx + 1) % INCIDENT_SEQUENCE.length];
      ev.phase = nextPhase;
      ev.phaseTimer = PHASE_DURATIONS[nextPhase];
      state.stateVersion += 1;

      if (nextPhase === 'response') {
        pushMessage(state, {
          senderTr: '112 & Trafik Kontrol',
          senderEn: '112 & Traffic Control',
          bodyTr: `${ev.district.toUpperCase()} kavşağındaki kazaya polis ve 112 ambulans ulaştı. Paralel caddeden alternatif rota kullanın.`,
          bodyEn: `Police & 112 ambulance arrived at the ${ev.district.toUpperCase()} crash. Use a parallel street detour.`,
          tone: 'warn',
        });
      } else if (nextPhase === 'open') {
        pushMessage(state, {
          senderTr: 'Trafik Kontrol',
          senderEn: 'Traffic Control',
          bodyTr: `${ev.district.toUpperCase()} bölgesindeki kaza temizlendi, yol yeniden trafiğe açıldı.`,
          bodyEn: `Crash cleared in ${ev.district.toUpperCase()}; road is now fully reopened.`,
          tone: 'good',
        });
      }
    }
  }
}

export function isIncidentNearRoute(
  state: GameState,
  events: StreetEventState[],
  objective: { x: number; z: number } | null
): StreetEventState | null {
  for (const ev of events) {
    if (ev.kind !== 'crash' || ev.phase === 'open') continue;
    const dPlayer = Math.hypot(ev.x - state.player.x, ev.z - state.player.z);
    if (dPlayer < 42) return ev;
    if (objective) {
      const dObj = Math.hypot(ev.x - objective.x, ev.z - objective.z);
      if (dObj < 36) return ev;
    }
  }
  return null;
}

export function getInsuranceCoverageRate(tier: number): number {
  if (tier >= 3) return 0.85;
  if (tier === 2) return 0.65;
  return 0.45;
}

export function fileAccidentReport(state: GameState, severity: number, withTraffic: boolean): AccidentReport {
  const helmetMitigation = 1 - (state.activeBike.helmetTier - 1) * 0.22;
  const repairCost = Math.round((120 + severity * 340) * (withTraffic ? 1.25 : 0.85));
  const medicalCost = severity > 0.35 ? Math.round((90 + severity * 220) * helmetMitigation) : 0;
  const fine = withTraffic ? Math.round(180 * helmetMitigation) : 0;
  const coverageRate = getInsuranceCoverageRate(state.career.insuranceTier);
  const insuranceCovered = Math.round((repairCost + medicalCost) * coverageRate);
  const outOfPocket = Math.max(0, repairCost + medicalCost - insuranceCovered + fine);
  const repLoss = withTraffic ? Math.round(4 + severity * 6) : Math.round(2 + severity * 3);

  let createdReport: AccidentReport = {
    id: `acc_${Date.now()}`,
    day: state.career.day,
    district: state.player.district,
    fault: withTraffic ? 'shared' : 'player',
    repairCost,
    medicalCost,
    fine,
    insuranceCovered,
    outOfPocket,
    debtAdded: 0,
    repLoss,
  };

  if (state.activeOrder && state.activeOrder.status === 'delivering') {
    const boxProtection = 1 - (state.activeBike.boxTier - 1) * 0.2;
    state.activeOrder.quality = Math.max(15, state.activeOrder.quality - Math.round((14 + severity * 26) * boxProtection));
  }

  runTransaction(
    state,
    {
      tr: 'Kaza Tutanak, Tedavi & Hasar Kesintisi',
      en: 'Accident Report, Medical & Repair Deduction',
      amount: -outOfPocket,
      account: 'personal',
    },
    (draft) => {
      draft.activeBike.condition = Math.max(8, draft.activeBike.condition - (6 + severity * 16));
      draft.activeBike.accidentCount += 1;

      const debtAdded = debitOrDebt(draft.finance, outOfPocket, ['personalCash', 'personalBank']);
      draft.finance.dailyOtherSpend = roundMoney(draft.finance.dailyOtherSpend + outOfPocket);
      draft.career.violations += withTraffic ? 1 : 0;
      draft.career.reputation = Math.max(0, draft.career.reputation - repLoss);

      createdReport = {
        ...createdReport,
        debtAdded,
      };
      draft.career.accidents.unshift(createdReport);
      if (draft.career.accidents.length > 15) draft.career.accidents.length = 15;

      pushMessage(draft, {
        senderTr: 'Sigorta & Kaza Tutanağı',
        senderEn: 'Insurance & Accident Report',
        bodyTr: `Hasar: ₺${repairCost}, Tedavi: ₺${medicalCost}, Ceza: ₺${fine}, Sigorta (%${Math.round(coverageRate * 100)}): -₺${insuranceCovered}, Ödenen/Borç: ₺${outOfPocket}${debtAdded > 0 ? ` (Borç +₺${debtAdded})` : ''}. İtibar -${repLoss}.`,
        bodyEn: `Damage: ₺${repairCost}, Medical: ₺${medicalCost}, Fine: ₺${fine}, Insurance (${Math.round(coverageRate * 100)}%): -₺${insuranceCovered}, Out-of-pocket: ₺${outOfPocket}${debtAdded > 0 ? ` (Debt +₺${debtAdded})` : ''}. Rep -${repLoss}.`,
        tone: 'warn',
      });
      return true;
    }
  );

  return createdReport;
}

export function recordTrafficViolation(
  state: GameState,
  kind: 'speed_checkpoint' | 'pedestrian_risk' | 'red_light'
): { fine: number; repLoss: number; debtAdded: number } {
  const fine = kind === 'speed_checkpoint' ? 240 : kind === 'red_light' ? 210 : 180;
  const repLoss = kind === 'pedestrian_risk' ? 5 : 3;
  let debtAdded = 0;

  const labelTr =
    kind === 'speed_checkpoint'
      ? 'Çevirme Hız İhlali Cezası'
      : kind === 'red_light'
      ? 'Kırmızı Işık İhlali Cezası'
      : 'Yaya Risk & Yakın Geçiş Cezası';
  const labelEn =
    kind === 'speed_checkpoint'
      ? 'Checkpoint Speeding Fine'
      : kind === 'red_light'
      ? 'Red-Light Violation Fine'
      : 'Pedestrian Near-Miss Risk Fine';

  runTransaction(
    state,
    {
      tr: labelTr,
      en: labelEn,
      amount: -fine,
      account: 'personal',
    },
    (draft) => {
      debtAdded = debitOrDebt(draft.finance, fine, ['personalCash', 'personalBank']);
      draft.finance.dailyOtherSpend = roundMoney(draft.finance.dailyOtherSpend + fine);
      draft.career.violations += 1;
      draft.career.reputation = Math.max(0, draft.career.reputation - repLoss);
      pushMessage(draft, {
        senderTr: 'Trafik Denetim',
        senderEn: 'Traffic Enforcement',
        bodyTr:
          kind === 'speed_checkpoint'
            ? `Polis çevirmesinde hız sınırı aşıldı. ₺${fine} ceza kesildi${debtAdded > 0 ? ` (Borç +₺${debtAdded})` : ''}, itibar -${repLoss}.`
            : kind === 'red_light'
            ? `Kavşakta kırmızı ışık ihlali tespit edildi. ₺${fine} ceza kesildi${debtAdded > 0 ? ` (Borç +₺${debtAdded})` : ''}, itibar -${repLoss}.`
            : `Yayaya tehlikeli yakın geçiş tespit edildi. ₺${fine} risk cezası${debtAdded > 0 ? ` (Borç +₺${debtAdded})` : ''}, itibar -${repLoss}.`,
        bodyEn:
          kind === 'speed_checkpoint'
            ? `Exceeded speed limit at police checkpoint. ₺${fine} fine issued${debtAdded > 0 ? ` (Debt +₺${debtAdded})` : ''}, reputation -${repLoss}.`
            : kind === 'red_light'
            ? `Red-light violation detected at junction. ₺${fine} fine issued${debtAdded > 0 ? ` (Debt +₺${debtAdded})` : ''}, reputation -${repLoss}.`
            : `Dangerous near-miss with a pedestrian. ₺${fine} fine issued${debtAdded > 0 ? ` (Debt +₺${debtAdded})` : ''}, reputation -${repLoss}.`,
        tone: 'warn',
      });
      return true;
    }
  );

  return { fine, repLoss, debtAdded };
}

/**
 * Safe roadside assistance: NEVER fails or locks the player out, NEVER cancels active orders.
 * Debits ₺180 from personal accounts (or adds shortfall to unpaidDebt), grants +25% emergency fuel
 * and restores minimum drivable condition (35%).
 */
export function callRoadsideAssist(state: GameState): boolean {
  const fee = 180;
  return runTransaction(
    state,
    {
      tr: 'Acil Yol Yardımı & Yakıt Desteği',
      en: 'Emergency Roadside Assist & Fuel',
      amount: -fee,
      account: 'personal',
    },
    (draft) => {
      debitOrDebt(draft.finance, fee, ['personalCash', 'personalBank']);
      draft.finance.dailyServiceSpend = roundMoney(draft.finance.dailyServiceSpend + fee);
      draft.activeBike.fuel = Math.min(100, Math.max(draft.activeBike.fuel + 25, 28));
      draft.activeBike.condition = Math.max(draft.activeBike.condition, 38);
      return true;
    }
  );
}

// =========================================================================
// FINANCE, INVESTMENTS, REAL ESTATE, BUSINESS, FLEET & GARAGE TRANSACTIONS
// (100% SNAPSHOT / COMMIT / ROLLBACK PROTECTED — ZERO DOUBLE-COUNTING)
// =========================================================================

export function bankTransfer(state: GameState, toBank: boolean, amount = 500): boolean {
  const amt = roundMoney(amount);
  return runTransaction(
    state,
    {
      tr: toBank ? 'Bankaya Nakit Yatırma' : 'Bankadan Nakit Çekme',
      en: toBank ? 'Cash Deposit to Bank' : 'Cash Withdrawal',
      amount: toBank ? -amt : amt,
      account: 'personal',
    },
    (draft) => {
      if (toBank) {
        if (!debitAccounts(draft.finance, amt, ['personalCash'])) return false;
        draft.finance.personalBank = roundMoney(draft.finance.personalBank + amt);
      } else {
        if (!debitAccounts(draft.finance, amt, ['personalBank'])) return false;
        draft.finance.personalCash = roundMoney(draft.finance.personalCash + amt);
      }
      return true;
    }
  );
}

export function companyBankTransfer(state: GameState, toCompany: boolean, amount = 1000): boolean {
  const amt = roundMoney(amount);
  return runTransaction(
    state,
    {
      tr: toCompany ? 'Şirket Hesabına Sermaye Aktarımı' : 'Şirketten Kişisel Hesaba Çekim',
      en: toCompany ? 'Capital Transfer to Company' : 'Owner Draw to Personal Bank',
      amount: toCompany ? amt : -amt,
      account: 'company',
    },
    (draft) => {
      if (toCompany) {
        if (!debitAccounts(draft.finance, amt, ['personalBank', 'personalCash'])) return false;
        draft.finance.companyBank = roundMoney(draft.finance.companyBank + amt);
      } else {
        if (!debitAccounts(draft.finance, amt, ['companyBank'])) return false;
        draft.finance.personalBank = roundMoney(draft.finance.personalBank + amt);
      }
      return true;
    }
  );
}

export function openTermDeposit(state: GameState, principal = 1000): boolean {
  const amt = roundMoney(principal);
  return runTransaction(
    state,
    {
      tr: 'Vadeli Birikim Hesabı Açılışı (5 Gün)',
      en: 'Term Deposit Opened (5 Days)',
      amount: -amt,
      account: 'personal',
    },
    (draft) => {
      if (!debitAccounts(draft.finance, amt, ['personalBank', 'personalCash'])) return false;
      draft.finance.termDeposits.push({
        id: `td_${Date.now()}`,
        principal: amt,
        rate: 0.14,
        daysLeft: 5,
        totalDays: 5,
      });
      return true;
    }
  );
}

export function tradeInvestment(state: GameState, assetId: string, buy: boolean): boolean {
  const asset = state.finance.investments.find((i) => i.id === assetId);
  if (!asset) return false;
  const price = roundMoney(asset.unitPrice);
  return runTransaction(
    state,
    {
      tr: `${buy ? 'Yatırım Alımı' : 'Yatırım Satışı'} (${asset.symbol})`,
      en: `${buy ? 'Investment Buy' : 'Investment Sell'} (${asset.symbol})`,
      amount: buy ? -price : price,
      account: 'personal',
    },
    (draft) => {
      const target = draft.finance.investments.find((i) => i.id === assetId);
      if (!target) return false;
      if (buy) {
        if (!debitAccounts(draft.finance, price, ['personalBank', 'personalCash'])) return false;
        target.units += 1;
      } else {
        if (target.units < 1) return false;
        target.units -= 1;
        draft.finance.personalBank = roundMoney(draft.finance.personalBank + price);
      }
      return true;
    }
  );
}

export function purchaseProperty(state: GameState, propId: string): boolean {
  const prop = state.finance.properties.find((p) => p.id === propId);
  if (!prop || prop.owned) return false;
  return runTransaction(
    state,
    {
      tr: `Gayrimenkul Alımı (${prop.nameTr})`,
      en: `Real Estate Purchase (${prop.nameEn})`,
      amount: -prop.purchaseCost,
      account: 'company',
    },
    (draft) => {
      const target = draft.finance.properties.find((p) => p.id === propId);
      if (!target || target.owned) return false;
      if (!debitAccounts(draft.finance, target.purchaseCost, ['companyBank', 'personalBank', 'personalCash'])) {
        return false;
      }
      target.owned = true;
      draft.score += 750;
      return true;
    }
  );
}

export function takeCompanyLoan(state: GameState): boolean {
  return runTransaction(
    state,
    {
      tr: 'Şirket Finansman Kredisi (₺50.000)',
      en: 'Company Financing Loan (₺50,000)',
      amount: 50000,
      account: 'company',
    },
    (draft) => {
      if (draft.finance.loan.active) return false;
      draft.finance.loan = {
        active: true,
        principal: 50000,
        totalRepayment: 55000,
        remainingRepayment: 55000,
        shiftsLeft: 10,
      };
      draft.finance.companyBank = roundMoney(draft.finance.companyBank + 50000);
      return true;
    }
  );
}

export function repayLoanInstallment(state: GameState): boolean {
  const installment = roundMoney(Math.min(5500, state.finance.loan.remainingRepayment));
  if (installment <= 0) return false;
  return runTransaction(
    state,
    {
      tr: 'Şirket Kredisi Taksit Ödemesi',
      en: 'Company Loan Installment',
      amount: -installment,
      account: 'company',
    },
    (draft) => {
      if (!draft.finance.loan.active) return false;
      if (!debitAccounts(draft.finance, installment, ['companyBank', 'personalBank', 'personalCash'])) return false;
      draft.finance.loan.remainingRepayment = roundMoney(Math.max(0, draft.finance.loan.remainingRepayment - installment));
      draft.finance.loan.shiftsLeft = Math.max(0, draft.finance.loan.shiftsLeft - 1);
      if (draft.finance.loan.remainingRepayment <= 0) {
        draft.finance.loan.active = false;
      }
      return true;
    }
  );
}

export function payUnpaidDebt(state: GameState): boolean {
  const debt = roundMoney(state.finance.unpaidDebt);
  if (debt <= 0) return false;
  return runTransaction(
    state,
    { tr: 'Ödenmemiş Borç Kapatma', en: 'Unpaid Debt Settlement', amount: -debt, account: 'personal' },
    (draft) => {
      if (!debitAccounts(draft.finance, debt, ['personalCash', 'personalBank', 'companyBank'])) return false;
      draft.finance.unpaidDebt = 0;
      draft.career.reputation = Math.min(100, draft.career.reputation + 2);
      return true;
    }
  );
}

export function upgradeInsuranceTier(state: GameState): boolean {
  if (state.career.insuranceTier >= 3) return false;
  const cost = state.career.insuranceTier === 1 ? 2500 : 5500;
  return runTransaction(
    state,
    {
      tr: `Kurye Sigorta Poliçesi (Sv.${state.career.insuranceTier + 1})`,
      en: `Courier Insurance Policy (Tier ${state.career.insuranceTier + 1})`,
      amount: -cost,
      account: 'personal',
    },
    (draft) => {
      if (draft.career.insuranceTier >= 3) return false;
      if (!debitAccounts(draft.finance, cost, ['personalBank', 'personalCash'])) return false;
      draft.career.insuranceTier += 1;
      return true;
    }
  );
}

export function purchaseBusiness(state: GameState, bizId: string): boolean {
  const biz = state.finance.businesses.find((b) => b.id === bizId);
  if (!biz || biz.owned) return false;
  return runTransaction(
    state,
    { tr: `İşletme Satın Alımı (${biz.type})`, en: `Business Purchase (${biz.type})`, amount: -biz.purchaseCost, account: 'company' },
    (draft) => {
      const target = draft.finance.businesses.find((b) => b.id === bizId);
      if (!target || target.owned) return false;
      if (!debitAccounts(draft.finance, target.purchaseCost, ['companyBank', 'personalBank', 'personalCash'])) {
        return false;
      }
      target.owned = true;
      draft.score += 500;
      return true;
    }
  );
}

export function manageBusinessToday(state: GameState, bizId: string): boolean {
  const biz = state.finance.businesses.find((b) => b.id === bizId);
  const estBonus = biz ? Math.round(biz.dailyIncome * 0.25 * biz.level) : 450;
  return runTransaction(
    state,
    { tr: 'İşletme Günlük Yönetimi', en: 'Daily Business Management', amount: estBonus, account: 'company' },
    (draft) => {
      const target = draft.finance.businesses.find((b) => b.id === bizId);
      if (!target || !target.owned || target.managedToday) return false;
      target.managedToday = true;
      const bonus = Math.round(target.dailyIncome * 0.25 * target.level);
      draft.finance.companyBank = roundMoney(draft.finance.companyBank + bonus);
      draft.finance.companyDailyNet = roundMoney(draft.finance.companyDailyNet + bonus);
      return true;
    }
  );
}

export function upgradeBusinessLevel(state: GameState, bizId: string): boolean {
  const biz = state.finance.businesses.find((b) => b.id === bizId);
  if (!biz || !biz.owned || biz.level >= 5) return false;
  const cost = Math.round(biz.purchaseCost * 0.45 * biz.level);
  return runTransaction(
    state,
    {
      tr: `İşletme Seviye Yükseltme (${biz.type} Sv.${biz.level + 1})`,
      en: `Business Level Upgrade (${biz.type} Lv.${biz.level + 1})`,
      amount: -cost,
      account: 'company',
    },
    (draft) => {
      const target = draft.finance.businesses.find((b) => b.id === bizId);
      if (!target || !target.owned || target.level >= 5) return false;
      if (!debitAccounts(draft.finance, cost, ['companyBank', 'personalBank', 'personalCash'])) return false;
      target.level += 1;
      draft.score += 300;
      return true;
    }
  );
}

export function hireBusinessManager(state: GameState, bizId: string): boolean {
  const cost = 2500;
  return runTransaction(
    state,
    { tr: 'İşletme Yöneticisi Atama', en: 'Business Manager Assigned', amount: -cost, account: 'company' },
    (draft) => {
      const target = draft.finance.businesses.find((b) => b.id === bizId);
      if (!target || !target.owned || target.managerHired) return false;
      if (!debitAccounts(draft.finance, cost, ['companyBank', 'personalBank'])) return false;
      target.managerHired = true;
      return true;
    }
  );
}

export function hireFleetCourier(state: GameState): boolean {
  const cost = 3500;
  return runTransaction(
    state,
    { tr: 'Filo Kuryesi İstihdamı', en: 'Fleet Courier Hired', amount: -cost, account: 'company' },
    (draft) => {
      if (!debitAccounts(draft.finance, cost, ['companyBank', 'personalBank', 'personalCash'])) return false;
      const names = ['Kerem', 'Yusuf', 'Hakan', 'Deniz', 'Ozan', 'Mert'];
      const name = names[draft.finance.fleet.length % names.length];
      draft.finance.fleet.push({
        id: `fl_${Date.now()}`,
        name: `${name} (Filo #${draft.finance.fleet.length + 1})`,
        bikeClass: '125cc',
        efficiency: +(0.9 + Math.random() * 0.3).toFixed(2),
        dailyWage: 360,
        condition: 95,
      });
      return true;
    }
  );
}

export function refuelAndServiceBike(
  state: GameState,
  cost = 150,
  mode: 'fuel' | 'repair' | 'both' = 'fuel'
): boolean {
  const ownsService = state.finance.businesses.some((b) => b.owned && b.type === 'service');
  const finalCost = Math.round(cost * (ownsService ? 0.6 : 1));
  return runTransaction(
    state,
    {
      tr: mode === 'repair' ? 'Moto Servis Bakım & Onarım' : mode === 'both' ? 'İstasyon Yakıt & Hızlı Bakım' : 'Yakıt Dolumu',
      en: mode === 'repair' ? 'Moto Service & Repair' : mode === 'both' ? 'Station Fuel & Quick Service' : 'Fuel Refill',
      amount: -finalCost,
      account: 'personal',
    },
    (draft) => {
      if (!debitAccounts(draft.finance, finalCost, ['personalCash', 'personalBank'])) return false;
      if (mode === 'repair') {
        draft.activeBike.condition = 100;
        draft.finance.dailyServiceSpend = roundMoney(draft.finance.dailyServiceSpend + finalCost);
      } else if (mode === 'both') {
        draft.activeBike.fuel = 100;
        draft.activeBike.condition = Math.min(100, draft.activeBike.condition + 35);
        draft.finance.dailyFuelSpend = roundMoney(draft.finance.dailyFuelSpend + finalCost);
      } else {
        draft.activeBike.fuel = 100;
        draft.finance.dailyFuelSpend = roundMoney(draft.finance.dailyFuelSpend + finalCost);
      }
      return true;
    }
  );
}

export function washBikeAtInterior(state: GameState): boolean {
  const ownsWash = state.finance.businesses.some((b) => b.owned && b.type === 'wash');
  const finalCost = ownsWash ? 0 : 90;
  return runTransaction(
    state,
    {
      tr: ownsWash ? 'Oto & Moto Yıkama (İşletme Sahibi Ücretsiz)' : 'Oto & Moto Yıkama & Parlatma',
      en: ownsWash ? 'Moto Wash (Owner Free)' : 'Moto Wash & Polish',
      amount: -finalCost,
      account: 'personal',
    },
    (draft) => {
      if (finalCost > 0 && !debitAccounts(draft.finance, finalCost, ['personalCash', 'personalBank'])) {
        return false;
      }
      draft.activeBike.condition = Math.min(100, draft.activeBike.condition + 15);
      draft.career.reputation = Math.min(100, draft.career.reputation + 3);
      return true;
    }
  );
}

export function upgradeBikePart(state: GameState, part: keyof BikeParts): boolean {
  const curLvl = state.activeBike.parts[part];
  if (curLvl >= 5) return false;
  const cost = curLvl * 950;
  return runTransaction(
    state,
    { tr: `Parça Yükseltme (${part} Sv.${curLvl + 1})`, en: `Part Upgrade (${part} Lv.${curLvl + 1})`, amount: -cost, account: 'personal' },
    (draft) => {
      if (draft.activeBike.parts[part] >= 5) return false;
      if (!debitAccounts(draft.finance, cost, ['personalCash', 'personalBank'])) return false;
      draft.activeBike.parts[part] += 1;
      draft.finance.dailyServiceSpend = roundMoney(draft.finance.dailyServiceSpend + cost);
      draft.score += 120;
      return true;
    }
  );
}

export function upgradeBikeGear(state: GameState, gear: 'boxTier' | 'helmetTier'): boolean {
  const cur = state.activeBike[gear];
  if (cur >= 3) return false;
  const cost = cur === 1 ? 1400 : 2800;
  return runTransaction(
    state,
    {
      tr: gear === 'boxTier' ? `Termal Çanta Yükseltme (Sv.${cur + 1})` : `Kask Koruması Yükseltme (Sv.${cur + 1})`,
      en: gear === 'boxTier' ? `Thermal Bag Upgrade (Lv.${cur + 1})` : `Helmet Safety Upgrade (Lv.${cur + 1})`,
      amount: -cost,
      account: 'personal',
    },
    (draft) => {
      if (draft.activeBike[gear] >= 3) return false;
      if (!debitAccounts(draft.finance, cost, ['personalCash', 'personalBank'])) return false;
      draft.activeBike[gear] += 1;
      draft.finance.dailyServiceSpend = roundMoney(draft.finance.dailyServiceSpend + cost);
      draft.score += 150;
      return true;
    }
  );
}

export function applyBikeCosmetic(
  state: GameState,
  slot: keyof BikeCosmetics,
  hex: string
): boolean {
  if (!hex || !hex.startsWith('#')) return false;
  state.activeBike[slot] = hex;
  syncActiveBikeToGarage(state);
  state.stateVersion += 1;
  return true;
}

export function inspectUsedBike(state: GameState, listingId: string): boolean {
  const cost = 150;
  return runTransaction(
    state,
    { tr: 'İkinci El Ekspertiz Raporu', en: 'Used Bike Inspection Report', amount: -cost, account: 'personal' },
    (draft) => {
      const item = draft.usedMarket.find((u) => u.id === listingId);
      if (!item || item.inspected) return false;
      if (!debitAccounts(draft.finance, cost, ['personalCash', 'personalBank'])) return false;
      item.inspected = true;
      return true;
    }
  );
}

export function haggleUsedBike(state: GameState, listingId: string): { accepted: boolean; newPrice: number } {
  const item = state.usedMarket.find((u) => u.id === listingId);
  if (!item || item.haggleAttempts >= 3 || item.askingPrice <= item.minPrice) {
    return { accepted: false, newPrice: item?.askingPrice ?? 0 };
  }
  item.haggleAttempts += 1;
  const discount = Math.round((item.askingPrice - item.minPrice) * (0.32 + Math.random() * 0.25));
  state.stateVersion += 1;
  if (Math.random() < item.sellerMood / 100) {
    item.askingPrice = Math.max(item.minPrice, item.askingPrice - Math.max(350, discount));
    item.sellerMood = Math.max(20, item.sellerMood - 18);
    return { accepted: true, newPrice: item.askingPrice };
  }
  item.sellerMood = Math.max(10, item.sellerMood - 25);
  return { accepted: false, newPrice: item.askingPrice };
}

export function buyUsedBike(state: GameState, listingId: string): boolean {
  const item = state.usedMarket.find((u) => u.id === listingId);
  if (!item) return false;
  return runTransaction(
    state,
    { tr: `İkinci El Motor Alımı (${item.name})`, en: `Used Bike Purchase (${item.name})`, amount: -item.askingPrice, account: 'personal' },
    (draft) => {
      const idx = draft.usedMarket.findIndex((u) => u.id === listingId);
      if (idx === -1) return false;
      const listing = draft.usedMarket[idx];
      if (!debitAccounts(draft.finance, listing.askingPrice, ['personalBank', 'personalCash'])) return false;

      // Preserve current activeBike progress in garage before switching
      syncActiveBikeToGarage(draft);

      const newBike = {
        id: `bike_${Date.now()}`,
        name: listing.name,
        bikeClass: listing.bikeClass,
        color: listing.color,
        rimColor: listing.rimColor ?? '#cbd5e1',
        seatColor: listing.seatColor ?? '#232121',
        bagColor: listing.bagColor ?? '#e2e8f0',
        boxTier: draft.activeBike.boxTier,
        helmetTier: draft.activeBike.helmetTier,
        parts: { ...listing.parts },
        km: listing.km,
        fuel: 80,
        condition: listing.condition,
        accidentCount: listing.accidentCount,
      };
      draft.garageBikes.push(newBike);
      draft.activeBike = structuredClone(newBike);
      draft.usedMarket.splice(idx, 1);
      draft.score += 350;
      return true;
    }
  );
}

/**
 * Atomic, rollback-safe daily financial & management settlement (`settleFinanceDay` / `advanceManagementDay`).
 * Settles term deposits, investments drift, real estate rent, businesses, spare-bike rental fleet,
 * fleet couriers, and automatic company loan installments cleanly without double-counting or balance drift.
 */
export function settleFinanceDay(state: GameState): boolean {
  return runTransaction(
    state,
    { tr: 'Gün Sonu Finans & İşletme Kapanışı', en: 'End-of-Day Finance & Business Settlement', amount: 0, account: 'company' },
    (draft) => {
      draft.career.day += 1;

      // 1. Term deposit maturity -> personalBank
      let tdPayoutTotal = 0;
      for (let i = draft.finance.termDeposits.length - 1; i >= 0; i--) {
        const td = draft.finance.termDeposits[i];
        td.daysLeft -= 1;
        if (td.daysLeft <= 0) {
          const payout = Math.round(td.principal * (1 + td.rate));
          draft.finance.personalBank = roundMoney(draft.finance.personalBank + payout);
          tdPayoutTotal = roundMoney(tdPayoutTotal + payout);
          draft.finance.termDeposits.splice(i, 1);
        }
      }

      // 2. Investment market daily drift
      for (const inv of draft.finance.investments) {
        inv.prevPrice = inv.unitPrice;
        const deltaPct = (Math.random() - 0.45) * 0.14;
        inv.unitPrice = Math.max(200, Math.round(inv.unitPrice * (1 + deltaPct)));
      }

      // 3. Real estate daily rent -> personalBank
      let rentTotal = 0;
      for (const prop of draft.finance.properties) {
        if (prop.owned) {
          rentTotal = roundMoney(rentTotal + prop.dailyRent);
        }
      }
      draft.finance.personalBank = roundMoney(draft.finance.personalBank + rentTotal);

      // 4. Business synergy & daily net -> companyBank
      const ownsService = draft.finance.businesses.some((b) => b.owned && b.type === 'service');
      const ownsRental = draft.finance.businesses.some((b) => b.owned && b.type === 'rental');
      let bizNet = 0;
      for (const b of draft.finance.businesses) {
        if (!b.owned) continue;
        const mult = b.managerHired ? 1.15 : b.managedToday ? 1.0 : 0.72;
        const upkeep = ownsService ? Math.round(b.dailyUpkeep * 0.85) : b.dailyUpkeep;
        bizNet = roundMoney(bizNet + Math.round(b.dailyIncome * b.level * mult - upkeep));
        b.managedToday = false;
      }

      // 5. Spare garage bikes rental income (boosted when owning Rental business!)
      const spareBikes = Math.max(0, draft.garageBikes.length - 1);
      const rentalIncome = spareBikes * (ownsRental ? 650 : 280);
      draft.finance.rentalRevenueToday = rentalIncome;

      // 6. Fleet couriers net -> companyBank
      let fleetNet = 0;
      for (const fc of draft.finance.fleet) {
        const rev = Math.round(920 * fc.efficiency);
        fleetNet = roundMoney(fleetNet + (rev - fc.dailyWage));
        fc.condition = Math.max(40, fc.condition - 4);
      }

      const totalCompanyDelta = roundMoney(bizNet + fleetNet + rentalIncome);
      if (totalCompanyDelta >= 0) {
        draft.finance.companyBank = roundMoney(draft.finance.companyBank + totalCompanyDelta);
      } else {
        debitOrDebt(draft.finance, -totalCompanyDelta, ['companyBank']);
      }
      draft.finance.companyDailyNet = totalCompanyDelta;

      // 7. Automatic company loan installment (atomic partial-drain + debt shortfall)
      let loanPaid = 0;
      if (draft.finance.loan.active && draft.finance.loan.remainingRepayment > 0) {
        const inst = roundMoney(Math.min(5500, draft.finance.loan.remainingRepayment));
        debitOrDebt(draft.finance, inst, ['companyBank', 'personalBank']);
        loanPaid = inst;
        draft.finance.loan.remainingRepayment = roundMoney(Math.max(0, draft.finance.loan.remainingRepayment - inst));
        draft.finance.loan.shiftsLeft = Math.max(0, draft.finance.loan.shiftsLeft - 1);
        if (draft.finance.loan.remainingRepayment <= 0) {
          draft.finance.loan.active = false;
        }
      }

      // Record net ledger entries so transaction history stays reconciled
      if (totalCompanyDelta !== 0) {
        draft.finance.transactions.unshift({
          id: `tx_day_co_${Date.now()}`,
          day: draft.career.day,
          labelTr: 'Gün Sonu İşletme & Filo Net',
          labelEn: 'End-of-Day Business & Fleet Net',
          amount: totalCompanyDelta,
          account: 'company',
        });
      }
      if (rentTotal + tdPayoutTotal > 0) {
        draft.finance.transactions.unshift({
          id: `tx_day_ps_${Date.now() + 1}`,
          day: draft.career.day,
          labelTr: 'Kira & Vadeli Birikim Getirisi',
          labelEn: 'Rent & Term Deposit Payout',
          amount: roundMoney(rentTotal + tdPayoutTotal),
          account: 'personal',
        });
      }
      if (draft.finance.transactions.length > 40) {
        draft.finance.transactions.length = 40;
      }

      // 8. Reset daily personal counters
      draft.finance.dailyIncome = 0;
      draft.finance.dailyFuelSpend = 0;
      draft.finance.dailyServiceSpend = 0;
      draft.finance.dailyOtherSpend = 0;

      // 9. Refresh district demand & used market if sparse
      const districts: DistrictId[] = ['fatih', 'besiktas', 'kadikoy', 'uskudar'];
      for (const d of districts) {
        draft.districtDemand[d] = +(0.95 + Math.random() * 0.4).toFixed(2);
      }
      if (draft.usedMarket.length < 2) {
        draft.usedMarket = generateUsedMarket();
      }

      // 10. Push daily settlement summary to phone messages
      pushMessage(draft, {
        senderTr: 'Muhasebe & Finans',
        senderEn: 'Accounting & Finance',
        bodyTr: `Gün ${draft.career.day} özeti — Şirket Net: ₺${totalCompanyDelta}, Kira: ₺${rentTotal}, Kiralama: ₺${rentalIncome}${tdPayoutTotal > 0 ? `, Vadeli: +₺${tdPayoutTotal}` : ''}${loanPaid > 0 ? `, Kredi: -₺${loanPaid}` : ''}.`,
        bodyEn: `Day ${draft.career.day} settlement — Company Net: ₺${totalCompanyDelta}, Rent: ₺${rentTotal}, Rentals: ₺${rentalIncome}${tdPayoutTotal > 0 ? `, Deposit: +₺${tdPayoutTotal}` : ''}${loanPaid > 0 ? `, Loan: -₺${loanPaid}` : ''}.`,
        tone: totalCompanyDelta + rentTotal >= 0 ? 'good' : 'warn',
      });
      return true;
    }
  );
}

export const advanceManagementDay = settleFinanceDay;

export function createInitialStreetEvents(): StreetEventState[] {
  return [
    {
      id: 'ev_crash_1',
      kind: 'crash',
      district: 'besiktas',
      x: 48,
      z: -48,
      phase: 'response',
      phaseTimer: 22,
      timer: 180,
      helped: false,
    },
    {
      id: 'ev_stranded_1',
      kind: 'stranded_courier',
      district: 'fatih',
      x: -4,
      z: -16,
      phase: 'crash',
      phaseTimer: 60,
      timer: 240,
      helped: false,
    },
    {
      id: 'ev_roadwork_1',
      kind: 'roadwork',
      district: 'kadikoy',
      x: 48,
      z: 48,
      phase: 'secure',
      phaseTimer: 60,
      timer: 240,
      helped: false,
    },
    {
      id: 'ev_checkpoint_1',
      kind: 'checkpoint',
      district: 'uskudar',
      x: -48,
      z: 48,
      phase: 'secure',
      phaseTimer: 60,
      timer: 240,
      helped: false,
    },
  ];
}
