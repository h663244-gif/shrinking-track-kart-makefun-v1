// scenery-render.js — the world around the road: mown grass with speckles,
// a pond, trees with layered canopies, festival tents, hot-air balloons,
// tire stacks, corner flags and the grandstand by the finish line with a
// crowd of coloured dots. All deterministic per cup, drawn in world space.

import { BASE_HALF_WIDTH } from './track-catalog.js';
import { finishLinePlacement, pointAtLapFraction } from './track-geometry.js';
import { makeSeededRandom } from './seeded-random.js';

// Grass: base fill, diagonal mow stripes and a deterministic speckle grid,
// clipped to the visible world rectangle the camera reports.
export function drawGround(ctx, race, view) {
  const palette = race.cup.palette;
  ctx.fillStyle = palette.groundA;
  ctx.fillRect(view.minX, view.minY, view.width, view.height);
  ctx.save();
  ctx.beginPath();
  ctx.rect(view.minX, view.minY, view.width, view.height);
  ctx.clip();
  ctx.translate(view.minX + view.width / 2, view.minY + view.height / 2);
  ctx.rotate(-0.42);
  const stripe = 150;
  const span = Math.max(view.width, view.height) * 1.5;
  ctx.fillStyle = palette.groundB;
  for (let x = -span; x < span; x += stripe * 2) {
    ctx.fillRect(x, -span, stripe, span * 2);
  }
  ctx.restore();
  // Speckles on a fixed world grid so they never swim with the camera.
  ctx.fillStyle = palette.groundSpeck;
  const cell = 74;
  const startX = Math.floor(view.minX / cell) * cell;
  const startY = Math.floor(view.minY / cell) * cell;
  for (let gx = startX; gx < view.maxX; gx += cell) {
    for (let gy = startY; gy < view.maxY; gy += cell) {
      const hash = Math.sin(gx * 127.1 + gy * 311.7) * 43758.5453;
      const frac = hash - Math.floor(hash);
      if (frac < 0.55) continue;
      const px = gx + frac * cell;
      const py = gy + ((frac * 7) % 1) * cell;
      ctx.beginPath();
      ctx.arc(px, py, 3.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  drawPond(ctx, race);
}

function drawPond(ctx, race) {
  const palette = race.cup.palette;
  const { bounds } = race.geometry;
  const cx = (bounds.minX + bounds.maxX) / 2;
  const cy = (bounds.minY + bounds.maxY) / 2;
  // Only draw the infield pond when the loop is roomy enough to hold it.
  if (bounds.width < 900) return;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(0.3);
  const gradient = ctx.createRadialGradient(-30, -20, 10, 0, 0, 190);
  gradient.addColorStop(0, '#bdf0ff');
  gradient.addColorStop(0.55, palette.water);
  gradient.addColorStop(1, palette.water);
  ctx.fillStyle = gradient;
  ctx.beginPath();
  ctx.ellipse(0, 0, 185, 104, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.65)';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.ellipse(0, 0, 172, 94, 0, Math.PI * 1.05, Math.PI * 1.55);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.5)';
  for (const [x, y, r] of [[-70, -26, 16], [24, 18, 22], [86, -12, 12]]) {
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * 0.36, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

export function drawTrees(ctx, race, timeSeconds) {
  const palette = race.cup.palette;
  for (const tree of race.geometry.scenery.trees) {
    ctx.save();
    ctx.translate(tree.x, tree.y);
    ctx.fillStyle = 'rgba(30, 50, 20, 0.28)';
    ctx.beginPath();
    ctx.ellipse(7, 9, tree.radius * 1.02, tree.radius * 0.8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#7a4a26';
    ctx.beginPath();
    ctx.arc(0, 0, tree.radius * 0.22, 0, Math.PI * 2);
    ctx.fill();
    const sway = Math.sin(timeSeconds * 1.3 + tree.x * 0.01) * 1.6;
    ctx.fillStyle = palette.treeDark;
    ctx.beginPath();
    ctx.arc(sway, 0, tree.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = palette.treeLight;
    ctx.beginPath();
    ctx.arc(sway - tree.radius * 0.28, -tree.radius * 0.3, tree.radius * 0.68, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.28)';
    ctx.beginPath();
    ctx.arc(sway - tree.radius * 0.42, -tree.radius * 0.48, tree.radius * 0.3, 0, Math.PI * 2);
    ctx.fill();
    if (tree.tone > 0.72) {
      ctx.fillStyle = palette.accent;
      for (let i = 0; i < 5; i += 1) {
        const angle = i * 1.7 + tree.tone * 9;
        ctx.beginPath();
        ctx.arc(sway + Math.cos(angle) * tree.radius * 0.55,
          Math.sin(angle) * tree.radius * 0.55, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }
}

export function drawTentsAndBalloons(ctx, race, timeSeconds, view) {
  // Keep the finish sign and grandstand clear of festival clutter.
  const finish = finishLinePlacement(race.geometry);
  const nearFinish = (x, y) => Math.hypot(x - finish.x, y - finish.y) < 330;
  for (const tent of race.geometry.scenery.tents) {
    if (nearFinish(tent.x, tent.y)) continue;
    // Cull pieces mostly out of frame so no clipped wedges hug the edges.
    if (view && (tent.x < view.minX + tent.size * 0.4 || tent.x > view.maxX - tent.size * 0.4
      || tent.y < view.minY + tent.size * 0.4 || tent.y > view.maxY - tent.size * 0.4)) continue;
    ctx.save();
    ctx.translate(tent.x, tent.y);
    ctx.fillStyle = 'rgba(30, 40, 30, 0.25)';
    ctx.beginPath();
    ctx.ellipse(6, 8, tent.size, tent.size * 0.72, 0, 0, Math.PI * 2);
    ctx.fill();
    for (let wedge = 0; wedge < 8; wedge += 1) {
      ctx.fillStyle = wedge % 2 === 0
        ? `hsl(${tent.hue}, 82%, 58%)` : '#fff8ee';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, tent.size, (wedge / 8) * Math.PI * 2, ((wedge + 1) / 8) * Math.PI * 2);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = `hsl(${tent.hue}, 82%, 44%)`;
    ctx.beginPath();
    ctx.arc(0, 0, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  for (const balloon of race.geometry.scenery.balloons) {
    if (nearFinish(balloon.x, balloon.y)) continue;
    if (view && (balloon.x < view.minX + balloon.radius * 0.5
      || balloon.x > view.maxX - balloon.radius * 0.5
      || balloon.y < view.minY + balloon.radius * 0.5
      || balloon.y > view.maxY - balloon.radius * 0.5)) continue;
    const bob = Math.sin(timeSeconds * 0.7 + balloon.bobPhase) * 9;
    ctx.save();
    ctx.translate(balloon.x, balloon.y + bob);
    ctx.fillStyle = 'rgba(30, 40, 30, 0.18)';
    ctx.beginPath();
    ctx.ellipse(26, 92 - bob, balloon.radius * 0.8, balloon.radius * 0.42, 0, 0, Math.PI * 2);
    ctx.fill();
    for (let stripeIndex = -2; stripeIndex <= 2; stripeIndex += 1) {
      ctx.fillStyle = stripeIndex % 2 === 0
        ? `hsl(${balloon.hue}, 85%, 58%)` : '#fff8ee';
      ctx.beginPath();
      ctx.ellipse(stripeIndex * balloon.radius * 0.34, 0,
        balloon.radius * 0.36, balloon.radius, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = 'rgba(70, 45, 25, 0.8)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-9, balloon.radius * 0.86);
    ctx.lineTo(-6, balloon.radius + 17);
    ctx.moveTo(9, balloon.radius * 0.86);
    ctx.lineTo(6, balloon.radius + 17);
    ctx.stroke();
    ctx.fillStyle = '#8a5a2b';
    ctx.fillRect(-9, balloon.radius + 16, 18, 13);
    ctx.restore();
  }
}

// Tire stacks just outside the lap-1 ghost edge: the wall you bounce off.
export function drawTireStacks(ctx, race) {
  const { samples } = race.geometry;
  for (let i = 0; i < samples.length; i += 26) {
    const sample = samples[i];
    for (const sign of [-1, 1]) {
      const x = sample.x + sample.normalX * (BASE_HALF_WIDTH + 44) * sign;
      const y = sample.y + sample.normalY * (BASE_HALF_WIDTH + 44) * sign;
      const colours = ['#e63b3b', '#fff6ea', '#2e6be6'];
      for (let layer = 0; layer < 3; layer += 1) {
        ctx.fillStyle = colours[(layer + Math.floor(i / 26)) % 3];
        ctx.beginPath();
        ctx.arc(x + (layer - 1) * 3, y - layer * 3.4, 10.5 - layer * 1.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(20,20,30,0.55)';
        ctx.beginPath();
        ctx.arc(x + (layer - 1) * 3, y - layer * 3.4, 4.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}

// Corner flags and name boards at each of the 12 corners. Boards whose
// centre falls outside the visible world rect (inset, so no half-clipped
// tags at the frame edge) are culled entirely.
export function drawCornerBoards(ctx, race, view) {
  const palette = race.cup.palette;
  race.cup.corners.forEach((corner, index) => {
    const at = pointAtLapFraction(race.geometry, index / race.cup.corners.length);
    const side = (corner.x * at.normalX + corner.y * at.normalY) >= 0 ? 1 : -1;
    const bx = at.x + at.normalX * (BASE_HALF_WIDTH + 112) * side;
    const by = at.y + at.normalY * (BASE_HALF_WIDTH + 112) * side;
    if (view && (bx < view.minX + 64 || bx > view.maxX - 64
      || by < view.minY + 34 || by > view.maxY - 34)) return;
    // Also cull boards that would sit half-hidden under the HUD panels
    // (left lap/standings column, right position/clock, bottom strip).
    if (view) {
      const fx = (bx - view.minX) / view.width;
      const fy = (by - view.minY) / view.height;
      if ((fx < 0.30 && fy < 0.34) || (fx < 0.17 && fy < 0.72)
        || (fx > 0.76 && fy < 0.30)
        || (fy > 0.80 && (fx < 0.16 || fx > 0.36))) return;
    }
    ctx.save();
    ctx.translate(bx, by);
    ctx.font = '800 14px Arial, sans-serif';
    const label = `${corner.number}. ${corner.name}`.toUpperCase();
    const boardWidth = Math.max(104, ctx.measureText(label).width + 24);
    ctx.fillStyle = 'rgba(30,40,30,0.25)';
    ctx.beginPath();
    ctx.ellipse(4, 16, boardWidth / 2, 10, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#3a2a4a';
    roundRectPath(ctx, -boardWidth / 2, -17, boardWidth, 34, 9);
    ctx.fill();
    ctx.strokeStyle = palette.accent;
    ctx.lineWidth = 3;
    roundRectPath(ctx, -boardWidth / 2, -17, boardWidth, 34, 9);
    ctx.stroke();
    ctx.fillStyle = '#fff8ee';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 0, 1);
    ctx.restore();
  });
}

// Grandstand with crowd OUTSIDE the loop beside the finish straight: the
// side away from the track centre, far enough that it never covers road,
// grid or karts, and small and bright enough to read as scenery, not a
// dark slab. (It used to sit infield at 0.82 scale and swallowed the
// finish straight in every screenshot.)
export function drawGrandstand(ctx, race, timeSeconds) {
  const finish = finishLinePlacement(race.geometry);
  const { bounds } = race.geometry;
  const centreX = (bounds.minX + bounds.maxX) / 2;
  const centreY = (bounds.minY + bounds.maxY) / 2;
  const outward = ((finish.x - centreX) * finish.normalX
    + (finish.y - centreY) * finish.normalY) >= 0 ? 1 : -1;
  const sideX = finish.x + finish.normalX * (BASE_HALF_WIDTH + 212) * outward;
  const sideY = finish.y + finish.normalY * (BASE_HALF_WIDTH + 212) * outward;
  const angle = Math.atan2(finish.tangentY, finish.tangentX);
  ctx.save();
  ctx.translate(sideX, sideY);
  ctx.rotate(angle);
  ctx.scale(0.56, 0.56);
  ctx.fillStyle = 'rgba(30,40,30,0.28)';
  roundRectPath(ctx, -168, -58, 336, 132, 16);
  ctx.fill();
  ctx.fillStyle = '#7a5aa8';
  roundRectPath(ctx, -176, -72, 352, 132, 16);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,248,238,0.85)';
  ctx.lineWidth = 5;
  roundRectPath(ctx, -176, -72, 352, 132, 16);
  ctx.stroke();
  ctx.fillStyle = race.cup.palette.accent;
  roundRectPath(ctx, -176, -72, 352, 26, 13);
  ctx.fill();
  ctx.fillStyle = '#2a1030';
  ctx.font = '900 19px "Arial Black", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('★ SHRINKING TRACK GRANDSTAND ★', 0, -58);
  const random = makeSeededRandom(race.cup.crowdSeed);
  const crowdColours = ['#ff3b30', '#ffd23f', '#57c7ff', '#7ed957', '#ff5da2', '#fff6ea', '#ff7a1a'];
  for (let row = 0; row < 5; row += 1) {
    for (let seat = 0; seat < 34; seat += 1) {
      const bounce = Math.abs(Math.sin(timeSeconds * 3.4 + seat * 0.7 + row)) * 3.4;
      ctx.fillStyle = crowdColours[Math.floor(random() * crowdColours.length)];
      ctx.beginPath();
      ctx.arc(-160 + seat * 9.7, -30 + row * 17 - bounce, 5.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

export function roundRectPath(ctx, x, y, width, height, radius) {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + width, y, x + width, y + height, r);
  ctx.arcTo(x + width, y + height, x, y + height, r);
  ctx.arcTo(x, y + height, x, y, r);
  ctx.arcTo(x, y, x + width, y, r);
  ctx.closePath();
}
