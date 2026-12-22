// kart-physics.js — arcade kart handling with intent: velocity is split
// into forward and lateral parts, grip bleeds the lateral part away, and
// drifting (Shift) loosens that grip for sharper turns and a mini-boost on
// release. The shrinking road is enforced here: off the current width the
// kart bogs down, and the tire wall at the ghost edge bounces it back.

import { angleDifference, clampNumber } from './seeded-random.js';
import { nearestCentrelineSample } from './track-geometry.js';

export const KART_TUNING = {
  // Top speed tuned so a lap runs about 18-20 seconds on a typical cup:
  // long enough to read the shrink coming, short enough to stay frantic.
  baseTopSpeed: 275,
  acceleration: 240,
  brakeDeceleration: 470,
  reverseTopSpeed: 105,
  steeringRate: 2.55,
  gripPerSecond: 7.5,
  driftGripPerSecond: 2.1,
  driftSteeringBonus: 1.55,
  offTrackDrag: 1.9,
  wallMargin: 40,
  kartRadius: 17,
};

export function createKartState(definition, slot, isPlayer) {
  return {
    definition,
    isPlayer,
    x: slot.x,
    y: slot.y,
    vx: 0,
    vy: 0,
    heading: slot.heading,
    steerVisual: 0,
    lap: 1,
    centrelineIndex: slot.index,
    sDistance: slot.s,
    lateralOffset: slot.lateral,
    totalProgress: slot.s,
    position: 1,
    finished: false,
    finishTime: null,
    item: null,
    boostTimer: 0,
    boostPower: 1,
    shieldUp: false,
    starTimer: 0,
    spinTimer: 0,
    spinDirection: 1,
    magnetTimer: 0,
    slowedTimer: 0,
    drifting: false,
    driftCharge: 0,
    offTrack: false,
    wallScrape: 0,
    wheelSpin: 0,
    bestLapSeconds: null,
    lapStartedAt: 0,
    ai: {
      lineOffset: 0,
      targetSpeed: 0,
      itemDelay: 0,
      wobblePhase: Math.random() * Math.PI * 2,
      stuckTimer: 0,
    },
  };
}

export function kartForwardSpeed(kart) {
  return kart.vx * Math.cos(kart.heading) + kart.vy * Math.sin(kart.heading);
}

export function kartSpeedMagnitude(kart) {
  return Math.hypot(kart.vx, kart.vy);
}

