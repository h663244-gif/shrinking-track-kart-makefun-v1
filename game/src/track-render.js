// track-render.js — the road and the shrink made visible. Layer order:
// ghost fills for the widths already lost, glowing dashed edge lines for
// all three lap widths (100% / 72% / 48%) with labels, checkered kerbs,
// asphalt with sheen and centre dashes, the checkered finish band, the
// starting grid slots, item boxes and oil puddles. At thumbnail size the
// concentric ghost outlines are the mechanic, readable in one glance.

import { BASE_HALF_WIDTH, LAP_WIDTH_FACTORS } from './track-catalog.js';
import { finishLinePlacement, pointAtLapFraction } from './track-geometry.js';
import { roundRectPath } from './scenery-render.js';

function centrelinePath(ctx, geometry) {
  const { samples } = geometry;
  ctx.beginPath();
  ctx.moveTo(samples[0].x, samples[0].y);
  for (let i = 4; i < samples.length; i += 4) ctx.lineTo(samples[i].x, samples[i].y);
  ctx.closePath();
}

function offsetEdgePath(ctx, geometry, offset) {
  const { samples } = geometry;
  ctx.beginPath();
  for (let i = 0; i < samples.length; i += 4) {
    const sample = samples[i];
    const x = sample.x + sample.normalX * offset;
    const y = sample.y + sample.normalY * offset;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

function strokeCentreline(ctx, geometry, width, style, dash = null, dashOffset = 0) {
  ctx.save();
  ctx.strokeStyle = style;
  ctx.lineWidth = width;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  if (dash) {
    ctx.setLineDash(dash);
    ctx.lineDashOffset = dashOffset;
  }
  centrelinePath(ctx, geometry);
  ctx.stroke();
  ctx.restore();
}

// Ghost fills: road already lost to shrinking stays as pale tarmac with a
// hatched rim, so lap 3 still shows where lap 1 used to run.
export function drawGhostWidths(ctx, race) {
  const geometry = race.geometry;
  for (let lapIndex = 0; lapIndex < LAP_WIDTH_FACTORS.length; lapIndex += 1) {
    const factor = LAP_WIDTH_FACTORS[lapIndex];
    if (factor <= race.widthFactor + 0.005) continue;
    strokeCentreline(ctx, geometry, BASE_HALF_WIDTH * 2 * factor,
      'rgba(255, 246, 220, 0.34)');
    strokeCentreline(ctx, geometry, BASE_HALF_WIDTH * 2 * factor,
      'rgba(90, 70, 40, 0.16)', [26, 30]);
  }
}

// The three width edge lines with lap labels. Past widths glow cyan-white
// on the grass, future widths glow amber inside the road — arrows point
// inward to say "this is where the road is going".
export function drawShrinkEdgeLines(ctx, race, timeSeconds) {
  const geometry = race.geometry;
  const pulse = 0.72 + Math.sin(timeSeconds * 4) * 0.28;
  LAP_WIDTH_FACTORS.forEach((factor, lapIndex) => {
    const offset = BASE_HALF_WIDTH * factor;
    const isPast = factor > race.widthFactor + 0.005;
    const isCurrent = Math.abs(factor - race.widthFactor) <= 0.005
      || (race.widthFactor < factor && lapIndex === 0);
    for (const sign of [-1, 1]) {
      // Future/past width lines get a dark underlay pass first, then a
      // thick glowing dash on top: at 384px thumbnail the amber 72%/48%
      // outlines inside the asphalt must survive as unmistakable bands,
      // not hairlines. (6.5px with no underlay vanished at thumbnail.)
      if (!isCurrent) {
        ctx.save();
        ctx.lineJoin = 'round';
        ctx.strokeStyle = 'rgba(42, 16, 48, 0.62)';
        ctx.lineWidth = 19;
        ctx.setLineDash([36, 18]);
        ctx.lineDashOffset = -timeSeconds * 46;
        offsetEdgePath(ctx, geometry, offset * sign);
        ctx.stroke();
        ctx.restore();
      }
      ctx.save();
      ctx.lineJoin = 'round';
      if (isPast) {
        ctx.strokeStyle = `rgba(125, 249, 255, ${0.95 * pulse})`;
        ctx.lineWidth = 10;
        ctx.setLineDash([36, 18]);
        ctx.lineDashOffset = -timeSeconds * 46;
        ctx.shadowColor = 'rgba(125, 249, 255, 0.9)';
        ctx.shadowBlur = 13;
      } else if (!isCurrent) {
        ctx.strokeStyle = `rgba(255, 190, 40, ${0.98 * pulse})`;
        ctx.lineWidth = 11.5;
        ctx.setLineDash([36, 18]);
        ctx.lineDashOffset = -timeSeconds * 46;
        ctx.shadowColor = 'rgba(255, 170, 0, 0.95)';
        ctx.shadowBlur = 13;
      } else {
        ctx.strokeStyle = 'rgba(255,255,255,0.92)';
        ctx.lineWidth = 5;
      }
      offsetEdgePath(ctx, geometry, offset * sign);
      ctx.stroke();
      ctx.restore();
    }
  });
  drawInwardArrows(ctx, race, timeSeconds);
}

// Width labels drawn as their own late pass (after scenery, before karts)
// so trees and balloons never cover them; main only calls this at
// whole-loop zoom, where they annotate the cover instead of looming over
// the racing shots.
export function drawWidthLabels(ctx, race) {
  LAP_WIDTH_FACTORS.forEach((factor, lapIndex) => {
    const isPast = factor > race.widthFactor + 0.005;
    drawWidthLabel(ctx, race, factor, lapIndex, isPast);
  });
}

function drawWidthLabel(ctx, race, factor, lapIndex, isPast) {
  // Big labels parked on the infield grass just inside the width line they
  // annotate, clear of the road markings they used to sit on top of.
  const labelFractions = [0.80, 0.30, 0.55];
  const at = pointAtLapFraction(race.geometry, labelFractions[lapIndex]);
  const { bounds } = race.geometry;
  const centreX = (bounds.minX + bounds.maxX) / 2;
  const centreY = (bounds.minY + bounds.maxY) / 2;
  const inward = ((centreX - at.x) * at.normalX
    + (centreY - at.y) * at.normalY) >= 0 ? 1 : -1;
  const offset = (BASE_HALF_WIDTH * factor + 104) * inward;
  const x = at.x + at.normalX * offset;
  const y = at.y + at.normalY * offset;
  const text = `LAP ${lapIndex + 1} · ${Math.round(factor * 100)}%`;
  ctx.save();
  ctx.translate(x, y);
  ctx.font = '900 34px "Arial Black", Arial, sans-serif';
  const width = ctx.measureText(text).width + 38;
  ctx.fillStyle = 'rgba(20, 8, 28, 0.35)';
  roundRectPath(ctx, -width / 2 + 4, -21, width, 52, 14);
  ctx.fill();
  ctx.fillStyle = isPast ? 'rgba(10, 70, 90, 0.95)' : 'rgba(120, 62, 0, 0.96)';
  if (lapIndex === 0 && !isPast) ctx.fillStyle = 'rgba(42, 16, 48, 0.96)';
  roundRectPath(ctx, -width / 2, -26, width, 52, 14);
  ctx.fill();
  ctx.strokeStyle = isPast ? '#7df9ff' : '#ffbe28';
  if (lapIndex === 0 && !isPast) ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 5;
  roundRectPath(ctx, -width / 2, -26, width, 52, 14);
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 0, 2);
  ctx.restore();
}

function drawInwardArrows(ctx, race, timeSeconds) {
  if (race.widthFactor <= LAP_WIDTH_FACTORS[2] + 0.01) return;
  const nextFactor = LAP_WIDTH_FACTORS.find((f) => f < race.widthFactor - 0.01)
    ?? LAP_WIDTH_FACTORS[2];
  ctx.save();
  ctx.fillStyle = `rgba(255, 190, 40, ${0.75 + Math.sin(timeSeconds * 5) * 0.25})`;
  for (let i = 0; i < 10; i += 1) {
    const at = pointAtLapFraction(race.geometry, i / 10 + 0.05);
    for (const sign of [-1, 1]) {
      const outer = BASE_HALF_WIDTH * race.widthFactor;
      const inner = BASE_HALF_WIDTH * nextFactor;
      const mid = (outer + inner) / 2;
      const x = at.x + at.normalX * mid * sign;
      const y = at.y + at.normalY * mid * sign;
      const angle = Math.atan2(-at.normalY * sign, -at.normalX * sign);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle);
      ctx.beginPath();
      ctx.moveTo(17, 0);
      ctx.lineTo(-11, -12);
      ctx.lineTo(-11, 12);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }
  ctx.restore();
}

export function drawRoadSurface(ctx, race) {
  const geometry = race.geometry;
  const palette = race.cup.palette;
  const half = BASE_HALF_WIDTH * race.widthFactor;
  // Kerbs: red/white checks hugging the current road edge.
  strokeCentreline(ctx, geometry, half * 2 + 22, palette.kerbB);
  strokeCentreline(ctx, geometry, half * 2 + 22, palette.kerbA, [44, 44]);
  // Asphalt with a lighter racing sheen down the middle.
  strokeCentreline(ctx, geometry, half * 2, palette.road);
  strokeCentreline(ctx, geometry, half * 1.34, 'rgba(255,255,255,0.07)');
  strokeCentreline(ctx, geometry, half * 0.7, 'rgba(0,0,0,0.10)');
  // Centre dashes.
  strokeCentreline(ctx, geometry, 7, 'rgba(255, 246, 220, 0.75)', [34, 40]);
  // Asphalt speckle patches for texture.
  ctx.save();
  ctx.fillStyle = 'rgba(255,255,255,0.05)';
  const { samples } = geometry;
  for (let i = 0; i < samples.length; i += 17) {
    const sample = samples[i];
    const lateral = Math.sin(i * 12.9898) * half * 0.72;
    ctx.beginPath();
    ctx.ellipse(sample.x + sample.normalX * lateral,
      sample.y + sample.normalY * lateral, 26, 11,
      Math.atan2(sample.tangentY, sample.tangentX), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

// Checkered finish LINE painted across the full current road width — big
// squares, white edge stripes — with a small FINISH sign parked beside
// the road. (The old gantry banner spanned the whole road diagonally and
// hid the line, the grid and the player kart behind it.)
export function drawFinishLine(ctx, race) {
  const finish = finishLinePlacement(race.geometry);
  const half = BASE_HALF_WIDTH * race.widthFactor;
  const angle = Math.atan2(finish.tangentY, finish.tangentX);
  ctx.save();
  ctx.translate(finish.x, finish.y);
  ctx.rotate(angle);
  const square = Math.max(17, (half * 2) / 8);
  const squaresAcross = Math.max(4, Math.round((half * 2) / square));
  const bandWidth = squaresAcross * square;
  const rows = 3;
  // White edge stripes framing the checkers.
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(-square * rows / 2 - 7, -bandWidth / 2 - 4, 7, bandWidth + 8);
  ctx.fillRect(square * rows / 2, -bandWidth / 2 - 4, 7, bandWidth + 8);
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < squaresAcross; col += 1) {
      ctx.fillStyle = (row + col) % 2 === 0 ? '#14141e' : '#ffffff';
      ctx.fillRect(-square * rows / 2 + row * square,
        -bandWidth / 2 + col * square, square, square);
    }
  }
  ctx.restore();
  drawFinishSign(ctx, race, finish);
}

function drawFinishSign(ctx, race, finish) {
  const { bounds } = race.geometry;
  const centreX = (bounds.minX + bounds.maxX) / 2;
  const centreY = (bounds.minY + bounds.maxY) / 2;
  const outward = ((finish.x - centreX) * finish.normalX
    + (finish.y - centreY) * finish.normalY) >= 0 ? 1 : -1;
  const angle = Math.atan2(finish.tangentY, finish.tangentX);
  ctx.save();
  // Two slim posts at the road edges, clear of the racing surface.
  ctx.translate(finish.x, finish.y);
  ctx.rotate(angle);
  for (const sign of [-1, 1]) {
    const postY = sign * (BASE_HALF_WIDTH + 26);
    ctx.fillStyle = '#3a2a4a';
    roundRectPath(ctx, -11, postY - 11, 22, 22, 6);
    ctx.fill();
    ctx.fillStyle = race.cup.palette.accent;
    ctx.beginPath();
    ctx.arc(0, postY, 7, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  // Small sign on the outside verge, aligned with the straight, text kept
  // upright. It labels the line without ever covering it.
  const signX = finish.x + finish.normalX * (BASE_HALF_WIDTH + 78) * outward;
  const signY = finish.y + finish.normalY * (BASE_HALF_WIDTH + 78) * outward;
  ctx.save();
  ctx.translate(signX, signY);
  ctx.rotate(angle);
  if (Math.cos(angle) < 0) ctx.rotate(Math.PI);
  ctx.fillStyle = 'rgba(20, 8, 28, 0.35)';
  roundRectPath(ctx, -84, -20, 172, 48, 13);
  ctx.fill();
  ctx.fillStyle = 'rgba(42, 16, 48, 0.96)';
  roundRectPath(ctx, -88, -24, 176, 48, 13);
  ctx.fill();
  ctx.strokeStyle = race.cup.palette.accent;
  ctx.lineWidth = 4;
  roundRectPath(ctx, -88, -24, 176, 48, 13);
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 30px "Arial Black", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('★ FINISH ★', 0, 2);
  ctx.restore();
}

// Painted grid slots behind the finish line.
export function drawStartingGrid(ctx, race) {
  ctx.save();
  for (const slot of race.geometry.gridSlots) {
    ctx.save();
    ctx.translate(slot.x, slot.y);
    ctx.rotate(slot.heading);
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 4;
    ctx.setLineDash([12, 9]);
    roundRectPath(ctx, -30, -24, 60, 48, 8);
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
}

// Glowing pick-up boxes: rotating rainbow cubes with a bold question mark.
export function drawItemBoxes(ctx, race, timeSeconds) {
  for (const box of race.itemBoxes) {
    if (!box.available) continue;
    const bob = Math.sin(box.bobPhase) * 4;
    const hue = (timeSeconds * 160 + box.index * 45) % 360;
    ctx.save();
    ctx.translate(box.x, box.y + bob);
    ctx.fillStyle = 'rgba(20, 20, 40, 0.3)';
    ctx.beginPath();
    ctx.ellipse(3, 22 - bob, 21, 8, 0, 0, Math.PI * 2);
    ctx.fill();
    const pulse = 1 + Math.sin(timeSeconds * 5 + box.index) * 0.08;
    ctx.scale(pulse, pulse);
    ctx.rotate(Math.sin(timeSeconds * 2.2 + box.index) * 0.14);
    const gradient = ctx.createLinearGradient(-20, -20, 20, 20);
    gradient.addColorStop(0, `hsl(${hue}, 95%, 68%)`);
    gradient.addColorStop(1, `hsl(${(hue + 70) % 360}, 95%, 52%)`);
    ctx.shadowColor = `hsl(${hue}, 95%, 62%)`;
    ctx.shadowBlur = 20;
    ctx.fillStyle = gradient;
    roundRectPath(ctx, -25, -25, 50, 50, 12);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 4;
    roundRectPath(ctx, -25, -25, 50, 50, 12);
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 36px "Arial Black", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('?', 0, 2);
    ctx.restore();
  }
}

export function drawOilPuddles(ctx, race, timeSeconds) {
  for (const puddle of race.oilPuddles) {
    ctx.save();
    ctx.translate(puddle.x, puddle.y);
    const gradient = ctx.createRadialGradient(-6, -6, 2, 0, 0, puddle.radius);
    gradient.addColorStop(0, 'rgba(120, 90, 200, 0.95)');
    gradient.addColorStop(0.6, 'rgba(40, 26, 70, 0.95)');
    gradient.addColorStop(1, 'rgba(18, 12, 34, 0.9)');
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.ellipse(0, 0, puddle.radius, puddle.radius * 0.78,
      Math.sin(puddle.x) * 0.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = `rgba(180, 240, 255, ${0.35 + Math.sin(timeSeconds * 6 + puddle.x) * 0.15})`;
    ctx.beginPath();
    ctx.ellipse(-7, -6, 11, 4.5, -0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}
