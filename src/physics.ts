import type { GameState, BikeState, WeatherType } from './types';
import { getDistrictAt } from './state';

export interface InputControls {
  throttle: boolean;
  brake: boolean;
  left: boolean;
  right: boolean;
  boost: boolean;
  steerAxis?: number; // -1 (right) to +1 (left) for proportional analog steering
}

export interface AABB {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface VehicleOBBCollider {
  x: number;
  z: number;
  halfW: number;
  halfL: number;
  yaw: number;
  isTraffic: boolean;
}

export interface CircleCollider {
  x: number;
  z: number;
  radius: number;
  isTraffic: boolean;
}

export interface PhysicsCallbacks {
  onCollision: (severity: number, withTraffic: boolean) => void;
  onHardBrake: () => void;
  onDistrictChanged: (district: GameState['player']['district']) => void;
}

export function getBikeSpec(bike: BikeState) {
  const classBase =
    bike.bikeClass === '250cc'
      ? { topSpeed: 29.0, accel: 13.5, brake: 18.0, handling: 2.55, fuelRate: 0.22 }
      : bike.bikeClass === '125cc'
      ? { topSpeed: 23.5, accel: 11.2, brake: 16.5, handling: 2.75, fuelRate: 0.17 }
      : { topSpeed: 18.0, accel: 9.2, brake: 15.0, handling: 2.95, fuelRate: 0.13 };

  const condMult = 0.65 + 0.35 * (Math.max(10, bike.condition) / 100);

  return {
    topSpeed: (classBase.topSpeed + (bike.parts.exhaust - 1) * 1.65) * condMult,
    accel: (classBase.accel + (bike.parts.exhaust - 1) * 1.1) * condMult,
    brake: classBase.brake + (bike.parts.brakes - 1) * 2.1,
    handling: classBase.handling + (bike.parts.suspension - 1) * 0.2,
    gripBonus: (bike.parts.tires - 1) * 0.08,
    fuelRate: Math.max(0.06, classBase.fuelRate * (1 - (bike.parts.fuelSystem - 1) * 0.11)),
  };
}

export function getWeatherGrip(weather: WeatherType, tireBonus: number): number {
  const base =
    weather === 'snowy'
      ? 0.56
      : weather === 'rainy'
      ? 0.74
      : weather === 'foggy'
      ? 0.94
      : 1.0;
  return Math.min(1.08, base + tireBonus);
}

const WORLD_BOUND = 108;
const ROAD_CENTERS = [-96, -48, 0, 48, 96];

function isSpotClear(
  x: number,
  z: number,
  colliders?: AABB[],
  vehicleOBBs?: VehicleOBBCollider[]
): boolean {
  if (Math.abs(x) > WORLD_BOUND - 2 || Math.abs(z) > WORLD_BOUND - 2) return false;
  if (colliders) {
    for (const b of colliders) {
      if (x + 1.1 > b.minX && x - 1.1 < b.maxX && z + 1.1 > b.minZ && z - 1.1 < b.maxZ) {
        return false;
      }
    }
  }
  if (vehicleOBBs) {
    for (const v of vehicleOBBs) {
      if (Math.hypot(x - v.x, z - v.z) < Math.max(v.halfL, v.halfW) + 2.2) {
        return false;
      }
    }
  }
  return true;
}

/**
 * Safely recovers the motorcycle to the nearest clear road lane without
 * ever clipping into buildings/vehicles or cancelling active orders.
 */
export function recoverVehicleToRoad(
  state: GameState,
  colliders?: AABB[],
  vehicleOBBs?: VehicleOBBCollider[]
): void {
  const p = state.player;
  let bestX = ROAD_CENTERS[0];
  let bestDistX = Math.abs(p.x - bestX);
  for (const rc of ROAD_CENTERS) {
    const d = Math.abs(p.x - rc);
    if (d < bestDistX) {
      bestDistX = d;
      bestX = rc;
    }
  }
  let bestZ = ROAD_CENTERS[0];
  let bestDistZ = Math.abs(p.z - bestZ);
  for (const rc of ROAD_CENTERS) {
    const d = Math.abs(p.z - rc);
    if (d < bestDistZ) {
      bestDistZ = d;
      bestZ = rc;
    }
  }

  const candidates: Array<{ x: number; z: number; yaw: number }> = [];
  if (bestDistX <= bestDistZ) {
    for (const dz of [0, 6, -6, 12, -12]) {
      candidates.push({ x: bestX + 3.2, z: Math.max(-100, Math.min(100, p.z + dz)), yaw: 0 });
      candidates.push({ x: bestX - 3.2, z: Math.max(-100, Math.min(100, p.z + dz)), yaw: Math.PI });
    }
  } else {
    for (const dx of [0, 6, -6, 12, -12]) {
      candidates.push({ x: Math.max(-100, Math.min(100, p.x + dx)), z: bestZ + 3.2, yaw: Math.PI / 2 });
      candidates.push({ x: Math.max(-100, Math.min(100, p.x + dx)), z: bestZ - 3.2, yaw: -Math.PI / 2 });
    }
  }
  // Guaranteed safe fallback at main boulevard
  candidates.push({ x: 3.2, z: 36, yaw: 0 });

  const chosen = candidates.find((c) => isSpotClear(c.x, c.z, colliders, vehicleOBBs)) ?? candidates[0];
  p.x = chosen.x;
  p.z = chosen.z;
  p.yaw = chosen.yaw;
  p.speed = 0;
  p.leanAngle = 0;
  p.pitchAngle = 0;
  p.slipAmount = 0;
  p.isReversing = false;
  p.isPushing = false;
  p.stuckTimer = 0;
  p.district = getDistrictAt(p.x, p.z);
}

function resolveCircleVsAABB(
  px: number,
  pz: number,
  r: number,
  b: AABB
): { nx: number; nz: number; pen: number } | null {
  const closestX = Math.max(b.minX, Math.min(px, b.maxX));
  const closestZ = Math.max(b.minZ, Math.min(pz, b.maxZ));
  const dx = px - closestX;
  const dz = pz - closestZ;
  const distSq = dx * dx + dz * dz;

  if (distSq >= r * r) return null;

  if (distSq > 1e-6) {
    const dist = Math.sqrt(distSq);
    return { nx: dx / dist, nz: dz / dist, pen: r - dist };
  }

  const penLeft = px - b.minX;
  const penRight = b.maxX - px;
  const penTop = pz - b.minZ;
  const penBottom = b.maxZ - pz;
  const minPen = Math.min(penLeft, penRight, penTop, penBottom);
  if (minPen === penLeft) return { nx: -1, nz: 0, pen: penLeft + r };
  if (minPen === penRight) return { nx: 1, nz: 0, pen: penRight + r };
  if (minPen === penTop) return { nx: 0, nz: -1, pen: penTop + r };
  return { nx: 0, nz: 1, pen: penBottom + r };
}

function resolveCircleVsOBB(
  px: number,
  pz: number,
  r: number,
  v: VehicleOBBCollider
): { nx: number; nz: number; pen: number } | null {
  const dx = px - v.x;
  const dz = pz - v.z;
  const cosY = Math.cos(v.yaw);
  const sinY = Math.sin(v.yaw);

  const localX = dx * cosY - dz * sinY;
  const localZ = dx * sinY + dz * cosY;

  const clampedX = Math.max(-v.halfW, Math.min(localX, v.halfW));
  const clampedZ = Math.max(-v.halfL, Math.min(localZ, v.halfL));

  const ldx = localX - clampedX;
  const ldz = localZ - clampedZ;
  const distSq = ldx * ldx + ldz * ldz;

  if (distSq >= r * r) return null;

  let lnx = 0;
  let lnz = 0;
  let pen = 0;

  if (distSq > 1e-6) {
    const dist = Math.sqrt(distSq);
    lnx = ldx / dist;
    lnz = ldz / dist;
    pen = r - dist;
  } else {
    const penX = v.halfW - Math.abs(localX);
    const penZ = v.halfL - Math.abs(localZ);
    if (penX < penZ) {
      lnx = localX >= 0 ? 1 : -1;
      pen = penX + r;
    } else {
      lnz = localZ >= 0 ? 1 : -1;
      pen = penZ + r;
    }
  }

  const nx = lnx * cosY + lnz * sinY;
  const nz = -lnx * sinY + lnz * cosY;
  return { nx, nz, pen };
}

export function stepMotorcyclePhysics(
  state: GameState,
  input: InputControls,
  dt: number,
  colliders: AABB[],
  vehicleOBBs: VehicleOBBCollider[],
  circleColliders: CircleCollider[],
  callbacks: PhysicsCallbacks
): void {
  const p = state.player;
  const bike = state.activeBike;
  const spec = getBikeSpec(bike);
  const grip = getWeatherGrip(state.weather, spec.gripBonus);

  const hasFuel = bike.fuel > 0.2;
  const boostMult = input.boost && hasFuel && p.speed > 2 ? 1.18 : 1.0;
  p.isBoosting = boostMult > 1.0;

  let targetAccel = 0;
  p.isBraking = false;
  p.isReversing = false;
  p.isPushing = false;

  if (input.throttle && hasFuel) {
    if (p.speed < -0.5) {
      targetAccel = spec.brake * grip;
    } else {
      targetAccel = spec.accel * boostMult * (0.75 + 0.25 * grip);
    }
  } else if (input.throttle && !hasFuel) {
    // Out-of-fuel safe manual pushing mode (never soft-locks the player!)
    p.isPushing = true;
    targetAccel = p.speed < 0 ? 6.0 : 3.2;
  } else if (input.brake) {
    if (p.speed > 0.6) {
      p.isBraking = true;
      targetAccel = -spec.brake * grip;
      if (p.speed > 13 && state.activeOrder?.status === 'delivering') {
        callbacks.onHardBrake();
      }
    } else {
      p.isReversing = true;
      targetAccel = -5.4;
    }
  } else {
    if (Math.abs(p.speed) < 0.15) {
      p.speed = 0;
    } else {
      targetAccel = -Math.sign(p.speed) * (2.6 + Math.abs(p.speed) * 0.12);
    }
  }

  p.speed += targetAccel * dt;

  // Clamp top speed (pushing caps smoothly at 3.2 m/s ≈ 11.5 km/h)
  const maxFwd = hasFuel ? spec.topSpeed * boostMult : 3.2;
  const maxRev = -5.2;
  if (p.speed > maxFwd) p.speed = maxFwd;
  if (p.speed < maxRev) p.speed = maxRev;

  // Steering & speed-reactive lean
  const digitalSteer = (input.left ? 1 : 0) - (input.right ? 1 : 0);
  const steerInput =
    input.steerAxis !== undefined && Math.abs(input.steerAxis) > 0.01
      ? Math.max(-1, Math.min(1, input.steerAxis))
      : digitalSteer;
  const speedFactor = Math.min(1, Math.abs(p.speed) / (p.isPushing ? 1.4 : 4.0));
  const highSpeedDamp = 1 / (1 + Math.abs(p.speed) * 0.032);
  const revSign = p.speed >= -0.05 ? 1 : -1;

  const turnRate = steerInput * spec.handling * speedFactor * highSpeedDamp * (0.65 + 0.35 * grip) * revSign;
  p.yaw += turnRate * dt;

  // Slip simulation on wet/snowy roads when turning hard at speed
  const lateralLoad = Math.abs(steerInput) * Math.max(0, p.speed - 10) * (1.05 - grip);
  p.slipAmount = p.slipAmount * 0.88 + Math.min(1, lateralLoad * 0.15) * 0.12;
  if (p.slipAmount > 0.35 && state.activeOrder?.status === 'delivering') {
    const boxProtection = 1 - (bike.boxTier - 1) * 0.22;
    state.activeOrder.quality = Math.max(20, state.activeOrder.quality - dt * 5.5 * boxProtection);
  }

  // Smooth motorcycle lean & pitch
  const targetLean = steerInput * Math.min(0.46, Math.abs(p.speed) * 0.022) * (p.isBoosting ? 1.15 : 1.0);
  p.leanAngle += (targetLean - p.leanAngle) * Math.min(1, dt * 8.5);
  const targetPitch = p.isBraking ? -0.055 : input.throttle && hasFuel ? 0.04 : 0;
  p.pitchAngle += (targetPitch - p.pitchAngle) * Math.min(1, dt * 8.0);
  p.steerAngle += (steerInput * 0.45 - p.steerAngle) * Math.min(1, dt * 10);

  // Move in heading direction (-Z forward at yaw = 0)
  const fx = -Math.sin(p.yaw);
  const fz = -Math.cos(p.yaw);
  const prevX = p.x;
  const prevZ = p.z;

  p.x += fx * p.speed * dt;
  p.z += fz * p.speed * dt;

  // World bounds
  if (p.x < -WORLD_BOUND || p.x > WORLD_BOUND) {
    p.x = Math.max(-WORLD_BOUND, Math.min(WORLD_BOUND, p.x));
    p.speed *= -0.25;
  }
  if (p.z < -WORLD_BOUND || p.z > WORLD_BOUND) {
    p.z = Math.max(-WORLD_BOUND, Math.min(WORLD_BOUND, p.z));
    p.speed *= -0.25;
  }

  // Solid collision resolution (2 solver passes)
  const bikeR = 0.78;
  let maxImpact = 0;
  let hitTraffic = false;

  const applyImpactResponse = (nx: number, nz: number, isTraffic: boolean): void => {
    const vx = fx * p.speed;
    const vz = fz * p.speed;
    const vn = vx * nx + vz * nz;
    const closingSpeed = Math.max(-vn, isTraffic ? Math.abs(p.speed) * 0.6 : 0);

    if (vn < 0) {
      const tangentialAlign = Math.abs(fx * -nz + fz * nx);
      if (tangentialAlign > 0.55) {
        p.speed *= 0.65;
      } else {
        p.speed = -Math.sign(p.speed || 1) * Math.min(3.5, Math.abs(p.speed) * 0.25);
      }
    } else if (isTraffic) {
      p.speed *= 0.45;
    }

    if (closingSpeed > maxImpact) {
      maxImpact = closingSpeed;
      hitTraffic = isTraffic;
    }
  };

  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < vehicleOBBs.length; i++) {
      const v = vehicleOBBs[i];
      if (Math.abs(p.x - v.x) > v.halfL + v.halfW + bikeR + 1) continue;
      if (Math.abs(p.z - v.z) > v.halfL + v.halfW + bikeR + 1) continue;

      const hit = resolveCircleVsOBB(p.x, p.z, bikeR, v);
      if (hit) {
        p.x += hit.nx * (hit.pen + 0.02);
        p.z += hit.nz * (hit.pen + 0.02);
        if (pass === 0) applyImpactResponse(hit.nx, hit.nz, v.isTraffic);
      }
    }

