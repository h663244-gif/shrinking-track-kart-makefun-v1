// ai-drivers.js — rival brains. Each AI aims at a point ahead on the
// centreline, offset by personality (daredevils hug the outside, shadows
// cut inside), brakes for curvature it can see coming, drifts the tight
// corners, uses items after a personality delay, and gets a mild rubber
// band so the pack stays a race instead of a parade. As the track shrinks
// the offsets clamp to the narrower road — lap 3 is where AI mistakes show.

import { clampNumber } from './seeded-random.js';
import { pointAtDistance } from './track-geometry.js';
import { headingErrorToPoint, kartForwardSpeed, KART_TUNING } from './kart-physics.js';

// Controls for one AI kart this step. `context` carries the road half width,
// the player's progress (for rubber-banding) and the race clock.
export function computeAiControls(kart, geometry, context, deltaSeconds) {
  const def = kart.definition;
  const personality = def.personality;
  kart.ai.wobblePhase += deltaSeconds * (0.7 + personality.aggression);
  const speed = Math.abs(kartForwardSpeed(kart));
  const lookahead = 120 + speed * 0.42;
  const wobble = Math.sin(kart.ai.wobblePhase) * 0.12;
  const wantedOffset = (personality.lineOffset + wobble)
    * Math.min(context.roadHalfWidth * 0.78, 74);
  kart.ai.lineOffset += (wantedOffset - kart.ai.lineOffset)
    * Math.min(1, deltaSeconds * 1.6);
  const target = pointAtDistance(geometry, kart.sDistance + lookahead);
  const targetX = target.x + target.normalX * kart.ai.lineOffset;
  const targetY = target.y + target.normalY * kart.ai.lineOffset;
  const error = headingErrorToPoint(kart, targetX, targetY);
  const steer = clampNumber(error * 2.1, -1, 1);

  // Corner speed from the sharpest curvature in the braking zone.
  let sharpest = 0;
  for (let probe = 60; probe <= 340; probe += 56) {
    const ahead = pointAtDistance(geometry, kart.sDistance + probe);
    sharpest = Math.max(sharpest, Math.abs(ahead.curvature));
  }
  const cornerFactor = clampNumber(1.06 - sharpest * 1.5, 0.42, 1);
  let targetSpeed = KART_TUNING.baseTopSpeed * def.topSpeedFactor
    * def.skill * cornerFactor;
  // Mild rubber band: trailers gain a little, runaway leaders ease off.
  const gapToPlayer = kart.totalProgress - context.playerProgress;
  if (gapToPlayer < -900) targetSpeed *= 1.045;
  else if (gapToPlayer > 1400) targetSpeed *= 0.965;
  if (context.roadHalfWidth < 60) targetSpeed *= 0.94;
  kart.ai.targetSpeed = targetSpeed;

  const forward = kartForwardSpeed(kart);
  const throttle = forward < targetSpeed ? 1 : 0.25;
  const brake = forward > targetSpeed + 55 && Math.abs(error) > 0.16 ? 1 : 0;
  const drift = Math.abs(error) > 0.34 && forward > 265
    && personality.aggression > 0.45;
  // Stuck recovery: reverse briefly if barely moving while racing.
  if (context.racing && speed < 26) kart.ai.stuckTimer += deltaSeconds;
  else kart.ai.stuckTimer = 0;
  if (kart.ai.stuckTimer > 1.4 && kart.ai.stuckTimer < 2.1) {
    return { throttle: 0, brake: 1, steer: -steer, drift: false, useItem: false };
  }
  return { throttle, brake, steer, drift, useItem: false };
}

// Item timing: eager personalities fire almost at once, tourists daydream.
// Oil is dropped when someone is close behind; the magnet only fires with a
// kart actually ahead in range.
export function decideAiItemUse(kart, karts, deltaSeconds, random) {
  if (!kart.item || kart.spinTimer > 0) return false;
  kart.ai.itemDelay -= deltaSeconds;
  if (kart.ai.itemDelay > 0) return false;
  const eagerness = kart.definition.personality.itemEagerness;
  if (kart.item === 'oil') {
    const chaserClose = karts.some((other) => other !== kart
      && kart.totalProgress - other.totalProgress > 0
      && kart.totalProgress - other.totalProgress < 520);
    if (!chaserClose && random() > 0.01) return false;
  }
  if (kart.item === 'magnet') {
    const targetAhead = karts.some((other) => other !== kart
      && other.totalProgress - kart.totalProgress > 60
      && other.totalProgress - kart.totalProgress < 1500);
    if (!targetAhead) return false;
  }
  if (kart.item === 'bubble' && kart.shieldUp) return false;
  kart.ai.itemDelay = 2.5 + random() * 5 * (1.2 - eagerness);
  return random() < 0.25 + eagerness * 0.7;
}

export function resetAiItemDelay(kart, random) {
  kart.ai.itemDelay = 0.7 + random() * 2.4
    * (1.25 - kart.definition.personality.itemEagerness);
}
