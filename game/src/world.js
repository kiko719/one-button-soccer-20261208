// The game's rules and state, with no drawing and no browser in it: the pitch, the players,
// the ball, possession, passing, shooting, tackling, stamina, the 90-second clock and golden
// goal. step() advances one fixed step and returns what happened as bit flags, so the caller
// can react without the world knowing about screens or sound. Nothing here allocates after
// createWorld returns, except the short feed of pop-up messages.

import {
  AI, BALL, FIELD, FORMATION, GOAL, GOLDEN_GOAL_MAX, GOAL_FREEZE, LANES, MATCH_SECONDS,
  PITCH, PLAYER, SHOOT, STAMINA, TEAM,
} from './config.js';

export const EVENT_GOAL = 1;
export const EVENT_SAVE = 2;
export const EVENT_OVER = 4;
export const EVENT_TRAP_PERFECT = 8;
export const EVENT_TRAP_EARLY = 16;
export const EVENT_TRAP_LATE = 32;
export const EVENT_TACKLE_WIN = 64;
export const EVENT_TACKLE_FAIL = 128;
export const EVENT_SHOT = 256;
export const EVENT_PASS = 512;
export const EVENT_TRAP = 1024;

const MID_X = (PITCH.left + PITCH.right) / 2;
const MID_Y = (PITCH.top + PITCH.bottom) / 2;
const PITCH_W = PITCH.right - PITCH.left;
const PITCH_H = PITCH.bottom - PITCH.top;

function clamp(value, min, max) {
  return value < min ? min : value > max ? max : value;
}

function dist(ax, ay, bx, by) {
  const dx = ax - bx;
  const dy = ay - by;
  return Math.sqrt(dx * dx + dy * dy);
}

