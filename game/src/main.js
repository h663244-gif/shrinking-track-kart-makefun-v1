// main.js — Shrinking Track Kart entry point. Wires the catalog, roster,
// race state, rendering layers, input and synthesized audio into one loop:
// title menu over the live track, countdown on the grid, three laps while
// the road squeezes 100% → 72% → 48%, settlement, next cup. Screenshot
// poses (?shot=cover|lap2|lap3|settlement) freeze deterministic states of
// the same game for the entry screenshots.

import { buildTrackCatalog, countCatalogContent, LAP_WIDTH_FACTORS } from './track-catalog.js';
import { buildKartRoster, buildPlayerDefinition, countRosterContent } from './kart-roster.js';
import {
  RACE_MODES, clampRaceDelta, createRaceState, roadHalfWidth, updatePositions, updateRace,
} from './race-state.js';
import {
  advanceToNextCup, awardRacePoints, createChampionship,
} from './cup-progression.js';
import {
  attachInputListeners, createInputState, drainPressedKeys, readDrivingControls,
} from './input-controls.js';
import {
  createAudioSynth, ensureAudioStarted, playBoostWhoosh, playBubblePop,
  playCountdownBeep, playFinishFanfare, playKartBump, playMagnetHum,
  playPickupChime, playShrinkRumble, playSpinWhistle, playUiClick,
  playWallThud, setAudioMuted, updateEngineSound,
} from './audio-synth.js';
import {
  addFloatingLabel, createParticleSystem, drawParticles, spawnBoostFlames,
  spawnDriftSparks, spawnFinishConfetti, spawnOffTrackDust, spawnPickupBurst,
  spawnShrinkDust, spawnWallScrape, updateParticles,
} from './effects.js';
import {
  drawCornerBoards, drawGrandstand, drawGround, drawTentsAndBalloons,
  drawTireStacks, drawTrees,
} from './scenery-render.js';
import {
  drawFinishLine, drawGhostWidths, drawItemBoxes, drawOilPuddles,
  drawRoadSurface, drawShrinkEdgeLines, drawStartingGrid, drawWidthLabels,
} from './track-render.js';
import { drawAllKarts } from './kart-render.js';
import { drawCountdown, drawRaceHud } from './hud-render.js';
import {
  drawHelpCard, drawPauseVeil, drawSettlement, drawTitleMenu,
} from './screens-render.js';
import {
  setupCoverPose, setupLap2Pose, setupLap3Pose, setupSettlementPose,
} from './screenshot-poses.js';
import { ITEM_DEFINITIONS } from './item-system.js';
import { computeAiControls } from './ai-drivers.js';

const VIEW = { width: 1280, height: 720 };
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusLine = document.getElementById('status');

const catalog = buildTrackCatalog();
const roster = buildKartRoster();
const playerDefinition = buildPlayerDefinition();
const contentCounts = {
  ...countCatalogContent(catalog),
  ...countRosterContent(roster),
};

const state = {
  championship: createChampionship(catalog, roster),
  race: null,
  input: createInputState(),
  audio: createAudioSynth(),
  particles: createParticleSystem(),
  camera: { x: 0, y: 0, zoom: 0.6, targetX: 0, targetY: 0, targetZoom: 0.6 },
  mode: 'menu',
  paused: false,
  helpOpen: false,
  muted: false,
  time: 0,
  shotPose: null,
  coverTitle: false,
  showHud: true,
  cameraMode: 'fit',
  settlementAwarded: false,
  shrinkDustTimer: 0,
};

function loadCup(cupIndex, mode) {
  state.race = createRaceState(catalog, roster, playerDefinition, cupIndex);
  state.mode = mode;
  state.settlementAwarded = false;
  state.paused = false;
  state.coverTitle = false;
  state.showHud = mode !== 'menu';
  state.cameraMode = mode === 'menu' ? 'fit' : 'grid';
  snapCameraToTarget();
  announce(`Cup ${state.race.cup.number}: ${state.race.cup.name}. `
    + 'Every lap shrinks the track: 100, 72, then 48 percent wide.');
}

function announce(text) {
  if (statusLine) statusLine.textContent = text;
}

function startCountdown() {
  loadCup(state.championship.cupIndex, 'countdown');
  state.race.mode = RACE_MODES.COUNTDOWN;
}

function fitCameraTarget() {
  const { bounds } = state.race.geometry;
  const marginX = 300;
  const marginY = 270;
  const zoom = Math.min(
    VIEW.width / (bounds.width + marginX * 2),
    VIEW.height / (bounds.height + marginY * 2),
  );
  return {
    x: (bounds.minX + bounds.maxX) / 2,
    y: (bounds.minY + bounds.maxY) / 2 + 18,
    zoom,
  };
}

