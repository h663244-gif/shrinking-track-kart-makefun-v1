// race-state.js — the race itself: grid, countdown, laps, the shrink, item
// pickups, oil puddles, magnet pulls, positions, finish and settlement.
// The width factor animates toward the current lap's target so the road
// visibly squeezes in over about a second when a lap completes, with a
// banner and a rumble of particles at the ghost edge.

import { BASE_HALF_WIDTH, LAP_WIDTH_FACTORS, LAPS_PER_RACE } from './track-catalog.js';
import { buildTrackGeometry, pointAtLapFraction } from './track-geometry.js';
import { createKartState, stepKartPhysics, resolveKartContacts } from './kart-physics.js';
import { computeAiControls, decideAiItemUse, resetAiItemDelay } from './ai-drivers.js';
import {
  applyItemUse, buildItemBoxStates, resolveKartHit, rollItemForPosition, updateItemBoxes,
} from './item-system.js';
import { pickRivalsForCup } from './kart-roster.js';
import { clampNumber, makeSeededRandom, hashStringSeed } from './seeded-random.js';

export const RACE_MODES = {
  MENU: 'menu', COUNTDOWN: 'countdown', RACING: 'racing', SETTLEMENT: 'settlement',
};

export function createRaceState(catalog, roster, playerDefinition, cupIndex) {
  const cup = catalog[cupIndex];
  const geometry = buildTrackGeometry(cup);
  const rivals = pickRivalsForCup(roster, cupIndex);
  const karts = [createKartState(playerDefinition, geometry.gridSlots[0], true)];
  rivals.forEach((rival, index) => {
    karts.push(createKartState(rival, geometry.gridSlots[index + 1], false));
  });
  for (const kart of karts) {
    kart.previousS = kart.sDistance;
    kart.crossedStartLine = false;
    const withinLap = ((kart.sDistance - geometry.length * 0.02) % geometry.length
      + geometry.length) % geometry.length;
    kart.totalProgress = withinLap - geometry.length;
  }
  return {
    mode: RACE_MODES.COUNTDOWN,
    cup,
    cupIndex,
    geometry,
    karts,
    player: karts[0],
    itemBoxes: buildItemBoxStates(geometry),
    oilPuddles: [],
    raceTime: 0,
    countdownTimer: 3.6,
    countdownShown: 4,
    widthFactor: LAP_WIDTH_FACTORS[0],
    widthTarget: LAP_WIDTH_FACTORS[0],
    shrinkFlash: 0,
    banner: null,
    bannerTimer: 0,
    finishOrder: [],
    settlementRows: null,
    random: makeSeededRandom(hashStringSeed(`race-${cupIndex}-${Date.now() % 100000}`)),
    events: [],
  };
}

export function roadHalfWidth(race) {
  return BASE_HALF_WIDTH * race.widthFactor;
}

export function widthPercentLabel(factor) {
  return `${Math.round(factor * 100)}%`;
}

function pushBanner(race, title, subtitle, seconds = 2.4) {
  race.banner = { title, subtitle };
  race.bannerTimer = seconds;
}

