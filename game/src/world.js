// The run: the ship, the sector, the survey board and the log of what was found. One step per
// fixed tick; the renderer only draws what is here, and the screenshot scenes drive the same
// step with an autopilot, so a frame is always a frame of a real game.
import { ECONOMY, SECTOR, SHIP, SITE_KINDS, STEP } from './config.js';
import { createRandom } from './random.js';
import { buildAsteroids, buildNebulae, buildSector, buildStars, kindOf } from './sector.js';
import { createShip, nearestSite, stepShip } from './ship.js';

/** Events a step can report, so the caller can play the sound and add to the log once. */
export const EVENT_SCANNED = 1;
export const EVENT_HARVESTED = 2;
export const EVENT_DOCKED = 4;
export const EVENT_LAUNCHED = 8;
export const EVENT_HARMLESS = 16;
export const EVENT_DESTROYED = 32;
export const EVENT_SECTOR_CLEAR = 64;
export const EVENT_ARRIVAL_FAST = 128;

const LOG_MAX = 7;

export function createRun(seed, sectorIndex = 0) {
  const random = createRandom(seed + sectorIndex * 7919);
  const { sites } = buildSector(random, sectorIndex);
  const run = {
    seed,
    sectorIndex,
    random,
    sites,
    stars: buildStars(random),
    nebulae: buildNebulae(random),
    asteroids: buildAsteroids(random),
    ship: createShip(sites[0]),
    log: [],
    credits: ECONOMY.startCredits,
    samples: 0,
    surveyed: 0,
    harvested: 0,
    sectorsCleared: 0,
    time: 0,
    message: '',
    messageTimer: 0,
    scanFlash: 0,
    lastEvent: 0,
  };
  note(run, 'Array cleared. Kestrel Survey buoy logged you in.', 4);
  return run;
}

/** Adds a line to the discovery log; the oldest falls off the end. */
export function note(run, text, seconds = 3.4) {
  run.log.push(String(text));
  while (run.log.length > LOG_MAX) run.log.shift();
  run.message = String(text);
  run.messageTimer = seconds;
}

/** The live sites a return is still owed on, nearest first. */
export function richTargets(run) {
  return run.sites
    .filter((site) => site.id !== 0 && !site.harvested && site.samples > 0)
    .sort((a, b) => b.samples - a.samples);
}

/**
 * One fixed step. `input` is the four flight axes plus `scan` (a rising edge) and `harvest`.
 * Returns a bitmask of what happened this tick.
 */