function updateCameraTarget() {
  const race = state.race;
  if (state.cameraMode === 'fit' || state.mode === 'menu' || state.mode === 'settlement') {
    const fit = fitCameraTarget();
    state.camera.targetX = fit.x;
    state.camera.targetY = fit.y;
    state.camera.targetZoom = fit.zoom;
    return;
  }
  const player = race.player;
  if (state.cameraMode === 'grid' || state.mode === 'countdown') {
    state.camera.targetX = player.x + Math.cos(player.heading) * 130;
    state.camera.targetY = player.y + Math.sin(player.heading) * 130;
    state.camera.targetZoom = 1.18;
    return;
  }
  const lookahead = state.cameraMode === 'follow-ahead' ? 0.4 : 0.34;
  state.camera.targetX = player.x + player.vx * lookahead;
  state.camera.targetY = player.y + player.vy * lookahead;
  if (state.cameraMode === 'follow-ahead') {
    // Frame the player in the lower half, clear of the banner: the finish
    // line ahead and the chasing pack behind both stay in shot.
    state.camera.targetX -= 40;
    state.camera.targetY -= 150;
  }
  state.camera.targetZoom = state.cameraMode === 'follow-ahead' ? 0.92 : 1.16;
}

function snapCameraToTarget() {
  updateCameraTarget();
  state.camera.x = state.camera.targetX;
  state.camera.y = state.camera.targetY;
  state.camera.zoom = state.camera.targetZoom;
}

function smoothCamera(deltaSeconds) {
  updateCameraTarget();
  const follow = state.shotPose ? 1 : Math.min(1, deltaSeconds * 4.6);
  state.camera.x += (state.camera.targetX - state.camera.x) * follow;
  state.camera.y += (state.camera.targetY - state.camera.y) * follow;
  state.camera.zoom += (state.camera.targetZoom - state.camera.zoom)
    * Math.min(1, deltaSeconds * 2.6);
}

function visibleWorldRect() {
  const halfW = VIEW.width / 2 / state.camera.zoom;
  const halfH = VIEW.height / 2 / state.camera.zoom;
  return {
    minX: state.camera.x - halfW,
    maxX: state.camera.x + halfW,
    minY: state.camera.y - halfH,
    maxY: state.camera.y + halfH,
    width: halfW * 2,
    height: halfH * 2,
  };
}

function handleRaceEffects(effects) {
  for (const effect of effects) {
    const kart = effect.kart;
    if (effect.type === 'countdown-beep') playCountdownBeep(state.audio, false);
    else if (effect.type === 'go') playCountdownBeep(state.audio, true);
    else if (effect.type === 'item-pickup') {
      spawnPickupBurst(state.particles, effect.x, effect.y,
        ITEM_DEFINITIONS[effect.item].colour);
      if (kart.isPlayer) {
        playPickupChime(state.audio);
        addFloatingLabel(state.particles, kart.x, kart.y - 56,
          ITEM_DEFINITIONS[effect.item].name + '!', '#ffd23f');
      }
    } else if (effect.type === 'item-used') {
      if (effect.item === 'chili' || effect.item === 'star') {
        if (kart.isPlayer) playBoostWhoosh(state.audio);
      }
      if (effect.item === 'magnet' && kart.isPlayer) playMagnetHum(state.audio);
      addFloatingLabel(state.particles, kart.x, kart.y - 56,
        ITEM_DEFINITIONS[effect.item].name + '!', ITEM_DEFINITIONS[effect.item].colour);
    } else if (effect.type === 'hit') {
      if (effect.outcome === 'bubble-popped') {
        playBubblePop(state.audio);
        addFloatingLabel(state.particles, kart.x, kart.y - 56, 'BUBBLE POP!', '#57c7ff');
      } else if (effect.outcome === 'spun-out') {
        if (kart.isPlayer) playSpinWhistle(state.audio);
        addFloatingLabel(state.particles, kart.x, kart.y - 56, 'SPUN OUT!', '#ff5da2');
      }
    } else if (effect.type === 'wall-hit') {
      spawnWallScrape(state.particles, kart);
      if (kart.isPlayer) playWallThud(state.audio);
    } else if (effect.type === 'kart-bump') {
      if (kart.isPlayer || effect.other?.isPlayer) playKartBump(state.audio);
    } else if (effect.type === 'drift-boost') {
      if (kart.isPlayer) {
        playBoostWhoosh(state.audio);
        addFloatingLabel(state.particles, kart.x, kart.y - 56, 'DRIFT BOOST!', '#57c7ff');
      }
    } else if (effect.type === 'track-shrunk') {
      playShrinkRumble(state.audio);
      spawnShrinkDust(state.particles, state.race.geometry, roadHalfWidth(state.race));
      announce(`Lap ${kart.lap}: the track shrank to ${Math.round(effect.factor * 100)} percent wide.`);
    } else if (effect.type === 'kart-finished' && kart.isPlayer) {
      playFinishFanfare(state.audio);
      spawnFinishConfetti(state.particles, kart.x, kart.y);
    } else if (effect.type === 'race-settled') {
      onRaceSettled(effect.standings);
    }
  }
  effects.length = 0;
}