// Advance the whole race one step. `playerControls` comes from input;
// `effects` collects sound/particle intents for the presentation layer.
export function updateRace(race, playerControls, deltaSeconds, effects) {
  race.events.length = 0;
  if (race.bannerTimer > 0) race.bannerTimer -= deltaSeconds;
  race.shrinkFlash = Math.max(0, race.shrinkFlash - deltaSeconds * 1.4);
  // Animate the squeeze toward the lap's target width.
  const squeezeRate = 0.55;
  if (race.widthFactor > race.widthTarget) {
    race.widthFactor = Math.max(race.widthTarget, race.widthFactor - squeezeRate * deltaSeconds);
  } else if (race.widthFactor < race.widthTarget) {
    race.widthFactor = Math.min(race.widthTarget, race.widthFactor + squeezeRate * deltaSeconds);
  }
  updateItemBoxes(race.itemBoxes, deltaSeconds);

  if (race.mode === RACE_MODES.COUNTDOWN) {
    race.countdownTimer -= deltaSeconds;
    const shown = Math.ceil(race.countdownTimer - 0.6);
    if (shown !== race.countdownShown && shown >= 0) {
      race.countdownShown = shown;
      effects.push({ type: shown === 0 ? 'go' : 'countdown-beep', value: shown });
      if (shown === 0) {
        race.mode = RACE_MODES.RACING;
        pushBanner(race, 'GO!', `Lap 1 — road at ${widthPercentLabel(LAP_WIDTH_FACTORS[0])} width`, 1.4);
        for (const kart of race.karts) kart.lapStartedAt = 0;
      }
    }
    return;
  }
  if (race.mode !== RACE_MODES.RACING) return;
  race.raceTime += deltaSeconds;
  const halfWidth = roadHalfWidth(race);

  for (const kart of race.karts) {
    if (kart.finished) {
      // Finished karts cruise on autopilot so the scene stays alive.
      const cruise = computeAiControls(kart, race.geometry, {
        roadHalfWidth: halfWidth, playerProgress: race.player.totalProgress, racing: false,
      }, deltaSeconds);
      stepKartPhysics(kart, cruise, race.geometry, halfWidth, deltaSeconds);
      continue;
    }
    let controls;
    if (kart.isPlayer) {
      controls = playerControls;
      if (playerControls.useItem && kart.item) useKartItem(race, kart, effects);
    } else {
      controls = computeAiControls(kart, race.geometry, {
        roadHalfWidth: halfWidth, playerProgress: race.player.totalProgress, racing: true,
      }, deltaSeconds);
      if (decideAiItemUse(kart, race.karts, deltaSeconds, race.random)) {
        useKartItem(race, kart, effects);
      }
    }
    const events = stepKartPhysics(kart, controls, race.geometry, halfWidth, deltaSeconds);
    if (events.wallHit) effects.push({ type: 'wall-hit', kart });
    if (events.driftReleased) effects.push({ type: 'drift-boost', kart });
    if (events.enteredOffTrack && kart.isPlayer) effects.push({ type: 'off-track', kart });
    updateKartProgress(race, kart, effects);
    checkItemPickup(race, kart, effects);
    checkOilPuddles(race, kart, effects);
  }
  applyMagnetPulls(race, deltaSeconds);
  const contacts = resolveKartContacts(race.karts);
  for (const contact of contacts) {
    effects.push({ type: 'kart-bump', kart: contact.a, other: contact.b });
    if (contact.a.starTimer > 0 && contact.b.spinTimer <= 0) {
      effects.push({ type: 'hit', kart: contact.b, outcome: resolveKartHit(contact.b, 'star') });
    }
    if (contact.b.starTimer > 0 && contact.a.spinTimer <= 0) {
      effects.push({ type: 'hit', kart: contact.a, outcome: resolveKartHit(contact.a, 'star') });
    }
  }
  updatePositions(race);
  if (race.player.finished && race.mode === RACE_MODES.RACING) {
    finishRace(race, effects);
  }
}

// Lap counting by finish-line crossings: the line sits at lap fraction
// 0.02 with the grid just behind it, so progress before the first crossing
// is small and negative (pole position highest) and each later crossing
// completes a lap — which is when the track shrinks.
function updateKartProgress(race, kart, effects) {
  const length = race.geometry.length;
  const finishS = length * 0.02;
  const previousS = kart.previousS ?? kart.sDistance;
  const crossedForward = previousS < finishS && kart.sDistance >= finishS
    && kart.sDistance - previousS < length * 0.5;
  if (crossedForward) {
    if (!kart.crossedStartLine) {
      kart.crossedStartLine = true;
      kart.lapStartedAt = race.raceTime;
    } else {
      kart.lap += 1;
      onLapCompleted(race, kart, effects);
    }
  }
  kart.previousS = kart.sDistance;
  const withinLap = ((kart.sDistance - finishS) % length + length) % length;
  kart.totalProgress = (kart.lap - 1) * length
    + (kart.crossedStartLine ? withinLap : withinLap - length);
}

function onLapCompleted(race, kart, effects) {
  const lapSeconds = race.raceTime - kart.lapStartedAt;
  if (kart.lap > 1 && lapSeconds > 5) {
    kart.bestLapSeconds = kart.bestLapSeconds === null
      ? lapSeconds : Math.min(kart.bestLapSeconds, lapSeconds);
  }
  kart.lapStartedAt = race.raceTime;
  if (kart.lap > LAPS_PER_RACE) {
    kart.finished = true;
    kart.finishTime = race.raceTime;
    race.finishOrder.push(kart);
    effects.push({ type: 'kart-finished', kart });
    if (kart.isPlayer) {
      pushBanner(race, 'FINISH!', 'Three laps, one very narrow track. Settlement incoming…', 2.6);
    }
    return;
  }
  if (kart.isPlayer) {
    const factor = LAP_WIDTH_FACTORS[kart.lap - 1];
    race.widthTarget = factor;
    race.shrinkFlash = 1;
    pushBanner(
      race,
      `LAP ${kart.lap} — TRACK SHRUNK!`,
      `Road now ${widthPercentLabel(factor)} wide. The ghost outline is where it used to be.`,
      2.8,
    );
    effects.push({ type: 'track-shrunk', kart, factor });
  }
}

