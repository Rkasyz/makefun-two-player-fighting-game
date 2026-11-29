// Sound, synthesised live with WebAudio: no audio files, nothing fetched. Every effect is
// a short envelope over an oscillator or filtered noise, and the music is a slow pentatonic
// loop over a low drone. Everything is guarded: in a browser without audio (or before the
// first gesture) the calls simply do nothing, and the game never depends on sound.
export function createAudio() {
  let context = null;
  let master = null;
  let musicGain = null;
  let muted = false;
  let musicTimer = null;
  let nextNote = 0;
  let noteIndex = 0;

  /** A-minor pentatonic, drifting over a low A drone: the festival at dusk. */
  const MELODY = [440, 523.25, 587.33, 659.25, 783.99, 880, 783.99, 659.25, 587.33, 523.25, 440, 392];
  const MELODY_STEP = 0.42;

  function ensure() {
    if (context) return true;
    try {
      const Ctor = window.AudioContext ?? window.webkitAudioContext;
      if (!Ctor) return false;
      context = new Ctor();
      master = context.createGain();
      master.gain.value = muted ? 0 : 0.5;
      master.connect(context.destination);
      musicGain = context.createGain();
      musicGain.gain.value = 0.12;
      musicGain.connect(master);
      return true;
    } catch {
      return false;
    }
  }

  function resume() {
    if (ensure() && context.state === 'suspended') context.resume().catch(() => {});
  }

  function tone(freq, dur, type, vol, slideTo) {
    if (!ensure()) return;
    try {
      const now = context.currentTime;
      const osc = context.createOscillator();
      const gain = context.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), now + dur);
      gain.gain.setValueAtTime(vol, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      osc.connect(gain);
      gain.connect(master);
      osc.start(now);
      osc.stop(now + dur + 0.02);
    } catch {
      // Sound is garnish; a failed note never stops the game.
    }
  }

  function noise(dur, vol, filterFreq, slideTo) {
    if (!ensure()) return;
    try {
      const now = context.currentTime;
      const length = Math.max(1, Math.floor(context.sampleRate * dur));
      const buffer = context.createBuffer(1, length, context.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
      const src = context.createBufferSource();
      src.buffer = buffer;
      const filter = context.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(filterFreq, now);
      if (slideTo) filter.frequency.exponentialRampToValueAtTime(Math.max(40, slideTo), now + dur);
      filter.Q.value = 1.1;
      const gain = context.createGain();
      gain.gain.setValueAtTime(vol, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(master);
      src.start(now);
    } catch {
      // Sound is garnish.
    }
  }

  function startMusic() {
    if (!ensure() || musicTimer !== null) return;
    try {
      nextNote = context.currentTime + 0.1;
      noteIndex = 0;
      const drone = context.createOscillator();
      const droneGain = context.createGain();
      drone.type = 'sine';
      drone.frequency.value = 110;
      droneGain.gain.value = 0.05;
      drone.connect(droneGain);
      droneGain.connect(musicGain);
      drone.start();
      musicTimer = window.setInterval(() => {
        if (!context || context.state !== 'running') return;
        while (nextNote < context.currentTime + 0.25) {
          const freq = MELODY[noteIndex % MELODY.length];
          noteIndex += 1;
          const osc = context.createOscillator();
          const gain = context.createGain();
          osc.type = 'triangle';
          osc.frequency.value = freq;
          gain.gain.setValueAtTime(0, nextNote);
          gain.gain.linearRampToValueAtTime(0.5, nextNote + 0.02);
          gain.gain.exponentialRampToValueAtTime(0.0001, nextNote + MELODY_STEP * 1.8);
          osc.connect(gain);
          gain.connect(musicGain);
          osc.start(nextNote);
          osc.stop(nextNote + MELODY_STEP * 2);
          nextNote += MELODY_STEP;
        }
      }, 120);
    } catch {
      // Music is garnish.
    }
  }

  return {
    /** Call on the first key or pointer press: browsers unlock audio on a gesture. */
    unlock() {
      resume();
      startMusic();
    },
    hit() {
      noise(0.09, 0.5, 900, 300);
      tone(180, 0.1, 'sine', 0.5, 70);
    },
    heavy() {
      noise(0.14, 0.65, 600, 180);
      tone(120, 0.16, 'sine', 0.65, 45);
    },
    block() {
      tone(1250, 0.06, 'square', 0.16, 900);
      noise(0.05, 0.2, 3200, 2400);
    },
    spark() {
      noise(0.22, 0.35, 1400, 3200);
    },
    flare() {
      tone(220, 0.5, 'sawtooth', 0.3, 880);
      noise(0.4, 0.5, 800, 3600);
      tone(110, 0.5, 'sine', 0.5, 55);
    },
    jump() {
      tone(300, 0.12, 'sine', 0.18, 520);
    },
    land() {
      noise(0.06, 0.18, 300, 140);
    },
    bell() {
      tone(880, 0.7, 'sine', 0.35);
      tone(1318.5, 0.5, 'sine', 0.18);
    },
    ko() {
      tone(98, 1.1, 'sine', 0.6, 49);
      tone(147, 0.9, 'sine', 0.3, 73.5);
      noise(0.5, 0.4, 400, 90);
    },
    click() {
      tone(660, 0.05, 'square', 0.12);
    },
    toggleMute() {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 0.5;
      return muted;
    },
    isMuted() {
      return muted;
    },
  };
}