function onRaceSettled(standings) {
  if (state.settlementAwarded) return;
  state.settlementAwarded = true;
  state.race.settlementRows = awardRacePoints(
    state.championship, standings, state.race.cup.name,
  );
  state.mode = 'settlement';
  state.cameraMode = 'fit';
  const playerRow = state.race.settlementRows.find((row) => row.kart.isPlayer);
  announce(`Finished ${playerRow.position} of 8 in ${state.race.cup.name}, `
    + `scoring ${playerRow.pointsEarned} points.`);
}

function spawnAmbientKartParticles(deltaSeconds) {
  for (const kart of state.race.karts) {
    if (kart.drifting) spawnDriftSparks(state.particles, kart);
    if (kart.boostTimer > 0) spawnBoostFlames(state.particles, kart);
    if (kart.offTrack && Math.hypot(kart.vx, kart.vy) > 120 && Math.random() < 0.6) {
      spawnOffTrackDust(state.particles, kart);
    }
  }
  const race = state.race;
  if (Math.abs(race.widthFactor - race.widthTarget) > 0.002) {
    state.shrinkDustTimer -= deltaSeconds;
    if (state.shrinkDustTimer <= 0) {
      state.shrinkDustTimer = 0.16;
      spawnShrinkDust(state.particles, race.geometry, roadHalfWidth(race));
    }
  }
}

function handleMenuKeys(pressed) {
  for (const code of pressed) {
    if (code === 'KeyM') toggleMute();
    if (code === 'KeyH') state.helpOpen = !state.helpOpen;
    if (state.helpOpen) {
      if (code === 'PointerClick' || code === 'Enter' || code === 'Escape') {
        state.helpOpen = false;
      }
      continue;
    }
    if (state.mode === 'menu') {
      if (code === 'ArrowLeft' || code === 'KeyA') {
        state.championship.cupIndex = (state.championship.cupIndex + catalog.length - 1)
          % catalog.length;
        loadCup(state.championship.cupIndex, 'menu');
        playUiClick(state.audio);
      } else if (code === 'ArrowRight' || code === 'KeyD') {
        state.championship.cupIndex = (state.championship.cupIndex + 1) % catalog.length;
        loadCup(state.championship.cupIndex, 'menu');
        playUiClick(state.audio);
      } else if (code === 'Enter' || code === 'Space' || code === 'PointerClick') {
        playUiClick(state.audio);
        startCountdown();
      }
    } else if (state.mode === 'settlement') {
      if (code === 'Enter' || code === 'Space' || code === 'PointerClick') {
        playUiClick(state.audio);
        advanceToNextCup(state.championship);
        startCountdown();
      } else if (code === 'KeyR') {
        startCountdown();
      }
    } else {
      if (code === 'KeyP' || code === 'Escape') state.paused = !state.paused;
      if (code === 'KeyR') startCountdown();
    }
  }
}

function toggleMute() {
  state.muted = !state.muted;
  setAudioMuted(state.audio, state.muted);
}

