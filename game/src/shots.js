// The screenshot scenes behind ?shot=start|play|goal|end. Each one plays the real rules
// forward from a fresh world, steered by a simple autopilot that presses the one button the
// way a decent player would — trap in the green ring, shoot in range, pass otherwise,
// tackle when close — so the frame is what a real game looks like and the same seed always
// gives the same frame. No scene is staged by hand: the world decides what happens.
import { LANES, STEP } from './config.js';
import { EVENT_GOAL, EVENT_OVER } from './world.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const START_SECONDS = 5;
const PLAY_SEARCH_SECONDS = 60;
const MATCH_LIMIT_SECONDS = 400;

function dist(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

/**
 * One autopilot decision: which lane to run and whether to press SPACE this step. It reads
 * the same next-action description the HUD shows the player, so it plays the game as
 * designed: timing the trap, shooting in range, tackling up close.
 */
export function autopilot(world) {
  const state = world.state;
  const user = state.user;
  const action = world.describeNextAction();
  let lane = state.lane;
  let press = false;
  if (action) {
    // Trap only inside the perfect zone: the ring tells you when, and a press a step
    // early is a wasted touch, not a clean one.
    if (action.verb === 'TRAP') {
      const d = Math.hypot(state.ball.x - user.x, state.ball.y - user.y);
      if (d <= 36) press = true;
    } else if (action.verb === 'SHOOT' || action.verb === 'PASS' || action.verb === 'TACKLE') press = true;
    else if (action.verb === 'CALL FOR IT' && state.callForBall <= 0) press = true;
  }
  // Pick the lane with the most space: farthest from the nearest opponent on that line.
  if (state.ball.owner === user || (state.ball.target === user && !state.ball.owner)) {
    let bestLane = lane;
    let bestRoom = -1;
    for (let i = 0; i < LANES.length; i += 1) {
      let room = Infinity;
      for (const p of state.players) {
        if (p.team === user.team) continue;
        room = Math.min(room, dist(user.x, LANES[i], p.x, p.y));
      }
      if (room > bestRoom) { bestRoom = room; bestLane = i; }
    }
    lane = bestLane;
  } else if (state.ball.owner && state.ball.owner.team !== user.team) {
    // Defending: shadow the carrier's lane.
    const cy = state.ball.owner.y;
    lane = cy < 292 ? 0 : cy > 452 ? 2 : 1;
  }
  return { lane, action: press };
}

function stepMatch(world, seconds, stopAt) {
  const steps = Math.floor(seconds / STEP);
  for (let index = 0; index < steps; index += 1) {
    const input = autopilot(world);
    const events = world.step(STEP, input, false);
    if (stopAt && stopAt(world, events)) return { stopped: true, events };
    if (world.state.phase === 'over') return { stopped: true, events: events | EVENT_OVER };
  }
  return { stopped: false, events: 0 };
}

/**
 * Set `world` to the named scene (start, play, goal or end; any other name is start) and
 * return the screen to draw over it and the best score to show.
 */
export function stageShot(name, world) {
  world.reset();
  if (name !== 'play' && name !== 'goal' && name !== 'end') {
    for (let index = 0; index < START_SECONDS / STEP; index += 1) world.step(STEP, { lane: 1, action: false }, true);
    return { screen: SCREEN_TITLE, best: 0 };
  }
  if (name === 'play') {
    // Play until a pass is flying to the user inside the trap window, so the timing ring
    // and the TRAP chip show; fall back to a fixed mid-match moment.
    const found = stepMatch(world, PLAY_SEARCH_SECONDS, (w) => {
      const b = w.state.ball;
      return !b.owner && b.target === w.state.user
        && dist(b.x, b.y, w.state.user.x, w.state.user.y) < 200
        && dist(b.x, b.y, w.state.user.x, w.state.user.y) > 80;
    });
    if (!found.stopped) stepMatch(world, 8, null);
    return { screen: SCREEN_PLAY, best: world.state.score[0] };
  }
  if (name === 'goal') {
    // Play until somebody scores, then freeze on the celebration.
    stepMatch(world, MATCH_LIMIT_SECONDS, (w, events) => (events & EVENT_GOAL) !== 0);
    return { screen: SCREEN_PLAY, best: world.state.score[0] };
  }
  // end: the whole match, to full time (golden goal included).
  stepMatch(world, MATCH_LIMIT_SECONDS, (w) => w.state.phase === 'over');
  return { screen: SCREEN_OVER, best: world.state.score[0] };
}
