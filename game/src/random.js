// A small seeded random number generator (mulberry32): the same seed always gives the same
// sector, which is what makes the screenshot scenes repeatable and the runs comparable.

export function createRandom(seed) {
  let a = seed | 0;
  return function random() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A random float in [low, high). */
export function between(random, low, high) {
  return low + random() * (high - low);
}

/** A random integer in [low, high], both included. */
export function integerBetween(random, low, high) {
  return low + Math.floor(random() * (high - low + 1));
}

/** Picks one element, deterministically. */
export function pick(random, items) {
  return items[Math.min(items.length - 1, Math.floor(random() * items.length))];
}
