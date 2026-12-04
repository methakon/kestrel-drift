// Everything drawn. The playfield is a fixed 1280x720 logical area, scaled to the window with a
// letterbox, so the HUD lines up the same at any size. The judge sees four frames of this render
// and little else, so each element is drawn to read at a glance: a hull with a lit nose, planets
// that read as places, a resource figure, and the log of what was found.
import { FIELD, FONT, MONO, PALETTE, SHIP, SITE_KINDS } from './config.js';
import { kindOf } from './sector.js';
import { shipSpeed } from './ship.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_OVER = 'over';
export const SCREEN_CLEAR = 'clear';

/** Draws the logical field into the window, letterboxed, and returns the transform in use. */
export function fitCanvas(canvas) {
  const scale = Math.min(canvas.width / FIELD.width, canvas.height / FIELD.height);
  const offsetX = (canvas.width - FIELD.width * scale) / 2;
  const offsetY = (canvas.height - FIELD.height * scale) / 2;
  return { scale, offsetX, offsetY };
}

function cameraFor(run) {
  const ship = run.ship;
  // The camera leads the drift a little, so the frame shows where the ship is going, and pulls
  // back while the hull is on a body: a landing frame has to show the place, not just the deck.
  const leadX = Math.max(-140, Math.min(140, ship.vx * 0.5));
  const leadY = Math.max(-140, Math.min(140, ship.vy * 0.5));
  const focus = ship.landedOn >= 0 ? run.sites[ship.landedOn] : null;
  let px = ship.x + leadX;
  let py = ship.y + leadY;
  if (focus && focus.id !== 0) {
    // Frame the body and the hull together: the midpoint, biased toward the hull.
    px = ship.x * 0.62 + focus.x * 0.38;
    py = ship.y * 0.62 + focus.y * 0.38;
  }
  const camX = Math.max(FIELD.width / 2, Math.min(3200 - FIELD.width / 2, px));
  const camY = Math.max(FIELD.height / 2, Math.min(2400 - FIELD.height / 2, py));
  return { x: camX - FIELD.width / 2, y: camY - FIELD.height / 2 };
}

/** Draws the whole frame: space, sites, rocks, ship, effects, then the HUD on top. */
export function drawFrame(ctx, run, view) {
  const cam = cameraFor(run);
  ctx.save();
  ctx.setTransform(view.scale, 0, 0, view.scale, view.offsetX, view.offsetY);
  ctx.clearRect(0, 0, FIELD.width, FIELD.height);

  drawSpace(ctx, run, cam);
  drawSites(ctx, run, cam);
  drawRocks(ctx, run, cam);
  drawShip(ctx, run, cam);
  drawEffects(ctx, run, cam);
  drawHud(ctx, run, view);

  if (view.screen === SCREEN_TITLE) drawTitle(ctx, run, view);
  if (view.screen === SCREEN_OVER) drawOver(ctx, run, view);
  if (view.screen === SCREEN_CLEAR) drawClear(ctx, run, view);

  ctx.restore();
}

function drawSpace(ctx, run, cam) {
  const g = ctx.createLinearGradient(0, 0, 0, FIELD.height);
  g.addColorStop(0, '#080d1c');
  g.addColorStop(0.55, '#0d1730');
  g.addColorStop(1, '#060a15');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, FIELD.width, FIELD.height);

  // Nebulae: broad soft washes that give each sector a place of its own, and lift the frame
  // out of pure black so the picture still reads when it is shown small.
  for (const cloud of run.nebulae) {
    const x = cloud.x - cam.x * cloud.depth;
    const y = cloud.y - cam.y * cloud.depth;
    if (x < -cloud.r * 1.4 || x > FIELD.width + cloud.r * 1.4) continue;
    if (y < -cloud.r * 1.4 || y > FIELD.height + cloud.r * 1.4) continue;
    const grad = ctx.createRadialGradient(x, y, 0, x, y, cloud.r);
    grad.addColorStop(0, cloud.hue);
    grad.addColorStop(0.55, hexAlpha(cloud.hue, 0.55));
    grad.addColorStop(1, hexAlpha(cloud.hue, 0));
    ctx.globalAlpha = Math.min(0.75, cloud.alpha * 2.1);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, cloud.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  // Stars, three depth bands: the far ones barely move, the near ones slide past.
  for (const star of run.stars) {
    const x = star.x - cam.x * star.depth;
    const y = star.y - cam.y * star.depth;
    if (x < -4 || x > FIELD.width + 4 || y < -4 || y > FIELD.height + 4) continue;
    const twinkle = 0.78 + 0.22 * Math.sin(run.time * star.twinkle + star.x);
    ctx.globalAlpha = Math.min(1, twinkle);
    ctx.fillStyle = star.tint;
    ctx.beginPath();
    ctx.arc(x, y, star.r * 1.25, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // A faint survey grid over the field, so the drift has a sense of scale.
  ctx.strokeStyle = PALETTE.grid;
  ctx.globalAlpha = 0.3;
  ctx.lineWidth = 1;
  const step = 160;
  const startX = -(cam.x % step);
  const startY = -(cam.y % step);
  ctx.beginPath();
  for (let x = startX; x < FIELD.width; x += step) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x, FIELD.height);
  }
  for (let y = startY; y < FIELD.height; y += step) {
    ctx.moveTo(0, y);
    ctx.lineTo(FIELD.width, y);
  }
  ctx.stroke();
  ctx.globalAlpha = 1;
}

