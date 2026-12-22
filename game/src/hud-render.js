// hud-render.js — screen-space interface: giant lap and position counters,
// race clock, speedometer, item slot with hand-drawn vector icons, the
// shrink meter (100% → 72% → 48% with the next squeeze previewed), minimap
// with live dots, countdown numerals, banners, the title menu, help card
// and the cup settlement table. Bold type and rounded panels throughout so
// every screenshot reads at thumbnail size.

import { LAP_WIDTH_FACTORS, LAPS_PER_RACE } from './track-catalog.js';
import { ITEM_DEFINITIONS } from './item-system.js';
import { formatRaceTime, ordinalLabel } from './seeded-random.js';
import { roundRectPath } from './scenery-render.js';

const INK = '#2a1030';
const PAPER = '#fff8ee';

function panel(ctx, x, y, width, height, fill = 'rgba(42, 16, 48, 0.88)') {
  ctx.save();
  ctx.fillStyle = 'rgba(20, 8, 28, 0.35)';
  roundRectPath(ctx, x + 4, y + 6, width, height, 18);
  ctx.fill();
  ctx.fillStyle = fill;
  roundRectPath(ctx, x, y, width, height, 18);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 210, 63, 0.9)';
  ctx.lineWidth = 3;
  roundRectPath(ctx, x, y, width, height, 18);
  ctx.stroke();
  ctx.restore();
}

