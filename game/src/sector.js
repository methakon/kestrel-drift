// Sector generation: lays out the sites worth reaching, the decorative starfield, the nebulae
// that give each sector its colour, and the drifting asteroids. Everything derives from the
// seed, so a seed names a sector and the screenshot scenes always show the same one.
import { SECTOR, SITE_KINDS } from './config.js';
import { between, integerBetween, pick } from './random.js';

/** Names are invented for this game: hulls, berths and survey markers of the Kestrel Survey. */
const NAME_HEAD = [
  'Kestrel', 'Ashen', 'Vesper', 'Corvid', 'Tamsin', 'Halloran', 'Ostrel', 'Bright',
  'Morrow', 'Calder', 'Sable', 'Quillon', 'Verity', 'Dunmore', 'Ellis', 'Pike',
];
const NAME_TAIL = ['Reach', 'Berth', 'Shoal', 'Drift', 'Hollow', 'Anchorage', 'Spur', 'Wash', 'Deep', 'Gate'];

const SITE_KIND_BY_ID = new Map(SITE_KINDS.map((kind) => [kind.id, kind]));

/** The kind record for an id, so a save or a log line only has to carry the id. */
export function kindOf(id) {
  return SITE_KIND_BY_ID.get(id) ?? SITE_KINDS[0];
}

/**
 * Builds one sector: `state.sites` holds the sites, each with its position, radius, kind, loot,
 * hazard and whether the survey has learned what it is. The first site is always a station, so a
 * run always starts with somewhere to refit, and the rest are drawn to be worth a route.
 */
export function buildSector(random, index) {
  const count = SECTOR.counts[Math.min(SECTOR.counts.length - 1, index)];
  const sites = [];
  const margin = 320;
  const centre = { x: SECTOR.width / 2, y: SECTOR.height / 2 };

  // The station sits off-centre, and every other site keeps clear of it and of the others.
  const station = {
    id: 0,
    kind: 'beacon',
    name: 'Kestrel Anchorage',
    x: centre.x - 220,
    y: centre.y + 140,
    radius: 120,
    samples: 0,
    loot: 0,
    hazard: 0,
    scanned: true,
    harvested: false,
    spin: 0,
    phase: 0,
    ringed: false,
    tag: 'supply berth',
  };
  sites.push(station);

  let guard = 0;
  while (sites.length < count && guard < 900) {
    guard += 1;
    const radius = between(random, SECTOR.minRadius, SECTOR.maxRadius);
    const x = between(random, margin, SECTOR.width - margin);
    const y = between(random, margin, SECTOR.height - margin);
    let clear = true;
    for (const other of sites) {
      const dx = other.x - x;
      const dy = other.y - y;
      const gap = other.radius + radius + 230;
      if (dx * dx + dy * dy < gap * gap) {
        clear = false;
        break;
      }
    }
    // The ship starts in open space just above the anchorage: keep a lane free there.
    const laneX = x - station.x;
    const laneY = y - (station.y - 210);
    if (laneX * laneX + laneY * laneY < 300 * 300) clear = false;
    if (!clear) continue;

    const kind = pick(random, SITE_KINDS.filter((k) => k.id !== 'beacon'));
    const [low, high] = kind.samples;
    const samples = integerBetween(random, low, high);
    sites.push({
      id: sites.length,
      kind: kind.id,
      name: `${pick(random, NAME_HEAD)} ${pick(random, NAME_TAIL)}`,
      x,
      y,
      radius,
      // The loot a hull can carry off, and what the survey already assumes it is worth.
      samples,
      loot: samples * (kind.id === 'ruin' ? 60 : kind.id === 'crystal' ? 45 : kind.id === 'derelict' ? 52 : kind.id === 'ice' ? 38 : 30),
      hazard: kind.hazard,
      scanned: false,
      harvested: false,
      spin: between(random, -0.5, 0.5),
      phase: between(random, 0, Math.PI * 2),
      ringed: kind.id === 'gas' ? true : random() < 0.22,
      tag: kind.short,
    });
  }

  // Site ids stay equal to their index: the loop above never reorders.
  return { sites, index };
}

/** The decorative starfield: three depth bands, so the camera's parallax has something to move. */
export function buildStars(random) {
  const stars = [];
  for (let i = 0; i < SECTOR.stars; i += 1) {
    const band = i % 3;
    stars.push({
      x: between(random, 0, SECTOR.width),
      y: between(random, 0, SECTOR.height),
      r: between(random, 0.5, band === 2 ? 2.0 : band === 1 ? 1.3 : 0.9),
      depth: band === 0 ? 0.18 : band === 1 ? 0.38 : 0.62,
      tint: random() < 0.18 ? '#ffd9a0' : random() < 0.3 ? '#a8c8ff' : '#eef1f5',
      twinkle: between(random, 0.4, 2.2),
    });
  }
  return stars;
}

export function buildNebulae(random) {
  const clouds = [];
  for (let i = 0; i < SECTOR.nebulae; i += 1) {
    clouds.push({
      x: between(random, 0, SECTOR.width),
      y: between(random, 0, SECTOR.height),
      r: between(random, 260, 620),
      hue: random() < 0.5 ? '#2a1e4d' : random() < 0.5 ? '#123048' : '#3a1f3f',
      alpha: between(random, 0.16, 0.34),
      depth: 0.3,
    });
  }
  return clouds;
}

/** Asteroids drift and chip the hull: a region is busier the further out the route goes. */
export function buildAsteroids(random) {
  const rocks = [];
  for (let i = 0; i < SECTOR.asteroids; i += 1) {
    const radius = between(random, 7, 22);
    rocks.push({
      x: between(random, 0, SECTOR.width),
      y: between(random, 0, SECTOR.height),
      r: radius,
      vx: between(random, -22, 22),
      vy: between(random, -22, 22),
      spin: between(random, -1.6, 1.6),
      angle: between(random, 0, Math.PI * 2),
      // A fixed silhouette per rock: three radii around the centre, so it never looks round.
      lobes: [between(random, 0.7, 1.25), between(random, 0.7, 1.25), between(random, 0.7, 1.25)],
      hit: 0,
    });
  }
  return rocks;
}
