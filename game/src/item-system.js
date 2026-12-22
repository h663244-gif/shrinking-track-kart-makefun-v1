// item-system.js — pick-up items that create comebacks on a shrinking
// track. Eight glowing boxes per lap hand out five original items, weighted
// by race position: leaders get defence, trailers get the big swings. Every
// item has a visible effect so screenshots read before anything hits.

import { pickWeighted } from './seeded-random.js';

export const ITEM_DEFINITIONS = {
  chili: {
    id: 'chili', name: 'Turbo Chili', icon: '🌶', colour: '#ff3b30',
    blurb: 'A mouthful of fire: big boost, bigger flames.',
  },
  bubble: {
    id: 'bubble', name: 'Bubble Shield', icon: '🫧', colour: '#57c7ff',
    blurb: 'One soap bubble that eats a single hit.',
  },
  magnet: {
    id: 'magnet', name: 'Comeback Magnet', icon: '🧲', colour: '#ff5da2',
    blurb: 'Drags the kart ahead toward you and slows it down.',
  },
  oil: {
    id: 'oil', name: 'Oil Slick', icon: '🛢', colour: '#8a6cff',
    blurb: 'Drop a glossy puddle. Someone behind will find it.',
  },
  star: {
    id: 'star', name: 'Shrink Star', icon: '⭐', colour: '#ffd23f',
    blurb: 'Invincible, faster, and rainbow-trailed for 4 seconds.',
  },
};
export const ITEM_IDS = Object.keys(ITEM_DEFINITIONS);

// Position-weighted roulette: 1st place mostly defends, 8th mostly swings.
export function rollItemForPosition(random, position, fieldSize) {
  const trailing = fieldSize <= 1 ? 0 : (position - 1) / (fieldSize - 1);
  return pickWeighted(random, [
    ['chili', 30],
    ['bubble', 34 - trailing * 22],
    ['magnet', 6 + trailing * 26],
    ['oil', 26 - trailing * 10],
    ['star', 2 + trailing * 20],
  ]);
}

// Fresh item-box state for a race: one entry per placement on this track.
export function buildItemBoxStates(geometry) {
  return geometry.itemBoxPositions.map((placement, index) => ({
    index,
    x: placement.x,
    y: placement.y,
    available: true,
    respawnTimer: 0,
    bobPhase: index * 0.9,
  }));
}

export function updateItemBoxes(boxes, deltaSeconds) {
  for (const box of boxes) {
    box.bobPhase += deltaSeconds * 3.2;
    if (!box.available) {
      box.respawnTimer -= deltaSeconds;
      if (box.respawnTimer <= 0) box.available = true;
    }
  }
}

// Apply a used item to its kart. Effects that need the wider race (magnet
// target, oil drop) are returned as intents for the race state to resolve.
export function applyItemUse(kart, itemId) {
  const intent = { itemId, dropOil: false, magnetTarget: null };
  if (itemId === 'chili') {
    kart.boostTimer = Math.max(kart.boostTimer, 2.1);
    kart.boostPower = 1.45;
  } else if (itemId === 'bubble') {
    kart.shieldUp = true;
  } else if (itemId === 'star') {
    kart.starTimer = Math.max(kart.starTimer, 4);
    kart.boostTimer = Math.max(kart.boostTimer, 4);
    kart.boostPower = Math.max(kart.boostPower, 1.28);
  } else if (itemId === 'oil') {
    intent.dropOil = true;
  } else if (itemId === 'magnet') {
    kart.magnetTimer = 2.6;
    intent.magnetTarget = 'ahead';
  }
  return intent;
}

// A hit lands unless a bubble or star absorbs it. Returns what happened so
// the caller can play the right sound and particles.
export function resolveKartHit(kart, cause) {
  if (kart.starTimer > 0) return 'starred-through';
  if (kart.shieldUp) {
    kart.shieldUp = false;
    return 'bubble-popped';
  }
  if (kart.spinTimer <= 0) {
    kart.spinTimer = 1.15;
    kart.spinDirection = cause === 'oil' ? 1 : -1;
    kart.boostTimer = 0;
  }
  return 'spun-out';
}
