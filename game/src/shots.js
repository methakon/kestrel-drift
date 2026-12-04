// The screenshot scenes behind ?shot=start|scan|land|over&seed=<n>. Each scene plays the real
// rules forward from a fresh sector with an autopilot steering the same step a player's keys feed,
// so every frame is a frame of a game that really ran, and a seed always gives the same frame.
// The pilot works the loop the game is about — pick a rich site, fly it, brake, sweep it, lift its
// samples — and each scene stops at the moment that reads best on screen.
import { SHIP, STEP } from './config.js';
import { shipSpeed } from './ship.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { EVENT_DESTROYED, EVENT_HARVESTED, EVENT_SCANNED, EVENT_SECTOR_CLEAR, createRun, stepRun } from './world.js';

/** A small stateful pilot: steer to a chosen site, brake on approach, sweep, then lift. */
function createPilot(options = {}) {
  return { targetId: -1, phase: 'travel', cool: 0, reckless: options.reckless === true };
}

function angleDifference(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/** The next site worth a route: the richest unharvested one, close ones preferred. */
function chooseTarget(run) {
  let best = null;
  let bestScore = -Infinity;
  for (const site of run.sites) {
    if (site.id === 0 || site.harvested || site.samples <= 0) continue;
    const dist = Math.hypot(site.x - run.ship.x, site.y - run.ship.y);
    const score = site.samples * 100 - dist * 0.35;
    if (score > bestScore) {
      bestScore = score;
      best = site;
    }
  }
  return best;
}

/** One pilot step: the same four axes and two actions a player's keys produce. */
function pilotInput(run, pilot) {
  const ship = run.ship;
  const input = { forward: 0, retro: 0, strafe: 0, turn: 0, scan: false, harvest: false };

  // On a berth: lift what is here, else top up and launch.
  if (ship.docked) {
    const here = run.sites[ship.landedOn];
    if (here && here.id !== 0 && !here.harvested) {
      input.harvest = true;
      return input;
    }
    if (here && here.id === 0) {
      // Only the anchorage refuels: wait on the berth until it has, then go.
      if (ship.fuel < SHIP.maxFuel * 0.6) return input;
    }
    input.forward = 1;
    return input;
  }

  if (pilot.phase === 'travel' || pilot.targetId < 0) {
    const target = chooseTarget(run);
    if (!target) {
      pilot.phase = 'idle';
      return input;
    }
    pilot.targetId = target.id;
  }

  const site = run.sites[pilot.targetId];
  if (!site) {
    pilot.phase = 'travel';
    return input;
  }

  const dx = site.x - ship.x;
  const dy = site.y - ship.y;
  const dist = Math.hypot(dx, dy) - site.radius;
  const wanted = Math.atan2(dy, dx);
  const diff = angleDifference(wanted, ship.angle);
  const speed = shipSpeed(ship);
  input.turn = Math.max(-1, Math.min(1, diff * 2.4));

  if (pilot.reckless) {
    // A pilot that never brakes: this is how a hull is really lost, so the end screen is earned.
    input.forward = 1;
    return input;
  }

  // Sweep on the approach when there is fuel to spare, so the board fills as the run goes.
  if (dist < 120 && !site.scanned && ship.fuel > SHIP.scanFuel + 8 && ship.scanTimer === 0) {
    input.scan = true;
  }

  // Brake hard inside the approach envelope: arrival speed is the game's central decision.
  if (dist < 190 && speed > 70) {
    input.retro = 1;
  } else if (Math.abs(diff) < 1.0 && dist > 26) {
    input.forward = speed < 175 ? 1 : 0;
  }
  if (dist < 30 && speed < 60) pilot.phase = 'contact';
  return input;
}

/** True when a scene has reached the moment it was staged for. */
function reached(name, run, events, ticks) {
  if (name === 'scan') {
    // Mid-sweep, in flight: the ring is a little over halfway out and the board is filling up.
    return !run.ship.docked && run.ship.scanTimer > 0 && run.ship.scanTimer < SHIP.scanSeconds * 0.6 && run.surveyed >= 1;
  }
  if (name === 'land') {
    // Just lifted: standing on a body with the samples in the hold and the log full.
    return (events & EVENT_HARVESTED) !== 0 && run.harvested >= 2;
  }
  if (name === 'over') return (events & EVENT_DESTROYED) !== 0;
  return false;
}

/**
 * Sets `run` to the named scene and returns the screen to draw.
 * start: the title over a live sector · scan: a sweep mid-flight and a half-known board ·
 * land: samples just lifted, plate worn, log full · over: the hull lost to a bad approach.
 */
export function stageShot(name, run) {
  const pilot = createPilot({ reckless: name === 'over' });
  const stepsFor = (seconds) => Math.round(seconds / STEP);

  if (name === 'start') {
    // The title drifts over a sector that has already been flown a little, so the map is alive.
    for (let i = 0; i < stepsFor(2); i += 1) {
      stepRun(run, { forward: 0, retro: 0, strafe: 0, turn: 0.12, scan: false, harvest: false });
    }
    return { screen: SCREEN_TITLE };
  }

  const limit = stepsFor(name === 'over' ? 900 : 240);
  for (let ticks = 0; ticks < limit; ticks += 1) {
    const input = pilotInput(run, pilot);
    const events = stepRun(run, input);
    if (reached(name, run, events, ticks)) break;
    if (events & EVENT_SECTOR_CLEAR && name !== 'scan') break;
  }

  if (name === 'over') {
    return { screen: (run.ship.hull <= 0 ? SCREEN_OVER : SCREEN_PLAY) };
  }
  return { screen: SCREEN_PLAY };
}

/** A fresh run for a scene; the later sectors are richer, which fills a screenshot better. */
export function makeScene(name, seed) {
  const sectorIndex = name === 'start' ? 0 : 2;
  return createRun(seed, sectorIndex);
}

/** The four shots the dossier ships, each with its query, in the order they are taken. */
export const SHOT_PLAN = [
  { name: '1-title.png', query: '?shot=start&seed=7' },
  { name: '2-survey.png', query: '?shot=scan&seed=7' },
  { name: '3-salvage.png', query: '?shot=land&seed=7' },
  { name: '4-lost.png', query: '?shot=over&seed=7' },
];

export { EVENT_SCANNED };
