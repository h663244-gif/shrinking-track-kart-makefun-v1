// kart-roster.js — the 96 rival kart definitions. Each rival has a name, a
// two-tone livery, a helmet colour, driving stats and a personality that
// the AI module reads (racing-line offset, aggression, item eagerness).
// Eight karts race at a time: you plus seven rivals drawn from this roster,
// rotating as the cups progress so the field keeps changing.

import {
  hashStringSeed, makeSeededRandom, pickFromList, randomInRange, shuffledCopy,
} from './seeded-random.js';

export const RIVAL_COUNT = 96;
export const RACERS_PER_RACE = 8;

const FIRST_NAMES = [
  'Momo', 'Pippa', 'Bruno', 'Ziggy', 'Nora', 'Felix', 'Ivy', 'Otto', 'Lulu',
  'Remy', 'Sasha', 'Tobias', 'Wren', 'Yara', 'Kiko', 'Dario', 'Mina', 'Hugo',
  'Opal', 'Rocco', 'Tessa', 'Ugo', 'Vera', 'Walt', 'Xenia', 'Yusuf', 'Zelda',
  'Amber', 'Boris', 'Cleo', 'Dante', 'Elif', 'Finn', 'Greta', 'Hana', 'Ivan',
  'Juno', 'Kasper', 'Lena', 'Marco', 'Nina', 'Omar', 'Petra', 'Quinn', 'Rosa',
  'Silas', 'Tara', 'Umar', 'Vito', 'Willa', 'Yuki', 'Zain', 'Alba', 'Beppe',
];
const LAST_NAMES = [
  'Pepper', 'Comet', 'Willow', 'Ember', 'Lagoon', 'Velvet', 'Cinder', 'Honey',
  'Marble', 'Breeze', 'Onyx', 'Papaya', 'Summit', 'Crystal', 'Thunder',
  'Melon', 'Ginger', 'Saffron', 'Cobalt', 'Juniper', 'Maple', 'Sorrel',
  'Tundra', 'Umber', 'Violet', 'Walnut', 'Zephyr', 'Acorn', 'Basalt',
  'Clover', 'Dune', 'Elm', 'Flint', 'Garnet', 'Harbor', 'Indigo',
];
export const PERSONALITIES = [
  { id: 'daredevil', label: 'Daredevil', lineOffset: 0.55, aggression: 0.9, itemEagerness: 0.8 },
  { id: 'metronome', label: 'Metronome', lineOffset: 0.05, aggression: 0.35, itemEagerness: 0.45 },
  { id: 'shadow', label: 'Shadow', lineOffset: -0.4, aggression: 0.6, itemEagerness: 0.65 },
  { id: 'bully', label: 'Bully', lineOffset: 0.3, aggression: 1, itemEagerness: 0.9 },
  { id: 'tourist', label: 'Tourist', lineOffset: -0.65, aggression: 0.2, itemEagerness: 0.3 },
  { id: 'rocket', label: 'Rocket', lineOffset: 0.15, aggression: 0.75, itemEagerness: 0.55 },
  { id: 'sniper', label: 'Sniper', lineOffset: -0.15, aggression: 0.5, itemEagerness: 0.95 },
  { id: 'wildcard', label: 'Wildcard', lineOffset: 0.8, aggression: 0.85, itemEagerness: 0.7 },
];

function hslColour(hue, saturation, lightness) {
  return `hsl(${Math.round(hue)}, ${Math.round(saturation)}%, ${Math.round(lightness)}%)`;
}

// One rival definition. Stats are multipliers around 1 so the physics module
// can apply them directly; skill spreads the field without making anyone
// unbeatable.
export function buildRivalDefinition(rivalIndex) {
  const random = makeSeededRandom(hashStringSeed(`rival-kart-${rivalIndex}`));
  const hue = (rivalIndex * 137.508 + randomInRange(random, -14, 14)) % 360;
  const personality = PERSONALITIES[rivalIndex % PERSONALITIES.length];
  return {
    id: `rival-${rivalIndex}`,
    number: rivalIndex + 1,
    name: `${pickFromList(random, FIRST_NAMES)} ${pickFromList(random, LAST_NAMES)}`,
    bodyColour: hslColour(hue, randomInRange(random, 68, 92), randomInRange(random, 46, 58)),
    trimColour: hslColour((hue + 150) % 360, 85, 62),
    helmetColour: hslColour((hue + 40) % 360, 80, 66),
    kartNumber: 2 + rivalIndex,
    topSpeedFactor: randomInRange(random, 0.93, 1.02),
    accelerationFactor: randomInRange(random, 0.9, 1.1),
    handlingFactor: randomInRange(random, 0.9, 1.12),
    skill: randomInRange(random, 0.82, 1),
    personality,
  };
}

let rosterCache = null;

export function buildKartRoster() {
  if (!rosterCache) {
    rosterCache = [];
    for (let i = 0; i < RIVAL_COUNT; i += 1) rosterCache.push(buildRivalDefinition(i));
  }
  return rosterCache;
}

// The player's own kart: number 1, sunset orange, balanced stats.
export function buildPlayerDefinition() {
  return {
    id: 'player',
    number: 0,
    name: 'YOU',
    bodyColour: '#ff7a1a',
    trimColour: '#ffd23f',
    helmetColour: '#fff6ea',
    kartNumber: 1,
    topSpeedFactor: 1,
    accelerationFactor: 1,
    handlingFactor: 1,
    skill: 1,
    personality: PERSONALITIES[1],
  };
}

// Pick the seven rivals for a cup: seeded by cup so the field rotates
// through all 96 rivals across the championship, strongest last on the grid.
export function pickRivalsForCup(roster, cupIndex) {
  const random = makeSeededRandom(hashStringSeed(`field-for-cup-${cupIndex}`));
  const shuffled = shuffledCopy(random, roster);
  return shuffled.slice(0, RACERS_PER_RACE - 1)
    .sort((a, b) => a.skill - b.skill);
}

export function countRosterContent(roster) {
  const names = new Set(roster.map((rival) => rival.name));
  const personalities = new Set(roster.map((rival) => rival.personality.id));
  return { rivals: roster.length, distinctNames: names.size, personalities: personalities.size };
}
