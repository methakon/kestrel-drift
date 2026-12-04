// Keyboard input, read as four flight axes plus the one-shot actions. Held keys are sampled
// every step; the one-shot actions (scan, harvest, confirm, restart) are latched so a tap is
// never missed between frames.
const HELD = new Set();

export function createInput(target) {
  const state = {
    forward: 0,
    retro: 0,
    strafe: 0,
    turn: 0,
    scan: false,
    harvest: false,
    confirm: false,
    restart: false,
    hold: false,
  };

  const onKeyDown = (event) => {
    const key = event.key.toLowerCase();
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' ', 'w', 'a', 's', 'd', 'q', 'e'].includes(key)) {
      event.preventDefault();
    }
    if (HELD.has(key)) return;
    HELD.add(key);
    if (key === ' ') state.scan = true;
    if (key === 'e') state.harvest = true;
    if (key === 'enter') state.confirm = true;
    if (key === 'r') state.restart = true;
    if (key === 'h') state.hold = true;
  };

  const onKeyUp = (event) => {
    HELD.delete(event.key.toLowerCase());
  };

  const onBlur = () => {
    HELD.clear();
  };

  target.addEventListener('keydown', onKeyDown);
  target.addEventListener('keyup', onKeyUp);
  target.addEventListener('blur', onBlur);

  /** Reads the held keys into the four axes. Called once per fixed step. */
  state.read = () => {
    state.forward = HELD.has('w') || HELD.has('arrowup') ? 1 : 0;
    state.retro = HELD.has('s') || HELD.has('arrowdown') ? 1 : 0;
    state.turn = (HELD.has('d') || HELD.has('arrowright') ? 1 : 0) - (HELD.has('a') || HELD.has('arrowleft') ? 1 : 0);
    state.strafe = (HELD.has('e') ? 1 : 0) - (HELD.has('q') ? 1 : 0);
    // E both strafes and harvests; while flying, it is a thruster, so a tap that starts a
    // harvest on a berth never fights the drift in open space.
    if (state.harvest) state.harvest = true;
    return state;
  };

  /** Clears the one-shot actions after they have been consumed by a step. */
  state.consume = () => {
    state.scan = false;
    state.harvest = false;
    state.confirm = false;
    state.restart = false;
  };

  return state;
}