export function createWorld(random) {
  const players = [];
  for (let team = 0; team < 2; team += 1) {
    for (let index = 0; index < FORMATION.length; index += 1) {
      const slot = FORMATION[index];
      players.push({
        team,
        num: index === 0 ? 1 : index === 1 ? 4 : index === 2 ? 3 : index === 3 ? 8 : 9,
        role: slot.role,
        slot: index,
        x: 0, y: 0, vx: 0, vy: 0,
        stamina: STAMINA.max,
        stumble: 0,
        speedMul: 1, speedMulT: 0,
        tackleCd: 0,
        kickCd: 0,
        passTimer: 0,
        guardT: 0, // brief protection from tackles right after gaining the ball
        isUser: team === TEAM.HOME && slot.role === 'FW',
        pressing: false,
      });
    }
  }
  const user = players.find((p) => p.isUser);
  const ball = { x: MID_X, y: MID_Y, vx: 0, vy: 0, owner: null, target: null, lastTouch: TEAM.HOME };
  const state = {
    players, user, ball,
    score: [0, 0],
    clock: MATCH_SECONDS,
    goldenGoal: false,
    goldenClock: 0,
    phase: 'play', // play | goal | over
    goalTimer: 0,
    goalTeam: -1,
    lane: 1, // the run lane the player picked: 0 top, 1 middle, 2 bottom
    callForBall: 0,
    elapsed: 0,
    nextAction: null,
    feed: [],
    stats: { shots: [0, 0], passes: 0, traps: 0, perfect: 0, early: 0, late: 0, tacklesWon: 0, tacklesLost: 0 },
  };

  function say(text, kind) {
    // Don't stack the same call twice in a row: one line per moment, not per press.
    const last = state.feed[state.feed.length - 1];
    if (last && last.text === text && state.elapsed - last.t < 1.5) return;
    state.feed.push({ text, kind: kind || 'info', t: state.elapsed });
    if (state.feed.length > 8) state.feed.shift();
  }

  function attackDir(team) {
    return team === TEAM.HOME ? 1 : -1;
  }

  function ownGoalX(team) {
    return team === TEAM.HOME ? PITCH.left : PITCH.right;
  }

  function goalCenterY() {
    return MID_Y;
  }

  function homeSpot(p) {
    const slot = FORMATION[p.slot];
    const fx = slot.x;
    const fy = slot.y;
    let hx = p.team === TEAM.HOME
      ? PITCH.left + fx * PITCH_W
      : PITCH.right - fx * PITCH_W;
    const hy = PITCH.top + fy * PITCH_H;
    // The shape shifts with the ball, so the team stays compact around play.
    hx += (ball.x - MID_X) * 0.16;
    return { x: clamp(hx, PITCH.left + 24, PITCH.right - 24), y: clamp(hy, PITCH.top + 24, PITCH.bottom - 24) };
  }

  function placeFormation() {
    for (const p of players) {
      const spot = homeSpot(p);
      p.x = spot.x;
      p.y = spot.y;
      p.vx = 0; p.vy = 0;
      p.stumble = 0; p.speedMul = 1; p.speedMulT = 0;
      p.tackleCd = 0; p.kickCd = 0; p.passTimer = 0; p.guardT = 0;
    }
    ball.x = MID_X; ball.y = MID_Y; ball.vx = 0; ball.vy = 0;
    ball.owner = null; ball.target = null;
  }

  function kickoff(team) {
    placeFormation();
    const mf = players.find((p) => p.team === team && p.role === 'MF');
    const fw = players.find((p) => p.team === team && p.role === 'FW');
    mf.x = MID_X - attackDir(team) * 26;
    mf.y = MID_Y;
    fw.x = MID_X + attackDir(team) * 60;
    fw.y = MID_Y;
    ball.owner = mf;
    ball.x = mf.x; ball.y = mf.y;
    ball.lastTouch = team;
    mf.passTimer = 0.55; // the kick-off pass: to the striker, so it comes to YOU when Kiko kicks off
    mf.passTarget = fw;
    state.phase = 'play';
  }

  function reset() {
    state.score = [0, 0];
    state.clock = MATCH_SECONDS;
    state.goldenGoal = false;
    state.goldenClock = 0;
    state.phase = 'play';
    state.goalTimer = 0;
    state.goalTeam = -1;
    state.lane = 1;
    state.callForBall = 0;
    state.elapsed = 0;
    state.feed.length = 0;
    state.stats = { shots: [0, 0], passes: 0, traps: 0, perfect: 0, early: 0, late: 0, tacklesWon: 0, tacklesLost: 0 };
    for (const p of players) p.stamina = STAMINA.max;
    kickoff(TEAM.HOME);
  }

  function moveToward(p, tx, ty, speed, dt) {
    const dx = tx - p.x;
    const dy = ty - p.y;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d < 4) { p.vx = 0; p.vy = 0; return; }
    const tired = p.stamina < STAMINA.tiredBelow ? 0.82 : 1;
    const v = speed * tired * p.speedMul;
    p.vx = (dx / d) * v;
    p.vy = (dy / d) * v;
    p.x = clamp(p.x + p.vx * dt, PITCH.left + 8, PITCH.right - 8);
    p.y = clamp(p.y + p.vy * dt, PITCH.top + 8, PITCH.bottom - 8);
  }

  function nearestOpponent(p, maxD) {
    let best = null;
    let bestD = maxD;
    for (const q of players) {
      if (q.team === p.team) continue;
      const d = dist(p.x, p.y, q.x, q.y);
      if (d < bestD) { bestD = d; best = q; }
    }
    return best === null ? null : { player: best, d: bestD };
  }

  function passTargetFor(carrier) {
    let best = null;
    let bestScore = -Infinity;
    for (const mate of players) {
      if (mate.team !== carrier.team || mate === carrier) continue;
      const forward = (mate.x - carrier.x) * attackDir(carrier.team);
      const near = nearestOpponent(mate, 400);
      const openness = near === null ? 200 : near.d;
      let score = forward * 0.9 + openness * 1.1;
      if (mate.isUser) score += state.callForBall > 0 ? 260 : 90; // the user is always a good option
      if (mate.role === 'GK') score -= 400;
      if (score > bestScore) { bestScore = score; best = mate; }
    }
    return best;
  }

  function doPass(carrier, target) {
    // Lead the receiver, but never aim a pass past the goal line: a pass is not a shot.
    const tx = clamp(target.x + target.vx * 0.12, PITCH.left + 12, PITCH.right - 12);
    const ty = clamp(target.y + target.vy * 0.12, PITCH.top + 12, PITCH.bottom - 12);
    const d = Math.max(1, dist(carrier.x, carrier.y, tx, ty));
    ball.owner = null;
    ball.target = target;
    ball.shot = false;
    ball.saveTried = false;
    ball.vx = ((tx - carrier.x) / d) * BALL.passSpeed;
    ball.vy = ((ty - carrier.y) / d) * BALL.passSpeed;
    ball.x = carrier.x + ((tx - carrier.x) / d) * 22;
    ball.y = carrier.y + ((ty - carrier.y) / d) * 22;
    ball.lastTouch = carrier.team;
    carrier.kickCd = 0.4;
    state.stats.passes += 1;
    return EVENT_PASS;
  }

  function doShoot(shooter) {
    const gx = ownGoalX(1 - shooter.team);
    const dGoal = dist(shooter.x, shooter.y, gx, MID_Y);
    const laneAim = shooter.isUser ? (state.lane - 1) * 58 : (random() - 0.5) * 120;
    const ty = clamp(MID_Y + laneAim, MID_Y - GOAL.halfHeight + 16, MID_Y + GOAL.halfHeight - 16);
    const d = Math.max(1, dist(shooter.x, shooter.y, gx, ty));
    const wobble = (random() - 0.5) * (16 + d * 0.05);
    const ux = (gx - shooter.x) / d;
    const uy = (ty - shooter.y) / d;
    const px = -uy;
    const py = ux;
    ball.owner = null;
    ball.target = null;
    ball.shot = true;
    ball.saveTried = false;
    ball.shotX = shooter.x;
    ball.shotY = shooter.y;
    ball.vx = (ux * BALL.shotSpeed) + px * wobble;
    ball.vy = (uy * BALL.shotSpeed) + py * wobble;
    ball.x = shooter.x + ux * 22;
    ball.y = shooter.y + uy * 22;
    ball.lastTouch = shooter.team;
    shooter.kickCd = 0.5;
    shooter.stamina = Math.max(0, shooter.stamina - STAMINA.shotCost);
    state.stats.shots[shooter.team] += 1;
    return EVENT_SHOT;
  }

  function gkSaveChance() {
    const d = dist(ball.shotX, ball.shotY, ownGoalX(1 - ball.lastTouch), MID_Y);
    if (d < 190) return SHOOT.gkSaveClose;
    if (d < 330) return SHOOT.gkSaveMid;
    return SHOOT.gkSaveFar;
  }

  function trySave(defendingTeam) {
    const gk = players.find((p) => p.team === defendingTeam && p.role === 'GK');
    if (!gk) return false;
    const gx = ownGoalX(defendingTeam);
    // Where the shot crosses the goal line, and how far the keeper is from it.
    const t = ball.vx === 0 ? 0 : (gx - ball.x) / ball.vx;
    if (t < 0) return false;
    const crossY = ball.y + ball.vy * t;
    if (Math.abs(crossY - MID_Y) > GOAL.halfHeight) return false;
    const reach = 95 + (gk.stamina > 40 ? 25 : 0);
    if (Math.abs(crossY - gk.y) > reach) return false;
    // A shot is saved on the distance-based chance and may be parried; a loose ball
    // rolling at the goal (a pass, a deflection) is a much easier take for the keeper,
    // who just gathers it.
    const wasShot = ball.shot;
    const chance = wasShot ? gkSaveChance() : 0.85;
    if (random() > chance) return false;
    ball.shot = false;
    if (wasShot && random() < SHOOT.parryChance) {
      ball.vx = -ball.vx * 0.35;
      ball.vy = (random() - 0.5) * 420;
      ball.lastTouch = defendingTeam;
      say('SAVED — parried away!', 'save');
    } else {
      ball.owner = gk;
      ball.vx = 0; ball.vy = 0;
      gk.passTimer = 0.9;
      say('SAVED by the keeper!', 'save');
    }
    return true;
  }

  function goalScored(team) {
    state.score[team] += 1;
    state.goalTeam = team;
    state.phase = 'goal';
    state.goalTimer = GOAL_FREEZE;
    ball.owner = null;
    ball.target = null;
    ball.shot = false;
    ball.vx = 0; ball.vy = 0;
    say(team === TEAM.HOME ? 'GOAL! KIKO FC scores!' : 'GOAL! Ash XI scores!', 'goal');
    return EVENT_GOAL;
  }

  function endMatch() {
    state.phase = 'over';
    return EVENT_OVER;
  }

  /** What SPACE does right now, for the HUD chip and the autopilot. */
  function describeNextAction() {
    if (state.phase !== 'play') return null;
    const carrier = ball.owner;
    if (carrier === user) {
      const dGoal = dist(user.x, user.y, ownGoalX(TEAM.AWAY), MID_Y);
      if (dGoal < SHOOT.minRange) return { verb: 'SHOOT', detail: 'at the Ash goal' };
      const target = passTargetFor(user);
      return { verb: 'PASS', detail: target ? `to #${target.num} ${target.role}` : 'upfield' };
    }
    if (ball.owner === null && ball.target === user) {
      const d = dist(ball.x, ball.y, user.x, user.y);
      if (d <= BALL.trapZone) return { verb: 'TRAP', detail: 'NOW — in the green!' };
      return { verb: 'TRAP', detail: 'wait for the green ring…' };
    }
    if (carrier && carrier.team !== TEAM.HOME) {
      const d = dist(user.x, user.y, carrier.x, carrier.y);
      if (d <= PLAYER.tackleRange) return { verb: 'TACKLE', detail: 'win it back!' };
      if (d <= PLAYER.slideRange) return { verb: 'SLIDE', detail: 'or close down' };
      return { verb: 'SPRINT', detail: 'close the gap' };
    }
    if (carrier && carrier.team === TEAM.HOME) {
      return { verb: 'CALL FOR IT', detail: 'teammate looks for you' };
    }
    return { verb: 'CHASE', detail: 'first to the loose ball' };
  }

  function userAction(action) {
    if (!action || state.phase !== 'play') return 0;
    let events = 0;
    const carrier = ball.owner;
    if (carrier === user) {
      const dGoal = dist(user.x, user.y, ownGoalX(TEAM.AWAY), MID_Y);
      if (dGoal < SHOOT.minRange) {
        events |= doShoot(user);
        say('SHOT!', 'info');
      } else {
        const target = passTargetFor(user);
        if (target) events |= doPass(user, target);
      }
      return events;
    }
    if (ball.owner === null && ball.target === user) {
      const d = dist(ball.x, ball.y, user.x, user.y);
      if (d <= BALL.perfectZone) {
        ball.owner = user;
        ball.target = null;
        ball.vx = 0; ball.vy = 0;
        user.speedMul = 1.6; user.speedMulT = 0.8;
        user.guardT = 0.7;
        state.stats.traps += 1;
        state.stats.perfect += 1;
        events |= EVENT_TRAP_PERFECT;
        say('PERFECT TRAP!', 'perfect');
      } else if (d <= BALL.trapZone) {
        ball.owner = user;
        ball.target = null;
        ball.vx = 0; ball.vy = 0;
        user.guardT = 0.5;
        state.stats.traps += 1;
        events |= EVENT_TRAP;
        say('Trapped cleanly.', 'info');
      } else {
        user.stumble = PLAYER.stumbleEarly;
        state.stats.early += 1;
        events |= EVENT_TRAP_EARLY;
        say('TOO EARLY!', 'bad');
      }
      return events;
    }
    if (carrier && carrier.team !== TEAM.HOME) {
      const d = dist(user.x, user.y, carrier.x, carrier.y);
      if (d <= PLAYER.tackleRange) {
        const tired = user.stamina < STAMINA.tiredBelow ? 0.12 : 0;
        if (random() < 0.72 - tired) {
          ball.owner = null;
          ball.target = null;
          ball.saveTried = false;
          ball.vx = attackDir(TEAM.HOME) * 170;
          ball.vy = (random() < 0.5 ? -1 : 1) * (220 + random() * 140);
          ball.lastTouch = TEAM.HOME;
          carrier.stumble = PLAYER.stumbleTackled;
          user.stamina = Math.max(0, user.stamina - STAMINA.tackleCost);
          state.stats.tacklesWon += 1;
          events |= EVENT_TACKLE_WIN;
          say('WON IT BACK!', 'perfect');
        } else {
          user.stumble = PLAYER.stumbleBeaten;
          state.stats.tacklesLost += 1;
          events |= EVENT_TACKLE_FAIL;
          say('BEATEN — they slipped past!', 'bad');
        }
      } else if (d <= PLAYER.slideRange) {
        user.stamina = Math.max(0, user.stamina - STAMINA.slideCost);
        if (random() < 0.45) {
          ball.owner = null;
          ball.target = null;
          ball.saveTried = false;
          ball.vx = attackDir(TEAM.HOME) * 200;
          ball.vy = (random() < 0.5 ? -1 : 1) * (260 + random() * 140);
          ball.lastTouch = TEAM.HOME;
          carrier.stumble = PLAYER.stumbleTackled;
          state.stats.tacklesWon += 1;
          events |= EVENT_TACKLE_WIN;
          say('SLIDE — WON IT!', 'perfect');
        } else {
          user.stumble = PLAYER.stumbleSlideFail;
          state.stats.tacklesLost += 1;
          events |= EVENT_TACKLE_FAIL;
          say('SLIDE MISSED!', 'bad');
        }
      } else {
        user.speedMul = 1.6;
        user.speedMulT = 0.45;
        user.stamina = Math.max(0, user.stamina - STAMINA.sprintCost);
      }
      return events;
    }
    if (carrier && carrier.team === TEAM.HOME) {
      state.callForBall = 2;
      say('Calling for the ball…', 'info');
      return events;
    }
    return events;
  }

  function aiCarrierThink(p, dt) {
    const gx = ownGoalX(1 - p.team);
    const dGoal = dist(p.x, p.y, gx, MID_Y);
    const near = nearestOpponent(p, 70);
    if (dGoal < 320 && random() < AI.shootClose * dt) return doShoot(p);
    if (dGoal < 420 && random() < AI.shootFar * dt) return doShoot(p);
    if (near && random() < AI.passUnderPressure * dt) {
      const target = passTargetFor(p);
      if (target) return doPass(p, target);
    }
    if (random() < AI.passForward * dt) {
      const target = passTargetFor(p);
      if (target && (target.x - p.x) * attackDir(p.team) > 60) return doPass(p, target);
    }
    return 0;
  }

  function aiTackleThink(p, dt) {
    const carrier = ball.owner;
    if (!carrier || carrier.team === p.team || p.tackleCd > 0) return 0;
    if (carrier.guardT > 0) return 0; // just controlled it: the press has to wait a beat
    const d = dist(p.x, p.y, carrier.x, carrier.y);
    if (d > 62) return 0;
    p.tackleCd = AI.tackleCooldown;
    const chance = carrier.isUser ? AI.tackleVsUser : AI.tackleVsAi;
    if (random() < chance) {
      ball.owner = null;
      ball.target = null;
      ball.saveTried = false;
      ball.vx = attackDir(p.team) * 170;
      ball.vy = (random() < 0.5 ? -1 : 1) * (220 + random() * 140);
      ball.lastTouch = p.team;
      carrier.stumble = 0.4;
      if (carrier.isUser) say('TACKLED — they took it!', 'bad');
      return 0;
    }
    p.stumble = 0.5;
    return 0;
  }

  function stepPlayer(p, dt) {
    if (p.stumble > 0) p.stumble = Math.max(0, p.stumble - dt);
    if (p.guardT > 0) p.guardT = Math.max(0, p.guardT - dt);
    if (p.speedMulT > 0) {
      p.speedMulT -= dt;
      if (p.speedMulT <= 0) p.speedMul = 1;
    }
    if (p.tackleCd > 0) p.tackleCd -= dt;
    if (p.kickCd > 0) p.kickCd -= dt;
    if (p.stumble > 0) return 0; // flat on the ground: no moving, no thinking

    const carrier = ball.owner;
    const dir = attackDir(p.team);

    // The keeper tracks the ball along his line and rushes a slow loose ball. He stands
    // between the ball and the middle of his goal, so a shot across the mouth meets him.
    if (p.role === 'GK') {
      const gx = ownGoalX(p.team) + dir * 26;
      if (ball.owner === null && dist(ball.x, ball.y, gx, p.y) < 170 && Math.hypot(ball.vx, ball.vy) < 300) {
        moveToward(p, ball.x, ball.y, PLAYER.chaseSpeed, dt);
        return 0;
      }
      const ty = clamp(MID_Y + (ball.y - MID_Y) * 0.45, MID_Y - 85, MID_Y + 85);
      moveToward(p, gx, ty, 235, dt);
      return 0;
    }

    if (carrier === p) {
      // With the ball: auto-dribble upfield. The user steers by lane; the AI weaves.
      const gx = ownGoalX(1 - p.team);
      const targetY = p.isUser
        ? LANES[state.lane]
        : clamp(p.y + (random() - 0.5) * 120, PITCH.top + 30, PITCH.bottom - 30);
      const tx = clamp(p.x + dir * 160, PITCH.left + 20, PITCH.right - 20);
      moveToward(p, tx, targetY, PLAYER.dribbleSpeed, dt);
      if (!p.isUser && p.passTimer <= 0) return aiCarrierThink(p, dt);
      return 0;
    }

    if (ball.owner === null && ball.target === p) {
      // A pass is coming to me: sprint to meet it, faster than the ball, so the timing
      // window opens instead of the ball pacing away from me.
      moveToward(p, ball.x, ball.y, PLAYER.chaseSpeed * 1.25, dt);
      return 0;
    }

    if (carrier && carrier.team !== p.team) {
      // Defending: press the carrier — but only the two nearest outfielders collapse on
      // him. The rest hold their shape, or every attack would drown in a four-man swarm
      // and nobody could ever dribble anywhere.
      const pressHard = p.stamina > (p.isUser ? 0 : AI.pressStamina);
      const speed = pressHard ? PLAYER.pressSpeed : PLAYER.runSpeed * 0.85;
      let pressRank = 0;
      for (const q of players) {
        if (q.team !== p.team || q === p || q.role === 'GK') continue;
        if (dist(q.x, q.y, carrier.x, carrier.y) < dist(p.x, p.y, carrier.x, carrier.y)) pressRank += 1;
      }
      const shouldPress = p.isUser || pressRank < 2;
      if (shouldPress) {
        p.pressing = pressHard;
        if (p.isUser) {
          // The user auto-presses toward the carrier's lane, closing down.
          const tx = carrier.x - dir * 30;
          const ty = carrier.y + (LANES[state.lane] - carrier.y) * 0.25;
          moveToward(p, tx, ty, speed, dt);
        } else {
          moveToward(p, carrier.x - dir * 26, carrier.y, speed, dt);
          aiTackleThink(p, dt);
        }
        if (pressHard) p.stamina = Math.max(0, p.stamina - STAMINA.pressDrain * dt);
      } else {
        const spot = homeSpot(p);
        moveToward(p, spot.x, spot.y, PLAYER.runSpeed * 0.8, dt);
      }
      return 0;
    }

    if (ball.owner === null) {
      // Loose ball: the pass receiver runs to meet it; nobody chases a pass meant for
      // someone else — an opponent only cuts it out if the ball comes right to them.
      // A genuinely loose ball is chased by the nearest player overall.
      if (ball.target) {
        if (ball.target === p) {
          moveToward(p, ball.x, ball.y, PLAYER.chaseSpeed, dt);
          return 0;
        }
      } else {
        let nearest = true;
        for (const q of players) {
          if (q.role === 'GK' || q === p) continue;
          if (dist(q.x, q.y, ball.x, ball.y) < dist(p.x, p.y, ball.x, ball.y)) { nearest = false; break; }
        }
        if (nearest) {
          moveToward(p, ball.x, ball.y, PLAYER.chaseSpeed, dt);
          return 0;
        }
      }
    }

    // Otherwise hold the shape, drifting to the open lane when off the ball.
    const spot = homeSpot(p);
    if (p.isUser && (!carrier || carrier.team === TEAM.HOME)) {
      // The user's run: into space, ahead of the ball, on the picked lane.
      const tx = clamp(ball.x + dir * 130, PITCH.left + 30, PITCH.right - 30);
      moveToward(p, tx, LANES[state.lane], PLAYER.runSpeed, dt);
      return 0;
    }
    moveToward(p, spot.x, spot.y, PLAYER.runSpeed * 0.8, dt);
    return 0;
  }

  function stepBall(dt) {
    if (ball.owner) {
      const o = ball.owner;
      ball.x = o.x + (o.vx === 0 && o.vy === 0 ? attackDir(o.team) * 20 : (o.vx / Math.max(1, Math.hypot(o.vx, o.vy))) * 20);
      ball.y = o.y + (o.vx === 0 && o.vy === 0 ? 0 : (o.vy / Math.max(1, Math.hypot(o.vx, o.vy))) * 20);
      ball.vx = 0; ball.vy = 0;
      return 0;
    }
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;
    const drag = Math.max(0, 1 - BALL.friction * dt);
    ball.vx *= drag;
    ball.vy *= drag;

    // A pass the receiver never trapped: once it runs past them, it is just loose.
    if (ball.target) {
      const t = ball.target;
      const d = dist(ball.x, ball.y, t.x, t.y);
      const closing = (ball.x - t.x) * ball.vx + (ball.y - t.y) * ball.vy;
      if (d > BALL.trapZone + 40 && closing > 0) ball.target = null;
      // The pass arrives at the user untouched: a heavy touch, hard feedback.
      if (t.isUser && d < 14) {
        const ang = Math.atan2(ball.vy, ball.vx) + (random() - 0.5) * 1.4;
        ball.vx = Math.cos(ang) * BALL.bounceSpeed;
        ball.vy = Math.sin(ang) * BALL.bounceSpeed;
        ball.target = null;
        ball.saveTried = false;
        t.stumble = PLAYER.stumbleLate;
        state.stats.late += 1;
        say('TOO LATE — heavy touch!', 'bad');
        return EVENT_TRAP_LATE;
      }
    }

    // The keeper gets his one chance before the ball crosses the line: a single dive
    // per loose ball, whether it is a shot, a pass or a deflection, judged where the
    // ball crosses the line and how far he is from it.
    if (!ball.saveTried) {
      const defending = 1 - ball.lastTouch;
      const gx = ownGoalX(defending);
      const headingIn = (gx - ball.x) * ball.vx > 0;
      if (headingIn && Math.abs(gx - ball.x) < 260) {
        ball.saveTried = true;
        if (trySave(defending)) return EVENT_SAVE;
      }
    }

    // Goals: across the line inside the mouth. Anything else bounces off the boards.
    if (ball.x - BALL.radius < PITCH.left) {
      if (Math.abs(ball.y - MID_Y) < GOAL.halfHeight) return goalScored(TEAM.AWAY);
      ball.x = PITCH.left + BALL.radius;
      ball.vx = Math.abs(ball.vx) * 0.55;
      ball.shot = false;
    } else if (ball.x + BALL.radius > PITCH.right) {
      if (Math.abs(ball.y - MID_Y) < GOAL.halfHeight) return goalScored(TEAM.HOME);
      ball.x = PITCH.right - BALL.radius;
      ball.vx = -Math.abs(ball.vx) * 0.55;
      ball.shot = false;
    }
    if (ball.y - BALL.radius < PITCH.top) {
      ball.y = PITCH.top + BALL.radius;
      ball.vy = Math.abs(ball.vy) * 0.55;
    } else if (ball.y + BALL.radius > PITCH.bottom) {
      ball.y = PITCH.bottom - BALL.radius;
      ball.vy = -Math.abs(ball.vy) * 0.55;
    }

    // Pick-up: the nearest player inside the radius takes a loose ball. A pass receiver
    // never gets a free trap: they must press SPACE in the window, or the ball bounces off.
    // And a pass is the receiver's: teammates never steal it, opponents only intercept it
    // by being right on the ball.
    if (Math.hypot(ball.vx, ball.vy) < 430) {
      let best = null;
      let bestD = PLAYER.pickupRadius;
      for (const p of players) {
        if (p.stumble > 0 || p.kickCd > 0) continue;
        if (ball.target === p && Math.hypot(ball.vx, ball.vy) > 80) continue;
        if (ball.target && ball.target !== p) {
          const isOpponent = p.team !== ball.target.team;
          if (!isOpponent) continue;
          if (dist(ball.x, ball.y, p.x, p.y) > 22 && Math.hypot(ball.vx, ball.vy) > 60) continue;
        }
        const d = dist(ball.x, ball.y, p.x, p.y);
        if (d < bestD) { bestD = d; best = p; }
      }
      if (best) {
        ball.owner = best;
        ball.target = null;
        ball.shot = false;
        ball.vx = 0; ball.vy = 0;
        best.guardT = Math.max(best.guardT, 0.25); // a beat to get going after winning it
      }
    }
    return 0;
  }

  function stepKickoffPasses(dt) {
    for (const p of players) {
      if (p.passTimer > 0 && ball.owner === p && p.passTarget) {
        p.passTimer -= dt;
        if (p.passTimer <= 0 && p.passTarget) {
          const target = p.passTarget;
          p.passTarget = null;
          return doPass(p, target);
        }
      }
    }
    return 0;
  }

  function stepGkDistribution(dt) {
    for (const p of players) {
      if (p.role === 'GK' && ball.owner === p && p.passTimer > 0) {
        p.passTimer -= dt;
        if (p.passTimer <= 0) {
          const target = passTargetFor(p);
          if (target) return doPass(p, target);
        }
      }
    }
    return 0;
  }

  /**
   * One fixed step. `input` is { lane, action }: the picked run lane (0 top, 1 middle,
   * 2 bottom) and whether SPACE was pressed on this step. With `harmless` set (the title
   * screen's backdrop) the players jog in formation, the ball sits at centre and the clock
   * never runs.
   */
  function step(dt, input, harmless) {
    let events = 0;
    state.elapsed += dt;
    if (input) state.lane = clamp(input.lane, 0, 2);
    if (state.callForBall > 0) state.callForBall -= dt;

    if (state.phase === 'over') return 0;
    if (state.phase === 'goal') {
      state.goalTimer -= dt;
      for (const p of players) {
        if (p.stumble > 0) p.stumble = Math.max(0, p.stumble - dt);
      }
      if (state.goalTimer <= 0) {
        if (state.goldenGoal) return endMatch() | 0;
        kickoff(1 - state.goalTeam);
      }
      state.nextAction = describeNextAction();
      return 0;
    }

    if (harmless) {
      for (const p of players) {
        // The title backdrop spreads the teams wide, so both teams show around the panel.
        const spot = homeSpot(p);
        const sx = clamp(MID_X + (spot.x - MID_X) * 1.5, PITCH.left + 24, PITCH.right - 24);
        moveToward(p, sx, spot.y, PLAYER.runSpeed * 0.5, dt);
      }
      ball.x = MID_X; ball.y = MID_Y;
      state.nextAction = describeNextAction();
      return 0;
    }

    // The clock.
    if (!state.goldenGoal) {
      state.clock -= dt;
      if (state.clock <= 0) {
        state.clock = 0;
        if (state.score[0] === state.score[1]) {
          state.goldenGoal = true;
          state.goldenClock = 0;
          say('GOLDEN GOAL — next goal wins!', 'goal');
        } else {
          state.nextAction = describeNextAction();
          return endMatch();
        }
      }
    } else {
      state.goldenClock += dt;
      if (state.goldenClock >= GOLDEN_GOAL_MAX) {
        state.nextAction = describeNextAction();
        return endMatch();
      }
    }

    if (input && input.action) events |= userAction(true);
    for (const p of players) events |= stepPlayer(p, dt);
    events |= stepKickoffPasses(dt);
    events |= stepGkDistribution(dt);
    events |= stepBall(dt);
    if (state.phase === 'goal') {
      // stepBall scored while the clock was still running: the goal freeze takes over.
      state.nextAction = describeNextAction();
      return events;
    }
    // Stamina recovers when a player is not pressing.
    for (const p of players) {
      if (!p.pressing) p.stamina = Math.min(STAMINA.max, p.stamina + STAMINA.recover * dt);
      p.pressing = false;
    }
    state.nextAction = describeNextAction();
    return events;
  }

  reset();
  return { state, reset, step, kickoff, describeNextAction };
}
