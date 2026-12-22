// seeded-random.js — deterministic pseudo-random generation for the whole
// game. Every cup, corner, rival kart and item placement is produced from a
// fixed seed, so the catalog is identical on every load and in every
// screenshot, and content counts can be asserted by counting the catalog.

// Mulberry32: a tiny, fast, well-distributed 32-bit generator.
export function makeSeededRandom(seed) {
  let state = seed >>> 0;
  return function nextRandom() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Hash a string seed ("cup-17") into a 32-bit integer for makeSeededRandom.
export function hashStringSeed(text) {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function randomInRange(random, low, high) {
  return low + random() * (high - low);
}

export function randomIntegerInRange(random, low, highInclusive) {
  return low + Math.floor(random() * (highInclusive - low + 1));
}

export function pickFromList(random, list) {
  return list[Math.floor(random() * list.length) % list.length];
}

// Fisher-Yates shuffle driven by the seeded generator (input not mutated).
export function shuffledCopy(random, list) {
  const copy = list.slice();
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    const held = copy[i];
    copy[i] = copy[j];
    copy[j] = held;
  }
  return copy;
}

// Weighted choice: entries are [value, weight] pairs.
export function pickWeighted(random, entries) {
  let total = 0;
  for (const entry of entries) total += entry[1];
  let roll = random() * total;
  for (const entry of entries) {
    roll -= entry[1];
    if (roll <= 0) return entry[0];
  }
  return entries[entries.length - 1][0];
}

export function clampNumber(value, low, high) {
  return value < low ? low : value > high ? high : value;
}

export function lerpNumber(from, to, amount) {
  return from + (to - from) * amount;
}

// Shortest signed angle from `from` to `to`, in (-PI, PI].
export function angleDifference(from, to) {
  let diff = (to - from) % (Math.PI * 2);
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

export function formatRaceTime(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return '--:--.-';
  const minutes = Math.floor(seconds / 60);
  const rest = seconds - minutes * 60;
  const whole = Math.floor(rest);
  const tenth = Math.floor((rest - whole) * 10);
  return `${minutes}:${String(whole).padStart(2, '0')}.${tenth}`;
}

export function ordinalLabel(place) {
  const suffixes = ['th', 'st', 'nd', 'rd'];
  const mod100 = place % 100;
  const suffix = suffixes[(mod100 - 20) % 10] || suffixes[mod100] || suffixes[0];
  return `${place}${suffix}`;
}