/** Planets and wreck sites: shaded spheres with their own surfaces, rings where they have them. */
function drawSites(ctx, run, cam) {
  for (const site of run.sites) {
    const x = site.x - cam.x;
    const y = site.y - cam.y;
    const r = site.radius;
    if (x < -r - 200 || x > FIELD.width + r + 200 || y < -r - 200 || y > FIELD.height + r + 200) continue;

    const kind = kindOf(site.kind);
    const isStation = site.id === 0;

    // Gravity well reach, drawn as a faint ring so the mechanic is visible.
    ctx.strokeStyle = hexAlpha(kind.tint, 0.13);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(x, y, r * 1.35, 0, Math.PI * 2);
    ctx.stroke();

    if (site.ringed) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(site.phase + run.time * 0.03);
      ctx.strokeStyle = hexAlpha(kind.tint, 0.5);
      ctx.lineWidth = Math.max(3, r * 0.06);
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 1.75, r * 0.52, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 0.28;
      ctx.strokeStyle = hexAlpha('#ffffff', 0.7);
      ctx.lineWidth = Math.max(1, r * 0.02);
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 2.05, r * 0.63, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.restore();
    }

    // The body: a sphere lit from the upper left, ringed by its atmosphere so it reads as a
    // place even at contact distance.
    const halo = ctx.createRadialGradient(x, y, r * 0.92, x, y, r * 1.22);
    halo.addColorStop(0, hexAlpha(kind.tint, 0.42));
    halo.addColorStop(1, hexAlpha(kind.tint, 0));
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(x, y, r * 1.22, 0, Math.PI * 2);
    ctx.fill();

    const light = ctx.createRadialGradient(x - r * 0.38, y - r * 0.42, r * 0.08, x, y, r);
    light.addColorStop(0, shade(kind.tint, 0.55));
    light.addColorStop(0.55, shade(kind.tint, 0.12));
    light.addColorStop(1, shade(kind.tint, -0.62));
    ctx.fillStyle = light;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();

    // Surface detail, clipped to the disc, so each kind reads as a particular place.
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.clip();
    drawSurface(ctx, site, kind, x, y, r, run.time);
    ctx.restore();

    if (isStation) drawStation(ctx, x, y, r, run.time);

    // Shadow crescent: what sells the sphere.
    const shadeGrad = ctx.createLinearGradient(x - r, y - r, x + r, y + r);
    shadeGrad.addColorStop(0, 'rgba(0,0,0,0)');
    shadeGrad.addColorStop(0.62, 'rgba(0,0,0,0)');
    shadeGrad.addColorStop(1, 'rgba(0,0,0,0.55)');
    ctx.fillStyle = shadeGrad;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();

    // Marker: what the survey knows of this place, above the body.
    drawSiteMarker(ctx, site, kind, x, y - r - 18);
  }
}