function stepGame(deltaSeconds) {
  state.time += deltaSeconds;
  const pressed = drainPressedKeys(state.input);
  handleMenuKeys(pressed);
  if (state.paused || state.helpOpen || state.shotPose) {
    updateParticles(state.particles, state.shotPose ? 0 : deltaSeconds);
    return;
  }
  const race = state.race;
  if (state.mode === 'countdown' || state.mode === 'racing') {
    state.mode = race.mode === RACE_MODES.COUNTDOWN ? 'countdown' : 'racing';
    if (race.mode === RACE_MODES.RACING) state.cameraMode = 'follow';
    const itemPressed = pressed.includes('Space');
    const controls = readDrivingControls(state.input, itemPressed);
    const effects = [];
    const subSteps = 2;
    for (let i = 0; i < subSteps; i += 1) {
      updateRace(race, controls, deltaSeconds / subSteps, effects);
      controls.useItem = false;
    }
    handleRaceEffects(effects);
    spawnAmbientKartParticles(deltaSeconds);
    updateEngineSound(state.audio,
      Math.hypot(race.player.vx, race.player.vy), race.mode === RACE_MODES.RACING);
  } else if (state.mode === 'menu') {
    // Idle grid: karts sit on the grid while balloons drift.
    updatePositions(race);
  }
  updateParticles(state.particles, deltaSeconds);
  smoothCamera(deltaSeconds);
}

