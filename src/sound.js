// Engine, start-up and horn sounds for the delivery run. Each vehicle plays real recordings, cut into three clips
// in public/sounds by scripts/cut-sounds.mjs: its start, a short ride and its horn. If a clip cannot load, a voice
// made with Web Audio stands in. Nothing plays until a click (start or rev), which browsers require before sound.

/** The clips each vehicle has, as public/sounds/<vehicle>-<kind>.mp3. */
export const CLIP_KINDS = ['start', 'ride', 'horn'];

/**
 * Each vehicle's voice. `low` is the engine note from idle to cruise in Hz, `filter` how bright it gets,
 * `pulse` the put-put beat of a three-wheeler, `crank` how many turns the starter makes, `horn` its notes.
 * A chord horn sounds its notes together, like an air horn. Otherwise the notes beep one after another.
 */
// Pitched for small speakers: a phone or laptop barely plays anything under about 150 Hz, so the engine notes sit
// above that, and the deeper vehicles are told apart by a lower note and a darker filter rather than by sub-bass.
export const VOICES = {
  bike: { low: [96, 230], wave: 'sawtooth', rasp: 0.55, filter: [1500, 3800], pulse: 0, gain: 0.16, crank: 2, crankHz: 1150, horn: { notes: [1150, 1150], length: 0.12, gap: 0.08, chord: false } },
  trike: { low: [70, 150], wave: 'square', rasp: 0.45, filter: [1000, 2600], pulse: 9, gain: 0.18, crank: 3, crankHz: 950, horn: { notes: [620, 520], length: 0.18, gap: 0.06, chord: false } },
  mini: { low: [58, 128], wave: 'sawtooth', rasp: 0.45, filter: [850, 2200], pulse: 0, gain: 0.2, crank: 3, crankHz: 820, horn: { notes: [392, 330], length: 0.55, gap: 0, chord: true } },
  truck: { low: [44, 100], wave: 'sawtooth', rasp: 0.5, filter: [650, 1700], pulse: 0, gain: 0.22, crank: 4, crankHz: 700, horn: { notes: [233, 277], length: 0.9, gap: 0, chord: true } },
};

