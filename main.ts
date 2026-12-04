// Kestrel Drift's entrypoint (Node 22, standard library only).
//
// The game itself is this directory's game/ folder: plain static files a desktop browser opens
// offline (game/index.html and its ES modules, no library and no network request). This program
// hands the entry in: it copies game/ and screenshots/ from beside this file to /output, then
// writes /output/dossier.json — the summary the judge reads — with the kit's vendored
// makefun-game library. Outside the grader's container MAKEFUN_OUTPUT_DIR stands in for /output:
//
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
//
// It checks the entry against the scorer's own caps before the upload rather than after it, so a
// refusal here reads as a list of what to fix:
//
//   main.ts: refusing to hand this entry in:
//     screenshots/3-salvage.jpg is 262144 bytes (max 262144)   →  re-encode smaller
//
// A run that finds nothing to refuse prints one line and exits 0.

import { cpSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { closeSync, openSync, readSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';
import { DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
const SHOT_MAX_BYTES = 262144;
const SHOT_MAX_COUNT = 4;
const SHOT_MIN_COUNT = 3;
/** The modules Kestrel Drift is built from; a game/ holding fewer is not this game. */
const EXPECTED_MODULES = ['config.js', 'input.js', 'main.js', 'random.js', 'render.js', 'sector.js', 'ship.js', 'shots.js', 'world.js'];

/** The caps the scorer applies to what this program writes, as the kit's library takes them. */
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: SHOT_MAX_COUNT, max_bytes: SHOT_MAX_BYTES },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

/** Reads the first bytes of a file, for telling a PNG or a JPEG from something else. */
function head(path: string, bytes: number): Buffer {
  const buffer = Buffer.alloc(bytes);
  const fd = openSync(path, 'r');
  try {
    readSync(fd, buffer, 0, bytes, 0);
  } finally {
    closeSync(fd);
  }
  return buffer;
}

function isImage(path: string): boolean {
  const first = head(path, 3);
  const png = first[0] === 0x89 && first[1] === 0x50 && first[2] === 0x4e;
  const jpeg = first[0] === 0xff && first[1] === 0xd8 && first[2] === 0xff;
  return png || jpeg;
}

/**
 * What stands between this entry and the scorer, one line per problem. It reads directory
 * listings and each screenshot's first three bytes, never the images themselves.
 */
function problemsWith(dir: string): string[] {
  const found: string[] = [];

  const gameDir = join(dir, 'game');
  if (!existsSync(gameDir)) {
    found.push('game/ is missing: the playable game is the entry');
    return found;
  }
  if (!existsSync(join(gameDir, 'index.html'))) {
    found.push('game/index.html is missing: a browser opens that page and nothing else');
  }
  const modulesDir = join(gameDir, 'src');
  const modules = existsSync(modulesDir) ? readdirSync(modulesDir) : [];
  for (const expected of EXPECTED_MODULES) {
    if (!modules.includes(expected)) found.push(`game/src/${expected} is missing: the game does not build`);
  }
  const stray = modules.filter((name) => !EXPECTED_MODULES.includes(name));
  if (stray.length > 0) found.push(`game/src/ holds files the game does not load: ${stray.join(', ')}`);

  const shotDir = join(dir, 'screenshots');
  if (!existsSync(shotDir)) {
    found.push('screenshots/ is missing: the judge sees the game through three or four renders of it');
    return found;
  }
  const shots = readdirSync(shotDir)
    .filter((name) => !name.startsWith('.'))
    .sort();
  if (shots.length < SHOT_MIN_COUNT || shots.length > SHOT_MAX_COUNT) {
    found.push(`screenshots/ holds ${shots.length} files: the scorer takes ${SHOT_MIN_COUNT} or ${SHOT_MAX_COUNT}`);
  }
  for (const name of shots) {
    const path = join(shotDir, name);
    const bytes = statSync(path).size;
    if (bytes > SHOT_MAX_BYTES) found.push(`screenshots/${name} is ${bytes} bytes (max ${SHOT_MAX_BYTES})`);
    if (!isImage(path)) found.push(`screenshots/${name} is neither a PNG nor a JPEG`);
  }
  return found;
}

const problems = problemsWith(here);
if (problems.length > 0) {
  console.error('main.ts: refusing to hand this entry in:');
  for (const problem of problems) console.error(`  ${problem}`);
  process.exit(1);
}

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });

try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
} catch (err) {
  // buildDossier refuses at the first cap it meets; its words name the file and the cap.
  if (!(err instanceof DossierError)) throw err;
  console.error(`main.ts: no dossier.json written: ${err.message}`);
  process.exitCode = 1;
}

const handedIn = readdirSync(join(out, 'screenshots')).length;
console.log(`Kestrel Drift handed in: ${EXPECTED_MODULES.length} modules, ${handedIn} screenshots, dossier at ${join(out, 'dossier.json')}`);
