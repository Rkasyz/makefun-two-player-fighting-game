// Boot and the one loop: input is read every frame, the match advances in fixed 1/60 s
// steps (several in a slow frame, none in a fast one), and the renderer paints what is
// there. The game moves between four screens: title, play, paused and match over.
// A second player is human by default; C on the title screen switches player 2 to the CPU.
//
// ?seed=N fixes the match's random stream. ?shot=title|fight|flare|ko (with &seed=N)
// stages that scene instead of running the loop, paints it twice and sets
// window.__shotReady for a screenshot.
import { PHASE_FIGHT, PHASE_MATCH_END, createMatch } from './world.js';
import { TALLY_KEY } from './config.js';
import { createRandom } from './random.js';
import { ACTION_CONFIRM, ACTION_CPU, ACTION_MUTE, ACTION_PAUSE, ACTION_REMATCH, ACTION_TITLE, createInput } from './input.js';
import { createAudio } from './audio.js';
import { createCpu } from './cpu.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped. */
const MAX_FRAME = 0.25;
const STEP = 1 / 60;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const random = createRandom(seed);
const match = createMatch(random, { cpu: false });
const renderer = createRenderer(canvas);
const audio = createAudio();
const cpu1 = createCpu(createRandom(seed + 1));
const cpu2 = createCpu(createRandom(seed + 2));

function readTally() {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(TALLY_KEY) ?? 'null');
    if (parsed && Number.isInteger(parsed.kala) && Number.isInteger(parsed.nara)) return parsed;
  } catch {
    // Storage can be off: the tally then lasts this visit only.
  }
  return { kala: 0, nara: 0 };
}

function saveTally(tally) {
  try {
    window.localStorage.setItem(TALLY_KEY, JSON.stringify(tally));
  } catch {
    // Storage can be off.
  }
}

function runShot(name) {
  const scene = stageShot(name, match);
  let painted = 0;
  function paint() {
    renderer.draw({
      match: match.state,
      screen: scene.screen,
      cpu: false,
      muted: false,
      tally: readTally(),
      time: scene.time,
    });
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let useCpu = false;
  let tally = readTally();
  let time = 0;
  let accumulator = 0;
  let last = performance.now();
  let matchCounted = false;

  // Screen readers (and anyone watching the page's text) hear the screen changes.
  function announce(message) {
    status.textContent = message;
  }

  function playEvents(events) {
    for (const e of events) {
      const name = typeof e === 'string' ? e : e.event;
      if (name === 'hit') audio.hit();
      else if (name === 'heavy') audio.heavy();
      else if (name === 'block') audio.block();
      else if (name === 'spark') audio.spark();
      else if (name === 'flare') audio.flare();
      else if (name === 'jump') audio.jump();
      else if (name === 'land') audio.land();
      else if (name === 'bell') audio.bell();
      else if (name === 'ko') audio.ko();
    }
  }

  function startMatch() {
    match.toTitle();
    match.state.cpu = useCpu;
    matchCounted = false;
    screen = SCREEN_PLAY;
    announce(`Round 1. Kala versus Nara. First to two rounds.`);
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_MUTE) {
      const muted = audio.toggleMute();
      announce(muted ? 'Muted.' : 'Sound on.');
    }
    if (screen === SCREEN_TITLE) {
      if (actions & ACTION_CPU) {
        useCpu = !useCpu;
        audio.click();
        announce(useCpu ? 'Versus CPU.' : 'Two players.');
      }
      if (actions & ACTION_CONFIRM) {
        audio.unlock();
        audio.click();
        startMatch();
      }
      return;
    }
    if (actions & ACTION_TITLE) {
      match.toTitle();
      screen = SCREEN_TITLE;
      announce('Lantern Duel. Press Enter or click to start.');
      return;
    }
    if (screen === SCREEN_PLAY) {
      if (actions & ACTION_PAUSE) {
        screen = SCREEN_PAUSED;
        announce('Paused.');
      }
    } else if (screen === SCREEN_PAUSED) {
      if (actions & (ACTION_PAUSE | ACTION_CONFIRM)) {
        screen = SCREEN_PLAY;
        announce('Playing.');
      }
    } else if (screen === SCREEN_OVER) {
      if (actions & ACTION_REMATCH) {
        audio.click();
        startMatch();
      } else if (actions & ACTION_CONFIRM) {
        audio.click();
        startMatch();
      }
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    time += dt;
    handleActions();
    if (screen === SCREEN_PLAY) {
      accumulator += dt;
      while (accumulator >= STEP) {
        const [p1, p2] = input.frame();
        const p2Input = useCpu && match.state.phase === PHASE_FIGHT
          ? cpu2.input(STEP, match.state.fighters[1], match.state.fighters[0])
          : p2;
        match.step(STEP, [p1, p2Input]);
        playEvents(match.takeEvents());
        accumulator -= STEP;
        if (match.state.phase === PHASE_MATCH_END && !matchCounted) {
          matchCounted = true;
          const winner = match.state.fighters[match.state.winner].def.id;
          tally[winner] += 1;
          saveTally(tally);
          const name = match.state.fighters[match.state.winner].def.name;
          announce(`${name} wins the duel. Press R for a rematch.`);
          screen = SCREEN_OVER;
        }
      }
    } else if (screen === SCREEN_TITLE) {
      // The title screen's backdrop is a quiet bout: the CPU steers both fighters so
      // the stage is alive behind the menu. It never scores; the match is reset on start.
      accumulator += dt;
      while (accumulator >= STEP) {
        const p1 = cpu1.input(STEP, match.state.fighters[0], match.state.fighters[1]);
        const p2 = cpu2.input(STEP, match.state.fighters[1], match.state.fighters[0]);
        match.step(STEP, [p1, p2]);
        match.takeEvents();
        accumulator -= STEP;
        if (match.state.phase === PHASE_MATCH_END || match.state.phase === PHASE_FIGHT && match.state.timer < 45) {
          match.toTitle();
        }
      }
    }
    renderer.draw({
      match: match.state,
      screen,
      cpu: useCpu,
      muted: audio.isMuted(),
      tally,
      time,
    });
  }

  // Leaving the tab pauses a running game rather than letting a round run unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Lantern Duel. Press Enter or click to start.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
