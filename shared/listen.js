/**
 * Adi.listen({ word, soundsLike, seconds, signal }) -> Promise of
 *   'match'   the word, or something close enough for a small child
 *   'other'   speech, but not the word
 *   'silent'  nothing heard
 *   'blocked' no microphone or permission refused
 *
 * Uses the browser's speech recognition. Where that is missing or offline it only
 * measures loudness, and any clear voice counts as a match.
 * The browser may send recognition audio to its vendor; nothing is stored by this app.
 */
(() => {
  'use strict';

  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  const FALL_BACK = Symbol('no usable recognition');
  let useWords = Boolean(Recognition);

  /** Edit distance, for "pid" -> "pig". */
  function distance(a, b) {
    let row = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      const next = [i];
      for (let j = 1; j <= b.length; j++) next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      row = next;
    }
    return row[b.length];
  }

  function closeEnough(heard, word, soundsLike) {
    const targets = [word, ...soundsLike].map((w) => w.toLowerCase());
    return heard.toLowerCase().split(/[^a-z]+/).filter(Boolean).some((w) =>
      targets.includes(w) || (w[0] === targets[0][0] || w.length > 3) && distance(w, targets[0]) <= (targets[0].length > 4 ? 2 : 1));
  }

  function byWords({ word, soundsLike, seconds, signal }) {
    return new Promise((resolve) => {
      const rec = new Recognition();
      Object.assign(rec, { lang: 'en-US', interimResults: true, maxAlternatives: 10, continuous: false });
      let heard = false, timer = 0;
      const finish = (result) => {
        clearTimeout(timer); signal?.removeEventListener('abort', stop);
        rec.onresult = rec.onend = rec.onerror = rec.onstart = null;
        try { rec.abort(); } catch { /* already stopped */ }
        resolve(result);
      };
      const stop = () => finish('silent');
      signal?.addEventListener('abort', stop);
      timer = setTimeout(() => finish(FALL_BACK), 15000);     // never started: leave time for the permission prompt
      rec.onstart = () => { clearTimeout(timer); timer = setTimeout(() => finish(heard ? 'other' : 'silent'), seconds * 1000); };
      rec.onresult = (e) => {
        heard = true;
        for (const result of e.results) for (const alt of result) if (closeEnough(alt.transcript, word, soundsLike)) { finish('match'); return; }
      };
      rec.onerror = ({ error }) => {
        if (error === 'no-speech' || error === 'aborted') finish('silent');
        else if (error === 'not-allowed') finish('blocked');
        else finish(FALL_BACK);
      };
      rec.onend = () => finish(heard ? 'other' : 'silent');
      try { rec.start(); } catch { finish(FALL_BACK); }
    });
  }

  async function byLoudness({ seconds, signal }) {
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); } catch { return 'blocked'; }
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    try {
      // Before the first tap resume() can wait forever; 'blocked' makes the game ask for one.
      await Promise.race([ctx.resume(), new Promise((r) => setTimeout(r, 600))]);
      if (ctx.state !== 'running') return 'blocked';
      const meter = ctx.createAnalyser(), data = new Float32Array(1024);
      meter.fftSize = 1024;
      ctx.createMediaStreamSource(stream).connect(meter);
      let floor = 0.01, voiced = 0;
      for (let t = 0; t < seconds * 1000 && !signal?.aborted; t += 50) {
        await new Promise((r) => setTimeout(r, 50));
        meter.getFloatTimeDomainData(data);
        const level = Math.sqrt(data.reduce((sum, v) => sum + v * v, 0) / data.length);
        if (t < 250) floor = Math.min(0.03, Math.max(floor, level));   // room noise
        else voiced = level > Math.max(0.025, floor * 2.5) ? voiced + 50 : Math.max(0, voiced - 25);
        if (voiced >= 200) return 'match';
      }
      return 'silent';
    } finally {
      stream.getTracks().forEach((t) => t.stop());
      ctx.close();
    }
  }

  window.Adi.listen = async ({ word, soundsLike = [], seconds = 6, signal } = {}) => {
    // Safari mutes the microphone while the page is marked as playback only.
    const session = navigator.audioSession;
    if (session) session.type = 'play-and-record';
    try {
      if (useWords && navigator.onLine) {
        const result = await byWords({ word, soundsLike, seconds, signal });
        if (result !== FALL_BACK) return result;
        useWords = false;
      }
      if (signal?.aborted) return 'silent';
      return await byLoudness({ seconds, signal });
    } finally {
      if (session) session.type = 'playback';
    }
  };
})();