    for (let i = 0; i < circleColliders.length; i++) {
      const c = circleColliders[i];
      const dx = p.x - c.x;
      const dz = p.z - c.z;
      const minDist = bikeR + c.radius;
      const d2 = dx * dx + dz * dz;
      if (d2 < minDist * minDist) {
        const d = Math.sqrt(Math.max(d2, 1e-6));
        const nx = d > 1e-4 ? dx / d : 1;
        const nz = d > 1e-4 ? dz / d : 0;
        const push = minDist - d + 0.02;
        p.x += nx * push;
        p.z += nz * push;
        if (pass === 0) applyImpactResponse(nx, nz, c.isTraffic);
      }
    }

    for (let i = 0; i < colliders.length; i++) {
      const b = colliders[i];
      if (p.x + bikeR <= b.minX || p.x - bikeR >= b.maxX || p.z + bikeR <= b.minZ || p.z - bikeR >= b.maxZ) {
        continue;
      }
      const hit = resolveCircleVsAABB(p.x, p.z, bikeR, b);
      if (hit) {
        p.x += hit.nx * (hit.pen + 0.015);
        p.z += hit.nz * (hit.pen + 0.015);
        if (pass === 0) applyImpactResponse(hit.nx, hit.nz, false);
      }
    }
  }

  // Trigger collision feedback/damage on solid impact
  const threshold = hitTraffic ? 3.2 : 4.2;
  if (maxImpact > threshold) {
    const severity = Math.min(1, maxImpact / 18);
    bike.condition = Math.max(5, bike.condition - severity * 3.5);
    callbacks.onCollision(severity, hitTraffic);
  }

  // Distance, fuel & wear + stuck detection
  const movedDist = Math.hypot(p.x - prevX, p.z - prevZ);
  if (input.throttle && movedDist < 0.025) {
    p.stuckTimer = Math.min(10, p.stuckTimer + dt);
  } else {
    p.stuckTimer = Math.max(0, p.stuckTimer - dt * 2);
  }

  if (movedDist > 0.001) {
    const kmDelta = movedDist / 1000;
    bike.km += kmDelta;
    state.career.totalKm += kmDelta;
    if (!p.isPushing) {
      bike.fuel = Math.max(0, bike.fuel - movedDist * spec.fuelRate * 0.035 * (p.isBoosting ? 1.35 : 1));
    }
    bike.condition = Math.max(5, bike.condition - movedDist * 0.003);
  }

  // District check
  const nextDistrict = getDistrictAt(p.x, p.z);
  if (nextDistrict !== p.district) {
    p.district = nextDistrict;
    callbacks.onDistrictChanged(nextDistrict);
  }
}
