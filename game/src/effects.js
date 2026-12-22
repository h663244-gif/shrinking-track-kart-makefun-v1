// effects.js — particles and juice: drift sparks, boost flames, pickup
// bursts, shrink dust rolling off the ghost edge, confetti at the finish,
// and the floating labels that announce item pickups and hits. Everything
// is pooled in one array with gravity-free arcade motion.

export function createParticleSystem() {
  return { particles: [], floaters: [] };
}

function addParticle(system, particle) {
  if (system.particles.length > 900) system.particles.splice(0, 60);
  system.particles.push(particle);
}

export function spawnDriftSparks(system, kart) {
  const backX = kart.x - Math.cos(kart.heading) * 18;
  const backY = kart.y - Math.sin(kart.heading) * 18;
  for (let i = 0; i < 3; i += 1) {
    addParticle(system, {
      x: backX + (Math.random() - 0.5) * 16,
      y: backY + (Math.random() - 0.5) * 16,
      vx: -kart.vx * 0.25 + (Math.random() - 0.5) * 90,
      vy: -kart.vy * 0.25 + (Math.random() - 0.5) * 90,
      life: 0.32 + Math.random() * 0.2,
      age: 0,
      size: 2.4 + Math.random() * 2.6,
      colour: kart.driftCharge > 0.9 ? '#57c7ff' : '#ffd23f',
      shape: 'spark',
    });
  }
}

export function spawnBoostFlames(system, kart) {
  const backX = kart.x - Math.cos(kart.heading) * 24;
  const backY = kart.y - Math.sin(kart.heading) * 24;
  const rainbow = kart.starTimer > 0;
  addParticle(system, {
    x: backX, y: backY,
    vx: -Math.cos(kart.heading) * 190 + (Math.random() - 0.5) * 50,
    vy: -Math.sin(kart.heading) * 190 + (Math.random() - 0.5) * 50,
    life: 0.3, age: 0,
    size: 7 + Math.random() * 6,
    colour: rainbow
      ? `hsl(${Math.floor(Math.random() * 360)}, 95%, 62%)`
      : (Math.random() < 0.5 ? '#ff7a1a' : '#ffd23f'),
    shape: 'flame',
  });
}

export function spawnPickupBurst(system, x, y, colour) {
  for (let i = 0; i < 22; i += 1) {
    const angle = (i / 22) * Math.PI * 2;
    addParticle(system, {
      x, y,
      vx: Math.cos(angle) * (70 + Math.random() * 110),
      vy: Math.sin(angle) * (70 + Math.random() * 110),
      life: 0.55, age: 0, size: 3 + Math.random() * 3.4, colour, shape: 'dot',
    });
  }
}

export function spawnWallScrape(system, kart) {
  for (let i = 0; i < 5; i += 1) {
    addParticle(system, {
      x: kart.x + (Math.random() - 0.5) * 26,
      y: kart.y + (Math.random() - 0.5) * 26,
      vx: (Math.random() - 0.5) * 160,
      vy: (Math.random() - 0.5) * 160,
      life: 0.3, age: 0, size: 2.2, colour: '#fff3c4', shape: 'spark',
    });
  }
}

export function spawnOffTrackDust(system, kart) {
  addParticle(system, {
    x: kart.x - Math.cos(kart.heading) * 16 + (Math.random() - 0.5) * 14,
    y: kart.y - Math.sin(kart.heading) * 16 + (Math.random() - 0.5) * 14,
    vx: -kart.vx * 0.15, vy: -kart.vy * 0.15 - 14,
    life: 0.7, age: 0, size: 6 + Math.random() * 7,
    colour: 'rgba(196, 164, 110, 0.55)', shape: 'puff',
  });
}

// Dust rolls along both ghost edges when the road squeezes in.
export function spawnShrinkDust(system, geometry, halfWidth) {
  const { samples } = geometry;
  for (let i = 0; i < samples.length; i += 9) {
    const sample = samples[i];
    for (const sign of [-1, 1]) {
      addParticle(system, {
        x: sample.x + sample.normalX * halfWidth * sign,
        y: sample.y + sample.normalY * halfWidth * sign,
        vx: -sample.normalX * sign * 26 + (Math.random() - 0.5) * 30,
        vy: -sample.normalY * sign * 26 + (Math.random() - 0.5) * 30,
        life: 1.1, age: 0, size: 8 + Math.random() * 9,
        colour: 'rgba(255, 240, 200, 0.6)', shape: 'puff',
      });
    }
  }
}

export function spawnFinishConfetti(system, x, y) {
  const colours = ['#ff3b30', '#ffd23f', '#57c7ff', '#7ed957', '#ff5da2', '#ff7a1a'];
  for (let i = 0; i < 130; i += 1) {
    addParticle(system, {
      x: x + (Math.random() - 0.5) * 240,
      y: y - 60 - Math.random() * 140,
      vx: (Math.random() - 0.5) * 130,
      vy: 40 + Math.random() * 130,
      life: 2.4 + Math.random(), age: 0,
      size: 4 + Math.random() * 4,
      colour: colours[i % colours.length],
      shape: 'confetti',
      spin: Math.random() * Math.PI * 2,
    });
  }
}

export function addFloatingLabel(system, x, y, text, colour) {
  system.floaters.push({ x, y, text, colour, age: 0, life: 1.5 });
}

export function updateParticles(system, deltaSeconds) {
  for (const particle of system.particles) {
    particle.age += deltaSeconds;
    particle.x += particle.vx * deltaSeconds;
    particle.y += particle.vy * deltaSeconds;
    if (particle.shape === 'confetti') {
      particle.vy += 60 * deltaSeconds;
      particle.spin += deltaSeconds * 7;
      particle.x += Math.sin(particle.age * 6 + particle.spin) * 26 * deltaSeconds;
    }
    if (particle.shape === 'puff') particle.size += 14 * deltaSeconds;
  }
  system.particles = system.particles.filter((p) => p.age < p.life);
  for (const floater of system.floaters) {
    floater.age += deltaSeconds;
    floater.y -= 42 * deltaSeconds;
  }
  system.floaters = system.floaters.filter((f) => f.age < f.life);
}

export function drawParticles(ctx, system) {
  for (const particle of system.particles) {
    const fade = 1 - particle.age / particle.life;
    ctx.save();
    ctx.globalAlpha = Math.max(0, fade);
    ctx.fillStyle = particle.colour;
    if (particle.shape === 'confetti') {
      ctx.translate(particle.x, particle.y);
      ctx.rotate(particle.spin);
      ctx.fillRect(-particle.size / 2, -particle.size / 4, particle.size, particle.size / 2);
    } else if (particle.shape === 'spark') {
      ctx.beginPath();
      ctx.arc(particle.x, particle.y, particle.size * fade + 0.6, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.arc(particle.x, particle.y, particle.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
  ctx.save();
  ctx.textAlign = 'center';
  ctx.font = '900 21px "Arial Black", Arial, sans-serif';
  for (const floater of system.floaters) {
    const fade = 1 - floater.age / floater.life;
    ctx.globalAlpha = Math.max(0, fade);
    ctx.lineWidth = 5;
    ctx.strokeStyle = 'rgba(40, 16, 48, 0.85)';
    ctx.strokeText(floater.text, floater.x, floater.y);
    ctx.fillStyle = floater.colour;
    ctx.fillText(floater.text, floater.x, floater.y);
  }
  ctx.restore();
}
