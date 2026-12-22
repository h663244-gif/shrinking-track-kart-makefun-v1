// screenshot-poses.js — deterministic poses for the four screenshots, set
// up through the same race state normal play uses (real karts, real items,
// real shrink widths), then stepped with autopilot physics so flames,
// particles and positions are genuine renders, never composites.
//   cover      — whole loop, grid, item boxes, finish, ghost widths, LAP 1/3
//   lap2       — mid-race at 72% width, boost flames, shrink banner
//   lap3       — 48% final stretch, finish line ahead, rivals close
//   settlement — standings, points, championship, next cup

import { LAP_WIDTH_FACTORS } from './track-catalog.js';
import {
  RACE_MODES, placeKartAtLapFraction, updatePositions, updateRace,
} from './race-state.js';
import { computeAiControls } from './ai-drivers.js';
import { roadHalfWidth } from './race-state.js';

function autopilotControls(race, kart, deltaSeconds) {
  return computeAiControls(kart, race.geometry, {
    roadHalfWidth: roadHalfWidth(race),
    playerProgress: race.player.totalProgress,
    racing: true,
  }, deltaSeconds);
}

// Step the race with every kart on autopilot so the pose has real motion,
// drift, item use and particle history baked in.
export function stepPoseRace(race, seconds, effects) {
  const step = 1 / 60;
  const steps = Math.round(seconds / step);
  for (let i = 0; i < steps; i += 1) {
    const controls = autopilotControls(race, race.player, step);
    updateRace(race, { ...controls, useItem: false }, step, effects);
    effects.length = 0;
  }
  updatePositions(race);
}

function scatterField(race, centreFraction, lap, spread) {
  const progressOffsets = [2.2, 0.7, -0.2, -1.1, -2.0, -2.9, -3.8, -4.7];
  race.karts.forEach((kart, index) => {
    const offset = progressOffsets[index] * spread;
    const lateral = [0, -34, 34, -52, 52, -20, 20, 0][index] ?? 0;
    kart.ai.lineOffset = lateral * 0.7;
    placeKartAtLapFraction(
      race, kart,
      ((centreFraction + offset) % 1 + 1) % 1,
      lateral * (LAP_WIDTH_FACTORS[lap - 1]),
      lap,
    );
  });
  updatePositions(race);
}

export function setupCoverPose(race) {
  race.mode = RACE_MODES.COUNTDOWN;
  race.countdownTimer = 3.4;
  race.widthFactor = LAP_WIDTH_FACTORS[0];
  race.widthTarget = LAP_WIDTH_FACTORS[0];
  race.banner = null;
  race.bannerTimer = 0;
  updatePositions(race);
  return { cameraMode: 'fit', coverTitle: true, showHud: true };
}

export function setupLap2Pose(race, effects) {
  race.mode = RACE_MODES.RACING;
  race.raceTime = 36.2;
  race.widthFactor = LAP_WIDTH_FACTORS[1];
  race.widthTarget = LAP_WIDTH_FACTORS[1];
  // Spread wider than the first build: the pack used to bunch into one
  // overlapping knot of nameplates.
  scatterField(race, 0.30, 2, 0.016);
  race.player.item = 'bubble';
  race.player.boostTimer = 1.6;
  race.player.boostPower = 1.45;
  race.player.bestLapSeconds = 18.4;
  const rival = race.karts[1];
  rival.shieldUp = true;
  race.karts[3].item = 'chili';
  race.banner = {
    title: 'LAP 2 — TRACK SHRUNK!',
    subtitle: 'Road now 72% wide. The ghost outline is where it used to be.',
  };
  race.bannerTimer = 2.4;
  stepPoseRace(race, 0.4, effects);
  race.player.boostTimer = Math.max(race.player.boostTimer, 1.2);
  race.bannerTimer = 2.4;
  return { cameraMode: 'follow', coverTitle: false, showHud: true };
}

export function setupLap3Pose(race, effects) {
  race.mode = RACE_MODES.RACING;
  race.raceTime = 55.8;
  race.widthFactor = LAP_WIDTH_FACTORS[2];
  race.widthTarget = LAP_WIDTH_FACTORS[2];
  // Player just short of the finish line (fraction 0.02), rivals strung
  // out behind: the checkered line, the 48% road and both ghost outlines
  // all in frame, player clearly first and clearly visible.
  scatterField(race, 0.949, 3, 0.008);
  race.player.item = 'star';
  race.player.starTimer = 2.6;
  race.player.boostTimer = 2.6;
  race.player.boostPower = 1.28;
  race.player.bestLapSeconds = 17.6;
  race.karts[2].boostTimer = 1.1;
  race.karts[2].boostPower = 1.45;
  race.banner = {
    title: 'FINAL LAP — 48% WIDE!',
    subtitle: 'Same corners, half the road. Cross the finish first!',
  };
  race.bannerTimer = 2.4;
  stepPoseRace(race, 0.3, effects);
  race.player.starTimer = Math.max(race.player.starTimer, 2.2);
  race.player.boostTimer = Math.max(race.player.boostTimer, 2.2);
  race.bannerTimer = 2.4;
  return { cameraMode: 'follow-ahead', coverTitle: false, showHud: true };
}

export function setupSettlementPose(race, awardPoints) {
  race.mode = RACE_MODES.SETTLEMENT;
  race.raceTime = 58.4;
  race.widthFactor = LAP_WIDTH_FACTORS[2];
  race.widthTarget = LAP_WIDTH_FACTORS[2];
  scatterField(race, 0.05, 3, 0.01);
  const order = [race.player, race.karts[2], race.karts[1], race.karts[4],
    race.karts[3], race.karts[6], race.karts[5], race.karts[7]];
  order.forEach((kart, index) => {
    kart.position = index + 1;
    kart.finished = index < 3;
    kart.finishTime = 58.4 + index * 1.9;
  });
  race.standings = order;
  race.settlementRows = awardPoints(order);
  return { cameraMode: 'fit', coverTitle: false, showHud: false };
}

export const SHOT_POSES = ['cover', 'lap2', 'lap3', 'settlement'];
