// The screenshot scenes behind ?shot=title|fight|flare|ko. Each one plays the real rules
// forward from a fresh match for a fixed number of steps, steered by a short script, so
// the frame is what a real game looks like and the same seed always gives the same frame.
// The last action of the fight, flare and ko scenes is a real hit landing through the
// match's own resolution, so the capture shows live hit sparks, not a posed picture.
import { PHASE_FIGHT, PHASE_INTRO, PHASE_ROUND_END } from './world.js';
import { FIELD, STEP } from './config.js';

const IDLE = { move: 0, jump: false, crouch: false, attack: null };

function run(match, steps, inputFor) {
  for (let i = 0; i < steps; i += 1) {
    const inputs = inputFor(i);
    match.step(STEP, inputs);
    match.takeEvents();
  }
}

/** Put the match into the fight phase with the fighters idle and facing each other. */
function openFight(match) {
  const s = match.state;
  s.phase = PHASE_FIGHT;
  s.phaseT = 0;
  for (const f of s.fighters) {
    f.state = 'idle';
    f.stateT = 0;
    f.vx = 0;
  }
}

/**
 * Step until the given fighter's attack connects (or 40 steps pass), then a few frames
 * more so the hitstop freeze holds the spark in the air for the capture.
 */
function captureHit(match, attackerIndex, move) {
  const s = match.state;
  const attacker = s.fighters[attackerIndex];
  run(match, 1, () => {
    const inputs = [IDLE, IDLE];
    inputs[attackerIndex] = { ...IDLE, attack: move };
    return inputs;
  });
  for (let i = 0; i < 40 && !attacker.attackHitDone; i += 1) {
    run(match, 1, () => [IDLE, IDLE]);
  }
  // Five frames on: the hitstop freeze has ended, the hit flash has faded, and the
  // spark and damage number are still in the air.
  run(match, 5, () => [IDLE, IDLE]);
}

/**
 * Set `match` to the named scene (title, fight, flare or ko) and return the screen to
 * draw over it. `time` is the clock the renderer reads for its idle animation.
 */
export function stageShot(name, match) {
  const s = match.state;
  match.resetRound();
  const [f1, f2] = s.fighters;

  if (name === 'title') {
    s.phase = PHASE_INTRO;
    s.phaseT = 0.6;
    // Flank the menu panel so both fighters are visible on the title screen.
    s.fighters[0].x = 200;
    s.fighters[1].x = 1080;
    s.fighters[0].facing = 1;
    s.fighters[1].facing = -1;
    for (const f of s.fighters) {
      f.state = 'idle';
      f.stateT = 0;
    }
    return { screen: 'title', time: 1.4 };
  }

  if (name === 'fight') {
    openFight(match);
    f1.hp = 88;
    f2.hp = 76;
    f1.meter = 62;
    f2.meter = 41;
    f1.roundsWon = 1;
    s.timer = 47;
    s.round = 2;
    // Walk in from the spawn points, trade a blocked jab, then catch the moment a jab
    // lands clean: the capture frame holds the spark and the damage number.
    run(match, 55, () => [
      { ...IDLE, move: 1 },
      { ...IDLE, move: -1 },
    ]);
    run(match, 1, () => [{ ...IDLE, attack: 'jab' }, { ...IDLE, move: -1 }]);
    run(match, 24, () => [IDLE, IDLE]);
    f1.x = 560;
    f2.x = 664;
    f1.y = FIELD.groundY;
    f2.y = FIELD.groundY;
    f1.facing = 1;
    f2.facing = -1;
    f1.state = 'idle';
    f2.state = 'idle';
    captureHit(match, 0, 'jab');
    return { screen: 'play', time: 2.3 };
  }

  if (name === 'flare') {
    openFight(match);
    f1.hp = 93;
    f2.hp = 41;
    f1.meter = 100;
    f2.meter = 55;
    f1.roundsWon = 1;
    s.timer = 33;
    s.round = 2;
    f1.x = 540;
    f2.x = 668;
    f1.y = FIELD.groundY;
    f2.y = FIELD.groundY;
    f1.facing = 1;
    f2.facing = -1;
    f1.state = 'idle';
    f2.state = 'idle';
    captureHit(match, 0, 'flare');
    return { screen: 'play', time: 2.3 };
  }

  // ko: the deciding round, Kala's heavy ends it.
  openFight(match);
  f1.hp = 64;
  f2.hp = 6;
  f1.meter = 34;
  f2.meter = 70;
  f1.roundsWon = 1;
  f2.roundsWon = 1;
  s.timer = 21;
  s.round = 3;
  f1.x = 556;
  f2.x = 660;
  f1.y = FIELD.groundY;
  f2.y = FIELD.groundY;
  f1.facing = 1;
  f2.facing = -1;
  f1.state = 'idle';
  f2.state = 'idle';
  captureHit(match, 0, 'heavy');
  // Let the round-end banner come up while the loser is still on the floor. The KO
  // flash is kept light here, or the whole frame washes out.
  s.phase = PHASE_ROUND_END;
  s.phaseT = 0.55;
  s.flash = 0.12;
  return { screen: 'play', time: 2.3 };
}
