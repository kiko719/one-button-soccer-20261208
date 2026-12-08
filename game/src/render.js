// Drawing only: the world's state and the current screen in, pixels out. The 1280x720
// playfield is scaled to fit the window and centred, the margin filled with the backdrop
// colour. The first frame has to read at a glance — pitch, two goals, two teams, the ball,
// the scoreboard and the clock — so the HUD never hides the goals and the title panel never
// covers the pitch's ends. Flat shapes and canvas text; text that holds a number is rebuilt
// only when the number changes, so a frame allocates nothing.
import {
  BALL, FIELD, GOAL, HUD_HEIGHT, LANES, MATCH_SECONDS, PALETTE, PITCH, PLAYER, TEAM,
} from './config.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const MID_X = (PITCH.left + PITCH.right) / 2;
const MID_Y = (PITCH.top + PITCH.bottom) / 2;
const PANEL = { width: 780, line: 32 };

function cachedLabel(prefix) {
  let value = null;
  let text = '';
  return function label(next) {
    if (next !== value) {
      value = next;
      text = prefix + next;
    }
    return text;
  };
}

function clockText(state) {
  if (state.goldenGoal) {
    const s = Math.floor(state.goldenClock);
    return `GG ${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  }
  const s = Math.max(0, Math.ceil(state.clock));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  const scoreHome = cachedLabel('');
  const scoreAway = cachedLabel('');
  const clockLabel = cachedLabel('');
  const trail = [];

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  const fonts = new Map();
  function text(value, x, y, size, color, align, weight) {
    const key = `${weight || 400}:${size}`;
    if (!fonts.has(key)) fonts.set(key, `${weight || 400} ${size}px system-ui, -apple-system, "Segoe UI", sans-serif`);
    context.font = fonts.get(key);
    context.fillStyle = color;
    context.textAlign = align || 'left';
    context.fillText(value, x, y);
  }

  function roundRect(x, y, w, h, r) {
    context.beginPath();
    context.moveTo(x + r, y);
    context.arcTo(x + w, y, x + w, y + h, r);
    context.arcTo(x + w, y + h, x, y + h, r);
    context.arcTo(x, y + h, x, y, r);
    context.arcTo(x, y, x + w, y, r);
    context.closePath();
  }

  function drawPitch() {
    // Mowing stripes.
    const stripes = 10;
    const sw = (PITCH.right - PITCH.left) / stripes;
    for (let i = 0; i < stripes; i += 1) {
      context.fillStyle = i % 2 === 0 ? PALETTE.stripeA : PALETTE.stripeB;
      context.fillRect(PITCH.left + i * sw, PITCH.top, sw + 1, PITCH.bottom - PITCH.top);
    }
    // Run lanes: faint guides, the picked lane brighter.
    context.setLineDash([10, 10]);
    for (let i = 0; i < LANES.length; i += 1) {
      context.strokeStyle = PALETTE.lineFaint;
      context.lineWidth = 1;
      context.beginPath();
      context.moveTo(PITCH.left, LANES[i]);
      context.lineTo(PITCH.right, LANES[i]);
      context.stroke();
    }
    context.setLineDash([]);
    // Markings.
    context.strokeStyle = PALETTE.line;
    context.lineWidth = 3;
    context.strokeRect(PITCH.left, PITCH.top, PITCH.right - PITCH.left, PITCH.bottom - PITCH.top);
    context.beginPath();
    context.moveTo(MID_X, PITCH.top);
    context.lineTo(MID_X, PITCH.bottom);
    context.stroke();
    context.beginPath();
    context.arc(MID_X, MID_Y, 82, 0, Math.PI * 2);
    context.stroke();
    context.fillStyle = PALETTE.line;
    context.beginPath();
    context.arc(MID_X, MID_Y, 5, 0, Math.PI * 2);
    context.fill();
    // Penalty and goal boxes, both ends.
    for (const side of [0, 1]) {
      const x0 = side === 0 ? PITCH.left : PITCH.right;
      const dir = side === 0 ? 1 : -1;
      context.strokeRect(Math.min(x0, x0 + dir * 150), MID_Y - 150, 150, 300);
      context.strokeRect(Math.min(x0, x0 + dir * 64), MID_Y - 92, 64, 184);
      context.beginPath();
      context.arc(x0 + dir * 104, MID_Y, 4, 0, Math.PI * 2);
      context.fill();
    }
    // Corner arcs: a quarter circle inside each corner.
    const corners = [
      [PITCH.left, PITCH.top, 0, Math.PI / 2],
      [PITCH.right, PITCH.top, Math.PI / 2, Math.PI],
      [PITCH.right, PITCH.bottom, Math.PI, Math.PI * 1.5],
      [PITCH.left, PITCH.bottom, Math.PI * 1.5, Math.PI * 2],
    ];
    for (const [cx, cy, a0, a1] of corners) {
      context.beginPath();
      context.arc(cx, cy, 18, a0, a1);
      context.stroke();
    }
    drawGoal(0);
    drawGoal(1);
  }

  function drawGoal(side) {
    const x0 = side === 0 ? PITCH.left - GOAL.depth : PITCH.right;
    const y0 = MID_Y - GOAL.halfHeight;
    const w = GOAL.depth;
    const h = GOAL.halfHeight * 2;
    // Net: faint grid inside the mouth.
    context.fillStyle = 'rgba(255,255,255,0.10)';
    context.fillRect(x0, y0, w, h);
    context.strokeStyle = 'rgba(255,255,255,0.35)';
    context.lineWidth = 1;
    for (let gx = x0 + 9; gx < x0 + w; gx += 9) {
      context.beginPath();
      context.moveTo(gx, y0);
      context.lineTo(gx, y0 + h);
      context.stroke();
    }
    for (let gy = y0 + 12; gy < y0 + h; gy += 12) {
      context.beginPath();
      context.moveTo(x0, gy);
      context.lineTo(x0 + w, gy);
      context.stroke();
    }
    // Frame and posts.
    context.strokeStyle = '#ffffff';
    context.lineWidth = 4;
    context.strokeRect(x0, y0, w, h);
    context.fillStyle = '#ffffff';
    for (const cy of [y0, y0 + h]) {
      context.beginPath();
      context.arc(side === 0 ? PITCH.left : PITCH.right, cy, 6, 0, Math.PI * 2);
      context.fill();
    }
  }

  function drawPlayer(p, state) {
    const home = p.team === TEAM.HOME;
    const body = home ? PALETTE.home : PALETTE.away;
    const dark = home ? PALETTE.homeDark : PALETTE.awayDark;
    // Shadow.
    context.fillStyle = 'rgba(0,0,0,0.30)';
    context.beginPath();
    context.ellipse(p.x, p.y + PLAYER.radius * 0.85, PLAYER.radius * 0.95, PLAYER.radius * 0.4, 0, 0, Math.PI * 2);
    context.fill();
    if (p.stumble > 0) {
      // Flat on the ground, seeing stars.
      context.fillStyle = dark;
      context.beginPath();
      context.ellipse(p.x, p.y + 6, PLAYER.radius, PLAYER.radius * 0.42, 0, 0, Math.PI * 2);
      context.fill();
      context.strokeStyle = PALETTE.gold;
      context.lineWidth = 2;
      for (let i = 0; i < 3; i += 1) {
        const sx = p.x - 12 + i * 12;
        const sy = p.y - 20;
        context.beginPath();
        context.moveTo(sx - 4, sy);
        context.lineTo(sx + 4, sy);
        context.moveTo(sx, sy - 4);
        context.lineTo(sx, sy + 4);
        context.stroke();
      }
      return;
    }
    // Body.
    context.fillStyle = body;
    context.beginPath();
    context.arc(p.x, p.y, PLAYER.radius, 0, Math.PI * 2);
    context.fill();
    context.strokeStyle = 'rgba(255,255,255,0.85)';
    context.lineWidth = 2;
    context.stroke();
    // Number.
    text(String(p.num), p.x, p.y + 5, 14, '#ffffff', 'center', 700);
    // Keeper gets a dark ring.
    if (p.role === 'GK') {
      context.strokeStyle = dark;
      context.lineWidth = 3;
      context.beginPath();
      context.arc(p.x, p.y, PLAYER.radius + 4, 0, Math.PI * 2);
      context.stroke();
    }
    // Stamina bar under every player.
    const bw = 30;
    const bx = p.x - bw / 2;
    const by = p.y + PLAYER.radius + 5;
    context.fillStyle = 'rgba(0,0,0,0.45)';
    context.fillRect(bx, by, bw, 4);
    context.fillStyle = p.stamina < 30 ? PALETTE.red : p.stamina < 55 ? PALETTE.gold : PALETTE.green;
    context.fillRect(bx, by, bw * (p.stamina / 100), 4);
    // The user: gold ring, YOU tag and an arrow.
    if (p.isUser) {
      context.strokeStyle = PALETTE.gold;
      context.lineWidth = 3;
      context.beginPath();
      context.arc(p.x, p.y, PLAYER.radius + 7, 0, Math.PI * 2);
      context.stroke();
      context.fillStyle = PALETTE.gold;
      context.beginPath();
      context.moveTo(p.x, p.y - PLAYER.radius - 22);
      context.lineTo(p.x - 7, p.y - PLAYER.radius - 10);
      context.lineTo(p.x + 7, p.y - PLAYER.radius - 10);
      context.closePath();
      context.fill();
      text('YOU', p.x, p.y - PLAYER.radius - 26, 13, PALETTE.gold, 'center', 800);
    }
  }

  function drawBall(state) {
    const ball = state.ball;
    trail.push({ x: ball.x, y: ball.y });
    if (trail.length > 10) trail.shift();
    context.fillStyle = 'rgba(0,0,0,0.30)';
    context.beginPath();
    context.ellipse(ball.x, ball.y + 12, 10, 4, 0, 0, Math.PI * 2);
    context.fill();
    for (let i = 0; i < trail.length; i += 1) {
      const t = trail[i];
      context.fillStyle = `rgba(245,245,240,${(i / trail.length) * 0.25})`;
      context.beginPath();
      context.arc(t.x, t.y, BALL.radius * (0.4 + (i / trail.length) * 0.5), 0, Math.PI * 2);
      context.fill();
    }
    context.fillStyle = PALETTE.ball;
    context.beginPath();
    context.arc(ball.x, ball.y, BALL.radius, 0, Math.PI * 2);
    context.fill();
    context.strokeStyle = '#222222';
    context.lineWidth = 1.5;
    context.stroke();
    context.fillStyle = '#222222';
    context.beginPath();
    context.arc(ball.x - 2, ball.y - 2, 3, 0, Math.PI * 2);
    context.fill();
    context.beginPath();
    context.arc(ball.x + 4, ball.y + 3, 2, 0, Math.PI * 2);
    context.fill();
  }

  function drawTimingRing(state) {
    const ball = state.ball;
    const user = state.user;
    if (!ball.target || ball.target !== user || ball.owner) return;
    const d = Math.hypot(ball.x - user.x, ball.y - user.y);
    // The shrinking ring around the ball: press when it meets the green zone.
    const ringR = 14 + d * 0.28;
    const inZone = d <= BALL.trapZone;
    const nearZone = d <= BALL.trapZone + 60;
    context.strokeStyle = inZone ? PALETTE.green : nearZone ? PALETTE.gold : PALETTE.red;
    context.lineWidth = inZone ? 5 : 3;
    context.beginPath();
    context.arc(ball.x, ball.y, ringR, 0, Math.PI * 2);
    context.stroke();
    // The green trap zone around the player.
    context.strokeStyle = inZone ? PALETTE.green : 'rgba(55,214,122,0.55)';
    context.lineWidth = 2;
    context.setLineDash([6, 6]);
    context.beginPath();
    context.arc(user.x, user.y, BALL.trapZone, 0, Math.PI * 2);
    context.stroke();
    context.setLineDash([]);
    // Dotted pass line.
    context.strokeStyle = 'rgba(255,255,255,0.5)';
    context.lineWidth = 2;
    context.setLineDash([4, 8]);
    context.beginPath();
    context.moveTo(ball.x, ball.y);
    context.lineTo(user.x, user.y);
    context.stroke();
    context.setLineDash([]);
    if (inZone) text('NOW!', ball.x, ball.y - ringR - 10, 18, PALETTE.green, 'center', 800);
  }

  function drawPassTarget(state) {
    const ball = state.ball;
    if (!ball.target || ball.target === state.user || ball.owner) return;
    const t = ball.target;
    context.strokeStyle = 'rgba(255,255,255,0.6)';
    context.lineWidth = 2;
    context.setLineDash([4, 8]);
    context.beginPath();
    context.moveTo(ball.x, ball.y);
    context.lineTo(t.x, t.y);
    context.stroke();
    context.setLineDash([]);
  }

  function drawHud(state) {
    context.fillStyle = PALETTE.hud;
    context.fillRect(0, 0, FIELD.width, HUD_HEIGHT);
    context.fillStyle = PALETTE.hudLine;
    context.fillRect(0, HUD_HEIGHT - 2, FIELD.width, 2);
    // One broadcast score bug, centred: KIKO FC 2 – 1 ASH XI  01:23.
    const bx = FIELD.width / 2 - 215;
    const by = 10;
    const bh = 44;
    context.fillStyle = PALETTE.home;
    roundRect(bx, by, 118, bh, 8);
    context.fill();
    text('KIKO FC', bx + 59, by + 30, 19, '#ffffff', 'center', 800);
    context.fillStyle = PALETTE.chip;
    context.fillRect(bx + 118, by, 92, bh);
    text(scoreHome(state.score[0]), bx + 148, by + 33, 30, PALETTE.text, 'center', 800);
    text('–', bx + 164, by + 33, 26, PALETTE.muted, 'center', 700);
    text(scoreAway(state.score[1]), bx + 180, by + 33, 30, PALETTE.text, 'center', 800);
    context.fillStyle = PALETTE.away;
    roundRect(bx + 210, by, 108, bh, 8);
    context.fill();
    text('ASH XI', bx + 264, by + 30, 19, '#ffffff', 'center', 800);
    // Clock, attached to the bug's right end.
    const gg = state.goldenGoal;
    context.fillStyle = gg ? '#3a2a00' : '#0a1410';
    roundRect(bx + 326, by, 104, bh, 8);
    context.fill();
    context.strokeStyle = gg ? PALETTE.gold : PALETTE.hudLine;
    context.lineWidth = 2;
    roundRect(bx + 326, by, 104, bh, 8);
    context.stroke();
    text(clockLabel(clockText(state)), bx + 378, by + 31, 24, gg ? PALETTE.gold : PALETTE.text, 'center', 800);
    // The HUD's empty ends carry the match format and the keys.
    text(gg ? 'GOLDEN GOAL — next goal wins' : '90-SECOND MATCH', 24, 40, 14, gg ? PALETTE.gold : PALETTE.muted, 'left', 700);
    text('P pause · M mute', FIELD.width - 24, 40, 14, PALETTE.muted, 'right', 700);
  }

  function drawBottomBar(state) {
    const action = state.nextAction;
    const user = state.user;
    // Stamina, bottom left.
    text('YOU · STAMINA', 24, 690, 12, PALETTE.muted, 'left', 700);
    context.fillStyle = 'rgba(0,0,0,0.5)';
    roundRect(24, 696, 190, 10, 5);
    context.fill();
    context.fillStyle = user.stamina < 30 ? PALETTE.red : user.stamina < 55 ? PALETTE.gold : PALETTE.green;
    roundRect(24, 696, Math.max(10, 190 * (user.stamina / 100)), 10, 5);
    context.fill();
    // Lane picker, bottom right.
    text('RUN LANE  ▲ ▼', FIELD.width - 24, 690, 12, PALETTE.muted, 'right', 700);
    for (let i = 0; i < 3; i += 1) {
      context.fillStyle = state.lane === i ? PALETTE.gold : 'rgba(255,255,255,0.35)';
      context.beginPath();
      context.arc(FIELD.width - 24 - (2 - i) * 26, 701, state.lane === i ? 7 : 5, 0, Math.PI * 2);
      context.fill();
    }
    // The next-action chip: always visible while playing. This is the whole game.
    if (action && state.phase === 'play') {
      const hot = action.verb === 'SHOOT' || action.verb === 'TACKLE' || (action.verb === 'TRAP' && action.detail.indexOf('NOW') === 0);
      const label = `SPACE  ▸  ${action.verb}`;
      context.font = '800 22px system-ui, -apple-system, "Segoe UI", sans-serif';
      const lw = context.measureText(label).width;
      context.font = '400 15px system-ui, -apple-system, "Segoe UI", sans-serif';
      const dw = context.measureText(action.detail).width;
      const w = Math.max(lw, dw) + 44;
      const x = (FIELD.width - w) / 2;
      const y = 668;
      context.fillStyle = hot ? '#3a2a00' : PALETTE.chip;
      roundRect(x, y, w, 44, 22);
      context.fill();
      context.strokeStyle = hot ? PALETTE.gold : PALETTE.hudLine;
      context.lineWidth = 2;
      roundRect(x, y, w, 44, 22);
      context.stroke();
      text(label, FIELD.width / 2, y + 22, 22, hot ? PALETTE.gold : PALETTE.text, 'center', 800);
      text(action.detail, FIELD.width / 2, y + 40, 15, PALETTE.muted, 'center', 400);
    }
  }

  function drawFeed(state) {
    const now = state.elapsed;
    const recent = state.feed.filter((f) => now - f.t < 2.8).slice(-3);
    for (let i = 0; i < recent.length; i += 1) {
      const item = recent[i];
      const age = now - item.t;
      const alpha = age > 2.2 ? Math.max(0, 1 - (age - 2.2) / 0.6) : 1;
      const color = item.kind === 'perfect' || item.kind === 'goal' ? PALETTE.gold
        : item.kind === 'bad' ? PALETTE.red
        : item.kind === 'save' ? PALETTE.green : PALETTE.text;
      context.globalAlpha = alpha;
      const size = item.kind === 'goal' ? 44 : item.kind === 'perfect' ? 30 : 24;
      text(item.text, FIELD.width / 2, 150 + i * 40, size, color, 'center', 800);
      context.globalAlpha = 1;
    }
    if (state.phase === 'goal') {
      context.fillStyle = 'rgba(255,215,64,0.12)';
      context.fillRect(0, 0, FIELD.width, FIELD.height);
      context.fillStyle = 'rgba(10,22,15,0.78)';
      roundRect(FIELD.width / 2 - 300, 236, 600, 168, 18);
      context.fill();
      text('GOAL!', FIELD.width / 2, 330, 92, PALETTE.gold, 'center', 900);
      text(
        state.goalTeam === TEAM.HOME ? 'KIKO FC scores!' : 'Ash XI scores!',
        FIELD.width / 2, 380, 28, PALETTE.text, 'center', 700,
      );
    }
  }

  function drawPanel(title, lines, prompt, accent) {
    const height = 150 + lines.length * PANEL.line + 64;
    const x = (FIELD.width - PANEL.width) / 2;
    const y = (FIELD.height - height) / 2;
    context.fillStyle = PALETTE.panel;
    roundRect(x, y, PANEL.width, height, 16);
    context.fill();
    context.strokeStyle = accent || PALETTE.hudLine;
    context.lineWidth = 2;
    roundRect(x, y, PANEL.width, height, 16);
    context.stroke();
    context.textBaseline = 'alphabetic';
    text(title, FIELD.width / 2, y + 72, 46, accent || PALETTE.text, 'center', 900);
    for (let index = 0; index < lines.length; index += 1) {
      text(lines[index], FIELD.width / 2, y + 128 + index * PANEL.line, 20, PALETTE.muted, 'center', 400);
    }
    text(prompt, FIELD.width / 2, y + height - 30, 22, PALETTE.gold, 'center', 700);
  }

  const TITLE_LINES = [
    'No WASD. Your striker runs into space on his own.',
    'ONE BUTTON does it all — SPACE or click:',
    'near the ball: SHOOT or PASS · pass coming in: TRAP in the green ring',
    'defending: TACKLE or SLIDE · far away: SPRINT · teammate has it: CALL FOR IT',
    'Pick the run lane with UP / DOWN before the ball arrives.',
    '90 seconds. Tied at the whistle? GOLDEN GOAL — next goal wins.',
  ];
  const PAUSED_LINES = ['The clock is stopped. The ball is waiting.'];
  const OVER_LINES = ['', '', '', ''];

  /** Paint one frame: the pitch, then the HUD, then a panel for the screen the game is on. */
  function draw(state, screen, best) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    context.textBaseline = 'alphabetic';
    drawPitch();
    // The picked lane glows while you attack.
    if (screen === SCREEN_PLAY) {
      context.fillStyle = PALETTE.laneActive;
      context.fillRect(PITCH.left, LANES[state.lane] - 26, PITCH.right - PITCH.left, 52);
    }
    for (const p of state.players) drawPlayer(p, state);
    drawBall(state);
    drawPassTarget(state);
    drawTimingRing(state);
    drawHud(state);
    if (screen === SCREEN_TITLE) {
      drawPanel('ONE-BUTTON SOCCER', TITLE_LINES, 'Press SPACE or click to kick off', PALETTE.gold);
      return;
    }
    drawBottomBar(state);
    // The feed (and the GOAL! flash) only while playing: on the full-time screen the
    // panel owns the frame and the feed would print across its border.
    if (screen === SCREEN_PLAY) drawFeed(state);
    if (screen === SCREEN_PAUSED) {
      drawPanel('Paused', PAUSED_LINES, 'Press P to resume · SPACE also resumes', null);
    } else if (screen === SCREEN_OVER) {
      const home = state.score[0];
      const away = state.score[1];
      const result = home > away ? 'YOU WIN!' : home < away ? 'Ash XI win it.' : 'A draw — golden goal decided nothing.';
      OVER_LINES[0] = `KIKO FC ${home} – ${away} ASH XI`;
      OVER_LINES[1] = result;
      OVER_LINES[2] = `Shots ${state.stats.shots[0]}–${state.stats.shots[1]} · Passes ${state.stats.passes} · Perfect traps ${state.stats.perfect}/${state.stats.traps}`;
      OVER_LINES[3] = `Tackles won ${state.stats.tacklesWon} · Best ${best} goal${best === 1 ? '' : 's'} for Kiko FC`;
      drawPanel('FULL TIME', OVER_LINES, 'Press SPACE for a one-button rematch', home > away ? PALETTE.gold : null);
    }
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw };
}
