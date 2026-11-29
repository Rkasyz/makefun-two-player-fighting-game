// A simple CPU opponent for player 2 (and for the title screen's demo bout). It re-decides
// every 0.12–0.2 s, so it reads like a player with human reaction time rather than a
// frame-perfect bot: it walks into range, picks a move by distance, blocks sometimes when
// the opponent starts an attack, throws a spark from mid-range when it can afford one,
// and backs off when it is hurt. It never reads the opponent's queued input, only the
// visible state: distance, the opponent's state, and its own health and meter.
import { BODY_WIDTH, FIELD, SPARK_COST } from './config.js';

export function createCpu(random) {
  let thinkTimer = 0;
  let plan = { move: 0, crouch: false, attack: null, jump: false };
  let planSpent = true;

  function decide(me, foe) {
    const dist = Math.abs(foe.x - me.x);
    const toward = foe.x > me.x ? 1 : -1;
    const foeAttacking = foe.state === 'attack';
    const foeClose = dist < 200;
    const lowHp = me.hp < 30;
    const roll = random();
    plan = { move: 0, crouch: false, attack: null, jump: false };

    // A hurt fighter sometimes gives ground instead of trading.
    if (lowHp && foeClose && roll < 0.3) {
      plan.move = -toward;
      return;
    }
    // Block a telegraphed attack, more often when it is close.
    if (foeAttacking && foeClose && roll < 0.55) {
      plan.move = -toward;
      plan.crouch = roll < 0.4; // sometimes a crouch-block, which a heavy overhead beats
      return;
    }
    if (dist > 420) {
      // Out of reach: walk in, or throw a spark if the meter is there.
      if (me.meter >= SPARK_COST && me.sparkCooldown === 0 && roll < 0.35) {
        plan.attack = 'spark';
      } else {
        plan.move = toward;
      }
      return;
    }
    if (dist > 170) {
      // Mid-range: close in, jump in sometimes, or sweep at the edge of its reach.
      if (roll < 0.14) {
        plan.move = toward;
        plan.jump = true;
      } else if (roll < 0.34) {
        plan.attack = 'sweep';
      } else {
        plan.move = toward;
      }
      return;
    }
    // In range: pick a move. The heavy is slow, so it is used sparingly; the flare
    // comes out the moment the meter is full.
    if (me.meter >= 100) {
      plan.attack = 'flare';
    } else if (roll < 0.42) {
      plan.attack = 'jab';
    } else if (roll < 0.62) {
      plan.attack = 'sweep';
    } else if (roll < 0.76) {
      plan.attack = 'heavy';
    } else if (roll < 0.86) {
      plan.move = -toward;
    } else {
      plan.move = toward;
    }
  }

  /**
   * This frame's controls for the CPU fighter. `dt` is the fixed step; the plan is held
   * until the next think tick, so the CPU commits to a choice for a human-like moment.
   * A planned attack is spent the first frame it is read, never re-fired while held.
   */
  function input(dt, me, foe) {
    thinkTimer -= dt;
    if (thinkTimer <= 0) {
      thinkTimer = 0.12 + random() * 0.08;
      decide(me, foe);
      planSpent = false;
    }
    const attack = !planSpent ? plan.attack : null;
    const jump = !planSpent && plan.jump;
    planSpent = true;
    return {
      move: plan.move,
      jump,
      crouch: plan.crouch,
      attack,
    };
  }

  return { input };
}

// Keep the linter-quiet reference: the stage edges bound how far the CPU will chase.
export const CPU_BOUNDS = { left: 40, right: FIELD.width - 40, body: BODY_WIDTH };
