// track-geometry.js — turns a cup's 12 corners into a smooth closed
// centreline (Catmull-Rom spline, 60 samples per corner segment), with
// tangents, normals, curvature, arc length, starting-grid slots, item-box
// positions and scenery placement that keeps clear of the road at its
// widest (lap 1) width.

import { BASE_HALF_WIDTH } from './track-catalog.js';
import { makeSeededRandom, randomInRange } from './seeded-random.js';

export const SAMPLES_PER_CORNER = 60;

function catmullRomPoint(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return {
    x: 0.5 * ((2 * p1.x) + (-p0.x + p2.x) * t
      + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2
      + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
    y: 0.5 * ((2 * p1.y) + (-p0.y + p2.y) * t
      + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2
      + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
  };
}

// Build the full geometry for one cup definition.
export function buildTrackGeometry(cup) {
  const corners = cup.corners;
  const count = corners.length;
  const samples = [];
  for (let i = 0; i < count; i += 1) {
    const p0 = corners[(i - 1 + count) % count];
    const p1 = corners[i];
    const p2 = corners[(i + 1) % count];
    const p3 = corners[(i + 2) % count];
    for (let step = 0; step < SAMPLES_PER_CORNER; step += 1) {
      const point = catmullRomPoint(p0, p1, p2, p3, step / SAMPLES_PER_CORNER);
      samples.push({ x: point.x, y: point.y, cornerIndex: i });
    }
  }
  // Tangents, normals, curvature and cumulative arc length.
  let length = 0;
  for (let i = 0; i < samples.length; i += 1) {
    const prev = samples[(i - 1 + samples.length) % samples.length];
    const next = samples[(i + 1) % samples.length];
    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    const span = Math.hypot(dx, dy) || 1;
    samples[i].tangentX = dx / span;
    samples[i].tangentY = dy / span;
    samples[i].normalX = -samples[i].tangentY;
    samples[i].normalY = samples[i].tangentX;
    const stepLength = Math.hypot(samples[i].x - prev.x, samples[i].y - prev.y);
    length += stepLength;
    samples[i].s = length;
  }
  for (let i = 0; i < samples.length; i += 1) {
    const ahead = samples[(i + 14) % samples.length];
    const turn = Math.atan2(
      samples[i].tangentX * ahead.tangentY - samples[i].tangentY * ahead.tangentX,
      samples[i].tangentX * ahead.tangentX + samples[i].tangentY * ahead.tangentY,
    );
    samples[i].curvature = turn;
  }
  const bounds = computeSampleBounds(samples);
  const geometry = {
    cup,
    samples,
    length,
    bounds,
    halfWidth: BASE_HALF_WIDTH,
    startIndex: Math.floor(samples.length * 0.02),
  };
  geometry.gridSlots = buildStartingGridSlots(geometry);
  geometry.itemBoxPositions = cup.itemBoxes.map((box) => {
    const at = pointAtLapFraction(geometry, box.lapFraction);
    return {
      x: at.x + at.normalX * box.lateralOffset * BASE_HALF_WIDTH,
      y: at.y + at.normalY * box.lateralOffset * BASE_HALF_WIDTH,
      lapFraction: box.lapFraction,
      lateralOffset: box.lateralOffset,
    };
  });
  geometry.scenery = scatterScenery(geometry, cup);
  return geometry;
}

function computeSampleBounds(samples) {
  let minX = Infinity; let minY = Infinity; let maxX = -Infinity; let maxY = -Infinity;
  for (const sample of samples) {
    minX = Math.min(minX, sample.x); maxX = Math.max(maxX, sample.x);
    minY = Math.min(minY, sample.y); maxY = Math.max(maxY, sample.y);
  }
  return { minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY };
}

// Interpolated centreline point at arc distance s (wraps around the lap).
export function pointAtDistance(geometry, s) {
  const { samples, length } = geometry;
  const wrapped = ((s % length) + length) % length;
  let low = 0;
  let high = samples.length - 1;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if (samples[mid].s < wrapped) low = mid + 1;
    else high = mid;
  }
  const index = low;
  const current = samples[index];
  const prev = samples[(index - 1 + samples.length) % samples.length];
  const segment = current.s - prev.s || 1;
  const amount = Math.min(1, Math.max(0, (wrapped - prev.s) / segment));
  return {
    x: prev.x + (current.x - prev.x) * amount,
    y: prev.y + (current.y - prev.y) * amount,
    tangentX: current.tangentX,
    tangentY: current.tangentY,
    normalX: current.normalX,
    normalY: current.normalY,
    curvature: current.curvature,
    index,
    s: wrapped,
  };
}

export function pointAtLapFraction(geometry, fraction) {
  return pointAtDistance(geometry, fraction * geometry.length);
}

// Nearest centreline sample to a world point, searching a window around a
// hint index (karts move continuously, so the window is plenty) with a
// coarse full search as fallback when the hint is stale.
export function nearestCentrelineSample(geometry, x, y, hintIndex) {
  const { samples } = geometry;
  const total = samples.length;
  let bestIndex = hintIndex % total;
  let bestDistance = Infinity;
  const window = 90;
  for (let offset = -window; offset <= window; offset += 1) {
    const index = (hintIndex + offset + total * 2) % total;
    const dx = samples[index].x - x;
    const dy = samples[index].y - y;
    const distance = dx * dx + dy * dy;
    if (distance < bestDistance) { bestDistance = distance; bestIndex = index; }
  }
  if (bestDistance > 260 * 260) {
    for (let index = 0; index < total; index += 6) {
      const dx = samples[index].x - x;
      const dy = samples[index].y - y;
      const distance = dx * dx + dy * dy;
      if (distance < bestDistance) { bestDistance = distance; bestIndex = index; }
    }
    for (let offset = -8; offset <= 8; offset += 1) {
      const index = (bestIndex + offset + total) % total;
      const dx = samples[index].x - x;
      const dy = samples[index].y - y;
      const distance = dx * dx + dy * dy;
      if (distance < bestDistance) { bestDistance = distance; bestIndex = index; }
    }
  }
  const sample = samples[bestIndex];
  const lateral = (x - sample.x) * sample.normalX + (y - sample.y) * sample.normalY;
  return { index: bestIndex, s: sample.s, lateral, distance: Math.sqrt(bestDistance), sample };
}

// Eight grid slots behind the finish line: two columns, staggered rows,
// pole position on the inside. Slot 0 is the player's front-row start.
export function buildStartingGridSlots(geometry) {
  const slots = [];
  const finish = pointAtLapFraction(geometry, 0.02);
  for (let i = 0; i < 8; i += 1) {
    const row = Math.floor(i / 2);
    const column = i % 2;
    const back = 52 + row * 134;
    const side = (column === 0 ? -0.42 : 0.42) * BASE_HALF_WIDTH;
    const at = pointAtDistance(geometry, finish.s - back);
    slots.push({
      x: at.x + at.normalX * side,
      y: at.y + at.normalY * side,
      heading: Math.atan2(at.tangentY, at.tangentX),
      s: at.s,
      index: at.index,
      lateral: side,
    });
  }
  return slots;
}

export function finishLinePlacement(geometry) {
  const at = pointAtLapFraction(geometry, 0.02);
  return { ...at, angle: Math.atan2(at.tangentY, at.tangentX) };
}

// Deterministic scenery: trees, balloons, tents and tire stacks scattered
// inside and outside the loop, always clear of the lap-1 road plus margin.
function scatterScenery(geometry, cup) {
  const random = makeSeededRandom(cup.scenerySeed);
  const { bounds, samples } = geometry;
  const clearOfRoad = (x, y, margin) => {
    for (let i = 0; i < samples.length; i += 8) {
      const dx = samples[i].x - x;
      const dy = samples[i].y - y;
      if (dx * dx + dy * dy < margin * margin) return false;
    }
    return true;
  };
  const trees = [];
  let attempts = 0;
  while (trees.length < 150 && attempts < 2400) {
    attempts += 1;
    const x = randomInRange(random, bounds.minX - 260, bounds.maxX + 260);
    const y = randomInRange(random, bounds.minY - 220, bounds.maxY + 220);
    if (clearOfRoad(x, y, BASE_HALF_WIDTH + 58)) {
      trees.push({ x, y, radius: randomInRange(random, 15, 30), tone: random() });
    }
  }
  const balloons = [];
  for (let i = 0; i < 7; i += 1) {
    balloons.push({
      x: randomInRange(random, bounds.minX - 120, bounds.maxX + 120),
      y: randomInRange(random, bounds.minY - 160, bounds.maxY + 60),
      radius: randomInRange(random, 26, 40),
      hue: Math.floor(random() * 360),
      bobPhase: random() * Math.PI * 2,
    });
  }
  const tents = [];
  attempts = 0;
  while (tents.length < 10 && attempts < 600) {
    attempts += 1;
    const x = randomInRange(random, bounds.minX - 200, bounds.maxX + 200);
    const y = randomInRange(random, bounds.minY - 180, bounds.maxY + 180);
    if (clearOfRoad(x, y, BASE_HALF_WIDTH + 95)) {
      tents.push({ x, y, hue: Math.floor(random() * 360), size: randomInRange(random, 30, 46) });
    }
  }
  return { trees, balloons, tents };
}
