// screens-render.js — full-screen states drawn over the live track: the
// title menu (mechanic headline, content numbers, controls, cup picker
// summary), the cup settlement table with points and championship standing,
// the help card and the pause veil. The settlement is screenshot four, so
// it carries standings, points, cup progress and the next track at once.

import { formatRaceTime, ordinalLabel } from './seeded-random.js';
import { championshipHeadline, championshipTable } from './cup-progression.js';
import { roundRectPath } from './scenery-render.js';
import { drawItemIcon } from './hud-render.js';
import { ITEM_IDS, ITEM_DEFINITIONS } from './item-system.js';

const PAPER = '#fff8ee';

function veil(ctx, view, alpha = 0.52) {
  ctx.save();
  const gradient = ctx.createLinearGradient(0, 0, 0, view.height);
  gradient.addColorStop(0, `rgba(58, 18, 72, ${alpha})`);
  gradient.addColorStop(1, `rgba(24, 8, 36, ${alpha + 0.16})`);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, view.width, view.height);
  ctx.restore();
}

function headline(ctx, text, x, y, size, colour, align = 'center') {
  ctx.save();
  ctx.font = `900 ${size}px "Arial Black", Arial, sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.lineWidth = Math.max(4, size / 6.5);
  ctx.strokeStyle = 'rgba(42, 16, 48, 0.92)';
  ctx.strokeText(text, x, y);
  ctx.fillStyle = colour;
  ctx.fillText(text, x, y);
  ctx.restore();
}

function card(ctx, x, y, width, height) {
  ctx.save();
  ctx.fillStyle = 'rgba(20, 8, 28, 0.4)';
  roundRectPath(ctx, x + 5, y + 8, width, height, 24);
  ctx.fill();
  ctx.fillStyle = 'rgba(42, 16, 48, 0.93)';
  roundRectPath(ctx, x, y, width, height, 24);
  ctx.fill();
  ctx.strokeStyle = '#ffd23f';
  ctx.lineWidth = 3.5;
  roundRectPath(ctx, x, y, width, height, 24);
  ctx.stroke();
  ctx.restore();
}

export function drawTitleMenu(ctx, race, championship, contentCounts, view, timeSeconds) {
  veil(ctx, view, 0.34);
  headline(ctx, 'EVERY LAP YOU FINISH', view.width / 2, 92, 58, PAPER);
  headline(ctx, 'SHRINKS THE WHOLE TRACK!', view.width / 2, 152, 66, '#ffd23f');
  headline(ctx, '100% → 72% → 48% road width · ghost outlines show what you lost',
    view.width / 2, 204, 25, '#bdf0ff');
  const stats = `${contentCounts.cups} shrinking cups · ${contentCounts.corners} corners · `
    + `${contentCounts.rivals} rival karts · ${contentCounts.itemBoxes} item boxes`;
  headline(ctx, stats, view.width / 2, 240, 24, PAPER);
  card(ctx, view.width / 2 - 430, 272, 860, 252);
  ctx.save();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd23f';
  ctx.font = '900 27px "Arial Black", Arial, sans-serif';
  ctx.fillText(`CUP ${race.cup.number} OF 60 — ${race.cup.name.toUpperCase()}`, view.width / 2, 312);
  ctx.fillStyle = PAPER;
  ctx.font = '800 21px Arial, sans-serif';
  ctx.fillText(`${race.cup.palette.biome} · 3 laps · 8 karts on the grid · finish first`, view.width / 2, 346);
  ctx.font = '700 20px Arial, sans-serif';
  ctx.fillStyle = '#ffd9a0';
  const controls = [
    'WASD / arrows — drive        SHIFT — drift (release for mini-boost)',
    'SPACE — use item        P — pause        R — restart        M — mute',
    'Grab glowing ? boxes: chili, bubble, magnet, oil, star',
  ];
  controls.forEach((line, index) => {
    ctx.fillText(line, view.width / 2, 388 + index * 32);
  });
  ctx.restore();
  ITEM_IDS.forEach((itemId, index) => {
    drawItemIcon(ctx, itemId, view.width / 2 - 176 + index * 88, 492, 46);
  });
  const pulse = 0.72 + Math.sin(timeSeconds * 4.4) * 0.28;
  ctx.save();
  ctx.globalAlpha = pulse;
  headline(ctx, 'PRESS ENTER OR CLICK TO RACE', view.width / 2, 586, 38, '#7ed957');
  ctx.restore();
  headline(ctx, championshipHeadline(championship), view.width / 2, 636, 21, 'rgba(255,248,238,0.85)');
  headline(ctx, '← → choose cup · H help', view.width / 2, 668, 19, 'rgba(255,248,238,0.7)');
}

export function drawSettlement(ctx, race, championship, roster, playerDefinition, nextCup, view, timeSeconds) {
  veil(ctx, view, 0.46);
  const rows = race.settlementRows ?? [];
  const playerRow = rows.find((row) => row.kart.isPlayer);
  headline(ctx, playerRow && playerRow.position === 1
    ? 'YOU CROSSED FIRST! 🏆' : `FINISHED ${ordinalLabel(playerRow?.position ?? 8).toUpperCase()}`,
  view.width / 2, 66, 54, playerRow?.position === 1 ? '#ffd23f' : PAPER);
  headline(ctx, `${race.cup.name} · 3 laps on a track that shrank to 48%`,
    view.width / 2, 112, 24, '#bdf0ff');
  card(ctx, 120, 140, 640, 452);
  ctx.save();
  ctx.fillStyle = '#ffd23f';
  ctx.font = '900 25px "Arial Black", Arial, sans-serif';
  ctx.fillText('RACE STANDINGS', 152, 182);
  ctx.font = '800 18px Arial, sans-serif';
  ctx.fillStyle = 'rgba(255,248,238,0.75)';
  ctx.fillText('POS   KART                              TIME        PTS', 152, 212);
  rows.forEach((row, index) => {
    const y = 246 + index * 42;
    if (row.kart.isPlayer) {
      ctx.fillStyle = 'rgba(255, 210, 63, 0.24)';
      roundRectPath(ctx, 140, y - 19, 600, 38, 12);
      ctx.fill();
    }
    ctx.fillStyle = row.kart.definition.bodyColour;
    ctx.beginPath();
    ctx.arc(176, y, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.4;
    ctx.stroke();
    ctx.fillStyle = PAPER;
    ctx.font = '900 22px Arial, sans-serif';
    ctx.fillText(`${row.position}.`, 140, y + 7);
    ctx.font = row.kart.isPlayer ? '900 22px Arial, sans-serif' : '700 21px Arial, sans-serif';
    const name = row.kart.isPlayer ? 'YOU' : row.kart.definition.name;
    ctx.fillText(name, 202, y + 7);
    ctx.font = '700 19px Arial, sans-serif';
    ctx.fillStyle = 'rgba(255,248,238,0.82)';
    const timeLabel = row.kart.finishTime
      ? formatRaceTime(row.kart.finishTime)
      : `+${Math.max(0, Math.round((race.karts[0].totalProgress - row.kart.totalProgress) / 300))}s est.`;
    ctx.fillText(timeLabel, 512, y + 7);
    ctx.fillStyle = '#ffd23f';
    ctx.font = '900 22px Arial, sans-serif';
    ctx.fillText(`+${row.pointsEarned}`, 668, y + 7);
  });
  ctx.restore();
  // Championship side card.
  card(ctx, 792, 140, 368, 452);
  const table = championshipTable(championship, roster, playerDefinition, 6);
  ctx.save();
  ctx.fillStyle = '#ffd23f';
  ctx.font = '900 23px "Arial Black", Arial, sans-serif';
  ctx.fillText('CHAMPIONSHIP', 824, 182);
  ctx.font = '800 19px Arial, sans-serif';
  ctx.fillStyle = PAPER;
  ctx.fillText(`Cup ${championship.racesCompleted} of 60 raced`, 824, 214);
  ctx.fillText(`You stand ${ordinalLabel(table.playerRank)} · ${championship.playerWins} wins · ${championship.playerPodiums} podiums`, 824, 242);
  table.rows.forEach((entry, index) => {
    const y = 284 + index * 36;
    ctx.fillStyle = entry.colour;
    ctx.beginPath();
    ctx.arc(842, y - 6, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = entry.isPlayer ? '#ffd23f' : PAPER;
    ctx.font = entry.isPlayer ? '900 20px Arial, sans-serif' : '700 19px Arial, sans-serif';
    ctx.fillText(`${index + 1}. ${entry.isPlayer ? 'YOU' : entry.name}`, 862, y);
    ctx.textAlign = 'right';
    ctx.fillText(String(entry.points), 1128, y);
    ctx.textAlign = 'left';
  });
  ctx.strokeStyle = 'rgba(255,210,63,0.55)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(824, 512);
  ctx.lineTo(1128, 512);
  ctx.stroke();
  ctx.fillStyle = '#bdf0ff';
  ctx.font = '900 20px Arial, sans-serif';
  ctx.fillText('NEXT CUP', 824, 542);
  ctx.fillStyle = PAPER;
  ctx.font = '700 19px Arial, sans-serif';
  ctx.fillText(`${nextCup.number}. ${nextCup.name}`, 824, 570);
  ctx.restore();
  const pulse = 0.72 + Math.sin(timeSeconds * 4.4) * 0.28;
  ctx.save();
  ctx.globalAlpha = pulse;
  headline(ctx, 'ENTER — NEXT SHRINKING CUP · R — RE-RACE THIS ONE', view.width / 2, 646, 30, '#7ed957');
  ctx.restore();
}

export function drawHelpCard(ctx, view) {
  veil(ctx, view, 0.58);
  card(ctx, view.width / 2 - 460, 86, 920, 548);
  headline(ctx, 'HOW THE SHRINK WORKS', view.width / 2, 140, 40, '#ffd23f');
  ctx.save();
  ctx.fillStyle = PAPER;
  ctx.font = '700 21px Arial, sans-serif';
  const lines = [
    'Lap 1 runs the full 100% road. Cross the finish line and the whole',
    'track squeezes to 72%; cross again and lap 3 is just 48% wide.',
    'Cyan ghost outlines mark the road you have already lost, amber',
    'dashed lines preview the next squeeze — plan your line early.',
    '',
    'Drive: WASD or arrows · Drift: SHIFT (release for a mini-boost)',
    'Item: SPACE · Pause: P · Restart: R · Mute: M · Help: H',
    '',
    'Items: Turbo Chili boosts, Bubble Shield eats one hit, Comeback',
    'Magnet drags the kart ahead back, Oil Slick spins whoever finds',
    'it, Shrink Star makes you invincible. Trailers roll stronger items.',
    '',
    '60 cups, 720 named corners, 96 rival karts, 480 item boxes.',
    'Points every race: 25-18-15-12-10-8-6-4. Win the championship!',
  ];
  lines.forEach((line, index) => {
    ctx.fillText(line, view.width / 2 - 400, 196 + index * 31);
  });
  ctx.restore();
  headline(ctx, 'H OR CLICK TO CLOSE', view.width / 2, 664, 24, '#7ed957');
}

export function drawPauseVeil(ctx, view) {
  veil(ctx, view, 0.5);
  headline(ctx, 'PAUSED', view.width / 2, view.height / 2 - 30, 72, '#ffd23f');
  headline(ctx, 'P resume · R restart race · M mute', view.width / 2, view.height / 2 + 36, 26, PAPER);
}

export function itemBlurb(itemId) {
  return ITEM_DEFINITIONS[itemId]?.blurb ?? '';
}
