// One fighter: body, state machine and the rules of its own movement. It knows nothing
// about the other fighter except the direction to face; the match (world.js) resolves hits,
// pushes bodies apart and owns projectiles, particles and rounds.
//
// States: idle, walk, jump, crouch, block, attack, hitstun, blockstun, ko, win, intro.
// An attack runs startup -> active -> recovery; the match checks the hitbox only while the
// attack is active, and only once per attack. Inputs arrive as a plain object each step:
// { move: -1|0|1, jump: bool, crouch: bool, attack: 'jab'|'sweep'|'heavy'|'spark'|'flare'|null }
// Attacks pressed while busy are kept in a short buffer (0.12 s) so an input pressed just
// before the fighter recovers still comes out.
import {
  BODY_HEIGHT,
  BODY_WIDTH,
  CROUCH_HEIGHT,
  FIELD,
  FIGHTERS,
  GRAVITY,
  MOVES,
  SPARK_COST,
  STAGE_LEFT,
  STAGE_RIGHT,
} from './config.js';

export const BUFFER_WINDOW = 0.3;

function moveDef(fighter, id) {
  const base = MOVES[id];
  const over = fighter.def.moves[id] ?? {};
  return { ...base, ...over };
}

/** The fighter's body box, used for hits and for keeping two bodies from overlapping. */
export function hurtbox(fighter) {
  const height = fighter.state === 'crouch' || fighter.state === 'block' && fighter.crouching ? CROUCH_HEIGHT : BODY_HEIGHT;
  return {
    x: fighter.x - BODY_WIDTH / 2,
    y: fighter.y - height,
    width: BODY_WIDTH,
    height,
  };
}

/** The hitbox of the attack in progress, or null outside its active frames. */
export function attackBox(fighter) {
  if (fighter.state !== 'attack' || fighter.attackHitDone) return null;
  const move = fighter.move;
  const elapsed = fighter.stateT;
  if (elapsed < move.startup || elapsed >= move.startup + move.active) return null;
  if (move.kind !== 'strike') return null;
  const reach = move.range;
  const front = fighter.x + (fighter.facing * BODY_WIDTH) / 2;
  return {
    x: fighter.facing > 0 ? front : front - reach,
    y: fighter.y - BODY_HEIGHT - 6,
    width: reach,
    height: BODY_HEIGHT * 0.72,
  };
}

function boxesOverlap(a, b) {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}

export { boxesOverlap };