// Sound comes in short moments, never as a drone under the whole run: the start, the horn, and a tap on the phone.
export function createEngine() {
  let ctx = null;
  let noise = null;
  let engine = null;
  let voiceId = null;
  let voice = VOICES.mini;
  let muted = false;
  let startAt = 0;

  let out = null; // the made-up voice plays through a compressor, so it comes through loud on small speakers
  let direct = null; // the recordings are loudness matched already, so they skip it and keep their dynamics
  const files = new Map(); // vehicle id to a promise of its clips as raw bytes, or null if they could not load
  const decoded = new Map(); // vehicle id to a promise of its clips ready to play, or null
  const playing = new Set(); // clips sounding now, so mute and a newer sound can cut them
  let engineAsk = 0; // the newest start or ride wins: an older one still loading never plays over it

  /** Fetches a vehicle's clips ahead of time. Needs no audio context, so it can run before any click. */
  function fetchClips(id) {
    if (!files.has(id)) {
      const get = (kind) =>
        fetch(new URL(`sounds/${id}-${kind}.mp3`, document.baseURI)).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(r.status))));
      files.set(id, Promise.all(CLIP_KINDS.map(get)).catch(() => null));
    }
    return files.get(id);
  }

  function clips(id) {
    if (!decoded.has(id)) {
      decoded.set(
        id,
        fetchClips(id)
          .then((raw) => raw && Promise.all(raw.map((bytes) => ctx.decodeAudioData(bytes.slice(0)))))
          .then((list) => list && Object.fromEntries(CLIP_KINDS.map((kind, i) => [kind, list[i]])))
          .catch(() => null),
      );
    }
    return decoded.get(id);
  }

  function cut(item, fade = 0.06) {
    const t = ctx.currentTime;
    item.gain.gain.cancelScheduledValues(t);
    item.gain.gain.setTargetAtTime(0, t, fade / 3);
    item.src.stop(t + fade * 2);
    playing.delete(item);
  }

  /** Plays one of the vehicle's clips. A start or ride cuts the one before it; a horn plays over the engine. */
  function playClip(id, kind, fallback) {
    ready();
    const ask = kind === 'horn' ? 0 : ++engineAsk;
    clips(id).then((set) => {
      if (muted || (ask && ask !== engineAsk)) return;
      if (!set) return fallback();
      if (kind !== 'horn') for (const item of [...playing]) if (item.kind !== 'horn') cut(item);
      const src = ctx.createBufferSource();
      src.buffer = set[kind];
      const gain = ctx.createGain();
      src.connect(gain);
      gain.connect(direct);
      const item = { src, gain, kind };
      playing.add(item);
      src.onended = () => playing.delete(item);
      src.start();
    });
  }

  function ready() {
    if (!ctx) {
      ctx = new AudioContext();
      direct = ctx.createGain();
      direct.connect(ctx.destination);
      out = ctx.createDynamicsCompressor();
      out.threshold.value = -24;
      out.knee.value = 12;
      out.ratio.value = 6;
      out.attack.value = 0.003;
      out.release.value = 0.2;
      const loud = ctx.createGain();
      loud.gain.value = 1.6;
      out.connect(loud);
      loud.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') ctx.resume();
  }

  function build(v) {
    const master = ctx.createGain();
    master.gain.value = 0;
    master.connect(out);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = v.filter[0];
    filter.connect(master);
    // The beat of a three-wheeler: the level swings with a slow oscillator.
    const amp = ctx.createGain();
    amp.gain.value = v.pulse ? 0.6 : 1;
    amp.connect(filter);
    const low = ctx.createOscillator();
    low.type = v.wave;
    low.frequency.value = v.low[0];
    const high = ctx.createOscillator();
    high.type = 'square';
    high.frequency.value = v.low[0] * 2;
    const rasp = ctx.createGain();
    rasp.gain.value = v.rasp;
    low.connect(amp);
    high.connect(rasp);
    rasp.connect(amp);
    let lfo = null;
    if (v.pulse) {
      lfo = ctx.createOscillator();
      lfo.frequency.value = v.pulse;
      const depth = ctx.createGain();
      depth.gain.value = 0.4;
      lfo.connect(depth);
      depth.connect(amp.gain);
      lfo.start();
    }
    low.start();
    high.start();
    return {
      master,
      filter,
      low,
      high,
      lfo,
      stop() {
        const t = ctx.currentTime;
        master.gain.setTargetAtTime(0, t, 0.05);
        for (const o of [low, high, lfo]) o?.stop(t + 0.3);
        setTimeout(() => master.disconnect(), 400);
      },
    };
  }

  /** Switches the engine to this vehicle's voice. */
  function use(id) {
    if (engine && voiceId === id) return;
    engine?.stop();
    voiceId = id;
    voice = VOICES[id] ?? VOICES.mini;
    engine = build(voice);
  }

  /**
   * A short ride, about three and a half seconds from `at`: the engine catches with a blip, settles, pulls away,
   * drops a little as it shifts gear, pulls again and fades off down the road.
   */
  function pass(at) {
    const [lo, hi] = voice.low;
    const revs = [[0, 0], [0.12, 0.3], [0.4, 0.08], [1.0, 0.8], [1.12, 0.42], [2.1, 0.95], [2.7, 0.9], [3.5, 0.6]];
    const level = [[0, 0], [0.05, 1], [2.7, 1], [3.5, 0]];
    const play = (param, keys, map) => {
      param.cancelScheduledValues(ctx.currentTime);
      param.setValueAtTime(param.value, ctx.currentTime);
      param.setValueAtTime(map(keys[0][1]), at);
      for (const [dt, v] of keys.slice(1)) param.linearRampToValueAtTime(map(v), at + dt);
    };
    play(engine.master.gain, level, (v) => v * voice.gain);
    play(engine.low.frequency, revs, (s) => lo + (hi - lo) * s);
    play(engine.high.frequency, revs, (s) => (lo + (hi - lo) * s) * 2);
    play(engine.filter.frequency, revs, (s) => voice.filter[0] + (voice.filter[1] - voice.filter[0]) * s);
    if (engine.lfo) play(engine.lfo.frequency, revs, (s) => voice.pulse * (1 + s));
  }

  /**
   * The starter turning over: the electric whine of the starter motor under a chug for each turn of the engine,
   * then the engine catches. Pitched where small speakers can play it.
   */
  function crank(count, hz) {
    if (!noise) {
      noise = ctx.createBuffer(1, Math.round(ctx.sampleRate * 0.2), ctx.sampleRate);
      const data = noise.getChannelData(0);
      for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
    }
    const t = ctx.currentTime;
    const turn = 0.16;
    const end = t + count * turn;
    // The starter motor: a whine that climbs as it spins up, for as long as it cranks.
    const whine = ctx.createOscillator();
    whine.type = 'sawtooth';
    whine.frequency.setValueAtTime(hz * 0.3, t);
    whine.frequency.linearRampToValueAtTime(hz * 0.45, end);
    const whineTone = ctx.createBiquadFilter();
    whineTone.type = 'bandpass';
    whineTone.frequency.value = hz;
    whineTone.Q.value = 2;
    const whineGain = ctx.createGain();
    whineGain.gain.setValueAtTime(0.0001, t);
    whineGain.gain.exponentialRampToValueAtTime(0.12, t + 0.04);
    whineGain.gain.setValueAtTime(0.12, end - 0.03);
    whineGain.gain.exponentialRampToValueAtTime(0.0001, end + 0.05);
    whine.connect(whineTone);
    whineTone.connect(whineGain);
    whineGain.connect(out);
    whine.start(t);
    whine.stop(end + 0.1);
    // A chug for each compression stroke the starter pushes through.
    for (let i = 0; i < count; i += 1) {
      const at = t + i * turn;
      const src = ctx.createBufferSource();
      src.buffer = noise;
      const band = ctx.createBiquadFilter();
      band.type = 'bandpass';
      band.frequency.value = hz * (0.55 + i * 0.05);
      band.Q.value = 1.2;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, at);
      g.gain.exponentialRampToValueAtTime(0.7, at + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, at + turn * 0.8);
      src.connect(band);
      band.connect(g);
      g.connect(out);
      src.start(at);
      src.stop(at + turn);
    }
    startAt = end;
  }

  /** The made-up horn, for when the recording cannot load. */
  function synthHorn(id) {
    const h = (VOICES[id] ?? VOICES.mini).horn;
    const t = ctx.currentTime;
    h.notes.forEach((hz, i) => {
      const at = h.chord ? t : t + i * (h.length + h.gap);
      const o = ctx.createOscillator();
      const tone = ctx.createBiquadFilter();
      const g = ctx.createGain();
      o.type = h.chord ? 'sawtooth' : 'square';
      o.frequency.value = hz;
      tone.type = 'lowpass';
      tone.frequency.value = 2200;
      g.gain.setValueAtTime(0.0001, at);
      g.gain.exponentialRampToValueAtTime(h.chord ? 0.09 : 0.07, at + 0.02);
      g.gain.setValueAtTime(h.chord ? 0.09 : 0.07, at + h.length - 0.05);
      g.gain.exponentialRampToValueAtTime(0.0001, at + h.length);
      o.connect(tone);
      tone.connect(g);
      g.connect(out);
      o.start(at);
      o.stop(at + h.length + 0.05);
    });
  }

  return {
    get muted() {
      return muted;
    },
    /** Fetches a vehicle's clips before they are needed, so the first sound starts without a wait. */
    preload(id) {
      fetchClips(id);
    },
    /** From the Deliver click: the vehicle's starter turns, the engine catches and it pulls away. */
    start(id) {
      if (muted) return;
      playClip(id, 'start', () => {
        use(id);
        crank(voice.crank, voice.crankHz);
        pass(startAt);
      });
    },
    /** The vehicle's horn, on arrival. */
    horn(id) {
      if (muted) return;
      playClip(id, 'horn', () => synthHorn(id));
    },
    /** The phone's notification sound: two soft rising notes, when the delivery is complete. */
    ping() {
      if (muted) return;
      ready();
      const t = ctx.currentTime;
      [880, 1320].forEach((hz, i) => {
        const at = t + i * 0.12;
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = 'sine';
        o.frequency.value = hz;
        g.gain.setValueAtTime(0.0001, at);
        g.gain.exponentialRampToValueAtTime(0.25, at + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, at + 0.35);
        o.connect(g);
        g.connect(out);
        o.start(at);
        o.stop(at + 0.4);
      });
    },
    /** A tap on the phone: the vehicle goes by. */
    rev(id) {
      if (muted) return;
      playClip(id, 'ride', () => {
        use(id);
        pass(ctx.currentTime);
      });
    },
    toggleMute() {
      muted = !muted;
      // Muting cuts a sound that is playing.
      if (muted && ctx) {
        for (const item of [...playing]) cut(item, 0.03);
        if (engine) {
          engine.master.gain.cancelScheduledValues(ctx.currentTime);
          engine.master.gain.setTargetAtTime(0, ctx.currentTime, 0.03);
        }
      }
      return muted;
    },
  };
}
