// Boot and the one loop: input is read every frame, the world advances in fixed 1/60 s
// steps (several in a slow frame, none in a fast one), and the renderer paints what is
// there. The game moves between four screens: title, play, paused and full time.
//
// ?seed=N fixes the match. ?shot=start|play|goal|end (with &seed=N) stages that scene
// instead of running the loop, paints it twice and sets window.__shotReady for a screenshot.
import { BEST_KEY, STEP } from './config.js';
import { createRandom } from './random.js';
import {
  EVENT_GOAL, EVENT_OVER, EVENT_SAVE, EVENT_SHOT, EVENT_TRAP_EARLY, EVENT_TRAP_LATE,
  EVENT_TRAP_PERFECT, EVENT_TRAP, EVENT_TACKLE_FAIL, EVENT_TACKLE_WIN, createWorld,
} from './world.js';
import { ACTION_BUTTON, ACTION_MUTE, ACTION_PAUSE, createInput } from './input.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { createSound } from './sound.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);
const sound = createSound();

// A small debug hook for play-testing: the live state, read-only from the console.
window.__game = { world, get screen() { return screen; } };
let screen = SCREEN_TITLE;

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best score then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, scene.best);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let best = readBest();
  let lane = 1;
  let accumulator = 0;
  let last = performance.now();

  // Screen readers (and anyone watching the page's text) hear the screen changes and the big moments.
  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    sound.unlock();
    sound.click();
    world.reset();
    lane = 1;
    accumulator = 0;
    screen = SCREEN_PLAY;
    announce('Kicking off. Kiko FC versus Ash XI, 90 seconds. One button: SPACE.');
  }

  function endGame() {
    screen = SCREEN_OVER;
    if (world.state.score[0] > best) {
      best = world.state.score[0];
      saveBest(best);
    }
    sound.whistle('fulltime');
    const s = world.state.score;
    announce(`Full time. Kiko FC ${s[0]}, Ash XI ${s[1]}. Press Space for a rematch.`);
  }

  function handleEvents(events) {
    if (events & EVENT_GOAL) {
      sound.whistle('goal');
      sound.cheer();
      announce(world.state.goalTeam === 0 ? 'Goal! Kiko FC scores!' : 'Goal! Ash XI scores!');
    }
    if (events & EVENT_SAVE) sound.kick();
    if (events & EVENT_SHOT) sound.kick();
    if (events & EVENT_TRAP_PERFECT) sound.perfect();
    if (events & EVENT_TRAP) sound.pass();
    if (events & (EVENT_TRAP_EARLY | EVENT_TRAP_LATE | EVENT_TACKLE_FAIL)) sound.miss();
    if (events & EVENT_TACKLE_WIN) sound.tackle();
    if (events & EVENT_OVER) endGame();
  }

  function handleActions(actions) {
    if (actions & ACTION_MUTE) {
      const muted = sound.toggleMute();
      announce(muted ? 'Sound off.' : 'Sound on.');
    }
    lane = Math.min(2, Math.max(0, lane + input.takeLaneDelta()));
    if (actions & ACTION_BUTTON && (screen === SCREEN_TITLE || screen === SCREEN_OVER)) startGame();
    else if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_BUTTON) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Playing.');
    }
  }

  function step(actions, wasPlaying) {
    if (screen === SCREEN_TITLE) {
      world.step(STEP, { lane, action: false }, true);
      return;
    }
    // The press that starts the game must not also fire a world action on the first frame.
    const pressed = wasPlaying && (actions & ACTION_BUTTON) !== 0;
    const events = world.step(STEP, { lane, action: pressed }, false);
    handleEvents(events);
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    const wasPlaying = screen === SCREEN_PLAY;
    let actions = input.takeActions();
    handleActions(actions);
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        step(actions, wasPlaying);
        accumulator -= STEP;
        actions = 0; // the press fires once, on the first step of this frame
      }
    } else {
      accumulator = 0;
    }
    renderer.draw(world.state, screen, best);
  }

  // Leaving the tab pauses a running game rather than letting the clock run unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('One-Button Soccer. Kiko FC versus Ash XI. Press Space or click to kick off.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