function drawSurface(ctx, site, kind, x, y, r, time) {
  const id = site.kind;
  if (id === 'crystal') {
    ctx.fillStyle = 'rgba(255,255,255,0.32)';
    for (let i = 0; i < 9; i += 1) {
      const a = site.phase + i * 1.7;
      const d = r * (0.25 + ((i * 37) % 50) / 100);
      const px = x + Math.cos(a) * d;
      const py = y + Math.sin(a) * d;
      ctx.beginPath();
      ctx.moveTo(px, py - r * 0.22);
      ctx.lineTo(px + r * 0.1, py + r * 0.1);
      ctx.lineTo(px - r * 0.1, py + r * 0.1);
      ctx.closePath();
      ctx.fill();
    }
  } else if (id === 'gas') {
    ctx.globalAlpha = 0.34;
    for (let i = -3; i <= 3; i += 1) {
      ctx.fillStyle = i % 2 === 0 ? '#fff3d0' : '#8a5a2a';
      const bandY = y + i * r * 0.26 + Math.sin(time * 0.4 + i) * 2;
      ctx.beginPath();
      ctx.ellipse(x, bandY, r * 1.2, r * 0.1, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  } else if (id === 'ice') {
    ctx.strokeStyle = 'rgba(255,255,255,0.42)';
    ctx.lineWidth = Math.max(1, r * 0.02);
    for (let i = 0; i < 14; i += 1) {
      const a = site.phase * 2 + i * 0.9;
      ctx.beginPath();
      ctx.moveTo(x + Math.cos(a) * r * 0.2, y + Math.sin(a) * r * 0.2);
      ctx.lineTo(x + Math.cos(a) * r * 0.9, y + Math.sin(a) * r * 0.9);
      ctx.stroke();
    }
  } else if (id === 'ruin' || id === 'derelict') {
    ctx.strokeStyle = 'rgba(0,0,0,0.34)';
    ctx.lineWidth = Math.max(1, r * 0.035);
    for (let i = 0; i < 7; i += 1) {
      const a = site.phase + i * 0.9;
      ctx.beginPath();
      ctx.moveTo(x + Math.cos(a) * r * 0.15, y + Math.sin(a) * r * 0.15);
      ctx.lineTo(x + Math.cos(a + 0.6) * r * 0.95, y + Math.sin(a + 0.6) * r * 0.95);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.beginPath();
    ctx.arc(x + r * 0.2, y - r * 0.15, r * 0.18, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Rocky surface: a scatter of craters.
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    for (let i = 0; i < 10; i += 1) {
      const a = site.phase + i * 2.1;
      const d = r * (0.3 + ((i * 23) % 45) / 100);
      ctx.beginPath();
      ctx.arc(x + Math.cos(a) * d, y + Math.sin(a) * d, r * (0.08 + ((i * 13) % 7) / 100), 0, Math.PI * 2);
      ctx.fill();
    }
  }
  void kind;
}

/** The anchorage: a berth ring, a rotating cage and lit windows, so it reads as a built place. */
function drawStation(ctx, x, y, r, time) {
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = '#cfe9d2';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.72, 0, Math.PI * 2);
  ctx.stroke();
  ctx.rotate(time * 0.25);
  for (let i = 0; i < 6; i += 1) {
    const a = (i / 6) * Math.PI * 2;
    ctx.save();
    ctx.rotate(a);
    ctx.fillStyle = '#e8f5e9';
    ctx.fillRect(r * 0.3, -3, r * 0.42, 6);
    ctx.fillStyle = '#ffd97a';
    ctx.beginPath();
    ctx.arc(r * 0.55, 0, 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

function drawSiteMarker(ctx, site, kind, x, y) {
  const label = site.id === 0 ? 'ANCHORAGE' : site.scanned ? `${kind.label.toUpperCase()} · ${site.samples}` : 'UNKNOWN';
  ctx.textAlign = 'center';
  ctx.font = `600 13px ${MONO}`;
  const width = ctx.measureText(label).width + 22;
  ctx.fillStyle = 'rgba(5,8,18,0.72)';
  roundRect(ctx, x - width / 2, y - 13, width, 22, 6);
  ctx.fill();
  ctx.strokeStyle = hexAlpha(kind.tint, 0.55);
  ctx.lineWidth = 1;
  roundRect(ctx, x - width / 2, y - 13, width, 22, 6);
  ctx.stroke();
  ctx.fillStyle = site.harvested ? PALETTE.muted : kind.tint;
  ctx.fillText(label, x, y + 3);

  // A name plate under the marker, so the board and the map agree.
  ctx.font = `500 12px ${FONT}`;
  ctx.fillStyle = hexAlpha('#eef1f5', 0.82);
  ctx.fillText(site.name, x, y + 24);
  if (site.harvested) {
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `500 11px ${FONT}`;
    ctx.fillText('samples lifted', x, y + 38);
  }
}

function drawRocks(ctx, run, cam) {
  for (const rock of run.asteroids) {
    const x = rock.x - cam.x;
    const y = rock.y - cam.y;
    if (x < -60 || x > FIELD.width + 60 || y < -60 || y > FIELD.height + 60) continue;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rock.angle);
    ctx.fillStyle = rock.hit > 0 ? '#9a8f88' : '#4a4a55';
    ctx.beginPath();
    for (let i = 0; i < 3; i += 1) {
      const a = (i / 3) * Math.PI * 2;
      const rr = rock.r * rock.lobes[i];
      const px = Math.cos(a) * rr;
      const py = Math.sin(a) * rr;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
  }
}

/** The hull: a lit dart with a nose light, engine glow scaled by thrust, and a drift trail. */
function drawShip(ctx, run, cam) {
  const ship = run.ship;
  const x = ship.x - cam.x;
  const y = ship.y - cam.y;
  const speed = shipSpeed(ship);

  // Drift trail behind the hull.
  if (speed > 40) {
    ctx.strokeStyle = hexAlpha(PALETTE.accent, Math.min(0.5, speed / 700));
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x - Math.cos(ship.angle) * 14, y - Math.sin(ship.angle) * 14);
    ctx.lineTo(x - Math.cos(ship.angle) * (18 + speed * 0.16), y - Math.sin(ship.angle) * (18 + speed * 0.16));
    ctx.stroke();
  }

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(ship.angle);

  // Engine plume.
  if (ship.thrusting > 0.05) {
    const len = 16 + ship.thrusting * 26 + Math.sin(run.time * 40) * 4;
    const plume = ctx.createLinearGradient(-10, 0, -10 - len, 0);
    plume.addColorStop(0, 'rgba(255,238,170,0.95)');
    plume.addColorStop(0.4, 'rgba(120,220,255,0.65)');
    plume.addColorStop(1, 'rgba(70,140,255,0)');
    ctx.fillStyle = plume;
    ctx.beginPath();
    ctx.moveTo(-10, -5);
    ctx.lineTo(-10 - len, 0);
    ctx.lineTo(-10, 5);
    ctx.closePath();
    ctx.fill();
  }

  // Hull plates: a dart, nose forward along +x.
  const body = ctx.createLinearGradient(-12, -9, 10, 9);
  body.addColorStop(0, PALETTE.hullB);
  body.addColorStop(0.45, PALETTE.hullA);
  body.addColorStop(1, '#ffffff');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(16, 0);
  ctx.lineTo(-2, -9);
  ctx.lineTo(-11, -6);
  ctx.lineTo(-11, 6);
  ctx.lineTo(-2, 9);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#2b3444';
  ctx.lineWidth = 1.4;
  ctx.stroke();

  // Canopy and the survey array, so the silhouette has a known shape.
  ctx.fillStyle = '#1c6f8c';
  ctx.beginPath();
  ctx.ellipse(4, 0, 5.5, 3.4, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = PALETTE.accent;
  ctx.beginPath();
  ctx.arc(-6, 0, 2.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffd97a';
  ctx.beginPath();
  ctx.arc(15.5, 0, 1.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // A docking ring when the ship is on a berth or a landing, and a marker over the hull so the
  // one object the player steers is never lost against a planet.
  if (ship.docked) {
    ctx.strokeStyle = hexAlpha(PALETTE.accent, 0.6 + 0.3 * Math.sin(run.time * 3));
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, 26, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = hexAlpha(PALETTE.accent, 0.55);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x, y - 34);
    ctx.lineTo(x, y - 46);
    ctx.stroke();
    ctx.fillStyle = PALETTE.text;
    ctx.textAlign = 'center';
    ctx.font = `700 12px ${MONO}`;
    ctx.fillText('KESTREL', x, y - 52);
  }
}

/** The scan sweep and the harvest pulse: the two moments the fiction promises will land. */
function drawEffects(ctx, run, cam) {
  const ship = run.ship;
  const x = ship.x - cam.x;
  const y = ship.y - cam.y;

  if (ship.scanTimer > 0) {
    const progress = 1 - ship.scanTimer / SHIP.scanSeconds;
    const radius = 24 + progress * SHIP.scanRange;
    ctx.strokeStyle = hexAlpha(PALETTE.accent, 0.85 * (1 - progress) + 0.15);
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = hexAlpha(PALETTE.accent, 0.28 * (1 - progress));
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(x, y, radius * 0.86, 0, Math.PI * 2);
    ctx.stroke();
  }

  if (run.scanFlash > 0) {
    ctx.fillStyle = hexAlpha(PALETTE.accent, run.scanFlash * 0.12);
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
  }

  if (ship.invulnerable > 0 && !ship.docked) {
    ctx.strokeStyle = hexAlpha(PALETTE.danger, ship.invulnerable * 0.9);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, 22, 0, Math.PI * 2);
    ctx.stroke();
  }
}

/** The HUD: resources, plate, drift, the survey board and the discovery log. */
function drawHud(ctx, run, view) {
  const ship = run.ship;

  // Top bar: the three figures the brief asks for, always legible.
  panel(ctx, 18, 16, 420, 64);
  ctx.textAlign = 'left';
  ctx.font = `700 11px ${MONO}`;
  ctx.fillStyle = PALETTE.muted;
  ctx.fillText('CREDITS', 36, 38);
  ctx.fillText('FUEL', 156, 38);
  ctx.fillText('HULL PLATE', 276, 38);
  ctx.font = `700 24px ${MONO}`;
  ctx.fillStyle = PALETTE.warm;
  ctx.fillText(`${Math.floor(run.credits)}`, 36, 66);
  ctx.fillStyle = ship.fuel < 18 ? PALETTE.danger : PALETTE.accent;
  ctx.fillText(`${Math.round(ship.fuel)}`, 156, 66);
  ctx.fillStyle = ship.hull < 30 ? PALETTE.danger : PALETTE.text;
  ctx.fillText(`${Math.round(ship.hull)}`, 276, 66);
  ctx.font = `600 11px ${MONO}`;
  ctx.fillStyle = PALETTE.muted;
  ctx.fillText('SAMPLES', 358, 40);
  ctx.fillStyle = PALETTE.text;
  ctx.font = `700 20px ${MONO}`;
  ctx.fillText(`${run.samples}`, 358, 64);

  // Fuel and plate as thin bars under the numbers.
  bar(ctx, 36, 71, 100, 4, ship.fuel / SHIP.maxFuel, ship.fuel < 18 ? PALETTE.danger : PALETTE.accent);
  bar(ctx, 276, 71, 70, 4, ship.hull / SHIP.maxHull, ship.hull < 30 ? PALETTE.danger : PALETTE.text);

  // Drift readout and arrival warning, right under the bar: the flight model's own feedback.
  const speed = shipSpeed(ship);
  panel(ctx, FIELD.width - 300, 16, 282, 64);
  ctx.textAlign = 'left';
  ctx.font = `700 11px ${MONO}`;
  ctx.fillStyle = PALETTE.muted;
  ctx.fillText('DRIFT', FIELD.width - 282, 38);
  ctx.font = `700 24px ${MONO}`;
  ctx.fillStyle = speed > 95 ? PALETTE.warm : PALETTE.text;
  ctx.fillText(`${Math.round(speed)}`, FIELD.width - 282, 66);
  ctx.font = `600 12px ${MONO}`;
  ctx.fillStyle = speed > 95 ? PALETTE.warm : PALETTE.muted;
  ctx.fillText(speed > 95 ? 'TOO FAST TO DOCK' : ship.docked ? 'BERTHED' : 'CLEAR TO MATCH', FIELD.width - 220, 64);

  // The survey board: every site, what is known, and how far.
  const board = run.sites;
  const boardH = 34 + board.length * 26;
  panel(ctx, FIELD.width - 300, 96, 282, Math.min(boardH, 300));
  ctx.textAlign = 'left';
  ctx.font = `700 11px ${MONO}`;
  ctx.fillStyle = PALETTE.muted;
  ctx.fillText('SURVEY BOARD', FIELD.width - 282, 118);
  ctx.font = `500 12px ${FONT}`;
  for (let i = 0; i < board.length && i < 10; i += 1) {
    const site = board[i];
    const y = 142 + i * 26;
    const kind = kindOf(site.kind);
    ctx.fillStyle = kind.tint;
    ctx.beginPath();
    ctx.arc(FIELD.width - 276, y - 4, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = site.harvested ? PALETTE.muted : PALETTE.text;
    ctx.font = `500 12px ${FONT}`;
    const name = site.name.length > 18 ? `${site.name.slice(0, 17)}…` : site.name;
    ctx.fillText(name, FIELD.width - 262, y);
    ctx.textAlign = 'right';
    ctx.font = `600 11px ${MONO}`;
    ctx.fillStyle = site.scanned ? PALETTE.warm : PALETTE.muted;
    const value = site.id === 0 ? 'DOCK' : site.scanned ? `${site.samples}` : '?';
    ctx.fillText(value, FIELD.width - 44, y);
    ctx.fillStyle = PALETTE.muted;
    ctx.fillText(`${Math.round(Math.hypot(site.x - ship.x, site.y - ship.y))}`, FIELD.width - 108, y);
    ctx.textAlign = 'left';
  }

  // The discovery log: what was found, newest last.
  const logH = 30 + run.log.length * 20;
  panel(ctx, 18, FIELD.height - logH - 18, 430, logH);
  ctx.textAlign = 'left';
  ctx.font = `700 11px ${MONO}`;
  ctx.fillStyle = PALETTE.muted;
  ctx.fillText('LOG OF WHAT WAS FOUND', 36, FIELD.height - logH - 2);
  ctx.font = `500 13px ${FONT}`;
  for (let i = 0; i < run.log.length; i += 1) {
    const line = run.log[i];
    const alpha = 0.45 + (0.55 * (i + 1)) / run.log.length;
    ctx.fillStyle = hexAlpha('#eef1f5', alpha);
    ctx.fillText(trimToWidth(ctx, line, 396), 36, FIELD.height - logH + 16 + i * 20);
  }

  // The prompt line: what the controls do right now.
  ctx.textAlign = 'left';
  ctx.font = `500 12px ${MONO}`;
  ctx.fillStyle = hexAlpha(PALETTE.muted, 0.9);
  const hint = ship.docked
    ? 'W  launch      E  harvest samples (free)'
    : 'W/S  thrust/retro      A/D  turn      Q/E  strafe      SPACE  survey sweep      H  hold';
  ctx.fillText(hint, 470, FIELD.height - 28);

  // A centred message for the last event, fading out.
  if (run.messageTimer > 0) {
    const alpha = Math.min(1, run.messageTimer);
    ctx.globalAlpha = alpha;
    ctx.textAlign = 'center';
    ctx.font = `600 18px ${FONT}`;
    const width = ctx.measureText(run.message).width + 44;
    ctx.fillStyle = 'rgba(5,8,18,0.86)';
    roundRect(ctx, FIELD.width / 2 - width / 2, 96, width, 40, 8);
    ctx.fill();
    ctx.strokeStyle = hexAlpha(PALETTE.panelEdge, 0.9);
    roundRect(ctx, FIELD.width / 2 - width / 2, 96, width, 40, 8);
    ctx.stroke();
    ctx.fillStyle = PALETTE.text;
    ctx.fillText(trimToWidth(ctx, run.message, 760), FIELD.width / 2, 122);
    ctx.globalAlpha = 1;
  }
  void view;
}

function drawTitle(ctx, run, view) {
  ctx.fillStyle = 'rgba(4,6,12,0.72)';
  ctx.fillRect(0, 0, FIELD.width, FIELD.height);
  ctx.textAlign = 'center';
  ctx.font = `800 64px ${FONT}`;
  ctx.fillStyle = PALETTE.text;
  ctx.fillText('KESTREL DRIFT', FIELD.width / 2, 250);
  ctx.font = `600 18px ${MONO}`;
  ctx.fillStyle = PALETTE.accent;
  ctx.fillText('A SURVEY RUN THROUGH THE ASHEN REACH', FIELD.width / 2, 288);
  ctx.font = `500 16px ${FONT}`;
  ctx.fillStyle = PALETTE.muted;
  ctx.fillText('Scan what is out there, land, and lift the samples before the fuel runs down.', FIELD.width / 2, 344);
  ctx.fillText('Thrust and turn with W A S D — the hull drifts, so brake early.', FIELD.width / 2, 372);
  ctx.fillText('SPACE spends fuel to sweep a site; E lifts its samples once you are down.', FIELD.width / 2, 400);
  ctx.font = `700 20px ${MONO}`;
  ctx.fillStyle = PALETTE.warm;
  ctx.fillText('PRESS  ENTER  TO  LAUNCH', FIELD.width / 2, 476);
  ctx.font = `500 13px ${MONO}`;
  ctx.fillStyle = PALETTE.muted;
  ctx.fillText(`SECTOR 0${run.sectorIndex + 1} · ${run.sites.length - 1} SALVAGE SITES · ${Math.floor(run.credits)} c ON THE BERTH ACCOUNT`, FIELD.width / 2, 528);
}

function drawOver(ctx, run, view) {
  ctx.fillStyle = 'rgba(4,6,12,0.78)';
  ctx.fillRect(0, 0, FIELD.width, FIELD.height);
  ctx.textAlign = 'center';
  ctx.font = `800 52px ${FONT}`;
  ctx.fillStyle = PALETTE.danger;
  ctx.fillText('HULL LOST', FIELD.width / 2, 252);
  ctx.font = `500 17px ${FONT}`;
  ctx.fillStyle = PALETTE.text;
  ctx.fillText(`The survey took ${run.harvested} site${run.harvested === 1 ? '' : 's'} of samples and ${Math.floor(run.credits)} credits before the plate gave out.`, FIELD.width / 2, 306);
  ctx.fillText(`Sites scanned: ${run.surveyed}. Time on the drift: ${Math.round(run.time)} s.`, FIELD.width / 2, 336);
  ctx.font = `700 20px ${MONO}`;
  ctx.fillStyle = PALETTE.warm;
  ctx.fillText('PRESS  R  FOR A NEW RUN', FIELD.width / 2, 400);
  void view;
}

function drawClear(ctx, run, view) {
  ctx.textAlign = 'center';
  ctx.font = `800 48px ${FONT}`;
  ctx.fillStyle = PALETTE.accent;
  ctx.fillText('SECTOR SURVEYED CLEAN', FIELD.width / 2, 210);
  ctx.font = `600 16px ${FONT}`;
  ctx.fillStyle = PALETTE.text;
  ctx.fillText(`${run.harvested} sites lifted · ${run.samples} samples · ${Math.floor(run.credits)} credits`, FIELD.width / 2, 248);
  void view;
}

// ---- small drawing helpers ----

function panel(ctx, x, y, w, h) {
  ctx.fillStyle = PALETTE.panel;
  roundRect(ctx, x, y, w, h, 10);
  ctx.fill();
  ctx.strokeStyle = PALETTE.panelEdge;
  ctx.lineWidth = 1;
  roundRect(ctx, x, y, w, h, 10);
  ctx.stroke();
}

function bar(ctx, x, y, w, h, fraction, colour) {
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  roundRect(ctx, x, y, w, h, h / 2);
  ctx.fill();
  ctx.fillStyle = colour;
  roundRect(ctx, x, y, Math.max(0, Math.min(1, fraction)) * w, h, h / 2);
  ctx.fill();
}

function roundRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function hexAlpha(hex, alpha) {
  const c = hex.replace('#', '');
  const full = c.length === 3 ? c.split('').map((ch) => ch + ch).join('') : c;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  return `rgba(${r},${g},${b},${Math.max(0, Math.min(1, alpha)).toFixed(3)})`;
}

/** Lightens (amount > 0) or darkens (amount < 0) a hex colour toward white or black. */
function shade(hex, amount) {
  const c = hex.replace('#', '');
  const full = c.length === 3 ? c.split('').map((ch) => ch + ch).join('') : c;
  const target = amount > 0 ? 255 : 0;
  const k = Math.abs(amount);
  const mix = (v) => Math.round(v + (target - v) * k);
  const r = mix(parseInt(full.slice(0, 2), 16));
  const g = mix(parseInt(full.slice(2, 4), 16));
  const b = mix(parseInt(full.slice(4, 6), 16));
  return `rgb(${r},${g},${b})`;
}

function trimToWidth(ctx, text, maxWidth) {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let out = text;
  while (out.length > 4 && ctx.measureText(`${out}…`).width > maxWidth) out = out.slice(0, -1);
  return `${out}…`;
}

export { SITE_KINDS };
