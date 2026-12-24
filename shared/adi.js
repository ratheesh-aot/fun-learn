/**
 * Shared by every game: Adi's profile, his face, sound effects and speech.
 * Classic script (not a module) so games also run by double-clicking the HTML file.
 */
(() => {
  'use strict';

  const KEYS = { face: 'adi.face', muted: 'adi.muted' };
  const INK = '#3b2a26';
  const SKIN = '#b9784a';

  // localStorage throws in some private/file contexts; games must still run.
  const store = {
    get(key) { try { return localStorage.getItem(key); } catch { return null; } },
    set(key, value) {
      try {
        if (value === null) localStorage.removeItem(key);
        else localStorage.setItem(key, value);
        return true;
      } catch { return false; }
    },
  };

  /* ---------- Face ---------- */

  /** Outline shared by the photo cut-out and the drawn face. Centre 0,0; about 1.24 x 1.44 units. */
  function facePath(c) {
    c.beginPath();
    c.moveTo(0, -0.72);
    c.bezierCurveTo(0.44, -0.72, 0.64, -0.42, 0.62, -0.04);
    c.bezierCurveTo(0.6, 0.38, 0.32, 0.72, 0, 0.72);
    c.bezierCurveTo(-0.32, 0.72, -0.6, 0.38, -0.62, -0.04);
    c.bezierCurveTo(-0.64, -0.42, -0.44, -0.72, 0, -0.72);
    c.closePath();
  }

  function drawCartoonFace(c, { mood = 'smile' } = {}) {
    c.lineWidth = 0.07; c.lineJoin = c.lineCap = 'round'; c.strokeStyle = INK;
    c.fillStyle = SKIN;
    for (const s of [-1, 1]) { c.beginPath(); c.ellipse(s * 0.62, 0.06, 0.13, 0.17, 0, 0, 7); c.fill(); c.stroke(); }
    facePath(c); c.fill(); c.stroke();

    c.fillStyle = '#231a1c';
    c.beginPath();
    c.moveTo(-0.66, -0.08);
    c.bezierCurveTo(-0.78, -0.62, -0.42, -0.94, 0.02, -0.9);
    c.bezierCurveTo(0.5, -0.94, 0.76, -0.56, 0.65, -0.06);
    c.bezierCurveTo(0.58, -0.2, 0.55, -0.3, 0.46, -0.38);
    c.bezierCurveTo(0.2, -0.28, -0.12, -0.3, -0.28, -0.46);
    c.bezierCurveTo(-0.4, -0.34, -0.55, -0.26, -0.66, -0.08);
    c.fill(); c.stroke();

    c.fillStyle = 'rgba(214,84,72,.35)';
    for (const s of [-1, 1]) { c.beginPath(); c.ellipse(s * 0.38, 0.24, 0.12, 0.08, 0, 0, 7); c.fill(); }

    for (const s of [-1, 1]) {
      c.fillStyle = INK; c.beginPath(); c.ellipse(s * 0.24, 0.02, 0.075, 0.105, 0, 0, 7); c.fill();
      c.fillStyle = '#fff'; c.beginPath(); c.arc(s * 0.24 + 0.025, -0.02, 0.028, 0, 7); c.fill();
    }
    c.lineWidth = 0.05;
    c.beginPath(); c.arc(0, 0.15, 0.05, 0.2, 2.9); c.stroke();
    if (mood === 'wow') {
      c.fillStyle = '#8c2f35';
      c.beginPath(); c.moveTo(-0.2, 0.3); c.quadraticCurveTo(0, 0.34, 0.2, 0.3);
      c.quadraticCurveTo(0.16, 0.58, 0, 0.58); c.quadraticCurveTo(-0.16, 0.58, -0.2, 0.3);
      c.fill(); c.stroke();
    } else {
      c.beginPath(); c.arc(0, 0.24, 0.2, 0.35, Math.PI - 0.35); c.stroke();
    }
  }

  /** `img` is the square crop saved by the photo editor (see index.html). */
  function drawPhotoFace(c, img) {
    c.save(); facePath(c); c.clip();
    c.drawImage(img, -0.76, -0.76, 1.52, 1.52);
    c.restore();
    c.lineJoin = 'round';
    c.lineWidth = 0.07; c.strokeStyle = INK; facePath(c); c.stroke();
  }

  /** Resolves to the saved photo as an Image, or null. */
  function loadPhoto() {
    const src = store.get(KEYS.face);
    if (!src) return Promise.resolve(null);
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = src;
    });
  }

  /* ---------- Sound ---------- */

  /** The two volume knobs. Effects are balanced against the recorded voice at these values. */
  const VOICE_LEVEL = 0.65, EFFECTS_LEVEL = 1;

  let ctx = null, voiceOut = null, effectsOut = null;
  let muted = store.get(KEYS.muted) === '1';

  /** Call from inside a user gesture: browsers block audio until then. */
  function unlock() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!ctx && AC) {
      ctx = new AC();
      // Everything meets at a limiter, so an effect on top of the voice never distorts.
      const limiter = ctx.createDynamicsCompressor();
      Object.entries({ threshold: -5, knee: 4, ratio: 14, attack: 0.003, release: 0.12 }).forEach(([k, v]) => { limiter[k].value = v; });
      limiter.connect(ctx.destination);
      voiceOut = ctx.createGain(); voiceOut.gain.value = VOICE_LEVEL; voiceOut.connect(limiter);
      effectsOut = ctx.createGain(); effectsOut.gain.value = EFFECTS_LEVEL; effectsOut.connect(limiter);
    }
    if (ctx && ctx.state !== 'running') ctx.resume();
    // iPad: keep playing when the ring/silent switch is off (Safari 16.4+).
    if (navigator.audioSession) navigator.audioSession.type = 'playback';
  }

  function tone(freq, { at = 0, dur = 0.25, type = 'sine', gain = 0.18, to = freq } = {}) {
    if (!ctx || muted) return;
    const t = ctx.currentTime + at;
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    osc.frequency.exponentialRampToValueAtTime(to, t + dur);
    amp.gain.setValueAtTime(0.0001, t);
    amp.gain.exponentialRampToValueAtTime(gain, t + 0.015);
    amp.gain.setValueAtTime(gain, t + dur * 0.45);   // hold before fading, or small speakers lose it
    amp.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(amp).connect(effectsOut);
    osc.start(t); osc.stop(t + dur + 0.02);
  }

  const PENTATONIC = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];
  const note = (step) => 392 * 2 ** (PENTATONIC[step % PENTATONIC.length] / 12);

  /** High notes sound louder than low ones at the same gain. */
  const even = (step) => (note(0) / note(step)) ** 0.8;

  const sfx = {
    boing: () => tone(280, { to: 900, dur: 0.32, type: 'triangle', gain: 0.34 }),
    /** Each landing climbs the scale, so a run sounds like a tune. */
    land(step) {
      tone(220, { to: 90, dur: 0.16, type: 'triangle', gain: 0.4 });
      [0, 1, 2].forEach((i) => tone(note(step) * [1, 1.25, 1.5][i], { at: 0.05 + i * 0.07, dur: 0.4, gain: 0.14 * even(step) }));
    },
    /** Gentle "not that one": low and soft, never a buzzer. */
    oops() { tone(440, { to: 349, dur: 0.22, type: 'triangle', gain: 0.36 }); tone(330, { to: 262, at: 0.2, dur: 0.34, type: 'triangle', gain: 0.42 }); },
    snap() { tone(360, { to: 180, dur: 0.09, type: 'triangle', gain: 0.4 }); tone(784, { at: 0.06, dur: 0.22, gain: 0.2 }); },
    step: (n) => tone(note(n), { dur: 0.28, type: 'triangle', gain: 0.38 * even(n) }),
    pop: () => tone(620, { to: 1050, dur: 0.12, gain: 0.32 }),
    cheer: () => [0, 2, 4, 5, 7, 5, 7, 10].forEach((s, i) => tone(note(s), { at: i * 0.12, dur: 0.38, type: 'triangle', gain: 0.18 * even(s) })),
  };

  /* ---------- Speech ---------- */

  const synth = window.speechSynthesis;

  function pickVoice() {
    const english = synth.getVoices().filter((v) => /^en/i.test(v.lang));
    return english.find((v) => /natural|premium|enhanced|samantha|google/i.test(v.name))
      || english.find((v) => v.default) || english[0] || null;
  }

  /* Recorded lines, keyed by the exact text passed to say(). */
  const takes = new Map();   // text -> { buffers, next }
  let speaking = null;

  /** `clips`: { text: [base64 mp3, ...] }. Several takes of a line are played in turn. */
  function loadVoice(clips) {
    const Offline = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    if (!Offline) return Promise.resolve();
    const decoder = new Offline(1, 1, 44100);   // decodes before the first tap, unlike a live context
    const decode = (b64) => new Promise((ok, fail) => decoder.decodeAudioData(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)).buffer, ok, fail));
    return Promise.all(Object.entries(clips).map(async ([text, list]) => {
      const buffers = (await Promise.allSettled(list.map(decode))).flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []));
      if (buffers.length) takes.set(text, { buffers, next: 0 });
    }));
  }

  function hush() {
    synth?.cancel();
    if (speaking) { speaking.stop(); speaking = null; }
  }

  /**
   * Plays a recorded take if there is one, otherwise falls back to the browser's voice.
   * `delay` (seconds) lets an effect ring out first.
   * Resolves when the line ends or is cut off, so callers can chain lines or start listening.
   */
  function say(text, { rate = 0.85, pitch = 1.15, delay = 0 } = {}) {
    hush();
    if (muted) return Promise.resolve();
    const line = takes.get(text);
    if (line && ctx) {
      return new Promise((done) => {
        const src = ctx.createBufferSource();
        src.buffer = line.buffers[line.next++ % line.buffers.length];
        src.connect(voiceOut);
        src.onended = () => { if (speaking === src) speaking = null; done(); };
        src.start(ctx.currentTime + delay);
        speaking = src;
        setTimeout(done, (delay + src.buffer.duration) * 1000 + 500);   // a suspended context never fires onended
      });
    }
    if (!synth) return Promise.resolve();
    return new Promise((done) => {
      const u = new SpeechSynthesisUtterance(text);
      u.voice = pickVoice(); u.lang = u.voice?.lang || 'en-CA';
      u.rate = rate; u.pitch = pitch; u.volume = VOICE_LEVEL;
      u.onend = u.onerror = done;
      setTimeout(done, 1500 + text.length * 120);             // some browsers drop the end event
      synth.speak(u);
    });
  }

  window.Adi = {
    name: 'Adi', INK, SKIN, store,
    face: {
      facePath, drawCartoonFace, drawPhotoFace, loadPhoto,
      save: (dataUrl) => store.set(KEYS.face, dataUrl),
      clear: () => store.set(KEYS.face, null),
    },
    sound: {
      unlock, sfx, say, hush, loadVoice,
      get muted() { return muted; },
      set muted(v) {
        muted = v; store.set(KEYS.muted, v ? '1' : '0');
        if (v) hush();
      },
    },
  };
})();