export function stepRun(run, input, dt = STEP) {
  let events = 0;
  run.time += dt;
  if (run.messageTimer > 0) run.messageTimer = Math.max(0, run.messageTimer - dt);
  if (run.scanFlash > 0) run.scanFlash = Math.max(0, run.scanFlash - dt * 2.4);

  // A scan in progress resolves after its seconds, and pays a little for the survey itself.
  if (run.ship.scanTimer > 0) {
    run.ship.scanTimer = Math.max(0, run.ship.scanTimer - dt);
    if (run.ship.scanTimer === 0) {
      const target = run.sites[run.ship.scanTarget];
      if (target && !target.scanned) {
        target.scanned = true;
        run.surveyed += 1;
        run.credits += ECONOMY.surveyCredits;
        events |= EVENT_SCANNED;
        note(run, `Survey logged ${target.name}: ${target.samples} samples of salvage.`, 4.4);
      }
    }
  }

  const moved = stepShip(run.ship, input, run.sites, dt);
  if (moved.landed >= 0) {
    const site = run.sites[moved.landed];
    run.ship.docked = true;
    if (site.id === 0) {
      events |= EVENT_DOCKED;
      note(run, 'Docked at Kestrel Anchorage. Fuel and plate on the berth account.', 4.2);
    } else if (!site.scanned) {
      site.scanned = true;
      run.surveyed += 1;
      run.credits += ECONOMY.surveyCredits;
      events |= EVENT_DOCKED | EVENT_SCANNED;
      note(run, `Touched down on ${site.name}. ${site.samples} samples under the crust.`, 4.6);
    } else {
      events |= EVENT_DOCKED;
      note(run, `Landed on ${site.name}. Hold at ${run.samples}, plate at ${Math.round(run.ship.hull)}.`, 3.6);
    }
  }
  if (moved.launched) {
    events |= EVENT_LAUNCHED;
    note(run, 'Berth released. Mind the drift.', 2.6);
  }
  if (moved.destroyed) {
    events |= EVENT_DESTROYED;
    note(run, 'Hull gone. The survey buoy is logging a distress call.', 6);
  }

  // Harvesting: a landed ship takes the samples it can carry off this site, once.
  const site = run.ship.landedOn >= 0 ? run.sites[run.ship.landedOn] : null;
  if (input.harvest && run.ship.docked && site && site.id !== 0 && !site.harvested) {
    site.harvested = true;
    run.samples += site.samples;
    run.harvested += 1;
    run.credits += site.samples * ECONOMY.creditsPerSample;
    events |= EVENT_HARVESTED;
    note(run, `Loaded ${site.samples} samples from ${site.name} — ${site.samples * ECONOMY.creditsPerSample} c.`, 4.4);
  }

  // A scan is started at the nearest unscanned site within range, and costs fuel up front.
  if (input.scan && run.ship.scanTimer === 0 && !run.ship.docked && run.ship.fuel >= SHIP.scanFuel) {
    const near = nearestSite(run.ship, run.sites.filter((s) => !s.scanned), SHIP.scanRange);
    if (near) {
      run.ship.fuel = Math.max(0, run.ship.fuel - SHIP.scanFuel);
      run.ship.scanTimer = SHIP.scanSeconds;
      run.ship.scanTarget = near.id;
      run.scanFlash = 1;
      note(run, `Sweeping ${near.name}…`, SHIP.scanSeconds);
    } else {
      note(run, 'Nothing in sweep range. Close the distance first.', 2.4);
    }
  }

  // Asteroids drift, and a hull that meets one pays for it.
  for (const rock of run.asteroids) {
    rock.x += rock.vx * dt;
    rock.y += rock.vy * dt;
    rock.angle += rock.spin * dt;
    if (rock.x < 0) rock.x = SECTOR.width;
    if (rock.x > SECTOR.width) rock.x = 0;
    if (rock.y < 0) rock.y = SECTOR.height;
    if (rock.y > SECTOR.height) rock.y = 0;
    if (rock.hit > 0) rock.hit = Math.max(0, rock.hit - dt * 2);
    if (!run.ship.docked && run.ship.invulnerable <= 0) {
      const dist = Math.hypot(rock.x - run.ship.x, rock.y - run.ship.y);
      if (dist < rock.r + SHIP.hull) {
        run.ship.hull -= Math.min(10, 1.5 + Math.hypot(run.ship.vx, run.ship.vy) * 0.04);
        run.ship.invulnerable = 0.45;
        rock.hit = 1;
        events |= EVENT_HARMLESS;
        if (run.ship.hull <= 0) {
          run.ship.hull = 0;
          events |= EVENT_DESTROYED;
          note(run, 'Hull gone. The survey buoy is logging a distress call.', 6);
        }
      }
    }
  }

  // Drifting with a plate full of holes patches a little of it back: a route can recover.
  if (!run.ship.docked && run.ship.hull > 0 && run.ship.hull < SHIP.maxHull) {
    run.ship.hull = Math.min(SHIP.maxHull, run.ship.hull + SHIP.repairPerSecond * dt);
  }

  // A landed station berth sells fuel and plate by the credit, at the berth's own rates.
  if (run.ship.docked && run.ship.landedOn === 0) {
    if (run.ship.fuel < SHIP.maxFuel && run.credits > 0) {
      const want = Math.min(SHIP.maxFuel - run.ship.fuel, run.credits * ECONOMY.fuelPerCredit);
      const cost = want / ECONOMY.fuelPerCredit;
      run.ship.fuel += want;
      run.credits -= cost;
    }
    if (run.ship.hull < SHIP.maxHull && run.credits > 0) {
      const want = Math.min(SHIP.maxHull - run.ship.hull, run.credits * ECONOMY.hullPerCredit);
      const cost = want / ECONOMY.hullPerCredit;
      run.ship.hull += want;
      run.credits -= cost;
    }
  }

  // The sector is clear once every salvage site has given up its samples.
  if (events === 0 || true) {
    const open = run.sites.some((s) => s.id !== 0 && !s.harvested && s.samples > 0);
    if (!open && run.sectorsCleared === run.sectorIndex) {
      run.sectorsCleared += 1;
      events |= EVENT_SECTOR_CLEAR;
      note(run, 'Sector surveyed clean. The buoy marks a jump lane onward.', 6);
    }
  }

  run.lastEvent = events;
  return events;
}

/** The board the HUD and the harvest view read: every site, with what the survey knows of it. */
export function surveyBoard(run) {
  return run.sites.map((site) => ({
    id: site.id,
    name: site.name,
    kind: site.kind,
    label: kindOf(site.kind).label,
    tint: kindOf(site.kind).tint,
    samples: site.scanned ? site.samples : null,
    hazard: site.scanned ? site.hazard : null,
    scanned: site.scanned,
    harvested: site.harvested,
    distance: Math.round(Math.hypot(site.x - run.ship.x, site.y - run.ship.y)),
  }));
}

export { STEP, SITE_KINDS };
