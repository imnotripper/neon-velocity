// Synthesised sound, WebAudio only — no audio files, no network. An engine
// hum that follows the car's speed, countdown beeps, a lap chime and a
// finish fanfare, plus a scrape hiss when the car kisses the wall. Audio
// starts on the first user gesture (browsers require one) and M mutes it.

export function createAudio() {
  let ctx = null;
  let engineOsc = null;
  let engineGain = null;
  let engineFilter = null;
  let muted = false;
  let noiseBuffer = null;

  function ensure() {
    if (ctx !== null) return ctx;
    const AC = window.AudioContext ?? window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    noiseBuffer = ctx.createBuffer(1, ctx.sampleRate * 0.5, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
    // Engine: a sawtooth through a low-pass filter, pitch follows speed.
    engineOsc = ctx.createOscillator();
    engineOsc.type = 'sawtooth';
    engineOsc.frequency.value = 55;
    engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 420;
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    engineOsc.connect(engineFilter);
    engineFilter.connect(engineGain);
    engineGain.connect(ctx.destination);
    engineOsc.start();
    return ctx;
  }

  function tone(freq, at, dur, type = 'sine', vol = 0.22) {
    if (!ensure() || muted) return;
    const t0 = ctx.currentTime + at;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(vol, t0 + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  return {
    /** Call from a user gesture; creates the context and resumes it. */
    unlock() {
      const c = ensure();
      if (c && c.state === 'suspended') c.resume();
    },
    /** Engine hum follows speed 0..1; silent when the race is not running. */
    engine(speedNorm, running) {
      if (muted) return;
      if (!ensure()) return;
      // A hidden tab gets no hum: the race pauses with the page anyway.
      const target = running && !document.hidden ? 0.05 + speedNorm * 0.075 : 0;
      engineGain.gain.setTargetAtTime(target, ctx.currentTime, 0.08);
      engineOsc.frequency.setTargetAtTime(52 + speedNorm * 165, ctx.currentTime, 0.06);
      engineFilter.frequency.setTargetAtTime(380 + speedNorm * 1500, ctx.currentTime, 0.1);
    },
    /** A short scrape hiss (wall contact). Throttled by the caller. */
    scrape() {
      if (!ensure() || muted) return;
      const t0 = ctx.currentTime;
      const src = ctx.createBufferSource();
      src.buffer = noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 2600;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.16, t0);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.14);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      src.start(t0);
      src.stop(t0 + 0.16);
    },
    beep(final = false) {
      tone(final ? 1320 : 880, 0, final ? 0.5 : 0.22, 'square', final ? 0.22 : 0.18);
    },
    lapChime() {
      tone(1046, 0, 0.16, 'sine', 0.2);
      tone(1568, 0.1, 0.28, 'sine', 0.2);
    },
    fanfare() {
      const notes = [523, 659, 784, 1046, 1318];
      notes.forEach((f, i) => tone(f, i * 0.13, 0.34, 'triangle', 0.2));
    },
    toggleMute() {
      muted = !muted;
      if (engineGain && ctx) engineGain.gain.setTargetAtTime(0, ctx.currentTime, 0.02);
      return muted;
    },
    isMuted() {
      return muted;
    },
  };
}
