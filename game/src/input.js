// Keyboard and pointer input. One button does everything in the game: SPACE, Enter or a
// click/tap is the context action (shoot, pass, trap, tackle, sprint, call for the ball).
// Up / Down pick the run lane before the ball arrives. Held keys are read every frame;
// one-shot presses are queued as bit flags and taken once by the loop, so a press between
// two frames is never lost and never counted twice.

export const ACTION_BUTTON = 1; // the one button: SPACE / Enter / click
export const ACTION_PAUSE = 2;
export const ACTION_MUTE = 4;

const LANE_UP = new Set(['ArrowUp', 'KeyW']);
const LANE_DOWN = new Set(['ArrowDown', 'KeyS']);
const BUTTON = new Set(['Space', 'Enter']);
const PAUSE = new Set(['KeyP', 'Escape']);
const MUTE = new Set(['KeyM']);

export function createInput(target) {
  let laneUp = false;
  let laneDown = false;
  let actions = 0;
  let laneDelta = 0; // +1 / -1 queued by a lane key press, taken once per frame

  window.addEventListener('keydown', (event) => {
    if (LANE_UP.has(event.code)) {
      if (!event.repeat) laneDelta -= 1;
      laneUp = true;
    } else if (LANE_DOWN.has(event.code)) {
      if (!event.repeat) laneDelta += 1;
      laneDown = true;
    } else if (BUTTON.has(event.code)) {
      if (!event.repeat) actions |= ACTION_BUTTON;
    } else if (PAUSE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_PAUSE;
    } else if (MUTE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_MUTE;
    } else return;
    event.preventDefault();
  });
  window.addEventListener('keyup', (event) => {
    if (LANE_UP.has(event.code)) laneUp = false;
    else if (LANE_DOWN.has(event.code)) laneDown = false;
  });
  // A key released while the tab is hidden never sends keyup: let go of everything on blur.
  window.addEventListener('blur', () => {
    laneUp = false;
    laneDown = false;
  });
  target.addEventListener('pointerdown', () => {
    actions |= ACTION_BUTTON;
  });

  return {
    /** The lane change queued since the last call: -1 up, +1 down, 0 none. */
    takeLaneDelta() {
      const taken = laneDelta;
      laneDelta = 0;
      return taken;
    },
    /** The one-shot presses since the last call, as ACTION_* flags. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
  };
}
