// NEON VELOCITY — synthesized sound, Web Audio API only.
// No audio files: the engine hum is two detuned oscillators whose pitch
// follows speed, the countdown is sine beeps, wall scrapes are filtered
// noise, and the finish is a short three-note phrase. Everything is created
// lazily on the first user gesture (browsers block audio before that) and
// M toggles a master mute. Safe to load in Node: without a window it no-ops.
var NV = globalThis.NV || (globalThis.NV = {});

NV.createAudio = function () {
  var audio = {
    muted: false,
    started: false,
    _ctx: null,
    _master: null,
    _engine: null,
    _engineGain: null,
    _noiseBuf: null
  };

  function ctx() {
    if (audio._ctx) {
      // A suspended context (autoplay policy) resumes on the next sound.
      if (audio._ctx.state === 'suspended') audio._ctx.resume();
      return audio._ctx;
    }
    if (typeof window === 'undefined') return null;
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    audio._ctx = new AC();
    audio._master = audio._ctx.createGain();
    audio._master.gain.value = audio.muted ? 0 : 0.9;
    audio._master.connect(audio._ctx.destination);
    // One second of white noise, reused for every scrape.
    var len = audio._ctx.sampleRate;
    audio._noiseBuf = audio._ctx.createBuffer(1, len, audio._ctx.sampleRate);
    var data = audio._noiseBuf.getChannelData(0);
    for (var i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    return audio._ctx;
  }

  audio.unlock = function () {
    var c = ctx();
    if (!c) return;
    if (c.state === 'suspended') c.resume();
    if (audio.started) return;
    audio.started = true;
    // Engine: a sawtooth plus a square one octave up, quiet, always on.
    var osc1 = c.createOscillator(), osc2 = c.createOscillator();
    osc1.type = 'sawtooth'; osc2.type = 'square';
    osc1.frequency.value = 55; osc2.frequency.value = 110;
    audio._engineGain = c.createGain();
    audio._engineGain.gain.value = 0;
    var low = c.createBiquadFilter();
    low.type = 'lowpass'; low.frequency.value = 900;
    osc1.connect(low); osc2.connect(low);
    low.connect(audio._engineGain);
    audio._engineGain.connect(audio._master);
    osc1.start(); osc2.start();
    audio._osc1 = osc1; audio._osc2 = osc2;
  };

  // Called every frame while racing: pitch + volume follow speed.
  audio.engine = function (speedRatio, racing) {
    if (!audio._ctx || !audio._osc1) return;
    var t = audio._ctx.currentTime;
    var f = 52 + speedRatio * 175;
    audio._osc1.frequency.setTargetAtTime(f, t, 0.06);
    audio._osc2.frequency.setTargetAtTime(f * 2.02, t, 0.06);
    var g = racing ? 0.028 + speedRatio * 0.05 : 0;
    audio._engineGain.gain.setTargetAtTime(g, t, 0.1);
  };

  function beep(freq, dur, vol, when) {
    var c = ctx();
    if (!c) return;
    var t = c.currentTime + (when || 0);
    var o = c.createOscillator(), g = c.createGain();
    o.type = 'sine'; o.frequency.value = freq;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(audio._master);
    o.start(t); o.stop(t + dur + 0.05);
  }

  audio.countBeep = function () { beep(740, 0.16, 0.22, 0); };
  audio.goBeep = function () { beep(1180, 0.42, 0.28, 0); };
  audio.finishJingle = function () {
    beep(523, 0.18, 0.22, 0);
    beep(659, 0.18, 0.22, 0.16);
    beep(784, 0.4, 0.26, 0.32);
  };

  // Short burst of band-passed noise while the car scrapes the wall.
  audio.scrape = function (strength) {
    var c = ctx();
    if (!c || strength <= 0) return;
    var now = c.currentTime;
    if (audio._lastScrape && now - audio._lastScrape < 0.07) return;
    audio._lastScrape = now;
    var src = c.createBufferSource();
    src.buffer = audio._noiseBuf;
    var bp = c.createBiquadFilter();
    bp.type = 'bandpass'; bp.frequency.value = 2400; bp.Q.value = 0.8;
    var g = c.createGain();
    g.gain.setValueAtTime(0.14 * strength, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    src.connect(bp); bp.connect(g); g.connect(audio._master);
    src.start(now, Math.random() * 0.5, 0.1);
  };

  audio.toggleMute = function () {
    audio.muted = !audio.muted;
    if (audio._master) audio._master.gain.value = audio.muted ? 0 : 0.9;
    return audio.muted;
  };

  return audio;
};