// One physics step. `controls` is { throttle, brake, steer, drift } with
// steer in [-1, 1]; `roadHalfWidth` is the current (possibly shrinking)
// half width. Returns events the race layer turns into sound and particles.
export function stepKartPhysics(kart, controls, geometry, roadHalfWidth, deltaSeconds) {
  const events = { wallHit: false, driftReleased: false, enteredOffTrack: false };
  const def = kart.definition;
  const forwardX = Math.cos(kart.heading);
  const forwardY = Math.sin(kart.heading);
  let forwardSpeed = kart.vx * forwardX + kart.vy * forwardY;
  let lateralSpeed = -kart.vx * forwardY + kart.vy * forwardX;

  if (kart.spinTimer > 0) {
    kart.spinTimer -= deltaSeconds;
    kart.heading += kart.spinDirection * 9.5 * deltaSeconds;
    forwardSpeed *= Math.max(0, 1 - 3.2 * deltaSeconds);
    lateralSpeed *= Math.max(0, 1 - 3.2 * deltaSeconds);
    controls = { throttle: 0, brake: 0, steer: 0, drift: false };
  }

  // Steering: sharper while drifting, gentler at very low speed so the kart
  // never pirouettes on the grid.
  const speedFactor = clampNumber(Math.abs(forwardSpeed) / 150, 0, 1);
  const wantDrift = controls.drift && Math.abs(controls.steer) > 0.15 && forwardSpeed > 190;
  if (wantDrift && !kart.drifting) kart.driftCharge = 0;
  if (!wantDrift && kart.drifting && kart.driftCharge > 0.55) {
    kart.boostTimer = Math.max(kart.boostTimer, 0.45 + kart.driftCharge * 0.35);
    kart.boostPower = Math.max(kart.boostPower, 1.22);
    events.driftReleased = true;
  }
  kart.drifting = wantDrift;
  if (kart.drifting) kart.driftCharge = Math.min(1.6, kart.driftCharge + deltaSeconds);
  const steerRate = KART_TUNING.steeringRate * def.handlingFactor
    * (kart.drifting ? KART_TUNING.driftSteeringBonus : 1);
  const steerAmount = controls.steer * steerRate * speedFactor * deltaSeconds
    * (forwardSpeed < 0 ? -1 : 1);
  kart.heading += steerAmount;
  kart.steerVisual += (controls.steer - kart.steerVisual) * Math.min(1, deltaSeconds * 10);

  // Engine, brake and reverse.
  let topSpeed = KART_TUNING.baseTopSpeed * def.topSpeedFactor;
  if (kart.boostTimer > 0) {
    kart.boostTimer -= deltaSeconds;
    topSpeed *= kart.boostPower;
    forwardSpeed += 520 * deltaSeconds;
  }
  if (kart.slowedTimer > 0) {
    kart.slowedTimer -= deltaSeconds;
    topSpeed *= 0.62;
  }
  if (controls.throttle > 0) {
    const headroom = clampNumber(1 - forwardSpeed / (topSpeed * 1.12), 0.08, 1);
    forwardSpeed += KART_TUNING.acceleration * def.accelerationFactor
      * controls.throttle * headroom * deltaSeconds * 2.1;
  }
  if (controls.brake > 0) {
    if (forwardSpeed > 24) {
      forwardSpeed -= KART_TUNING.brakeDeceleration * deltaSeconds;
    } else {
      forwardSpeed = Math.max(-KART_TUNING.reverseTopSpeed,
        forwardSpeed - KART_TUNING.acceleration * 0.75 * deltaSeconds);
    }
  }
  // Rolling drag pulls speed toward the (possibly boosted) top speed.
  const dragRate = forwardSpeed > topSpeed ? 1.15 : 0.32;
  forwardSpeed += (Math.min(forwardSpeed, topSpeed) - forwardSpeed)
    * Math.min(1, dragRate * deltaSeconds)
    + (controls.throttle > 0 ? 0 : -forwardSpeed * 0.24 * deltaSeconds);

  // Grip: lateral velocity decays; drifting keeps the slide alive.
  const grip = kart.drifting ? KART_TUNING.driftGripPerSecond : KART_TUNING.gripPerSecond;
  lateralSpeed *= Math.exp(-grip * deltaSeconds);
  if (kart.drifting) lateralSpeed += controls.steer * 46 * deltaSeconds;

  const newForwardX = Math.cos(kart.heading);
  const newForwardY = Math.sin(kart.heading);
  kart.vx = newForwardX * forwardSpeed - newForwardY * lateralSpeed;
  kart.vy = newForwardY * forwardSpeed + newForwardX * lateralSpeed;
  kart.x += kart.vx * deltaSeconds;
  kart.y += kart.vy * deltaSeconds;
  kart.wheelSpin += forwardSpeed * deltaSeconds * 0.09;

  // Road relationship: off-track bog, tire wall at the ghost edge.
  const nearest = nearestCentrelineSample(geometry, kart.x, kart.y, kart.centrelineIndex);
  kart.centrelineIndex = nearest.index;
  kart.sDistance = nearest.s;
  kart.lateralOffset = nearest.lateral;
  const wasOffTrack = kart.offTrack;
  kart.offTrack = Math.abs(nearest.lateral) > roadHalfWidth;
  if (kart.offTrack && !wasOffTrack) events.enteredOffTrack = true;
  if (kart.offTrack && kart.starTimer <= 0) {
    const bog = Math.exp(-KART_TUNING.offTrackDrag * deltaSeconds);
    kart.vx *= bog;
    kart.vy *= bog;
  }
  const wallLimit = roadHalfWidth + KART_TUNING.wallMargin;
  if (Math.abs(nearest.lateral) > wallLimit) {
    const sign = Math.sign(nearest.lateral);
    const excess = Math.abs(nearest.lateral) - wallLimit;
    kart.x -= nearest.sample.normalX * sign * excess;
    kart.y -= nearest.sample.normalY * sign * excess;
    const outward = kart.vx * nearest.sample.normalX + kart.vy * nearest.sample.normalY;
    if (outward * sign > 0) {
      kart.vx -= nearest.sample.normalX * outward * 1.55;
      kart.vy -= nearest.sample.normalY * outward * 1.55;
      kart.vx *= 0.82;
      kart.vy *= 0.82;
      if (Math.abs(outward) > 90) events.wallHit = true;
      kart.wallScrape = 1;
    }
  }
  kart.wallScrape = Math.max(0, kart.wallScrape - deltaSeconds * 2.4);
  if (kart.starTimer > 0) kart.starTimer -= deltaSeconds;
  if (kart.magnetTimer > 0) kart.magnetTimer -= deltaSeconds;
  return events;
}

// Soft kart-to-kart contact: push apart, trade a little speed, never tunnel.
export function resolveKartContacts(karts) {
  const events = [];
  for (let i = 0; i < karts.length; i += 1) {
    for (let j = i + 1; j < karts.length; j += 1) {
      const a = karts[i];
      const b = karts[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const distance = Math.hypot(dx, dy);
      const minimum = KART_TUNING.kartRadius * 2;
      if (distance > 0.001 && distance < minimum) {
        const push = (minimum - distance) / 2;
        const nx = dx / distance;
        const ny = dy / distance;
        a.x -= nx * push; a.y -= ny * push;
        b.x += nx * push; b.y += ny * push;
        const relative = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
        if (relative < 0) {
          const impulse = -relative * 0.42;
          a.vx -= nx * impulse; a.vy -= ny * impulse;
          b.vx += nx * impulse; b.vy += ny * impulse;
          if (Math.abs(relative) > 150) events.push({ a, b, strength: Math.abs(relative) });
        }
      }
    }
  }
  return events;
}

// Heading error helper shared by AI and the wrong-way indicator.
export function headingErrorToPoint(kart, x, y) {
  return angleDifference(kart.heading, Math.atan2(y - kart.y, x - kart.x));
}
