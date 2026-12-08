// Every tuning number and colour in one place. The playfield is a fixed 1280x720 logical
// area; the renderer scales it to the window, so no rule below depends on the screen size.
// Kiko FC (blue) attacks right, Ash XI (red) attacks left. One 90-second match, golden goal
// if tied, one-button rematch.

export const FIELD = { width: 1280, height: 720 };

/** The strip across the top that holds the scoreboard. The pitch starts below it. */
export const HUD_HEIGHT = 64;

/** The pitch rectangle, inside the goal lines. Goals sit just outside it, left and right. */
export const PITCH = { left: 74, right: 1206, top: 96, bottom: 648 };

/** The goal mouth, centred on the pitch's middle line. */
export const GOAL = { halfHeight: 62, depth: 26 };

/** Three run lanes the player picks with Up / Down. */
export const LANES = [212, 372, 532];

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** A match lasts 90 seconds; a tied match goes to golden goal, first goal wins. */
export const MATCH_SECONDS = 90;
export const GOLDEN_GOAL_MAX = 30;

/** Seconds the GOAL! celebration freezes play before the next kick-off. */
export const GOAL_FREEZE = 2.6;

export const TEAM = {
  HOME: 0, // Kiko FC, blue, attacks right (+x)
  AWAY: 1, // Ash XI, red, attacks left (-x)
};

/** Five a side: a keeper, two defenders, a midfielder and a striker. */
export const FORMATION = [
  { role: 'GK', x: 0.05, y: 0.5 },
  { role: 'DF', x: 0.28, y: 0.22 },
  { role: 'DF', x: 0.28, y: 0.78 },
  { role: 'MF', x: 0.48, y: 0.5 },
  { role: 'FW', x: 0.66, y: 0.5 },
];

export const PLAYER = {
  radius: 15,
  dribbleSpeed: 225,
  runSpeed: 285,
  pressSpeed: 285,
  chaseSpeed: 300,
  tackleRange: 82,
  slideRange: 150,
  pickupRadius: 30,
  stumbleEarly: 0.35,
  stumbleLate: 0.3,
  stumbleBeaten: 0.8,
  stumbleSlideFail: 1.0,
  stumbleTackled: 0.55,
};

export const BALL = {
  radius: 9,
  friction: 1.9, // loose ball speed falls by this fraction per second
  passSpeed: 440,
  shotSpeed: 800,
  trapZone: 62, // press SPACE inside this distance to trap a pass cleanly
  perfectZone: 34, // inside this it is a PERFECT trap: control plus a burst
  bounceSpeed: 250, // a missed trap pops the ball loose at this speed
};

export const SHOOT = {
  minRange: 330, // inside this the context action with the ball is SHOOT, else PASS
  gkSaveClose: 0.65, // keeper save chance on a shot from under 190 px
  gkSaveMid: 0.82,
  gkSaveFar: 0.92,
  parryChance: 0.3, // a saved shot is parried loose instead of caught
};

export const STAMINA = {
  max: 100,
  slideCost: 12,
  sprintCost: 6,
  shotCost: 8,
  tackleCost: 5,
  pressDrain: 7, // per second while pressing hard
  recover: 9, // per second while not pressing
  tiredBelow: 30, // under this a player runs slower and tackles worse
};

/** How often the AI shoots, passes and tackles, per second, when the moment is right. */
export const AI = {
  shootClose: 0.8,
  shootFar: 0.15,
  passUnderPressure: 1.0,
  passForward: 0.35,
  tackleVsUser: 0.38, // success chance of an AI tackle on the user's carrier
  tackleVsAi: 0.5,
  tackleCooldown: 1.6,
  pressStamina: 55, // AI pressing eases off once its stamina drops under this
};

/** Where the best result is kept between visits (this browser only). */
export const BEST_KEY = 'one-button-soccer.best';

export const PALETTE = {
  backdrop: '#0a1410',
  stripeA: '#2e8b47',
  stripeB: '#27903f',
  line: 'rgba(255,255,255,0.85)',
  lineFaint: 'rgba(255,255,255,0.28)',
  lane: 'rgba(255,255,255,0.10)',
  laneActive: 'rgba(255,215,64,0.30)',
  home: '#2f7bff',
  homeDark: '#1c56c4',
  away: '#e5534b',
  awayDark: '#b23227',
  ball: '#f5f5f0',
  hud: '#101d16',
  hudLine: '#24402f',
  panel: 'rgba(10,22,15,0.92)',
  text: '#f2f5f0',
  muted: '#a8b8ac',
  gold: '#ffd740',
  green: '#37d67a',
  red: '#ff5d5d',
  chip: '#1d3325',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';
