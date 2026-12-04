// Every tuning number and colour of Kestrel Drift in one place. The playfield is a fixed
// 1280x720 logical area; the renderer scales it to the window, so no rule depends on screen size.

export const FIELD = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

export const SHIP = {
  /** Thrust, in world units per second squared, along the hull's nose. */
  thrust: 210,
  /** Retro thrust: a little weaker than the main drive, so braking costs planning. */
  retro: 130,
  /** Lateral maneouvring thrusters. */
  strafe: 150,
  /** Radians per second the hull may turn. */
  turn: 2.6,
  /** Drag coefficient: the drift the fiction is named for, an exponential decay of velocity. */
  drag: 0.62,
  /** Speed cap, world units per second. */
  maxSpeed: 330,
  /** Half-length of the hull, used for docking and landing. */
  nose: 13,
  hull: 9,
  /** Hull plating; every hard contact and every hazard spends it. */
  maxHull: 100,
  /** Seconds of fuel at full burn. */
  maxFuel: 100,
  /** Fuel burnt per second at full thrust, and at half-rate for the maneouvring jets. */
  burnMain: 3.4,
  burnThruster: 1.1,
  /** Scanning costs a fixed slug of fuel and takes this many seconds to resolve. */
  scanFuel: 4,
  scanSeconds: 2.2,
  scanRange: 210,
  /** Recharge a sliver of hull per second while drifting with no target, so a route can recover. */
  repairPerSecond: 0.7,
};

export const SECTOR = {
  /** Width and height of the drift field, world units; the camera follows the ship inside it. */
  width: 3200,
  height: 2400,
  /** Every site is a disc of this radius in world units. */
  minRadius: 110,
  maxRadius: 235,
  /** How many sites a sector holds, by sector index (clamped to the last entry). */
  counts: [4, 5, 6, 7, 8, 9],
  /** Stars are decoration and never collide. */
  stars: 900,
  nebulae: 7,
  asteroids: 46,
};

export const ECONOMY = {
  /** Fuel bought per unit of credit at a docked station. */
  fuelPerCredit: 2.2,
  /** Hull repaired per unit of credit. */
  hullPerCredit: 1.4,
  /** Credits for one unit of harvested sample. */
  creditsPerSample: 7,
  /** Starting credits — enough for one bad mistake. */
  startCredits: 40,
  /** What an unexplored site's signature is worth to the survey, paid on scan. */
  surveyCredits: 5,
};

/** Kinds of site, with the resources and hazards each one carries. */
export const SITE_KINDS = [
  { id: 'ruin', label: 'Ruin', samples: [3, 6], hazard: 0.30, tint: '#c9a227', short: 'RUIN' },
  { id: 'crystal', label: 'Crystal Field', samples: [4, 9], hazard: 0.16, tint: '#7ad3f0', short: 'CRYST' },
  { id: 'derelict', label: 'Derelict', samples: [5, 11], hazard: 0.34, tint: '#e0715e', short: 'DEREL' },
  { id: 'ice', label: 'Ice World', samples: [6, 13], hazard: 0.10, tint: '#b8e0ff', short: 'ICE' },
  { id: 'gas', label: 'Gas Giant', samples: [8, 15], hazard: 0.22, tint: '#d8a86a', short: 'GAS' },
  { id: 'beacon', label: 'Station', samples: [0, 0], hazard: 0.0, tint: '#8de08d', short: 'DOCK' },
];

export const PALETTE = {
  space: '#05070f',
  deep: '#0a1024',
  nebulaA: '#2a1e4d',
  nebulaB: '#12263f',
  grid: '#1b2a4a',
  hullA: '#d8dee9',
  hullB: '#8f9bb3',
  accent: '#5fe1c4',
  warm: '#f2c94c',
  danger: '#e5534b',
  text: '#eef1f5',
  muted: '#93a0b8',
  panel: 'rgba(10,16,36,0.82)',
  panelEdge: '#2a3f66',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';
export const MONO = 'ui-monospace, "SF Mono", Menlo, Consolas, monospace';

/** Where the best survey total is kept between visits (this browser only). */
export const BEST_KEY = 'kestrel-drift.best';