export function createFighter(defId, index) {
  const def = FIGHTERS[defId];
  const startX = FIELD.width / 2 + (index === 0 ? -170 : 170);
  const fighter = {
    def,
    index,
    x: startX,
    y: FIELD.groundY,
    vx: 0,
    vy: 0,
    facing: index === 0 ? 1 : -1,
    onGround: true,
    hp: 100,
    meter: 0,
    sparkCooldown: 0,
    roundsWon: 0,
    state: 'intro',
    stateT: 0,
    move: null,
    attackHitDone: false,
    crouching: false,
    blocking: false,
    walkPhase: Math.random() * Math.PI * 2,
    hitFlash: 0,
    buffer: [],
    landDust: false,
  };

  function resetRound() {
    fighter.x = startX;
    fighter.y = FIELD.groundY;
    fighter.vx = 0;
    fighter.vy = 0;
    fighter.facing = index === 0 ? 1 : -1;
    fighter.onGround = true;
    fighter.hp = 100;
    fighter.meter = 0;
    fighter.sparkCooldown = 0;
    fighter.state = 'intro';
    fighter.stateT = 0;
    fighter.move = null;
    fighter.attackHitDone = false;
    fighter.crouching = false;
    fighter.blocking = false;
    fighter.hitFlash = 0;
    fighter.buffer = [];
  }

  /** Whether the fighter can start a new action right now. */
  function canAct() {
    return (
      fighter.state === 'idle' ||
      fighter.state === 'walk' ||
      fighter.state === 'crouch' ||
      fighter.state === 'block' ||
      fighter.state === 'jump'
    );
  }

  function tryStartAttack(id) {
    if (!canAct()) return false;
    if (id === 'spark') {
      if (fighter.meter < SPARK_COST || fighter.sparkCooldown > 0) return false;
    }
    if (id === 'flare') {
      if (fighter.meter < 100) return false;
    }
    fighter.state = 'attack';
    fighter.stateT = 0;
    fighter.move = moveDef(fighter, id);
    fighter.move.id = id;
    fighter.attackHitDone = false;
    fighter.crouching = false;
    fighter.blocking = false;
    fighter.vx = 0;
    if (id === 'spark') {
      fighter.meter -= SPARK_COST;
      fighter.sparkCooldown = fighter.move.cooldown;
    }
    if (id === 'flare') fighter.meter = 0;
    return true;
  }

  /**
   * One fixed step. `input` is this frame's controls, `foeX` the opponent's centre so the
   * fighter can turn to face them. Returns nothing; the match reads the fighter's state.
   * Queued attacks in the buffer are tried first, so a press lands the moment the fighter
   * recovers instead of being swallowed.
   */
  function step(dt, input, foeX) {
    fighter.stateT += dt;
    if (fighter.sparkCooldown > 0) fighter.sparkCooldown = Math.max(0, fighter.sparkCooldown - dt);
    if (fighter.hitFlash > 0) fighter.hitFlash = Math.max(0, fighter.hitFlash - dt);
    fighter.landDust = false;

    // The buffer ages out; a buffered attack fires the moment the fighter can act.
    for (let i = fighter.buffer.length - 1; i >= 0; i -= 1) {
      fighter.buffer[i].t -= dt;
      if (fighter.buffer[i].t <= 0) fighter.buffer.splice(i, 1);
    }
    if (input.attack) {
      // Starts at once when the fighter can act; otherwise it waits in the buffer and fires
      // the moment the fighter recovers, so a press is never swallowed by a busy frame.
      if (!tryStartAttack(input.attack) && fighter.buffer.length < 3) {
        fighter.buffer.push({ id: input.attack, t: BUFFER_WINDOW });
      }
    }
    if (fighter.buffer.length > 0 && canAct()) {
      const queued = fighter.buffer.shift();
      if (!tryStartAttack(queued.id)) fighter.buffer = [];
    }

    const facingFoe = foeX > fighter.x ? 1 : -1;
    const away = -facingFoe;

    switch (fighter.state) {
      case 'ko':
        // A knocked-out fighter slides to a stop on the bridge.
        fighter.x += fighter.vx * dt;
        fighter.vx *= Math.pow(0.0001, dt);
        break;
      case 'win':
      case 'intro':
        fighter.vx = 0;
        break;
      case 'hitstun':
      case 'blockstun': {
        // Knockback slides the fighter; it ends when the stun timer runs out.
        const total = fighter.state === 'hitstun' ? fighter.move?.hitstun ?? 0.22 : fighter.move?.blockstun ?? 0.12;
        fighter.x += fighter.vx * dt;
        fighter.vx *= Math.pow(0.0001, dt);
        if (fighter.stateT >= total) {
          fighter.state = 'idle';
          fighter.stateT = 0;
          fighter.vx = 0;
        }
        break;
      }
      case 'attack': {
        const move = fighter.move;
        const total = move.startup + move.active + move.recovery;
        // A little forward drift on strikes, so attacks close distance as they come out.
        if (move.kind === 'strike') fighter.x += fighter.facing * 26 * dt;
        if (fighter.stateT >= total) {
          fighter.state = 'idle';
          fighter.stateT = 0;
          fighter.move = null;
        }
        break;
      }
      case 'jump': {
        fighter.vy += GRAVITY * dt;
        fighter.y += fighter.vy * dt;
        fighter.x += input.move * fighter.def.walkSpeed * 0.85 * dt;
        if (fighter.y >= FIELD.groundY) {
          fighter.y = FIELD.groundY;
          fighter.vy = 0;
          fighter.onGround = true;
          fighter.state = 'idle';
          fighter.stateT = 0;
          fighter.landDust = true;
        }
        break;
      }
      default: {
        // idle / walk / crouch / block: face the foe, move, jump, crouch or guard.
        fighter.facing = facingFoe;
        fighter.crouching = !!input.crouch;
        const holdingAway = input.move === away;
        fighter.blocking = holdingAway && fighter.onGround;
        if (input.jump && fighter.onGround) {
          fighter.state = 'jump';
          fighter.stateT = 0;
          fighter.vy = -fighter.def.jumpVel;
          fighter.onGround = false;
          fighter.crouching = false;
          fighter.blocking = false;
        } else if (fighter.crouching) {
          fighter.state = fighter.blocking ? 'block' : 'crouch';
          fighter.vx = 0;
        } else if (fighter.blocking) {
          fighter.state = 'block';
          fighter.vx = 0;
        } else if (input.move !== 0) {
          fighter.state = 'walk';
          fighter.x += input.move * fighter.def.walkSpeed * dt;
          fighter.walkPhase += dt * 11;
        } else {
          fighter.state = 'idle';
          fighter.vx = 0;
        }
        break;
      }
    }

    fighter.x = Math.min(STAGE_RIGHT, Math.max(STAGE_LEFT, fighter.x));
  }

  /** Apply a landed hit. Returns 'hit' or 'block'. */
  function takeHit(move, attacker) {
    const height = move.height;
    const blocked =
      fighter.blocking &&
      fighter.onGround &&
      fighter.state !== 'hitstun' &&
      ((height === 'mid') ||
        (height === 'low' && fighter.crouching) ||
        (height === 'high' && !fighter.crouching));
    if (blocked) {
      const chip = Math.max(1, Math.round(move.dmg * 0.1));
      fighter.hp = Math.max(0, fighter.hp - chip);
      fighter.state = 'blockstun';
      fighter.stateT = 0;
      fighter.move = move;
      fighter.vx = attacker.facing * move.kb * 0.35;
      return 'block';
    }
    fighter.hp = Math.max(0, fighter.hp - move.dmg);
    fighter.hitFlash = 0.07;
    if (fighter.hp === 0) {
      fighter.state = 'ko';
      fighter.stateT = 0;
      fighter.vx = attacker.facing * move.kb * 0.6;
      fighter.vy = 0;
      return 'hit';
    }
    fighter.state = 'hitstun';
    fighter.stateT = 0;
    fighter.move = move;
    fighter.vx = attacker.facing * move.kb;
    return 'hit';
  }

  return { fighter, resetRound, step, canAct, tryStartAttack, takeHit, hurtbox: () => hurtbox(fighter), attackBox: () => attackBox(fighter) };
}
