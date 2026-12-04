// The frame loop: a fixed-step simulation at 60 Hz, drawn once per animation frame. A `?shot=`
// query runs one of the screenshot scenes instead of live play, and exposes a promise the
// screenshot tool waits on before it captures anything.
import { STEP } from './config.js';
import { createInput } from './input.js';
import { SCREEN_CLEAR, SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE, drawFrame, fitCanvas } from './render.js';
import { makeScene, stageShot } from './shots.js';
import { EVENT_DESTROYED, EVENT_HARVESTED, EVENT_SCANNED, EVENT_SECTOR_CLEAR, createRun, note, stepRun } from './world.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d', { alpha: false });
const status = document.getElementById('status');

function resize() {
  const ratio = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.floor(window.innerWidth * ratio);
  canvas.height = Math.floor(window.innerHeight * ratio);
  canvas.style.width = `${window.innerWidth}px`;
  canvas.style.height = `${window.innerHeight}px`;
}

window.addEventListener('resize', resize);
resize();

const params = new URLSearchParams(window.location.search);
const shotName = params.get('shot');
const seed = Number(params.get('seed') ?? 7) || 7;

let view = { screen: SCREEN_TITLE, scale: 1, offsetX: 0, offsetY: 0, shot: shotName };
let run = makeScene(shotName ?? 'start', seed);
let accumulator = 0;
let last = performance.now();
const input = createInput(window);

if (shotName) {
  // A scene is staged once, synchronously, so the frame is ready before the first draw.
  const staged = stageShot(shotName, run);
  view.screen = staged.screen;
}

/** Turns the frame's events into the one line a screen reader announces. */
function announce(events, before) {
  if (events & EVENT_SCANNED) status.textContent = `Survey logged. ${run.surveyed} sites scanned.`;
  else if (events & EVENT_HARVESTED) status.textContent = `Samples lifted. ${run.samples} in the hold.`;
  else if (events & EVENT_SECTOR_CLEAR) status.textContent = 'Sector surveyed clean.';
  else if (events & EVENT_DESTROYED) status.textContent = 'Hull lost.';
  else if (events === 0 && before !== run.message) status.textContent = run.message;
}

function frame(now) {
  const delta = Math.min(0.25, (now - last) / 1000);
  last = now;

  if (!shotName) {
    input.read();
    accumulator += delta;
    let guard = 0;
    while (accumulator >= STEP && guard < 8) {
      const before = run.message;
      if (view.screen === SCREEN_TITLE) {
        stepRun(run, { forward: 0, retro: 0, strafe: 0, turn: 0.2, scan: false, harvest: false });
        if (input.confirm) view.screen = SCREEN_PLAY;
        input.consume();
      } else if (view.screen === SCREEN_PLAY) {
        const events = stepRun(run, input);
        announce(events, before);
        input.consume();
        if (events & EVENT_SECTOR_CLEAR) view.screen = SCREEN_CLEAR;
        else if (events & EVENT_DESTROYED) view.screen = SCREEN_OVER;
      } else {
        if (input.restart || input.confirm) {
          run = createRun(Math.floor(Math.random() * 100000) + 1);
          note(run, 'New survey run. Berth account opened.', 3);
          view.screen = SCREEN_PLAY;
        }
        input.consume();
      }
      accumulator -= STEP;
      guard += 1;
    }
  }

  view.scale = 1;
  const fitted = fitCanvas(canvas);
  drawFrame(ctx, run, { ...view, ...fitted });
  requestAnimationFrame(frame);
}

// The screenshot tool waits on this: it resolves once a staging scene has drawn a frame.
window.__kestrelReady = new Promise((resolve) => {
  requestAnimationFrame(() => {
    requestAnimationFrame(() => resolve({ screen: view.screen, seed }));
  });
});

requestAnimationFrame(frame);
