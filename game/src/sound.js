// All sound is synthesised with WebAudio: no audio files, nothing fetched, nothing copied.
// A kick is a low thump, the whistle is two square tones, a goal is a rising cheer of
// filtered noise, a perfect trap is a bright blip and a missed trap is a dull buzz.

export function createSound() {
  let context = null;
  let muted = false;
  let noiseBuffer = null;

  function ac() {
    if (context) return context;
    try {
      const Ctor = window.AudioContext || window.webkitAudioContext;
      if (!Ctor) return null;
      context = new Ctor();
      const length = context.sampleRate;
      noiseBuffer = context.createBuffer(1, length, context.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
    } catch {
      context = null;
    }
    return context;
  }

  function tone(freq, dur, type, gain, when) {
    const ctx = ac();
    if (!ctx || muted) return;
    try {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = type;
      osc.frequency.value = freq;
      g.gain.setValueAtTime(gain, ctx.currentTime + (when || 0));
      g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + (when || 0) + dur);
      osc.connect(g).connect(ctx.destination);
      osc.start(ctx.currentTime + (when || 0));
      osc.stop(ctx.currentTime + (when || 0) + dur + 0.05);
    } catch { /* sound is decoration: never break the game */ }
  }

  function noise(dur, filterFreq, gain, when) {
    const ctx = ac();
    if (!ctx || muted || !noiseBuffer) return;
    try {
      const src = ctx.createBufferSource();
      src.buffer = noiseBuffer;
      src.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = filterFreq;
      filter.Q.value = 0.8;
      const g = ctx.createGain();
      const t0 = ctx.currentTime + (when || 0);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(gain, t0 + 0.08);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
      src.connect(filter).connect(g).connect(ctx.destination);
      src.start(t0);
      src.stop(t0 + dur + 0.05);
    } catch { /* sound is decoration */ }
  }

  return {
    /** Call from the first user gesture so the context is allowed to start. */
    unlock() { ac(); },
    toggleMute() {
      muted = !muted;
      return muted;
    },
    isMuted() { return muted; },
    kick() { tone(110, 0.09, 'sine', 0.5); noise(0.06, 900, 0.25); },
    pass() { tone(180, 0.06, 'sine', 0.3); },
    perfect() { tone(880, 0.08, 'sine', 0.35); tone(1318, 0.12, 'sine', 0.3, 0.07); },
    miss() { tone(140, 0.18, 'sawtooth', 0.22); },
    tackle() { noise(0.12, 500, 0.3); tone(90, 0.1, 'sine', 0.4); },
    whistle(kind) {
      if (kind === 'goal') { tone(2200, 0.35, 'square', 0.12); tone(2200, 0.5, 'square', 0.12, 0.45); }
      else if (kind === 'fulltime') { tone(2200, 0.3, 'square', 0.12); tone(2200, 0.3, 'square', 0.12, 0.4); tone(2200, 0.8, 'square', 0.12, 0.8); }
      else tone(2200, 0.25, 'square', 0.12);
    },
    cheer() { noise(1.4, 1100, 0.4); tone(523, 0.5, 'sine', 0.12, 0.05); tone(659, 0.5, 'sine', 0.12, 0.15); },
    click() { tone(660, 0.05, 'sine', 0.2); },
  };
}
