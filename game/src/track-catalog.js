// track-catalog.js — the 60 shrinking cups. Each cup is one procedurally
// generated track with exactly 12 named corners and 8 item-box placements,
// so the catalog really holds 60 tracks, 720 corners and 480 item boxes.
// Shapes come from a seeded radial function (star-convex, never crossing
// itself), palettes cycle through ten hand-tuned biomes, and every name is
// assembled from seeded parts so no two cups read alike.

import {
  hashStringSeed, makeSeededRandom, pickFromList, randomInRange,
} from './seeded-random.js';

export const CUP_COUNT = 60;
export const CORNERS_PER_TRACK = 12;
export const ITEM_BOXES_PER_TRACK = 8;
export const LAPS_PER_RACE = 3;
// The mechanic, as data: road width by lap. Lap 1 is the full road, lap 2
// keeps 72% of it, lap 3 keeps 48%. Ghost outlines of the lost width stay
// painted on the ground so the shrink is always visible.
export const LAP_WIDTH_FACTORS = [1, 0.72, 0.48];
export const BASE_HALF_WIDTH = 96;

const BIOME_PALETTES = [
  { biome: 'Sunset Bay', skyTop: '#ff9a5a', skyBottom: '#ffd66e', groundA: '#57b24a', groundB: '#4aa33f', groundSpeck: '#6fc75e', road: '#4a4a58', roadEdge: '#f5f0e6', kerbA: '#e63b3b', kerbB: '#fff6ea', treeDark: '#2e7d32', treeLight: '#66bb4a', accent: '#ffcf3f', water: '#3fa7d6' },
  { biome: 'Candy Hills', skyTop: '#ff8fd1', skyBottom: '#ffe3f3', groundA: '#7ed957', groundB: '#6cc94a', groundSpeck: '#a5ec8a', road: '#5b4a6e', roadEdge: '#fff0fa', kerbA: '#ff4d9d', kerbB: '#ffffff', treeDark: '#3f9e4d', treeLight: '#8fe388', accent: '#ff4d9d', water: '#7fd8f7' },
  { biome: 'Lagoon Coast', skyTop: '#37b6ff', skyBottom: '#c9f4ff', groundA: '#f2d492', groundB: '#eac67e', groundSpeck: '#fbe7b2', road: '#3d4a5c', roadEdge: '#ffffff', kerbA: '#ff7a45', kerbB: '#fff6ea', treeDark: '#1f8a70', treeLight: '#3ec98f', accent: '#ff7a45', water: '#1b9aaa' },
  { biome: 'Autumn Vale', skyTop: '#ff8c42', skyBottom: '#ffe0b3', groundA: '#b5a642', groundB: '#a39438', groundSpeck: '#cbbd5e', road: '#4e4238', roadEdge: '#fdf3e0', kerbA: '#d64533', kerbB: '#fff3df', treeDark: '#b5541e', treeLight: '#e8862e', accent: '#ffd23f', water: '#5b8e7d' },
  { biome: 'Neon Dusk', skyTop: '#3b1d6e', skyBottom: '#b83a8c', groundA: '#2e5e4e', groundB: '#27503f', groundSpeck: '#3c7a63', road: '#2c2c3e', roadEdge: '#7df9ff', kerbA: '#ff2e88', kerbB: '#f4f4ff', treeDark: '#14532d', treeLight: '#2f9e63', accent: '#7df9ff', water: '#274690' },
  { biome: 'Alpine Meadow', skyTop: '#6ec6ff', skyBottom: '#e8f7ff', groundA: '#63c74d', groundB: '#54b53f', groundSpeck: '#8fe06f', road: '#46505e', roadEdge: '#ffffff', kerbA: '#e63b3b', kerbB: '#ffffff', treeDark: '#1e6b3a', treeLight: '#3fae5a', accent: '#ffcf3f', water: '#4fc3e8' },
  { biome: 'Desert Mirage', skyTop: '#ffb347', skyBottom: '#fff0c9', groundA: '#edc987', groundB: '#e0b96f', groundSpeck: '#f7deb0', road: '#5a4a3a', roadEdge: '#fff8ea', kerbA: '#c7512f', kerbB: '#fff3df', treeDark: '#5e8c31', treeLight: '#8fbf4d', accent: '#e63b3b', water: '#57b8c9' },
  { biome: 'Berry Forest', skyTop: '#7b5ea7', skyBottom: '#f3c6ff', groundA: '#4e9a51', groundB: '#418a44', groundSpeck: '#6cbc6f', road: '#463a52', roadEdge: '#f7efff', kerbA: '#9b3de0', kerbB: '#ffffff', treeDark: '#27632f', treeLight: '#4da653', accent: '#ff5da2', water: '#6a8eae' },
  { biome: 'Coral Shores', skyTop: '#ff7e67', skyBottom: '#ffd9a0', groundA: '#f6d8a8', groundB: '#eec98d', groundSpeck: '#fdeac4', road: '#44546a', roadEdge: '#ffffff', kerbA: '#ff5a5a', kerbB: '#fff6ea', treeDark: '#2a9d8f', treeLight: '#52c2a8', accent: '#ffd23f', water: '#2a9d8f' },
  { biome: 'Golden Savannah', skyTop: '#ffa53f', skyBottom: '#ffe9b8', groundA: '#c9b458', groundSpeck: '#dcc96f', groundB: '#b8a24a', road: '#54432f', roadEdge: '#fff6e0', kerbA: '#b33a2b', kerbB: '#fff3df', treeDark: '#6b7f2a', treeLight: '#97a83f', accent: '#ff8c42', water: '#7fb3b0' },
];