function checkItemPickup(race, kart, effects) {
  if (kart.item || kart.finished) return;
  for (const box of race.itemBoxes) {
    if (!box.available) continue;
    const dx = kart.x - box.x;
    const dy = kart.y - box.y;
    if (dx * dx + dy * dy < 34 * 34) {
      box.available = false;
      box.respawnTimer = 6;
      kart.item = rollItemForPosition(race.random, kart.position, race.karts.length);
      if (!kart.isPlayer) resetAiItemDelay(kart, race.random);
      effects.push({ type: 'item-pickup', kart, item: kart.item, x: box.x, y: box.y });
      return;
    }
  }
}

export function useKartItem(race, kart, effects) {
  if (!kart.item) return false;
  const itemId = kart.item;
  kart.item = null;
  const intent = applyItemUse(kart, itemId);
  if (intent.dropOil) {
    race.oilPuddles.push({
      x: kart.x - Math.cos(kart.heading) * 30,
      y: kart.y - Math.sin(kart.heading) * 30,
      owner: kart,
      age: 0,
      radius: 26,
    });
  }
  effects.push({ type: 'item-used', kart, item: itemId });
  return true;
}

function checkOilPuddles(race, kart, effects) {
  if (kart.spinTimer > 0 || kart.starTimer > 0) return;
  for (const puddle of race.oilPuddles) {
    if (puddle.owner === kart && puddle.age < 1.2) continue;
    const dx = kart.x - puddle.x;
    const dy = kart.y - puddle.y;
    if (dx * dx + dy * dy < puddle.radius * puddle.radius) {
      const outcome = resolveKartHit(kart, 'oil');
      effects.push({ type: 'hit', kart, outcome, cause: 'oil' });
      puddle.age = 999;
      return;
    }
  }
}

function applyMagnetPulls(race, deltaSeconds) {
  for (const kart of race.karts) {
    if (kart.magnetTimer <= 0) continue;
    let target = null;
    let bestGap = Infinity;
    for (const other of race.karts) {
      const gap = other.totalProgress - kart.totalProgress;
      if (other !== kart && gap > 40 && gap < bestGap) { bestGap = gap; target = other; }
    }
    if (target && bestGap < 1600) {
      const dx = target.x - kart.x;
      const dy = target.y - kart.y;
      const distance = Math.hypot(dx, dy) || 1;
      kart.vx += (dx / distance) * 300 * deltaSeconds;
      kart.vy += (dy / distance) * 300 * deltaSeconds;
      target.slowedTimer = Math.max(target.slowedTimer, 0.25);
    }
  }
  for (const puddle of race.oilPuddles) puddle.age += deltaSeconds;
  race.oilPuddles = race.oilPuddles.filter((puddle) => puddle.age < 26);
}

export function updatePositions(race) {
  const sorted = race.karts.slice().sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.totalProgress - a.totalProgress;
  });
  sorted.forEach((kart, index) => { kart.position = index + 1; });
  race.standings = sorted;
  return sorted;
}

// When the player finishes, remaining karts are placed by progress and the
// settlement rows are frozen for the results screen.
export function finishRace(race, effects) {
  const standings = updatePositions(race);
  race.settlementStandings = standings;
  race.mode = RACE_MODES.SETTLEMENT;
  effects.push({ type: 'race-settled', standings });
  return standings;
}

// Test/playtest helper: move a kart to a lap fraction (used by screenshot
// poses and the automated playtest, never by normal play).
export function placeKartAtLapFraction(race, kart, fraction, lateral, lap) {
  const at = pointAtLapFraction(race.geometry, fraction);
  kart.x = at.x + at.normalX * lateral;
  kart.y = at.y + at.normalY * lateral;
  kart.heading = Math.atan2(at.tangentY, at.tangentX);
  kart.vx = at.tangentX * 300;
  kart.vy = at.tangentY * 300;
  kart.centrelineIndex = at.index;
  kart.sDistance = at.s;
  kart.previousS = at.s;
  kart.crossedStartLine = true;
  kart.lap = lap;
  const withinLap = ((at.s - race.geometry.length * 0.02) % race.geometry.length
    + race.geometry.length) % race.geometry.length;
  kart.totalProgress = (lap - 1) * race.geometry.length + withinLap;
  kart.lapStartedAt = race.raceTime;
}

export function clampRaceDelta(deltaSeconds) {
  return clampNumber(deltaSeconds, 0, 1 / 30);
}
