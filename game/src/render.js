// Drawing only: the match state and the current screen in, pixels out. The 1280x720
// playfield is scaled to fit the window and centred, the margin filled with the backdrop
// colour. Everything is drawn with canvas primitives — the dusk sky, the festival city,
// the lantern bridge, the two fighters as articulated vector figures, hit sparks, and the
// HUD — so the game needs no image, font or sound file at all.
import { BODY_HEIGHT, FIELD, FONT, PALETTE, ROUNDS_TO_WIN } from './config.js';
import { PHASE_FIGHT, PHASE_INTRO, PHASE_MATCH_END, PHASE_ROUND_END } from './world.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

/** A tiny deterministic RNG for the skyline, so the stage looks identical every load. */
function mulberry32(seed) {
  let a = seed;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp01(v) {
  return Math.max(0, Math.min(1, v));
}

function smooth(a, b, t) {
  const x = clamp01((t - a) / (b - a));
  return x * x * (3 - 2 * x);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  const ghostHp = [100, 100];
  const ghostDelay = [0, 0];

  // The skyline is fixed at boot: two layers of buildings with lit windows.
  const skyRand = mulberry32(20261129);
  const cityFar = [];
  const cityNear = [];
  let bx = -20;
  while (bx < FIELD.width + 20) {
    const w = 46 + skyRand() * 70;
    cityFar.push({ x: bx, w, h: 90 + skyRand() * 150, lit: skyRand() });
    bx += w + 6 + skyRand() * 22;
  }
  bx = -30;
  while (bx < FIELD.width + 30) {
    const w = 60 + skyRand() * 90;
    cityNear.push({ x: bx, w, h: 50 + skyRand() * 90, lit: skyRand() });
    bx += w + 10 + skyRand() * 30;
  }
  const stars = [];
  for (let i = 0; i < 90; i += 1) {
    stars.push({ x: skyRand() * FIELD.width, y: skyRand() * 260, r: 0.6 + skyRand() * 1.4, tw: skyRand() * Math.PI * 2 });
  }
  const lanterns = [];
  for (let i = 0; i < 5; i += 1) {
    lanterns.push({ x: 180 + i * 235, y: 96 + (i % 2) * 26, phase: i * 1.3 });
  }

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
    const key = `${size}:${weight ?? ''}`;
    if (!fonts.has(key)) fonts.set(key, `${weight ?? 400} ${size}px ${FONT}`);
    context.font = fonts.get(key);
    context.fillStyle = color;
    context.textAlign = align ?? 'left';
    context.textBaseline = 'alphabetic';
    context.fillText(value, x, y);
  }

  function circle(x, y, r, color) {
    context.fillStyle = color;
    context.beginPath();
    context.arc(x, y, r, 0, Math.PI * 2);
    context.fill();
  }

  function limb(x1, y1, x2, y2, width, color) {
    context.strokeStyle = color;
    context.lineWidth = width;
    context.lineCap = 'round';
    context.beginPath();
    context.moveTo(x1, y1);
    context.lineTo(x2, y2);
    context.stroke();
  }

  function drawSky(t) {
    const grad = context.createLinearGradient(0, 0, 0, FIELD.height);
    grad.addColorStop(0, PALETTE.skyTop);
    grad.addColorStop(0.45, PALETTE.skyMid);
    grad.addColorStop(0.72, PALETTE.skyLow);
    grad.addColorStop(1, PALETTE.horizon);
    context.fillStyle = grad;
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    for (const s of stars) {
      context.globalAlpha = 0.35 + 0.4 * Math.abs(Math.sin(t * 0.7 + s.tw));
      circle(s.x, s.y, s.r, '#fff6d8');
    }
    context.globalAlpha = 1;
    circle(1050, 120, 46, PALETTE.moon);
    circle(1036, 110, 40, PALETTE.skyTop);
    // Drifting clouds: soft dark bands.
    context.fillStyle = 'rgba(43, 28, 66, 0.55)';
    for (let i = 0; i < 3; i += 1) {
      const cx = ((t * 12 + i * 480) % 1500) - 120;
      context.beginPath();
      context.ellipse(cx, 150 + i * 46, 130, 16, 0, 0, Math.PI * 2);
      context.fill();
    }
  }

  function drawCity(layer, baseY, color) {
    context.fillStyle = color;
    for (const b of layer) {
      context.fillRect(b.x, baseY - b.h, b.w, b.h);
      // A few lit windows, fixed per building.
      context.fillStyle = PALETTE.windowLit;
      const cols = Math.floor(b.w / 16);
      const rows = Math.floor(b.h / 22);
      for (let c = 0; c < cols; c += 1) {
        for (let r = 0; r < rows; r += 1) {
          const lit = Math.sin(b.x * 12.9898 + c * 78.233 + r * 37.719) > 0.35;
          if (lit) context.fillRect(b.x + 6 + c * 16, baseY - b.h + 8 + r * 22, 7, 9);
        }
      }
      context.fillStyle = color;
    }
  }

  function drawBridge(t) {
    // The bridge deck the fighters stand on.
    context.fillStyle = PALETTE.bridgeDark;
    context.fillRect(0, FIELD.groundY, FIELD.width, FIELD.height - FIELD.groundY);
    context.fillStyle = PALETTE.bridgeWood;
    for (let x = 0; x < FIELD.width; x += 46) {
      context.fillRect(x + 2, FIELD.groundY, 42, 18);
      context.fillStyle = 'rgba(0,0,0,0.18)';
      context.fillRect(x + 2, FIELD.groundY + 14, 42, 4);
      context.fillStyle = PALETTE.bridgeWood;
    }
    context.fillStyle = PALETTE.bridgeDark;
    context.fillRect(0, FIELD.groundY + 18, FIELD.width, 6);
    // Rope rails on posts at the back of the deck.
    context.strokeStyle = PALETTE.rope;
    context.lineWidth = 4;
    context.beginPath();
    for (let x = 40; x <= FIELD.width - 40; x += 160) {
      const sag = 14 + Math.sin(t * 0.8 + x) * 2;
      context.moveTo(x, FIELD.groundY - 66);
      context.quadraticCurveTo(x + 80, FIELD.groundY - 66 + sag, x + 160, FIELD.groundY - 66);
    }
    context.stroke();
    context.fillStyle = PALETTE.bridgeDark;
    for (let x = 40; x <= FIELD.width - 40; x += 160) {
      context.fillRect(x - 4, FIELD.groundY - 78, 8, 80);
      circle(x, FIELD.groundY - 80, 6, PALETTE.rope);
    }
    // Paper lanterns hanging from the ropes, swaying gently, each glowing.
    for (const l of lanterns) {
      const sway = Math.sin(t * 0.9 + l.phase) * 5;
      const x = l.x + sway;
      const y = l.y;
      context.strokeStyle = PALETTE.rope;
      context.lineWidth = 2;
      context.beginPath();
      context.moveTo(x, FIELD.groundY - 66);
      context.lineTo(x, y - 16);
      context.stroke();
      const glow = context.createRadialGradient(x, y, 4, x, y, 44);
      glow.addColorStop(0, 'rgba(255, 179, 71, 0.5)');
      glow.addColorStop(1, 'rgba(255, 179, 71, 0)');
      context.fillStyle = glow;
      context.beginPath();
      context.arc(x, y, 44, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = '#ff9d3c';
      context.beginPath();
      context.ellipse(x, y, 15, 19, 0, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = '#ffd479';
      context.beginPath();
      context.ellipse(x, y, 10, 15, 0, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = '#7a3b12';
      context.fillRect(x - 6, y - 22, 12, 4);
      context.fillRect(x - 6, y + 18, 12, 4);
    }
  }

  function drawEmbers(match) {
    for (const e of match.embers) {
      context.globalAlpha = clamp01(1 - e.t / e.life) * 0.8;
      circle(e.x, e.y, e.size, '#ffb347');
    }
    context.globalAlpha = 1;
  }

  /** The fighter's pose as joint positions, from state and attack progress. */
  function pose(f, t) {
    const dir = f.facing;
    const x = f.x;
    const y = f.y;
    const bob = f.state === 'idle' || f.state === 'intro' || f.state === 'win' ? Math.sin(t * 2.2 + f.index * 2) * 2 : 0;
    const crouch = f.state === 'crouch' || f.state === 'block' && f.crouching;
    const hipY = y - (crouch ? 56 : 84) + bob;
    const shoulderY = hipY - (crouch ? 36 : 48);
    const headY = shoulderY - 22;
    const lean = f.state === 'hitstun' ? -0.28 * dir : f.state === 'blockstun' ? -0.12 * dir : 0;
    const walkSwing = f.state === 'walk' ? Math.sin(f.walkPhase) : 0;
    const p = {
      hip: { x, y: hipY },
      shoulder: { x: x + lean * 20, y: shoulderY },
      head: { x: x + lean * 26, y: headY },
      frontFoot: { x: x + dir * 16 + walkSwing * 18, y },
      backFoot: { x: x - dir * 16 - walkSwing * 18, y },
      frontHand: { x: x + dir * 14, y: shoulderY + 34 },
      backHand: { x: x - dir * 12, y: shoulderY + 36 },
      frontKnee: { x: x + dir * 10 + walkSwing * 8, y: hipY + 26 },
      backKnee: { x: x - dir * 10 - walkSwing * 8, y: hipY + 26 },
      lean,
    };
    if (f.state === 'jump') {
      p.frontKnee = { x: x + dir * 18, y: hipY + 18 };
      p.backKnee = { x: x - dir * 14, y: hipY + 22 };
      p.frontFoot = { x: x + dir * 26, y: y - 26 };
      p.backFoot = { x: x - dir * 20, y: y - 18 };
      p.frontHand = { x: x + dir * 20, y: shoulderY + 20 };
      p.backHand = { x: x - dir * 16, y: shoulderY + 24 };
    }
    if (crouch) {
      p.frontKnee = { x: x + dir * 20, y: hipY + 24 };
      p.backKnee = { x: x - dir * 18, y: hipY + 26 };
      p.frontFoot = { x: x + dir * 26, y };
      p.backFoot = { x: x - dir * 24, y };
    }
    if (f.state === 'block' || f.state === 'blockstun') {
      // Guard up: both forearms crossed in front of the chest.
      p.frontHand = { x: x + dir * 26, y: shoulderY + 6 };
      p.backHand = { x: x + dir * 22, y: shoulderY + 22 };
      p.frontFoot = { x: x + dir * 18, y };
      p.backFoot = { x: x - dir * 18, y };
    }
    if (f.state === 'win') {
      // Arms raised in victory, bouncing.
      const bounce = Math.abs(Math.sin(t * 4)) * 8;
      p.hip.y -= bounce;
      p.shoulder.y -= bounce;
      p.head.y -= bounce;
      p.frontHand = { x: x + dir * 20, y: shoulderY - 52 - bounce };
      p.backHand = { x: x - dir * 20, y: shoulderY - 52 - bounce };
    }
    if (f.state === 'attack' && f.move) {
      const move = f.move;
      const total = move.startup + move.active + move.recovery;
      const pt = clamp01(f.stateT / total);
      const ext = smooth(0, move.startup / total, pt) * (1 - smooth((move.startup + move.active) / total, 1, pt));
      const reach = move.range * 0.85;
      if (move.id === 'jab') {
        p.frontHand = { x: x + dir * (14 + reach * ext), y: shoulderY + 6 };
        p.backHand = { x: x - dir * 10, y: shoulderY + 30 };
        p.shoulder.x += dir * 8 * ext;
        p.head.x += dir * 6 * ext;
      } else if (move.id === 'sweep') {
        p.frontFoot = { x: x + dir * (16 + reach * ext), y: y - 10 };
        p.frontKnee = { x: x + dir * (10 + reach * 0.5 * ext), y: hipY + 16 };
        p.backFoot = { x: x - dir * 22, y };
        p.shoulder.x -= dir * 14 * ext;
        p.head.x -= dir * 10 * ext;
        p.frontHand = { x: x + dir * 6, y: shoulderY + 40 };
        p.backHand = { x: x - dir * 14, y: shoulderY + 34 };
      } else if (move.id === 'heavy') {
        const up = smooth(0, move.startup / total, pt);
        const down = smooth((move.startup + move.active) / total, 1, pt);
        const armY = shoulderY - 58 * up + 44 * down;
        p.frontHand = { x: x + dir * (16 + 26 * down), y: armY };
        p.backHand = { x: x + dir * (10 + 20 * down), y: armY + 8 };
        p.shoulder.x += dir * 6 * down;
      } else if (move.id === 'spark') {
        const charge = smooth(0, move.startup / total, pt);
        p.frontHand = { x: x + dir * (26 + 10 * charge), y: shoulderY + 8 };
        p.backHand = { x: x + dir * (24 + 10 * charge), y: shoulderY + 20 };
      } else if (move.id === 'flare') {
        p.frontHand = { x: x + dir * (14 + reach * ext), y: shoulderY + 4 };
        p.backHand = { x: x - dir * 12, y: shoulderY + 30 };
        p.shoulder.x += dir * 16 * ext;
        p.head.x += dir * 12 * ext;
        p.hip.x += dir * 8 * ext;
      }
    }
    if (f.state === 'hitstun') {
      p.frontHand = { x: x + dir * 6, y: shoulderY - 12 };
      p.backHand = { x: x - dir * 16, y: shoulderY - 6 };
    }
    return p;
  }

  function drawFighter(f, t) {
    const def = f.def;
    const dir = f.facing;
    // Ground shadow: smaller and fainter the higher the fighter is.
    const airH = FIELD.groundY - f.y;
    const shadowScale = clamp01(1 - airH / 320);
    context.fillStyle = `rgba(0, 0, 0, ${0.35 * shadowScale})`;
    context.beginPath();
    context.ellipse(f.x, FIELD.groundY + 8, 52 * shadowScale + 10, 9, 0, 0, Math.PI * 2);
    context.fill();

    if (f.state === 'ko') {
      drawDownFighter(f);
      return;
    }
    const p = pose(f, t);
    const flash = f.hitFlash > 0;
    const main = flash ? '#ffffff' : def.main;
    const dark = flash ? '#e8e8e8' : def.dark;
    const cloth = flash ? '#dddddd' : def.cloth;
    const skin = flash ? '#ffffff' : def.skin;

    // Legs: back leg first, then torso, then front leg, so the body reads in depth.
    limb(p.hip.x, p.hip.y, p.backKnee.x, p.backKnee.y, 13, cloth);
    limb(p.backKnee.x, p.backKnee.y, p.backFoot.x, p.backFoot.y, 12, cloth);
    circle(p.backFoot.x, p.backFoot.y, 7, dark);
    // Torso: a gi top, wider for Kala, slimmer for Nara.
    const torsoW = f.def.id === 'kala' ? 34 : 28;
    context.fillStyle = main;
    context.beginPath();
    context.moveTo(p.shoulder.x - torsoW / 2, p.shoulder.y);
    context.lineTo(p.shoulder.x + torsoW / 2, p.shoulder.y);
    context.lineTo(p.hip.x + torsoW / 2 - 4, p.hip.y + 6);
    context.lineTo(p.hip.x - torsoW / 2 + 4, p.hip.y + 6);
    context.closePath();
    context.fill();
    // Sash belt.
    context.fillStyle = flash ? '#ffffff' : def.trim;
    context.fillRect(p.hip.x - torsoW / 2 + 2, p.hip.y - 2, torsoW - 4, 8);
    // Front leg.
    limb(p.hip.x, p.hip.y, p.frontKnee.x, p.frontKnee.y, 13, cloth);
    limb(p.frontKnee.x, p.frontKnee.y, p.frontFoot.x, p.frontFoot.y, 12, cloth);
    circle(p.frontFoot.x, p.frontFoot.y, 7, dark);
    // Arms: back arm, then front arm.
    limb(p.shoulder.x, p.shoulder.y, p.backHand.x, p.backHand.y, 10, main);
    circle(p.backHand.x, p.backHand.y, 7, skin);
    limb(p.shoulder.x, p.shoulder.y, p.frontHand.x, p.frontHand.y, 11, main);
    circle(p.frontHand.x, p.frontHand.y, 8, skin);
    // Head with headband, hair and a trailing ribbon.
    circle(p.head.x, p.head.y, 16, skin);
    context.fillStyle = flash ? '#ffffff' : def.trim;
    context.fillRect(p.head.x - 16, p.head.y - 8, 32, 6);
    // Ribbon tails streaming behind the head, waving with time.
    const wave = Math.sin(t * 5 + f.index * 3) * 5;
    limb(p.head.x - dir * 14, p.head.y - 6, p.head.x - dir * 34, p.head.y - 2 + wave, 4, def.trim);
    limb(p.head.x - dir * 14, p.head.y - 2, p.head.x - dir * 30, p.head.y + 8 + wave, 4, def.main);
    if (f.def.id === 'kala') {
      // Topknot.
      circle(p.head.x - 2, p.head.y - 18, 7, def.hair);
    } else {
      // Long hair and a scarf flowing behind.
      context.fillStyle = flash ? '#ffffff' : def.hair;
      context.beginPath();
      context.ellipse(p.head.x - dir * 10, p.head.y - 4, 10, 16, dir * 0.5, 0, Math.PI * 2);
      context.fill();
      limb(p.shoulder.x - dir * 6, p.shoulder.y + 4, p.shoulder.x - dir * 44, p.shoulder.y + 16 + wave, 7, def.trim);
    }
    // Eyes on the facing side.
    context.fillStyle = '#1d1420';
    circle(p.head.x + dir * 6, p.head.y - 2, 2.2, '#1d1420');
    circle(p.head.x + dir * 11, p.head.y - 2, 1.8, '#1d1420');

    // The strike's swoosh: a translucent arc along the attack's path while it is active.
    if (f.state === 'attack' && f.move && f.move.kind === 'strike') {
      const active = f.stateT >= f.move.startup && f.stateT < f.move.startup + f.move.active;
      if (active) {
        context.globalAlpha = 0.35;
        context.strokeStyle = f.move.id === 'flare' ? '#ffd700' : def.trim;
        context.lineWidth = f.move.id === 'flare' ? 10 : 6;
        context.beginPath();
        const cx = f.x + dir * f.move.range * 0.4;
        const cy = f.y - BODY_HEIGHT * 0.55;
        context.arc(cx, cy, f.move.range * 0.5, dir > 0 ? -0.9 : Math.PI - 0.9, dir > 0 ? 0.9 : Math.PI + 0.9);
        context.stroke();
        context.globalAlpha = 1;
      }
    }
    // A charging spark glows between the hands.
    if (f.state === 'attack' && f.move?.id === 'spark' && f.stateT < f.move.startup) {
      const charge = clamp01(f.stateT / f.move.startup);
      const gx = (p.frontHand.x + p.backHand.x) / 2;
      const gy = (p.frontHand.y + p.backHand.y) / 2;
      const glow = context.createRadialGradient(gx, gy, 1, gx, gy, 16 + charge * 22);
      glow.addColorStop(0, 'rgba(255, 212, 121, 0.9)');
      glow.addColorStop(1, 'rgba(255, 212, 121, 0)');
      context.fillStyle = glow;
      context.beginPath();
      context.arc(gx, gy, 16 + charge * 22, 0, Math.PI * 2);
      context.fill();
      circle(gx, gy, 4 + charge * 6, '#ffe9b8');
    }
    // The flare's aura while it is out.
    if (f.state === 'attack' && f.move?.id === 'flare') {
      context.globalAlpha = 0.25 + 0.1 * Math.sin(t * 18);
      const glow = context.createRadialGradient(f.x, f.y - 90, 10, f.x, f.y - 90, 110);
      glow.addColorStop(0, 'rgba(255, 215, 0, 0.7)');
      glow.addColorStop(1, 'rgba(255, 215, 0, 0)');
      context.fillStyle = glow;
      context.beginPath();
      context.arc(f.x, f.y - 90, 110, 0, Math.PI * 2);
      context.fill();
      context.globalAlpha = 1;
    }
  }

  function drawDownFighter(f) {
    const def = f.def;
    const dir = f.facing;
    const x = f.x;
    const y = FIELD.groundY + 4;
    // Lying flat on the bridge, head toward the direction faced, limbs loose.
    context.fillStyle = def.cloth;
    context.beginPath();
    context.ellipse(x, y - 12, 58, 16, 0, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = def.main;
    context.beginPath();
    context.ellipse(x + dir * 34, y - 14, 34, 15, dir * 0.12, 0, Math.PI * 2);
    context.fill();
    circle(x + dir * 74, y - 14, 15, def.skin);
    context.fillStyle = def.trim;
    context.fillRect(x + dir * 62, y - 26, 24, 5);
    limb(x - dir * 40, y - 10, x - dir * 66, y - 2, 11, def.cloth);
    limb(x - dir * 30, y - 6, x - dir * 52, y - 22, 10, def.main);
    // Crossed-out eyes: the fighter is out.
    context.strokeStyle = '#1d1420';
    context.lineWidth = 2;
    const ex = x + dir * 74;
    const ey = y - 16;
    context.beginPath();
    context.moveTo(ex - 4, ey - 3);
    context.lineTo(ex + 4, ey + 3);
    context.moveTo(ex + 4, ey - 3);
    context.lineTo(ex - 4, ey + 3);
    context.stroke();
  }

  function drawProjectiles(match) {
    for (const p of match.projectiles) {
      const glow = context.createRadialGradient(p.x, p.y, 2, p.x, p.y, 26);
      glow.addColorStop(0, 'rgba(255, 233, 184, 0.95)');
      glow.addColorStop(0.4, 'rgba(255, 179, 71, 0.55)');
      glow.addColorStop(1, 'rgba(255, 179, 71, 0)');
      context.fillStyle = glow;
      context.beginPath();
      context.arc(p.x, p.y, 26, 0, Math.PI * 2);
      context.fill();
      circle(p.x, p.y, 9, '#ffe9b8');
      circle(p.x - Math.sign(p.vx) * 10, p.y, 5, '#ffb347');
      circle(p.x - Math.sign(p.vx) * 20, p.y, 3, 'rgba(255, 179, 71, 0.7)');
    }
  }

  function drawParticles(match) {
    for (const p of match.particles) {
      const a = clamp01(1 - p.t / p.life);
      if (p.kind === 'ring') {
        context.globalAlpha = a;
        context.strokeStyle = p.color;
        context.lineWidth = 3;
        context.beginPath();
        context.arc(p.x, p.y, p.size + p.t * 260, 0, Math.PI * 2);
        context.stroke();
      } else if (p.kind === 'spark') {
        context.globalAlpha = a;
        context.strokeStyle = p.color;
        context.lineWidth = p.size;
        context.lineCap = 'round';
        context.beginPath();
        context.moveTo(p.x, p.y);
        context.lineTo(p.x - p.vx * 0.03, p.y - p.vy * 0.03);
        context.stroke();
      } else {
        context.globalAlpha = a * 0.6;
        circle(p.x, p.y, p.size * (1 - p.t / p.life * 0.5), p.color);
      }
    }
    context.globalAlpha = 1;
    for (const f of match.floaters) {
      const a = clamp01(1 - f.t / f.life);
      context.globalAlpha = a;
      text(f.text, f.x, f.y, 26, f.color, 'center', 800);
    }
    context.globalAlpha = 1;
  }

  function drawHealthBars(match, t) {
    const [a, b] = match.fighters;
    for (let i = 0; i < 2; i += 1) {
      const f = match.fighters[i];
      const dt = 0.016;
      if (ghostHp[i] > f.hp) {
        ghostDelay[i] -= dt;
        if (ghostDelay[i] <= 0) ghostHp[i] = Math.max(f.hp, ghostHp[i] - dt * 55);
      } else {
        ghostHp[i] = f.hp;
        ghostDelay[i] = 0.45;
      }
    }
    const barW = 500;
    const barH = 24;
    const y = 26;
    const leftX = 40;
    const rightX = FIELD.width - 40 - barW;
    function bar(x, hp, ghost, flip) {
      context.fillStyle = 'rgba(0, 0, 0, 0.55)';
      context.fillRect(x - 3, y - 3, barW + 6, barH + 6);
      const gx = flip ? x + barW * (1 - ghost / 100) : x;
      context.fillStyle = PALETTE.hpGhost;
      context.fillRect(gx, y, barW * (ghost / 100), barH);
      const hx = flip ? x + barW * (1 - hp / 100) : x;
      const color = hp > 50 ? PALETTE.hpHigh : hp > 25 ? PALETTE.hpMid : PALETTE.hpLow;
      context.fillStyle = color;
      context.fillRect(hx, y, barW * (hp / 100), barH);
      context.fillStyle = 'rgba(255,255,255,0.25)';
      context.fillRect(x, y, barW, 5);
    }
    bar(leftX, a.hp, ghostHp[0], false);
    bar(rightX, b.hp, ghostHp[1], true);
    text('P1 · KALA', leftX, y + barH + 26, 22, a.def.main, 'left', 800);
    text('NARA · P2', rightX + barW, y + barH + 26, 22, b.def.main, 'right', 800);
    // Round pips: little lanterns, lit for each round won.
    for (let i = 0; i < 2; i += 1) {
      const f = match.fighters[i];
      for (let r = 0; r < ROUNDS_TO_WIN; r += 1) {
        const px = i === 0 ? leftX + 130 + r * 26 : rightX + barW - 130 - r * 26;
        const lit = f.roundsWon > r;
        context.fillStyle = lit ? PALETTE.lanternGlow : 'rgba(255,255,255,0.18)';
        context.beginPath();
        context.ellipse(px, y + barH + 18, 8, 10, 0, 0, Math.PI * 2);
        context.fill();
      }
    }
    // Timer in the middle.
    circle(FIELD.width / 2, y + barH / 2 + 2, 30, 'rgba(0, 0, 0, 0.55)');
    context.strokeStyle = PALETTE.trim ?? '#f2c94c';
    context.lineWidth = 3;
    context.beginPath();
    context.arc(FIELD.width / 2, y + barH / 2 + 2, 30, 0, Math.PI * 2);
    context.stroke();
    const seconds = Math.max(0, Math.ceil(match.timer));
    text(String(seconds), FIELD.width / 2, y + barH / 2 + 11, 28, PALETTE.text, 'center', 800);
    // Festival meter under each health bar.
    for (let i = 0; i < 2; i += 1) {
      const f = match.fighters[i];
      const mx = i === 0 ? leftX : rightX + barW - 300;
      const my = y + barH + 36;
      context.fillStyle = 'rgba(0, 0, 0, 0.55)';
      context.fillRect(mx - 2, my - 2, 304, 12);
      const ready = f.meter >= 100;
      context.fillStyle = ready ? PALETTE.meterReady : PALETTE.meter;
      context.fillRect(mx, my, 300 * (f.meter / 100), 8);
      if (ready) {
        const pulse = 0.6 + 0.4 * Math.sin(t * 6);
        context.globalAlpha = pulse;
        text('FLARE READY — press HEAVY', mx + 150, my + 28, 15, PALETTE.meterReady, 'center', 700);
        context.globalAlpha = 1;
      } else {
        text(`LANTERN ${Math.floor(f.meter)}`, mx + 150, my + 28, 13, PALETTE.muted, 'center', 600);
      }
    }
  }

  function drawAnnouncement(match) {
    const cx = FIELD.width / 2;
    if (match.phase === PHASE_INTRO) {
      const showFight = match.phaseT > 1.0;
      const label = showFight ? 'FIGHT!' : `ROUND ${match.round}`;
      const scale = showFight ? 1 + 0.25 * Math.max(0, 1 - (match.phaseT - 1.0) * 4) : 1;
      context.save();
      context.translate(cx, 300);
      context.scale(scale, scale);
      text(label, 0, 0, showFight ? 84 : 64, showFight ? '#ffd479' : PALETTE.text, 'center', 900);
      context.restore();
      if (!showFight) text('First to 2 rounds takes the duel', cx, 340, 20, PALETTE.muted, 'center');
      return;
    }
    if (match.phase === PHASE_ROUND_END) {
      const big = match.roundWinner !== null;
      const label = match.timeoutDraw ? 'DRAW' : match.timer <= 0 && match.roundWinner !== null && match.fighters[match.roundWinner].hp > 0 && match.fighters[1 - match.roundWinner].hp > 0 ? 'TIME UP' : 'K.O.!';
      const scale = 1 + 0.3 * Math.max(0, 1 - match.phaseT * 3);
      context.save();
      context.translate(cx, 280);
      context.scale(scale, scale);
      text(label, 0, 0, 96, label === 'K.O.!' ? PALETTE.ko : '#ffd479', 'center', 900);
      context.restore();
      if (big) {
        const name = match.fighters[match.roundWinner].def.name;
        text(`${name} takes round ${match.round}`, cx, 330, 26, PALETTE.text, 'center', 700);
      } else if (match.timeoutDraw) {
        text('Even health — the round is fought again', cx, 330, 22, PALETTE.text, 'center');
      }
      return;
    }
    if (match.phase === PHASE_MATCH_END) {
      const winner = match.fighters[match.winner];
      text('WINNER', cx, 250, 40, PALETTE.muted, 'center', 800);
      text(winner.def.name, cx, 330, 88, winner.def.main, 'center', 900);
      text(winner.def.title, cx, 372, 22, PALETTE.text, 'center');
      text('R rematch   ·   Q back to title', cx, 420, 20, PALETTE.muted, 'center');
    }
  }

  function drawTitle(view) {
    const t = view.time;
    context.fillStyle = 'rgba(10, 6, 20, 0.45)';
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    text('LANTERN DUEL', FIELD.width / 2, 190, 92, '#ffe9b8', 'center', 900);
    text('KALA  ·  the Ember Keeper      —      NARA  ·  the Tide Dancer', FIELD.width / 2, 232, 22, PALETTE.text, 'center', 600);
    text('Two fighters. One skybridge. First to two rounds.', FIELD.width / 2, 264, 20, PALETTE.muted, 'center');
    const modeY = 320;
    const modes = ['2 PLAYERS — share the keyboard', 'VS CPU — fight Nara, the machine'];
    for (let i = 0; i < 2; i += 1) {
      const selected = (view.cpu ? 1 : 0) === i;
      const y = modeY + i * 44;
      if (selected) {
        context.fillStyle = 'rgba(255, 179, 71, 0.16)';
        context.fillRect(FIELD.width / 2 - 260, y - 28, 520, 38);
        text('▶', FIELD.width / 2 - 240, y, 20, PALETTE.lanternGlow, 'left', 800);
      }
      text(modes[i], FIELD.width / 2, y, 22, selected ? '#ffe9b8' : PALETTE.muted, 'center', selected ? 800 : 400);
    }
    text('Press ENTER or click to start  ·  C switches mode', FIELD.width / 2, 440, 20, PALETTE.text, 'center', 700);
    const c1 = 'P1  A/D move · W jump · S crouch · F jab · G sweep · H heavy · T lantern spark';
    const c2 = "P2  ←/→ move · ↑ jump · ↓ crouch · , jab · . sweep · / heavy · ' lantern spark";
    text(c1, FIELD.width / 2, 500, 18, PALETTE.muted, 'center');
    text(c2, FIELD.width / 2, 526, 18, PALETTE.muted, 'center');
    text('Hold away from your foe to block — crouch-block stops sweeps, standing block stops overheads.', FIELD.width / 2, 560, 17, PALETTE.muted, 'center');
    text('A full lantern meter turns your next HEAVY into a Festival Flare.', FIELD.width / 2, 586, 17, PALETTE.muted, 'center');
    if (view.tally) {
      text(`Lifetime on this browser — KALA ${view.tally.kala} · NARA ${view.tally.nara}`, FIELD.width / 2, 640, 17, PALETTE.muted, 'center');
    }
    if (view.muted) text('Muted — M for sound', FIELD.width - 24, FIELD.height - 20, 15, PALETTE.muted, 'right');
  }

  function drawPaused() {
    context.fillStyle = 'rgba(10, 6, 20, 0.6)';
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    text('PAUSED', FIELD.width / 2, 330, 72, PALETTE.text, 'center', 900);
    text('P or Esc to resume  ·  Q back to title', FIELD.width / 2, 380, 22, PALETTE.muted, 'center');
  }

  function drawHint() {
    text("P1: A/D · W · S · F/G/H · T      P2: ←/→ · ↑ · ↓ · , . / · '      P pause · M mute", FIELD.width / 2, FIELD.height - 14, 15, 'rgba(184, 168, 200, 0.85)', 'center');
  }

  /** Paint one frame. `view` holds the match, the screen, the mode and the clock. */
  function draw(view) {
    const match = view.match;
    const t = view.time;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    const shakeX = match.shake > 0 ? (Math.random() - 0.5) * match.shake : 0;
    const shakeY = match.shake > 0 ? (Math.random() - 0.5) * match.shake : 0;
    context.setTransform(view.scale, 0, 0, view.scale, view.x + shakeX * view.scale, view.y + shakeY * view.scale);
    drawSky(t);
    drawCity(cityFar, FIELD.groundY - 120, PALETTE.cityFar);
    drawCity(cityNear, FIELD.groundY - 40, PALETTE.cityNear);
    drawBridge(t);
    drawEmbers(match);
    for (const f of match.fighters) drawFighter(f, t);
    drawProjectiles(match);
    drawParticles(match);
    if (view.screen === SCREEN_TITLE) {
      drawTitle(view);
    } else {
      drawHealthBars(match, t);
      drawAnnouncement(match);
      if (view.screen === SCREEN_PAUSED) drawPaused();
      else if (view.screen === SCREEN_PLAY) drawHint();
    }
    if (match.flash > 0) {
      context.fillStyle = `rgba(255, 240, 200, ${match.flash})`;
      context.fillRect(0, 0, FIELD.width, FIELD.height);
    }
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw };
}
