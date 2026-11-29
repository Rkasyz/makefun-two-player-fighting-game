// Every tuning number and colour in one place. The playfield is a fixed 1280x720 logical
// area; the renderer scales it to the window, so no rule below depends on the screen size.
// Two fighters duel on a lantern-lit skybridge: KALA, a broad crimson brawler who hits hard
// and walks slow, and NARA, a slim teal duelist who is quick, reaches further with her sweep
// and throws a faster spark. The asymmetry is the matchup: Kala wins up close, Nara wins at
// range, and both must read the other's block height.

export const FIELD = { width: 1280, height: 720, groundY: 620 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** A round lasts this long; the higher health wins on time. First to this many rounds wins. */
export const ROUND_TIME = 60;
export const ROUNDS_TO_WIN = 2;

/** How far apart the fighters stand when a round starts, and where the stage edges are. */
export const SPAWN_GAP = 340;
export const STAGE_LEFT = 64;
export const STAGE_RIGHT = FIELD.width - 64;

export const GRAVITY = 1900;
export const BODY_WIDTH = 62;
export const BODY_HEIGHT = 168;
export const CROUCH_HEIGHT = 112;

/** Frames of hitstop (the action freezes) on a landed hit, by move weight. */
export const HITSTOP = { light: 0.055, medium: 0.075, heavy: 0.11, flare: 0.16, ko: 0.22 };

/** Chip damage as a share of the move's damage when the defender blocks it. */
export const CHIP_SHARE = 0.1;

/** Meter (0-100) gained for landing a hit, and for taking one. */
export const METER_ON_HIT = { jab: 6, sweep: 8, heavy: 12, spark: 6, flare: 0 };
export const METER_ON_TAKEN = 4;
/** A spark costs this much meter; a flare needs a full meter. */
export const SPARK_COST = 25;
export const FLARE_COST = 100;

/**
 * The moves. Times are seconds. `range` is how far in front of the attacker's centre the
 * hitbox reaches; `height` is what the attack is: low beats a standing block, high beats a
 * crouch block, mid is blocked either way. `kb` is knockback speed, `hitstun`/`blockstun`
 * are how long the defender is locked after being hit or blocking.
 */
export const MOVES = {
  jab:   { startup: 0.06, active: 0.07, recovery: 0.12, range: 104, dmg: 5,  kb: 70,  hitstun: 0.22, blockstun: 0.12, height: 'mid',  kind: 'strike' },
  sweep: { startup: 0.13, active: 0.09, recovery: 0.24, range: 138, dmg: 9,  kb: 170, hitstun: 0.34, blockstun: 0.18, height: 'low',  kind: 'strike' },
  heavy: { startup: 0.20, active: 0.09, recovery: 0.32, range: 120, dmg: 14, kb: 330, hitstun: 0.48, blockstun: 0.24, height: 'high', kind: 'strike' },
  spark: { startup: 0.16, active: 0.00, recovery: 0.28, range: 0,   dmg: 8,  kb: 120, hitstun: 0.30, blockstun: 0.16, height: 'mid',  kind: 'projectile', cooldown: 2.0, speed: 540 },
  flare: { startup: 0.24, active: 0.10, recovery: 0.40, range: 158, dmg: 24, kb: 520, hitstun: 0.70, blockstun: 0.30, height: 'mid',  kind: 'strike' },
};

/** Per-fighter tuning on top of MOVES: the matchup. Kala hits harder up close, Nara is quicker. */
export const FIGHTERS = {
  kala: {
    id: 'kala',
    name: 'KALA',
    title: 'Keeper of the Ember Lantern',
    walkSpeed: 300,
    jumpVel: 780,
    main: '#e5484d',
    dark: '#7a1f24',
    trim: '#f2c94c',
    cloth: '#2b2f4a',
    skin: '#e8b48a',
    hair: '#1d1420',
    moves: {
      jab: { range: 98, dmg: 6 },
      sweep: { range: 132, dmg: 10 },
      heavy: { range: 116, dmg: 16, startup: 0.22 },
      spark: { speed: 500, dmg: 9 },
      flare: { range: 152, dmg: 26 },
    },
  },
  nara: {
    id: 'nara',
    name: 'NARA',
    title: 'Dancer of the Tide Lantern',
    walkSpeed: 360,
    jumpVel: 830,
    main: '#2dd4bf',
    dark: '#0f766e',
    trim: '#c084fc',
    cloth: '#232946',
    skin: '#f0c297',
    hair: '#241a33',
    moves: {
      jab: { startup: 0.05, range: 106, dmg: 5 },
      sweep: { range: 148, dmg: 8, startup: 0.12 },
      heavy: { range: 122, dmg: 12, startup: 0.18 },
      spark: { speed: 600, dmg: 7, cooldown: 1.7 },
      flare: { range: 160, dmg: 22 },
    },
  },
};

export const PALETTE = {
  backdrop: '#14101f',
  skyTop: '#1b1440',
  skyMid: '#57275e',
  skyLow: '#c65a3c',
  horizon: '#f2a65a',
  moon: '#ffe9b8',
  cityFar: '#2a1e4d',
  cityNear: '#1c1436',
  windowLit: '#ffd479',
  bridgeWood: '#6b4a2f',
  bridgeDark: '#4a3220',
  rope: '#c9a86a',
  lanternGlow: '#ffb347',
  ground: '#241a33',
  text: '#f5efe6',
  muted: '#b8a8c8',
  hpHigh: '#7ee787',
  hpMid: '#f2c94c',
  hpLow: '#e5484d',
  hpGhost: '#f5efe6',
  meter: '#ffb347',
  meterReady: '#ffd700',
  spark: '#ffd479',
  block: '#7dd3fc',
  ko: '#ff5a3c',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the lifetime win tally is kept between visits (this browser only). */
export const TALLY_KEY = 'lantern-duel.tally';