function bigText(ctx, text, x, y, size, colour = PAPER, align = 'left') {
  ctx.save();
  ctx.font = `900 ${size}px "Arial Black", Arial, sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.lineWidth = Math.max(4, size / 7);
  ctx.strokeStyle = 'rgba(42, 16, 48, 0.9)';
  ctx.strokeText(text, x, y);
  ctx.fillStyle = colour;
  ctx.fillText(text, x, y);
  ctx.restore();
}

export function drawRaceHud(ctx, race, view) {
  const player = race.player;
  // Lap counter, top-left — a required screenshot element, so it is huge.
  panel(ctx, 22, 20, 252, 96);
  bigText(ctx, `LAP ${Math.min(player.lap, LAPS_PER_RACE)}/${LAPS_PER_RACE}`, 44, 58, 47, '#ffd23f');
  ctx.save();
  ctx.font = '800 19px Arial, sans-serif';
  ctx.fillStyle = PAPER;
  ctx.fillText(`Cup ${race.cup.number}/60 · ${race.cup.palette.biome}`, 44, 94);
  ctx.restore();
  drawShrinkMeter(ctx, race, 22, 128);
  // Position, top-right.
  panel(ctx, view.width - 274, 20, 252, 96);
  bigText(ctx, ordinalLabel(player.position), view.width - 148, 56, 56,
    player.position === 1 ? '#7ed957' : PAPER, 'center');
  ctx.save();
  ctx.font = '800 19px Arial, sans-serif';
  ctx.fillStyle = PAPER;
  ctx.textAlign = 'center';
  ctx.fillText(`of ${race.karts.length} karts`, view.width - 148, 94);
  ctx.restore();
  // Clock and best lap under position.
  panel(ctx, view.width - 274, 128, 252, 62);
  ctx.save();
  ctx.font = '900 30px "Arial Black", Arial, sans-serif';
  ctx.fillStyle = PAPER;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(formatRaceTime(race.raceTime), view.width - 148, 152);
  ctx.font = '700 16px Arial, sans-serif';
  ctx.fillStyle = '#ffd9a0';
  ctx.fillText(player.bestLapSeconds
    ? `best lap ${formatRaceTime(player.bestLapSeconds)}`
    : `par lap ${formatRaceTime(race.cup.parLapSeconds)}`, view.width - 148, 178);
  ctx.restore();
  drawMinimap(ctx, race, view.width - 236, view.height - 196, 214, 172);
  drawSpeedometer(ctx, race, 96, view.height - 92);
  drawItemSlot(ctx, race, view.width / 2, view.height - 76);
  drawStandingsStrip(ctx, race, view);
  if (race.banner && race.bannerTimer > 0) drawBanner(ctx, race, view);
  if (player.offTrack && race.mode === 'racing') {
    bigText(ctx, 'OFF TRACK!', view.width / 2, 128, 34, '#ff8c42', 'center');
  }
}

// Three width bars: past laps greyed, current glowing, next previewed with
// an arrow — the whole mechanic in one HUD widget.
function drawShrinkMeter(ctx, race, x, y) {
  panel(ctx, x, y, 252, 108);
  ctx.save();
  ctx.font = '900 17px Arial, sans-serif';
  ctx.fillStyle = '#ffd23f';
  ctx.fillText('TRACK WIDTH — SHRINKS!', x + 16, y + 24);
  LAP_WIDTH_FACTORS.forEach((factor, index) => {
    const barY = y + 40 + index * 22;
    const isCurrent = Math.min(race.player.lap, LAPS_PER_RACE) === index + 1;
    const isPast = race.player.lap > index + 1;
    ctx.font = '900 16px Arial, sans-serif';
    ctx.fillStyle = isCurrent ? '#ffffff' : 'rgba(255,248,238,0.62)';
    ctx.fillText(`L${index + 1}`, x + 16, barY + 6);
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    roundRectPath(ctx, x + 48, barY - 3, 138, 15, 7);
    ctx.fill();
    ctx.fillStyle = isPast ? '#7df9ff' : isCurrent ? '#ffd23f' : '#ff8c42';
    roundRectPath(ctx, x + 48, barY - 3, 138 * factor, 15, 7);
    ctx.fill();
    ctx.fillStyle = isCurrent ? '#ffffff' : 'rgba(255,248,238,0.75)';
    ctx.fillText(`${Math.round(factor * 100)}%`, x + 196, barY + 6);
  });
  ctx.restore();
}

function drawMinimap(ctx, race, x, y, width, height) {
  panel(ctx, x, y, width, height, 'rgba(42, 16, 48, 0.78)');
  const { bounds, samples } = race.geometry;
  const pad = 16;
  const scale = Math.min((width - pad * 2) / bounds.width, (height - pad * 2) / bounds.height);
  const offsetX = x + width / 2 - ((bounds.minX + bounds.maxX) / 2) * scale;
  const offsetY = y + height / 2 - ((bounds.minY + bounds.maxY) / 2) * scale;
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(125, 249, 255, 0.55)';
  ctx.lineWidth = 9;
  ctx.beginPath();
  samples.forEach((sample, index) => {
    if (index % 6 !== 0) return;
    const px = sample.x * scale + offsetX;
    const py = sample.y * scale + offsetY;
    if (index === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  });
  ctx.closePath();
  ctx.stroke();
  ctx.strokeStyle = '#fff8ee';
  ctx.lineWidth = 4.5;
  ctx.stroke();
  for (const kart of race.karts) {
    ctx.fillStyle = kart.definition.bodyColour;
    ctx.strokeStyle = kart.isPlayer ? '#ffd23f' : '#2a1030';
    ctx.lineWidth = kart.isPlayer ? 3 : 1.6;
    ctx.beginPath();
    ctx.arc(kart.x * scale + offsetX, kart.y * scale + offsetY,
      kart.isPlayer ? 6.4 : 4.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

function drawSpeedometer(ctx, race, cx, cy) {
  const speed = Math.hypot(race.player.vx, race.player.vy);
  const kmh = Math.round(speed * 0.55);
  ctx.save();
  ctx.fillStyle = 'rgba(42, 16, 48, 0.88)';
  ctx.beginPath();
  ctx.arc(cx, cy, 66, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#ffd23f';
  ctx.lineWidth = 3.5;
  ctx.stroke();
  const fraction = Math.min(1, speed / 490);
  ctx.strokeStyle = race.player.boostTimer > 0 ? '#ff7a1a' : '#7ed957';
  ctx.lineWidth = 10;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(cx, cy, 52, Math.PI * 0.78, Math.PI * 0.78 + fraction * Math.PI * 1.44);
  ctx.stroke();
  bigText(ctx, String(kmh), cx, cy - 8, 40, PAPER, 'center');
  ctx.font = '800 15px Arial, sans-serif';
  ctx.fillStyle = '#ffd9a0';
  ctx.textAlign = 'center';
  ctx.fillText('km/h', cx, cy + 24);
  if (race.player.drifting) {
    ctx.fillStyle = race.player.driftCharge > 0.55 ? '#57c7ff' : '#ffd23f';
    ctx.font = '900 16px Arial, sans-serif';
    ctx.fillText('DRIFT!', cx, cy + 44);
  }
  ctx.restore();
}

// Hand-drawn item icons (no emoji dependency): chili, bubble, magnet, oil
// barrel and star, each in its item colour.
export function drawItemIcon(ctx, itemId, cx, cy, size) {
  const definition = ITEM_DEFINITIONS[itemId];
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(size / 44, size / 44);
  if (itemId === 'chili') {
    ctx.fillStyle = definition.colour;
    ctx.beginPath();
    ctx.moveTo(-6, -14);
    ctx.quadraticCurveTo(18, -8, 14, 12);
    ctx.quadraticCurveTo(10, 24, -8, 20);
    ctx.quadraticCurveTo(6, 8, -2, -4);
    ctx.quadraticCurveTo(-8, -10, -6, -14);
    ctx.fill();
    ctx.strokeStyle = '#2e9e4f';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-6, -14);
    ctx.quadraticCurveTo(-2, -24, 7, -25);
    ctx.stroke();
  } else if (itemId === 'bubble') {
    const gradient = ctx.createRadialGradient(-7, -8, 3, 0, 0, 21);
    gradient.addColorStop(0, 'rgba(255,255,255,0.95)');
    gradient.addColorStop(0.5, 'rgba(140,220,255,0.55)');
    gradient.addColorStop(1, 'rgba(60,150,230,0.75)');
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(0, 0, 20, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#bdf0ff';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.beginPath();
    ctx.ellipse(-7, -9, 6, 3.4, -0.7, 0, Math.PI * 2);
    ctx.fill();
  } else if (itemId === 'magnet') {
    ctx.strokeStyle = definition.colour;
    ctx.lineWidth = 13;
    ctx.lineCap = 'butt';
    ctx.beginPath();
    ctx.arc(0, -2, 13, Math.PI, 0);
    ctx.stroke();
    ctx.fillStyle = definition.colour;
    ctx.fillRect(-19.5, -2, 13, 18);
    ctx.fillRect(6.5, -2, 13, 18);
    ctx.fillStyle = '#f2f2f8';
    ctx.fillRect(-19.5, 8, 13, 8);
    ctx.fillRect(6.5, 8, 13, 8);
  } else if (itemId === 'oil') {
    ctx.fillStyle = '#3a2a5e';
    roundRectPath(ctx, -14, -19, 28, 38, 5);
    ctx.fill();
    ctx.fillStyle = definition.colour;
    ctx.fillRect(-14, -7, 28, 8);
    ctx.fillRect(-14, 7, 28, 5);
    ctx.fillStyle = '#14101f';
    ctx.beginPath();
    ctx.ellipse(0, 22, 15, 5, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (itemId === 'star') {
    ctx.fillStyle = definition.colour;
    ctx.strokeStyle = '#b57e00';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    for (let point = 0; point < 10; point += 1) {
      const radius = point % 2 === 0 ? 21 : 9;
      const angle = -Math.PI / 2 + (point / 10) * Math.PI * 2;
      if (point === 0) ctx.moveTo(Math.cos(angle) * radius, Math.sin(angle) * radius);
      else ctx.lineTo(Math.cos(angle) * radius, Math.sin(angle) * radius);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#2a1030';
    ctx.beginPath();
    ctx.arc(-5, -2, 2.4, 0, Math.PI * 2);
    ctx.arc(5, -2, 2.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#2a1030';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(0, 2, 6, 0.25, Math.PI - 0.25);
    ctx.stroke();
  }
  ctx.restore();
}

function drawItemSlot(ctx, race, cx, cy) {
  const item = race.player.item;
  // 304px wide: the old 236px panel truncated "8 per lap, all shrinking"
  // at the right edge in every screenshot.
  panel(ctx, cx - 152, cy - 52, 304, 104);
  if (item) {
    drawItemIcon(ctx, item, cx - 96, cy - 6, 62);
    ctx.save();
    ctx.font = '900 22px Arial, sans-serif';
    ctx.fillStyle = PAPER;
    ctx.fillText(ITEM_DEFINITIONS[item].name, cx - 52, cy - 14);
    ctx.font = '800 17px Arial, sans-serif';
    ctx.fillStyle = '#ffd23f';
    ctx.fillText('SPACE to use', cx - 52, cy + 16);
    ctx.restore();
  } else {
    ctx.save();
    ctx.strokeStyle = 'rgba(255,248,238,0.4)';
    ctx.lineWidth = 3;
    ctx.setLineDash([8, 7]);
    roundRectPath(ctx, cx - 128, cy - 36, 60, 60, 12);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.font = '900 30px "Arial Black", Arial, sans-serif';
    ctx.fillStyle = 'rgba(255,248,238,0.55)';
    ctx.textAlign = 'center';
    ctx.fillText('?', cx - 98, cy + 2);
    ctx.textAlign = 'left';
    ctx.font = '900 21px Arial, sans-serif';
    ctx.fillStyle = PAPER;
    ctx.fillText('Grab a ? box!', cx - 52, cy - 12);
    ctx.font = '700 16px Arial, sans-serif';
    ctx.fillStyle = '#ffd9a0';
    ctx.fillText('8 per lap, all shrinking', cx - 52, cy + 16);
    ctx.restore();
  }
}

// Live order chips along the bottom-left above the speedometer.
function drawStandingsStrip(ctx, race, view) {
  if (!race.standings) return;
  const x = 22;
  let y = 252;
  ctx.save();
  ctx.font = '900 15px Arial, sans-serif';
  for (const kart of race.standings) {
    ctx.fillStyle = kart.isPlayer ? 'rgba(255, 210, 63, 0.94)' : 'rgba(42, 16, 48, 0.78)';
    roundRectPath(ctx, x, y, 168, 26, 13);
    ctx.fill();
    ctx.fillStyle = kart.definition.bodyColour;
    ctx.beginPath();
    ctx.arc(x + 17, y + 13, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = kart.isPlayer ? INK : PAPER;
    const name = kart.isPlayer ? 'YOU' : kart.definition.name.split(' ')[0];
    ctx.fillText(`${kart.position}. ${name}`, x + 32, y + 18);
    y += 31;
  }
  ctx.restore();
}

function drawBanner(ctx, race, view) {
  const { banner } = race;
  const alpha = Math.min(1, race.bannerTimer / 0.5);
  ctx.save();
  ctx.globalAlpha = alpha;
  // High and compact so the banner never covers the karts it announces.
  const y = 152;
  panel(ctx, view.width / 2 - 360, y - 46, 720, 92, 'rgba(42, 16, 48, 0.92)');
  bigText(ctx, banner.title, view.width / 2, y - 12, 46, '#ffd23f', 'center');
  ctx.font = '800 21px Arial, sans-serif';
  ctx.fillStyle = PAPER;
  ctx.textAlign = 'center';
  ctx.fillText(banner.subtitle, view.width / 2, y + 26);
  ctx.restore();
}

export function drawCountdown(ctx, race, view, timeSeconds) {
  const remaining = race.countdownTimer - 0.6;
  const shown = Math.ceil(remaining);
  ctx.save();
  ctx.fillStyle = 'rgba(42, 16, 48, 0.34)';
  ctx.fillRect(0, 0, view.width, view.height);
  const label = shown > 0 ? String(shown) : 'GO!';
  const pulse = 1 + Math.max(0, (remaining % 1) - 0.72) * 1.4;
  ctx.translate(view.width / 2, view.height / 2 - 60);
  ctx.scale(pulse, pulse);
  bigText(ctx, label, 0, 0, shown > 0 ? 190 : 150,
    shown > 0 ? '#ffd23f' : '#7ed957', 'center');
  ctx.restore();
  bigText(ctx, 'EVERY LAP SHRINKS THE TRACK: 100% → 72% → 48%',
    view.width / 2, view.height / 2 + 92, 34, PAPER, 'center');
}
