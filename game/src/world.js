// The match: two fighters, the round clock, projectiles, particles and the phases of a
// best-of-three — intro, fight, round end, match end. It steps both fighters, resolves
// every attack against the other fighter's body, keeps the two bodies from overlapping,
// and reports what happened as events the main loop turns into sound and announcements.
// Nothing here draws or listens to keys: the caller feeds it one input object per fighter
// per step and reads `match.events` (cleared every step) for what to play or announce.
import {
  BODY_HEIGHT,
  BODY_WIDTH,
  FIELD,
  HITSTOP,
  METER_ON_HIT,
  METER_ON_TAKEN,
  ROUND_TIME,
  ROUNDS_TO_WIN,
  STEP,
} from './config.js';
import { boxesOverlap, createFighter, hurtbox } from './fighter.js';

export const PHASE_INTRO = 'intro';
export const PHASE_FIGHT = 'fight';
export const PHASE_ROUND_END = 'roundEnd';
export const PHASE_MATCH_END = 'matchEnd';

export const EVENT_HIT = 'hit';
export const EVENT_HEAVY = 'heavy';
export const EVENT_BLOCK = 'block';
export const EVENT_SPARK = 'spark';
export const EVENT_FLARE = 'flare';
export const EVENT_JUMP = 'jump';
export const EVENT_LAND = 'land';
export const EVENT_KO = 'ko';
export const EVENT_BELL = 'bell';
export const EVENT_ROUND = 'round';
export const EVENT_TIMEOUT = 'timeout';

const INTRO_TIME = 1.5;
const ROUND_END_TIME = 2.6;
const EMBER_INTERVAL = 0.12;

