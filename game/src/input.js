// Keyboard and pointer input for two players on one keyboard, plus the menu keys.
// Held keys give a steering direction; attack presses are edge-triggered and queued once
// per press, so a press between two frames is never lost and never counted twice.
// Player 1 (left hand): A/D move, W jump, S crouch, F jab, G sweep, H heavy, T spark.
//   Block is holding away from the opponent; crouch-block is S plus holding away.
// Player 2 (right hand): arrows move/jump/crouch, , jab, . sweep, / heavy, ' spark.
// Menu: Enter/Space/click confirm, P/Esc pause, R rematch, M mute, C toggle CPU on title.

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_REMATCH = 4;
export const ACTION_TITLE = 8;
export const ACTION_MUTE = 16;
export const ACTION_CPU = 32;

const P1_KEYS = {
  left: new Set(['KeyA']),
  right: new Set(['KeyD']),
  jump: new Set(['KeyW']),
  crouch: new Set(['KeyS']),
  jab: new Set(['KeyF']),
  sweep: new Set(['KeyG']),
  heavy: new Set(['KeyH']),
  spark: new Set(['KeyT']),
};

const P2_KEYS = {
  left: new Set(['ArrowLeft']),
  right: new Set(['ArrowRight']),
  jump: new Set(['ArrowUp']),
  crouch: new Set(['ArrowDown']),
  jab: new Set(['Comma']),
  sweep: new Set(['Period']),
  heavy: new Set(['Slash']),
  spark: new Set(['Quote']),
};

const CONFIRM = new Set(['Enter', 'Space']);
const PAUSE = new Set(['KeyP', 'Escape']);
const REMATCH = new Set(['KeyR']);
const TITLE = new Set(['KeyQ']);
const MUTE = new Set(['KeyM']);
const CPU = new Set(['KeyC']);

/** The keys the game owns: their browser defaults (scrolling, find) are suppressed. */
const OWNED = new Set([
  ...P1_KEYS.left, ...P1_KEYS.right, ...P1_KEYS.jump, ...P1_KEYS.crouch,
  ...P1_KEYS.jab, ...P1_KEYS.sweep, ...P1_KEYS.heavy, ...P1_KEYS.spark,
  ...P2_KEYS.left, ...P2_KEYS.right, ...P2_KEYS.jump, ...P2_KEYS.crouch,
  ...P2_KEYS.jab, ...P2_KEYS.sweep, ...P2_KEYS.heavy, ...P2_KEYS.spark,
  ...CONFIRM, ...PAUSE, ...REMATCH, ...TITLE, ...MUTE, ...CPU,
]);

function playerState(keys) {
  return { left: false, right: false, jump: false, jumpQueued: false, crouch: false, queued: [] };
}

export function createInput(target) {
  const p1 = playerState();
  const p2 = playerState();
  let actions = 0;

  function press(keys, held, code, name) {
    if (keys[name].has(code)) {
      if (name === 'jab' || name === 'sweep' || name === 'heavy' || name === 'spark') {
        held.queued.push(name);
      } else if (name === 'jump') {
        // Jumping is one press, one jump: holding the key must not hop on every landing.
        held.jump = true;
        held.jumpQueued = true;
      } else {
        held[name] = true;
      }
      return true;
    }
    return false;
  }

  function release(keys, held, code, name) {
    if (keys[name].has(code)) {
      held[name] = false;
      return true;
    }
    return false;
  }

  window.addEventListener('keydown', (event) => {
    const code = event.code;
    if (!OWNED.has(code)) return;
    event.preventDefault();
    if (event.repeat) {
      // A held attack key must not re-fire; movement repeats are harmless.
      if (P1_KEYS.jab.has(code) || P1_KEYS.sweep.has(code) || P1_KEYS.heavy.has(code) || P1_KEYS.spark.has(code)) return;
      if (P2_KEYS.jab.has(code) || P2_KEYS.sweep.has(code) || P2_KEYS.heavy.has(code) || P2_KEYS.spark.has(code)) return;
    }
    for (const name of ['left', 'right', 'jump', 'crouch', 'jab', 'sweep', 'heavy', 'spark']) {
      if (press(P1_KEYS, p1, code, name)) return;
      if (press(P2_KEYS, p2, code, name)) return;
    }
    if (CONFIRM.has(code)) actions |= ACTION_CONFIRM;
    else if (PAUSE.has(code)) actions |= ACTION_PAUSE;
    else if (REMATCH.has(code)) actions |= ACTION_REMATCH;
    else if (TITLE.has(code)) actions |= ACTION_TITLE;
    else if (MUTE.has(code)) actions |= ACTION_MUTE;
    else if (CPU.has(code)) actions |= ACTION_CPU;
  });

  window.addEventListener('keyup', (event) => {
    const code = event.code;
    for (const name of ['left', 'right', 'jump', 'crouch']) {
      if (release(P1_KEYS, p1, code, name)) return;
      if (release(P2_KEYS, p2, code, name)) return;
    }
  });

  // A key released while the tab is hidden never sends keyup: let go of everything on blur.
  window.addEventListener('blur', () => {
    p1.left = p1.right = p1.jump = p1.crouch = false;
    p2.left = p2.right = p2.jump = p2.crouch = false;
    p1.queued.length = 0;
    p2.queued.length = 0;
  });

  target.addEventListener('pointerdown', () => {
    actions |= ACTION_CONFIRM;
  });

  function frameInput(held) {
    const attack = held.queued.length > 0 ? held.queued.shift() : null;
    const jump = held.jumpQueued;
    held.jumpQueued = false;
    return {
      move: (held.right ? 1 : 0) - (held.left ? 1 : 0),
      jump,
      crouch: held.crouch,
      attack,
    };
  }

  return {
    /** This frame's controls for both players, with at most one queued attack each. */
    frame() {
      return [frameInput(p1), frameInput(p2)];
    },
    /** The one-shot menu presses since the last call, as ACTION_* flags. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
  };
}
