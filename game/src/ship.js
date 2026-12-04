// The flight model: the ship's thrust, the drift it cannot switch off, the gravity of the sites
// it passes, and the fuel every burn costs. All of it is a fixed-step simulation, so the same
// input over the same steps always gives the same flight and the screenshot scenes repeat.
import { SHIP, SECTOR, STEP } from './config.js';

/** The ship at rest above the anchorage, facing up the map. */
export function createShip(station) {
  return {
    x: station.x,
    y: station.y - 230,
    vx: 0,
    vy: 0,
    angle: -Math.PI / 2,
    fuel: SHIP.maxFuel,
    hull: SHIP.maxHull,
    thrusting: 0,
    retro: 0,
    strafing: 0,
    turning: 0,
    docked: false,
    scanTimer: 0,
    scanTarget: -1,
    landedOn: -1,
    invulnerable: 0,
  };
}

/**
 * One fixed step of the ship. `input` carries the four axes in [-1, 1] (forward, retro, strafe,
 * turn); the sites are read for gravity and for the contact that docks or lands the ship.
 * Returns a bitmask of the events the caller reports: 1 landed, 2 took off, 4 hull hit zero.
 */
export function stepShip(ship, input, sites, dt) {
  const events = { landed: -1, launched: false, destroyed: false, burned: 0 };

  if (ship.docked) {
    ship.vx = 0;
    ship.vy = 0;
    ship.thrusting = 0;
    ship.retro = 0;
    ship.strafing = 0;
    if (input.forward > 0.2) {
      ship.docked = false;
      ship.landedOn = -1;
      events.launched = true;
      // A launch pushes the hull clear of the berth along its nose.
      ship.vx = Math.cos(ship.angle) * 120;
      ship.vy = Math.sin(ship.angle) * 120;
      ship.invulnerable = 0.7;
    }
    return events;
  }

  const forward = Math.max(0, Math.min(1, input.forward));
  const retro = Math.max(0, Math.min(1, input.retro));
  const strafe = Math.max(-1, Math.min(1, input.strafe));
  const turn = Math.max(-1, Math.min(1, input.turn));

  // Fuel gates the burns: an empty tank leaves only drift, which is the whole tension.
  const hasFuel = ship.fuel > 0;
  const mainBurn = hasFuel ? forward * SHIP.thrust : 0;
  const retroBurn = hasFuel ? retro * SHIP.retro : 0;
  const jetBurn = hasFuel ? strafe * SHIP.strafe : 0;

  const cos = Math.cos(ship.angle);
  const sin = Math.sin(ship.angle);
  ship.vx += cos * (mainBurn - retroBurn) * dt - sin * jetBurn * dt;
  ship.vy += sin * (mainBurn - retroBurn) * dt + cos * jetBurn * dt;

  const spent = (forward * SHIP.burnMain + retro * SHIP.burnMain * 0.6 + Math.abs(strafe) * SHIP.burnThruster) * dt;
  if (hasFuel && spent > 0) {
    ship.fuel = Math.max(0, ship.fuel - spent);
    events.burned = spent;
  }

  // Turning is free but not instant: the nose has mass.
  ship.angle += turn * SHIP.turn * dt;
  if (ship.angle > Math.PI) ship.angle -= Math.PI * 2;
  if (ship.angle < -Math.PI) ship.angle += Math.PI * 2;

  // Gravity: each site pulls with a force that falls off with distance and is capped near its
  // surface, so skimming a gas giant bends a route and a bad approach has to be paid for.
  for (const site of sites) {
    const dx = site.x - ship.x;
    const dy = site.y - ship.y;
    const distSq = dx * dx + dy * dy;
    const dist = Math.sqrt(distSq);
    if (dist < 1) continue;
    const wellReach = site.radius * 6.5;
    if (dist > wellReach) continue;
    const strength = (site.radius * 46) / Math.max(distSq, site.radius * site.radius * 0.7);
    ship.vx += (dx / dist) * strength * dt * 60;
    ship.vy += (dy / dist) * strength * dt * 60;
  }

  // Drag is what makes the hull drift: velocity decays toward zero instead of stopping dead.
  const decay = Math.exp(-SHIP.drag * dt);
  ship.vx *= decay;
  ship.vy *= decay;

  const speed = Math.hypot(ship.vx, ship.vy);
  if (speed > SHIP.maxSpeed) {
    ship.vx = (ship.vx / speed) * SHIP.maxSpeed;
    ship.vy = (ship.vy / speed) * SHIP.maxSpeed;
  }

  ship.x += ship.vx * dt;
  ship.y += ship.vy * dt;

  // The field's edges are soft walls of dust: they stop the hull and cost a little plating.
  const pad = 40;
  if (ship.x < pad) {
    ship.x = pad;
    if (ship.vx < -60) ship.hull -= Math.min(14, Math.abs(ship.vx) * 0.03);
    ship.vx = Math.abs(ship.vx) * 0.25;
  }
  if (ship.x > SECTOR.width - pad) {
    ship.x = SECTOR.width - pad;
    if (ship.vx > 60) ship.hull -= Math.min(14, Math.abs(ship.vx) * 0.03);
    ship.vx = -Math.abs(ship.vx) * 0.25;
  }
  if (ship.y < pad) {
    ship.y = pad;
    if (ship.vy < -60) ship.hull -= Math.min(14, Math.abs(ship.vy) * 0.03);
    ship.vy = Math.abs(ship.vy) * 0.25;
  }
  if (ship.y > SECTOR.height - pad) {
    ship.y = SECTOR.height - pad;
    if (ship.vy > 60) ship.hull -= Math.min(14, Math.abs(ship.vy) * 0.03);
    ship.vy = -Math.abs(ship.vy) * 0.25;
  }

  ship.thrusting = forward;
  ship.retro = retro;
  ship.strafing = strafe;
  ship.turning = turn;
  if (ship.invulnerable > 0) ship.invulnerable = Math.max(0, ship.invulnerable - dt);

  // Contact with a site. A slow, nose-on approach docks (station) or lands (any other site);
  // a fast one scrapes the hull, which is why arrival speed is a decision.
  const approach = Math.hypot(ship.vx, ship.vy);
  for (const site of sites) {
    const dx = ship.x - site.x;
    const dy = ship.y - site.y;
    const dist = Math.hypot(dx, dy);
    const contact = site.radius + SHIP.hull;
    if (dist > contact) continue;
    const noseX = ship.x + Math.cos(ship.angle) * SHIP.nose;
    const noseY = ship.y + Math.sin(ship.angle) * SHIP.nose;
    const noseDist = Math.hypot(noseX - site.x, noseY - site.y);
    const noseOn = noseDist < site.radius + 6;
    if (approach < 95 && noseOn && ship.invulnerable <= 0) {
      ship.docked = true;
      ship.landedOn = site.id;
      ship.x = site.x + Math.cos(ship.angle) * (site.radius + SHIP.hull * 0.6);
      ship.y = site.y + Math.sin(ship.angle) * (site.radius + SHIP.hull * 0.6);
      ship.vx = 0;
      ship.vy = 0;
      events.landed = site.id;
      return events;
    }
    // Not a landing: push the hull back out to the surface and charge it for the impact.
    if (ship.invulnerable <= 0) {
      ship.hull -= Math.min(26, 4 + approach * 0.09);
      ship.invulnerable = 0.6;
    }
    const push = contact - dist + 0.5;
    if (dist > 1) {
      ship.x += (dx / dist) * push;
      ship.y += (dy / dist) * push;
      const dot = (ship.vx * dx + ship.vy * dy) / dist;
      if (dot < 0) {
        ship.vx -= (dx / dist) * dot * 1.6;
        ship.vy -= (dy / dist) * dot * 1.6;
      }
    }
  }

  if (ship.hull <= 0) {
    ship.hull = 0;
    events.destroyed = true;
  }
  return events;
}

/** The ship's drift, for the HUD and for the arrival-speed warning. */
export function shipSpeed(ship) {
  return Math.hypot(ship.vx, ship.vy);
}

/** Where the hull's nose points, in world units. */
export function noseOf(ship) {
  return { x: ship.x + Math.cos(ship.angle) * 16, y: ship.y + Math.sin(ship.angle) * 16 };
}

/** The nearest site the ship could land on or scan, or null. */
export function nearestSite(ship, sites, reach) {
  let best = null;
  let bestDist = reach;
  for (const site of sites) {
    const dist = Math.hypot(site.x - ship.x, site.y - ship.y) - site.radius;
    if (dist < bestDist) {
      bestDist = dist;
      best = site;
    }
  }
  return best;
}

export { STEP };