export function createMatch(random, options = {}) {
  const fighters = [createFighter('kala', 0), createFighter('nara', 1)];
  const state = {
    phase: PHASE_INTRO,
    phaseT: 0,
    round: 1,
    timer: ROUND_TIME,
    fighters: fighters.map((f) => f.fighter),
    projectiles: [],
    particles: [],
    floaters: [],
    embers: [],
    hitstop: 0,
    shake: 0,
    flash: 0,
    winner: null,
    matchWinner: null,
    roundWinner: null,
    timeoutDraw: false,
    replayRound: false,
    events: [],
    emberTimer: 0,
    cpu: !!options.cpu,
  };

  function emit(event, data) {
    state.events.push(data === undefined ? event : { event, ...data });
  }

  function addSpark(x, y, kind) {
    const count = kind === 'flare' ? 26 : kind === 'heavy' ? 16 : 10;
    for (let i = 0; i < count; i += 1) {
      const angle = random() * Math.PI * 2;
      const speed = 120 + random() * (kind === 'flare' ? 520 : 320);
      state.particles.push({
        kind: 'spark',
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 60,
        life: 0.28 + random() * 0.22,
        t: 0,
        size: kind === 'flare' ? 5 : 3.5,
        color: kind === 'block' ? '#7dd3fc' : kind === 'flare' ? '#ffd700' : '#ffd479',
      });
    }
    state.particles.push({ kind: 'ring', x, y, life: 0.3, t: 0, size: 10, color: kind === 'flare' ? '#ffd700' : '#ffe9b8' });
  }

  function addFloater(x, y, text, color) {
    state.floaters.push({ x, y, text, color, life: 0.8, t: 0 });
  }

  function addDust(x, y) {
    for (let i = 0; i < 6; i += 1) {
      state.particles.push({
        kind: 'dust',
        x: x + (random() - 0.5) * 40,
        y,
        vx: (random() - 0.5) * 120,
        vy: -20 - random() * 50,
        life: 0.4 + random() * 0.2,
        t: 0,
        size: 4 + random() * 4,
        color: '#8a7a5a',
      });
    }
  }

  function resetRound() {
    for (const f of fighters) f.resetRound();
    state.projectiles = [];
    state.particles = [];
    state.floaters = [];
    state.timer = ROUND_TIME;
    state.hitstop = 0;
    state.shake = 0;
    state.flash = 0;
    state.roundWinner = null;
    state.timeoutDraw = false;
    state.phase = PHASE_INTRO;
    state.phaseT = 0;
    emit(EVENT_ROUND);
  }

  function endRound(winnerIndex, reason) {
    state.phase = PHASE_ROUND_END;
    state.phaseT = 0;
    state.roundWinner = winnerIndex;
    state.projectiles = [];
    const loser = fighters[1 - winnerIndex].fighter;
    if (reason === 'ko') {
      emit(EVENT_KO);
      state.hitstop = HITSTOP.ko;
      state.shake = 14;
      state.flash = 0.55;
    } else {
      emit(EVENT_TIMEOUT);
    }
    const winner = fighters[winnerIndex].fighter;
    winner.roundsWon += 1;
    winner.state = 'win';
    winner.stateT = 0;
    loser.state = loser.hp === 0 ? 'ko' : 'idle';
    loser.stateT = 0;
    if (winner.roundsWon >= ROUNDS_TO_WIN) {
      state.matchWinner = winnerIndex;
    }
  }

  function startFight() {
    state.phase = PHASE_FIGHT;
    state.phaseT = 0;
    for (const f of fighters) {
      f.fighter.state = 'idle';
      f.fighter.stateT = 0;
    }
    emit(EVENT_BELL);
  }

  /** Resolve one fighter's active attack against the other. */
  function resolveAttack(attacker, defender) {
    const box = attacker.attackBox();
    if (!box) return;
    const foe = defender.fighter;
    const body = hurtbox(foe);
    if (!boxesOverlap(box, body)) return;
    const move = attacker.fighter.move;
    attacker.fighter.attackHitDone = true;
    const result = defender.takeHit(move, attacker.fighter);
    const hitX = foe.x - foe.facing * 20;
    const hitY = foe.y - BODY_HEIGHT * 0.62;
    if (result === 'block') {
      addSpark(hitX, hitY, 'block');
      addFloater(hitX, hitY - 30, 'BLOCK', '#7dd3fc');
      state.hitstop = Math.max(state.hitstop, 0.03);
      state.shake = Math.max(state.shake, 2);
      emit(EVENT_BLOCK);
      return;
    }
    attacker.fighter.meter = Math.min(100, attacker.fighter.meter + (METER_ON_HIT[move.id] ?? 6));
    foe.meter = Math.min(100, foe.meter + METER_ON_TAKEN);
    addSpark(hitX, hitY, move.id === 'flare' ? 'flare' : move.id === 'heavy' ? 'heavy' : 'hit');
    addFloater(hitX, hitY - 30, String(move.dmg), move.id === 'flare' ? '#ffd700' : '#ffffff');
    const stop = move.id === 'flare' ? HITSTOP.flare : move.id === 'heavy' ? HITSTOP.heavy : move.id === 'sweep' ? HITSTOP.medium : HITSTOP.light;
    state.hitstop = Math.max(state.hitstop, stop);
    state.shake = Math.max(state.shake, move.id === 'flare' ? 12 : move.id === 'heavy' ? 8 : 4);
    if (move.id === 'flare') state.flash = Math.max(state.flash, 0.35);
    emit(move.id === 'flare' ? EVENT_FLARE : move.id === 'heavy' ? EVENT_HEAVY : EVENT_HIT);
    if (foe.hp === 0) endRound(attacker.fighter.index, 'ko');
  }

  function spawnSpark(owner) {
    const move = owner.fighter.move;
    const y = owner.fighter.y - BODY_HEIGHT * 0.6;
    const x = owner.fighter.x + owner.fighter.facing * 46;
    state.projectiles.push({
      x,
      y,
      vx: owner.fighter.facing * move.speed,
      owner: owner.fighter.index,
      dmg: move.dmg,
      move,
      t: 0,
      dead: false,
    });
    emit(EVENT_SPARK);
  }

  function stepProjectiles(dt) {
    for (const p of state.projectiles) {
      p.x += p.vx * dt;
      p.t += dt;
      if (p.x < 20 || p.x > FIELD.width - 20 || p.t > 3) {
        p.dead = true;
        continue;
      }
      const foe = fighters[1 - p.owner];
      const body = hurtbox(foe.fighter);
      const box = { x: p.x - 14, y: p.y - 12, width: 28, height: 24 };
      if (boxesOverlap(box, body)) {
        p.dead = true;
        const result = foe.takeHit(p.move, fighters[p.owner].fighter);
        if (result === 'block') {
          addSpark(p.x, p.y, 'block');
          emit(EVENT_BLOCK);
        } else {
          fighters[p.owner].fighter.meter = Math.min(100, fighters[p.owner].fighter.meter + (METER_ON_HIT.spark ?? 6));
          addSpark(p.x, p.y, 'hit');
          addFloater(p.x, p.y - 26, String(p.dmg), '#ffffff');
          state.hitstop = Math.max(state.hitstop, HITSTOP.light);
          state.shake = Math.max(state.shake, 4);
          emit(EVENT_HIT);
          if (foe.fighter.hp === 0) endRound(p.owner, 'ko');
        }
      }
    }
    // Two sparks meeting cancel each other out in a burst.
    for (let i = 0; i < state.projectiles.length; i += 1) {
      for (let j = i + 1; j < state.projectiles.length; j += 1) {
        const a = state.projectiles[i];
        const b = state.projectiles[j];
        if (a.dead || b.dead || a.owner === b.owner) continue;
        if (Math.abs(a.x - b.x) < 26 && Math.abs(a.y - b.y) < 26) {
          a.dead = true;
          b.dead = true;
          addSpark((a.x + b.x) / 2, (a.y + b.y) / 2, 'hit');
          emit(EVENT_BLOCK);
        }
      }
    }
    state.projectiles = state.projectiles.filter((p) => !p.dead);
  }

  function stepParticles(dt) {
    for (const p of state.particles) {
      p.t += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.kind === 'spark') p.vy += 500 * dt;
      if (p.kind === 'dust') p.vy += 160 * dt;
    }
    state.particles = state.particles.filter((p) => p.t < p.life);
    for (const f of state.floaters) {
      f.t += dt;
      f.y -= 46 * dt;
    }
    state.floaters = state.floaters.filter((f) => f.t < f.life);
    // Lantern embers drift up across the stage, always, whatever the phase.
    state.emberTimer -= dt;
    if (state.emberTimer <= 0) {
      state.emberTimer = EMBER_INTERVAL;
      state.embers.push({
        x: 40 + random() * (FIELD.width - 80),
        y: FIELD.groundY + 10,
        vy: -(14 + random() * 26),
        vx: (random() - 0.5) * 12,
        size: 1.5 + random() * 2.5,
        t: 0,
        life: 9 + random() * 5,
        phase: random() * Math.PI * 2,
      });
    }
    for (const e of state.embers) {
      e.t += dt;
      e.y += e.vy * dt;
      e.x += e.vx * dt + Math.sin(e.t * 2 + e.phase) * 0.2;
    }
    state.embers = state.embers.filter((e) => e.t < e.life && e.y > -20);
  }

  /** Keep the two bodies from standing inside each other. */
  function separateBodies() {
    const a = state.fighters[0];
    const b = state.fighters[1];
    const minGap = BODY_WIDTH * 0.82;
    const overlap = minGap - Math.abs(a.x - b.x);
    if (overlap > 0 && a.y - BODY_HEIGHT < b.y && Math.abs(a.y - b.y) < BODY_HEIGHT) {
      const push = overlap / 2;
      if (a.x < b.x) {
        a.x = Math.max(20, a.x - push);
        b.x = Math.min(FIELD.width - 20, b.x + push);
      } else {
        a.x = Math.min(FIELD.width - 20, a.x + push);
        b.x = Math.max(20, b.x - push);
      }
    }
  }

  /**
   * One fixed step. `inputs` is an array of two input objects (see fighter.js). Events of
   * this step land in `state.events`, which the caller reads and clears by calling
   * `takeEvents()` after each step.
   */
  function step(dt, inputs) {
    state.events = [];
    // The hit flash is a brief blink: it decays even while hitstop freezes the fight,
    // or a struck fighter would stay white through the whole freeze.
    for (const f of state.fighters) f.hitFlash = Math.max(0, f.hitFlash - dt);
    stepParticles(dt);
    if (state.shake > 0) state.shake = Math.max(0, state.shake - dt * 34);
    if (state.flash > 0) state.flash = Math.max(0, state.flash - dt * 2.2);

    if (state.phase === PHASE_INTRO) {
      state.phaseT += dt;
      for (const f of fighters) f.step(dt, { move: 0, jump: false, crouch: false, attack: null }, state.fighters[1 - f.fighter.index].x);
      if (state.phaseT >= INTRO_TIME) startFight();
      return;
    }
    if (state.phase === PHASE_ROUND_END) {
      state.phaseT += dt;
      if (state.hitstop > 0) {
        state.hitstop -= dt;
        return;
      }
      for (const f of fighters) f.step(dt, { move: 0, jump: false, crouch: false, attack: null }, state.fighters[1 - f.fighter.index].x);
      if (state.phaseT >= ROUND_END_TIME) {
        if (state.matchWinner !== null) {
          state.phase = PHASE_MATCH_END;
          state.phaseT = 0;
          state.winner = state.matchWinner;
          emit(EVENT_BELL);
        } else {
          if (!state.replayRound) state.round += 1;
          state.replayRound = false;
          resetRound();
        }
      }
      return;
    }
    if (state.phase === PHASE_MATCH_END) {
      state.phaseT += dt;
      for (const f of fighters) f.step(dt, { move: 0, jump: false, crouch: false, attack: null }, state.fighters[1 - f.fighter.index].x);
      return;
    }

    // Fight phase.
    state.timer -= dt;
    if (state.timer <= 0) {
      state.timer = 0;
      const [a, b] = state.fighters;
      if (a.hp === b.hp) {
        // A drawn round is replayed: nobody takes it, the round number stays.
        state.timeoutDraw = true;
        state.replayRound = true;
        state.phase = PHASE_ROUND_END;
        state.phaseT = 0;
        state.roundWinner = null;
        emit(EVENT_TIMEOUT);
      } else {
        endRound(a.hp > b.hp ? 0 : 1, 'timeout');
      }
      return;
    }

    if (state.hitstop > 0) {
      state.hitstop -= dt;
      return;
    }

    for (let i = 0; i < 2; i += 1) {
      const f = fighters[i];
      const before = f.fighter.state;
      const beforeY = f.fighter.y;
      f.step(dt, inputs[i], state.fighters[1 - i].x);
      const after = f.fighter;
      if (before !== 'jump' && after.state === 'jump') emit(EVENT_JUMP);
      if (after.landDust) {
        addDust(after.x, FIELD.groundY);
        emit(EVENT_LAND);
      }
      if (beforeY !== after.y && after.state === 'jump' && before === 'jump') {
        // still airborne; nothing to report
      }
      // A spark leaves the hands the moment its startup ends.
      if (after.state === 'attack' && after.move?.id === 'spark' && !after.attackHitDone && after.stateT >= after.move.startup) {
        after.attackHitDone = true;
        spawnSpark(f);
      }
    }

    separateBodies();
    resolveAttack(fighters[0], fighters[1]);
    if (state.phase !== PHASE_FIGHT) return; // a KO ended the round mid-resolution
    resolveAttack(fighters[1], fighters[0]);
    stepProjectiles(dt);
  }

  function takeEvents() {
    const out = state.events;
    state.events = [];
    return out;
  }

  function toTitle() {
    state.phase = PHASE_INTRO;
    state.phaseT = 0;
    state.round = 1;
    state.matchWinner = null;
    state.winner = null;
    for (const f of fighters) {
      f.resetRound();
      f.fighter.roundsWon = 0;
    }
    state.projectiles = [];
    state.particles = [];
    state.floaters = [];
    state.timer = ROUND_TIME;
  }

  resetRound();
  return { state, step, takeEvents, resetRound, toTitle, endRound };
}