function drawCoverTitleStrip() {
  ctx.save();
  const gradient = ctx.createLinearGradient(0, 0, 0, 134);
  gradient.addColorStop(0, 'rgba(42, 16, 48, 0.94)');
  gradient.addColorStop(1, 'rgba(42, 16, 48, 0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, VIEW.width, 134);
  ctx.textAlign = 'center';
  ctx.font = '900 37px "Arial Black", Arial, sans-serif';
  ctx.lineWidth = 8;
  ctx.strokeStyle = 'rgba(42, 16, 48, 0.95)';
  const title = 'EVERY LAP SHRINKS THE TRACK!';
  ctx.strokeText(title, VIEW.width / 2, 56);
  ctx.fillStyle = '#ffd23f';
  ctx.fillText(title, VIEW.width / 2, 50);
  ctx.font = '900 19px "Arial Black", Arial, sans-serif';
  const subtitle = '60 cups · 720 corners · 96 rival karts · road 100% → 72% → 48%';
  ctx.lineWidth = 6;
  ctx.strokeText(subtitle, VIEW.width / 2, 98);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(subtitle, VIEW.width / 2, 98);
  ctx.restore();
}

function renderGame() {
  const race = state.race;
  const palette = race.cup.palette;
  const sky = ctx.createLinearGradient(0, 0, 0, VIEW.height);
  sky.addColorStop(0, palette.skyTop);
  sky.addColorStop(1, palette.skyBottom);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  ctx.save();
  ctx.translate(VIEW.width / 2, VIEW.height / 2);
  ctx.scale(state.camera.zoom, state.camera.zoom);
  ctx.translate(-state.camera.x, -state.camera.y);
  const view = visibleWorldRect();
  drawGround(ctx, race, view);
  drawGhostWidths(ctx, race);
  drawRoadSurface(ctx, race);
  drawStartingGrid(ctx, race);
  drawFinishLine(ctx, race);
  drawShrinkEdgeLines(ctx, race, state.time);
  drawOilPuddles(ctx, race, state.time);
  drawItemBoxes(ctx, race, state.time);
  drawTireStacks(ctx, race);
  drawTrees(ctx, race, state.time);
  drawTentsAndBalloons(ctx, race, state.time, view);
  // Corner name boards only at racing zoom: at whole-loop zoom they were
  // clipped tags cluttering the cover and settlement edges.
  if (state.camera.zoom > 0.62) drawCornerBoards(ctx, race, view);
  drawGrandstand(ctx, race, state.time);
  if (state.camera.zoom < 0.75) drawWidthLabels(ctx, race);
  drawAllKarts(ctx, race, state.time, state.camera.zoom);
  drawParticles(ctx, state.particles);
  ctx.restore();
  if (race.shrinkFlash > 0) {
    ctx.save();
    ctx.fillStyle = `rgba(255, 190, 40, ${race.shrinkFlash * 0.16})`;
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    ctx.restore();
  }
  if (state.coverTitle) drawCoverTitleStrip();
  if (state.showHud && state.mode !== 'menu' && state.mode !== 'settlement') {
    drawRaceHud(ctx, race, VIEW);
  }
  if (state.mode === 'countdown' && !state.shotPose) {
    drawCountdown(ctx, race, VIEW, state.time);
  }
  if (state.mode === 'menu' && !state.helpOpen) {
    drawTitleMenu(ctx, race, state.championship, contentCounts, VIEW, state.time);
  }
  if (state.mode === 'settlement') {
    const nextCup = catalog[(state.championship.cupIndex + 1) % catalog.length];
    drawSettlement(ctx, race, state.championship, roster, playerDefinition,
      nextCup, VIEW, state.time);
  }
  if (state.helpOpen) drawHelpCard(ctx, VIEW);
  if (state.paused) drawPauseVeil(ctx, VIEW);
}

let lastTimestamp = null;
function animationFrame(timestamp) {
  if (lastTimestamp === null) lastTimestamp = timestamp;
  const delta = clampRaceDelta((timestamp - lastTimestamp) / 1000);
  lastTimestamp = timestamp;
  stepGame(delta);
  renderGame();
  requestAnimationFrame(animationFrame);
}

function applyShotPose(poseName) {
  const effects = [];
  let setup;
  if (poseName === 'cover') setup = setupCoverPose(state.race);
  else if (poseName === 'lap2') setup = setupLap2Pose(state.race, effects);
  else if (poseName === 'lap3') setup = setupLap3Pose(state.race, effects);
  else if (poseName === 'settlement') {
    setup = setupSettlementPose(state.race, (order) => {
      state.settlementAwarded = true;
      return awardRacePoints(state.championship, order, state.race.cup.name);
    });
  } else return;
  state.shotPose = poseName;
  state.coverTitle = setup.coverTitle;
  state.showHud = setup.showHud;
  state.cameraMode = setup.cameraMode;
  state.mode = state.race.mode === RACE_MODES.SETTLEMENT ? 'settlement'
    : state.race.mode === RACE_MODES.COUNTDOWN ? 'countdown' : 'racing';
  spawnAmbientKartParticles(0.016);
  spawnAmbientKartParticles(0.016);
  snapCameraToTarget();
  smoothCamera(1);
  state.time = 12.34;
}

// Boot: cup 1 preview behind the title menu, or a screenshot pose.
loadCup(0, 'menu');
const shotParam = new URLSearchParams(window.location.search).get('shot');
if (shotParam) applyShotPose(shotParam);
attachInputListeners(state.input, canvas, () => ensureAudioStarted(state.audio));
requestAnimationFrame(animationFrame);

// Small test hook for the automated playtest: state snapshot, race start,
// held-key injection and autopilot simulation through the real physics.
window.__shrinkingKart = {
  contentCounts,
  snapshot() {
    const race = state.race;
    return {
      mode: state.mode,
      raceMode: race.mode,
      cupIndex: state.championship.cupIndex,
      cupName: race.cup.name,
      playerLap: race.player.lap,
      playerPosition: race.player.position,
      playerItem: race.player.item,
      playerProgress: race.player.totalProgress,
      playerSpeed: Math.hypot(race.player.vx, race.player.vy),
      widthFactor: race.widthFactor,
      widthTarget: race.widthTarget,
      raceTime: race.raceTime,
      finished: race.player.finished,
      settlementRows: race.settlementRows?.length ?? 0,
      racesCompleted: state.championship.racesCompleted,
      playerPoints: state.championship.points.get('player'),
      itemBoxesAvailable: race.itemBoxes.filter((box) => box.available).length,
      kartCount: race.karts.length,
    };
  },
  startRace() {
    state.shotPose = null;
    startCountdown();
  },
  setHeldKeys(codes) {
    state.input.held.clear();
    for (const code of codes) state.input.held.add(code);
  },
  pressKey(code) {
    state.input.pressedQueue.push(code);
  },
  givePlayerItem(itemId) {
    state.race.player.item = itemId;
  },
  // Run the real race update with an autopilot player for `seconds` of game
  // time, synchronously. Returns the snapshot afterwards.
  simulateAutopilot(seconds, useItems = true) {
    const step = 1 / 60;
    const effects = [];
    for (let elapsed = 0; elapsed < seconds; elapsed += step) {
      const race = state.race;
      const controls = race.mode === RACE_MODES.RACING
        ? computeAiControls(race.player, race.geometry, {
          roadHalfWidth: roadHalfWidth(race),
          playerProgress: race.player.totalProgress,
          racing: true,
        }, step)
        : { throttle: 0, brake: 0, steer: 0, drift: false };
      controls.useItem = useItems && Boolean(race.player.item)
        && Math.random() < 0.02;
      updateRace(race, controls, step, effects);
      handleRaceEffects(effects);
      if (state.mode === 'settlement') break;
    }
    state.mode = state.race.mode === RACE_MODES.SETTLEMENT ? 'settlement'
      : state.race.mode === RACE_MODES.COUNTDOWN ? 'countdown' : 'racing';
    if (state.mode === 'racing') state.cameraMode = 'follow';
    smoothCamera(1);
    return this.snapshot();
  },
  nextCup() {
    advanceToNextCup(state.championship);
    startCountdown();
    return this.snapshot();
  },
  widthFactors: LAP_WIDTH_FACTORS,
};