const CUP_NAME_OPENERS = ['Sunset', 'Turbo', 'Shrinking', 'Golden', 'Candy', 'Thunder', 'Velvet', 'Crystal', 'Ember', 'Lagoon', 'Comet', 'Honey', 'Pepper', 'Marble', 'Breeze', 'Cinder', 'Willow', 'Onyx', 'Papaya', 'Summit'];
const CUP_NAME_CLOSERS = ['Grand Prix', 'Cup', 'Shrinkdown', 'Classic', 'Squeeze', 'Trophy', 'Derby', 'Challenge', 'Showdown', 'Invitational'];
const CORNER_NAME_PARTS = [
  'Hairpin', 'Sweeper', 'Kink', 'Carousel', 'Chicane', 'Esses', 'Bend', 'Hook',
  'Spiral', 'Dip', 'Crest', 'Elbow', 'Funnel', 'Gate', 'Notch', 'Loop',
];
const CORNER_NAME_FLAVOURS = [
  'Melon', 'Pepper', 'Comet', 'Willow', 'Ember', 'Lagoon', 'Velvet', 'Cinder',
  'Honey', 'Marble', 'Breeze', 'Onyx', 'Papaya', 'Summit', 'Crystal', 'Thunder',
];

// One cup definition: name, palette, the 12 corner control points (angle +
// radius around the centre), scenery seed and item-box placements. The
// geometry module turns corners into a smooth centreline.
export function buildCupDefinition(cupIndex) {
  const random = makeSeededRandom(hashStringSeed(`shrinking-cup-${cupIndex}`));
  const palette = BIOME_PALETTES[cupIndex % BIOME_PALETTES.length];
  const biomeWord = palette.biome.split(' ')[0];
  let opener = pickFromList(random, CUP_NAME_OPENERS);
  if (opener === biomeWord) opener = pickFromList(random, CUP_NAME_OPENERS);
  const name = `${opener} ${biomeWord} ${pickFromList(random, CUP_NAME_CLOSERS)}`;
  // Radial harmonics: 2-4 lobes with limited amplitude keep the loop convex
  // enough to race while every cup still has its own silhouette.
  const lobeCount = 2 + Math.floor(random() * 3);
  const lobePhase = random() * Math.PI * 2;
  const lobeDepth = randomInRange(random, 0.10, 0.24);
  const wobbleDepth = randomInRange(random, 0.03, 0.09);
  const wobblePhase = random() * Math.PI * 2;
  const radiusX = randomInRange(random, 832, 1014);
  const radiusY = radiusX * randomInRange(random, 0.58, 0.74);
  const rotation = randomInRange(random, -0.35, 0.35);
  const corners = [];
  for (let i = 0; i < CORNERS_PER_TRACK; i += 1) {
    const angle = (i / CORNERS_PER_TRACK) * Math.PI * 2 + randomInRange(random, -0.06, 0.06);
    const radial = 1
      + lobeDepth * Math.sin(angle * lobeCount + lobePhase)
      + wobbleDepth * Math.sin(angle * 5 + wobblePhase);
    const localX = Math.cos(angle) * radiusX * radial;
    const localY = Math.sin(angle) * radiusY * radial;
    corners.push({
      number: i + 1,
      name: `${pickFromList(random, CORNER_NAME_FLAVOURS)} ${pickFromList(random, CORNER_NAME_PARTS)}`,
      x: localX * Math.cos(rotation) - localY * Math.sin(rotation),
      y: localX * Math.sin(rotation) + localY * Math.cos(rotation),
      tightness: randomInRange(random, 0.6, 1.4),
    });
  }
  // 8 item boxes spread around the lap, alternating lateral offsets so the
  // racing line has to move to collect them all.
  const itemBoxes = [];
  for (let i = 0; i < ITEM_BOXES_PER_TRACK; i += 1) {
    itemBoxes.push({
      lapFraction: (i + 0.5) / ITEM_BOXES_PER_TRACK + randomInRange(random, -0.02, 0.02),
      lateralOffset: [0, -0.45, 0.45, 0, -0.5, 0.5, 0, -0.35][i],
    });
  }
  return {
    index: cupIndex,
    number: cupIndex + 1,
    name,
    palette,
    corners,
    itemBoxes,
    scenerySeed: hashStringSeed(`scenery-${cupIndex}`),
    crowdSeed: hashStringSeed(`crowd-${cupIndex}`),
    parLapSeconds: Math.round(randomInRange(random, 17, 22)),
  };
}

let catalogCache = null;

// The full 60-cup catalog, built once and shared.
export function buildTrackCatalog() {
  if (!catalogCache) {
    catalogCache = [];
    for (let i = 0; i < CUP_COUNT; i += 1) catalogCache.push(buildCupDefinition(i));
  }
  return catalogCache;
}

// Count the real content by walking the catalog — the numbers in the title
// are asserted against this, never trusted from prose.
export function countCatalogContent(catalog) {
  let corners = 0;
  let itemBoxes = 0;
  const names = new Set();
  for (const cup of catalog) {
    corners += cup.corners.length;
    itemBoxes += cup.itemBoxes.length;
    names.add(cup.name);
  }
  return { cups: catalog.length, corners, itemBoxes, distinctNames: names.size };
}
