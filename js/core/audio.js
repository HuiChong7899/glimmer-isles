// All sound is synthesised with the Web Audio API: no audio files, no licensing questions.
// The music is an original tune played by a small step sequencer.

const N = (m) => 440 * Math.pow(2, (m - 69) / 12);

export class Audio {
  constructor() {
    this.ctx = null;
    this.vol = { music: 0.55, sfx: 0.8, muted: false };
    this.track = null; this.step = 0; this.nextT = 0;
  }

  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      const c = this.ctx;
      this.master = c.createGain(); this.master.connect(c.destination);
      const comp = c.createDynamicsCompressor(); comp.connect(this.master);
      this.musicG = c.createGain(); this.musicG.connect(comp);
      this.sfxG = c.createGain(); this.sfxG.connect(comp);
      // a short noise buffer for percussion and impacts
      const len = c.sampleRate * 0.5;
      this.noise = c.createBuffer(1, len, c.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.applyVolume();
      setInterval(() => this.schedule(), 25);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
  }

  applyVolume() {
    if (!this.ctx) return;
    const m = this.vol.muted ? 0 : 1, t = this.ctx.currentTime;
    this.musicG.gain.setTargetAtTime(this.vol.music * 0.5 * m, t, 0.05);
    this.sfxG.gain.setTargetAtTime(this.vol.sfx * m, t, 0.02);
  }

  // ---------- building blocks ----------
  tone({ type = 'square', f = 440, f2 = null, t = 0, dur = 0.15, vol = 0.2, attack = 0.005, dest, curve = 'exp', vib = 0 }) {
    const c = this.ctx; if (!c) return;
    const st = c.currentTime + t;
    const o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f, st);
    if (f2) curve === 'exp' ? o.frequency.exponentialRampToValueAtTime(f2, st + dur) : o.frequency.linearRampToValueAtTime(f2, st + dur);
    if (vib) {
      const l = c.createOscillator(), lg = c.createGain();
      l.frequency.value = 18; lg.gain.value = vib; l.connect(lg); lg.connect(o.frequency); l.start(st); l.stop(st + dur + 0.05);
    }
    g.gain.setValueAtTime(0.0001, st);
    g.gain.exponentialRampToValueAtTime(vol, st + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, st + dur);
    o.connect(g); g.connect(dest || this.sfxG);
    o.start(st); o.stop(st + dur + 0.02);
  }

  hiss({ t = 0, dur = 0.1, vol = 0.2, freq = 2000, q = 1, type = 'bandpass', f2 = null, dest }) {
    const c = this.ctx; if (!c) return;
    const st = c.currentTime + t;
    const s = c.createBufferSource(), fl = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise; fl.type = type; fl.frequency.setValueAtTime(freq, st); fl.Q.value = q;
    if (f2) fl.frequency.exponentialRampToValueAtTime(f2, st + dur);
    g.gain.setValueAtTime(vol, st); g.gain.exponentialRampToValueAtTime(0.0001, st + dur);
    s.connect(fl); fl.connect(g); g.connect(dest || this.sfxG);
    s.start(st); s.stop(st + dur + 0.02);
  }

  // ---------- sound effects ----------
  play(name, arg = 0) {
    if (!this.ctx || this.vol.muted) return;
    const T = this.tone.bind(this), H = this.hiss.bind(this);
    switch (name) {
      case 'jump': T({ type: 'square', f: 260 + arg * 70, f2: 620 + arg * 160, dur: 0.16, vol: 0.09 }); break;
      case 'jump3': T({ type: 'square', f: 330, f2: 990, dur: 0.22, vol: 0.09 }); T({ type: 'triangle', f: 660, f2: 1320, t: 0.05, dur: 0.2, vol: 0.08 }); break;
      case 'djump': T({ type: 'triangle', f: 500, f2: 1100, dur: 0.14, vol: 0.12 }); H({ dur: 0.12, vol: 0.06, freq: 3000, f2: 800 }); break;
      case 'longjump': T({ type: 'sawtooth', f: 200, f2: 520, dur: 0.25, vol: 0.06 }); H({ dur: 0.25, vol: 0.06, freq: 1200, f2: 4000 }); break;
      case 'walljump': T({ type: 'square', f: 420, f2: 840, dur: 0.12, vol: 0.08 }); H({ dur: 0.06, vol: 0.1, freq: 1500 }); break;
      case 'land': H({ dur: 0.08, vol: 0.12 + arg * 0.1, freq: 400, q: 0.7, type: 'lowpass' }); break;
      case 'step': H({ dur: 0.035, vol: 0.05, freq: 900 + Math.random() * 400, q: 2 }); break;
      case 'glimmer': {
        const b = 1318 + (arg % 3) * 60;
        T({ type: 'triangle', f: b, dur: 0.09, vol: 0.13 }); T({ type: 'triangle', f: b * 1.335, t: 0.06, dur: 0.22, vol: 0.13 });
        T({ type: 'sine', f: b * 2.67, t: 0.06, dur: 0.18, vol: 0.04 }); break;
      }
      case 'shard': [0, 4, 7, 12, 16, 19, 24].forEach((s, i) => T({ type: 'triangle', f: N(72 + s), t: i * 0.06, dur: 0.35, vol: 0.12 })); break;
      case 'life': [0, 7, 12, 16, 19, 24].forEach((s, i) => T({ type: 'square', f: N(67 + s), t: i * 0.07, dur: 0.15, vol: 0.06 })); break;
      case 'stomp': T({ type: 'sine', f: 520, f2: 90, dur: 0.18, vol: 0.28 }); H({ dur: 0.1, vol: 0.15, freq: 900 }); break;
      case 'poof': H({ dur: 0.25, vol: 0.12, freq: 3000, f2: 500 }); break;
      case 'hurt': T({ type: 'sawtooth', f: 520, f2: 140, dur: 0.35, vol: 0.12 }); T({ type: 'square', f: 260, f2: 70, dur: 0.35, vol: 0.06 }); break;
      case 'fall': T({ type: 'triangle', f: 900, f2: 120, dur: 0.9, vol: 0.12, curve: 'lin' }); break;
      case 'spring': T({ type: 'sine', f: 180, f2: 900, dur: 0.35, vol: 0.25, vib: 40 }); break;
      case 'bloom': T({ type: 'sine', f: 240, f2: 720, dur: 0.25, vol: 0.22, vib: 25 }); break;
      case 'crate': H({ dur: 0.22, vol: 0.3, freq: 700, q: 0.8 }); T({ type: 'square', f: 140, f2: 60, dur: 0.12, vol: 0.1 }); break;
      case 'bump': T({ type: 'square', f: 160, f2: 110, dur: 0.08, vol: 0.12 }); break;
      case 'pound': T({ type: 'sine', f: 160, f2: 40, dur: 0.35, vol: 0.4 }); H({ dur: 0.25, vol: 0.2, freq: 300, type: 'lowpass' }); break;
      case 'poundStart': T({ type: 'triangle', f: 700, f2: 1400, dur: 0.12, vol: 0.08 }); break;
      case 'spin': H({ dur: 0.28, vol: 0.12, freq: 600, f2: 3500, q: 3 }); break;
      case 'checkpoint': [0, 4, 7, 12].forEach((s, i) => T({ type: 'triangle', f: N(65 + s), t: i * 0.09, dur: 0.4, vol: 0.14 })); break;
      case 'secret': [0, 3, 6, 9, 12, 15].forEach((s, i) => T({ type: 'sine', f: N(76 + s), t: i * 0.08, dur: 0.3, vol: 0.1 })); break;
      case 'alert': T({ type: 'square', f: 880, dur: 0.07, vol: 0.06 }); T({ type: 'square', f: 1175, t: 0.08, dur: 0.09, vol: 0.06 }); break;
      case 'vanish': T({ type: 'triangle', f: 900, f2: 300, dur: 0.2, vol: 0.06 }); break;
      case 'click': T({ type: 'triangle', f: 880, dur: 0.05, vol: 0.08 }); break;
      case 'goal': this.fanfare(); break;
      case 'gameover': [0, -2, -4, -5, -7].forEach((s, i) => T({ type: 'triangle', f: N(67 + s), t: i * 0.22, dur: 0.4, vol: 0.15 })); break;
    }
  }

  fanfare() {
    const seq = [[65, 0], [69, .12], [72, .24], [77, .36], [76, .6], [77, .72], [81, .96]];
    for (const [n, t] of seq) {
      this.tone({ type: 'square', f: N(n), t, dur: 0.3, vol: 0.08 });
      this.tone({ type: 'triangle', f: N(n - 12), t, dur: 0.3, vol: 0.12 });
    }
    for (const n of [65, 69, 72, 77]) this.tone({ type: 'triangle', f: N(n), t: 0.96, dur: 1.6, vol: 0.07 });
  }

  // ---------- music ----------
  music(name) {
    this.track = TRACKS[name] || null; this.step = 0;
    if (this.ctx) this.nextT = this.ctx.currentTime + 0.1;
  }

  schedule() {
    if (!this.ctx || !this.track || this.vol.muted) { if (this.ctx) this.nextT = this.ctx.currentTime + 0.05; return; }
    const tr = this.track, spb = 60 / tr.bpm / 4; // 16th notes
    while (this.nextT < this.ctx.currentTime + 0.12) {
      this.playStep(tr, this.step, this.nextT);
      this.nextT += spb; this.step = (this.step + 1) % (tr.bars * 16);
    }
  }

  playStep(tr, s, when) {
    const c = this.ctx, t = when - c.currentTime, dst = this.musicG;
    const bar = Math.floor(s / 16), i = s % 16;
    const chord = tr.chords[bar % tr.chords.length];
    // bass: root + octave bounce
    if (i % 4 === 0) this.tone({ type: 'triangle', f: N(chord[0] - 12 + (i % 8 === 4 ? 12 : 0)), t, dur: 0.2, vol: 0.3, dest: dst });
    // offbeat chord stabs
    if (tr.stabs && i % 4 === 2) for (const n of chord) this.tone({ type: 'square', f: N(n + 12), t, dur: 0.08, vol: 0.022, dest: dst });
    // arpeggio shimmer
    if (tr.arp && i % 2 === 1) this.tone({ type: 'sine', f: N(chord[(i >> 1) % 3] + 24), t, dur: 0.1, vol: 0.03, dest: dst });
    // melody
    const m = tr.melody[s % tr.melody.length];
    if (m) this.tone({ type: tr.lead || 'square', f: N(m), t, dur: tr.noteLen || 0.18, vol: 0.06, dest: dst });
    // drums
    if (tr.drums) {
      if (i % 8 === 0) this.tone({ type: 'sine', f: 150, f2: 45, t, dur: 0.15, vol: 0.45, dest: dst });
      if (i % 8 === 4) this.hiss({ t, dur: 0.12, vol: 0.16, freq: 1800, q: 0.6, dest: dst });
      if (i % 2 === 0) this.hiss({ t, dur: 0.03, vol: 0.05, freq: 8000, type: 'highpass', dest: dst });
    }
  }
}

// Melodies are written per 16th step; 0 = rest. Composed for this game.
const _ = 0;
const meadowMelody = [
  // bar 1 (F)
  72, _, 69, _, 72, 74, 72, _, 69, _, 65, _, 67, 69, _, _,
  // bar 2 (Dm)
  70, _, 69, _, 67, _, 65, _, 62, _, 65, 67, 69, _, _, _,
  // bar 3 (Bb)
  70, _, 74, _, 77, _, 74, _, 72, _, 70, _, 69, _, 67, _,
  // bar 4 (C)
  67, _, 69, 70, 72, _, _, _, 79, _, 76, _, 72, _, _, _,
  // bar 5 (F)
  77, _, 76, _, 74, 72, _, 69, _, 72, _, 74, 76, _, 77, _,
  // bar 6 (Am)
  76, _, 72, _, 69, _, 72, _, 76, _, 79, _, 76, _, _, _,
  // bar 7 (Bb)
  74, _, 74, 76, 77, _, 74, _, 70, _, 74, _, 72, _, 70, _,
  // bar 8 (C)
  69, _, 67, _, 72, _, _, 76, _, 74, _, 72, _, _, _, _,
];
const TRACKS = {
  meadow: {
    bpm: 128, bars: 8, drums: true, stabs: true, arp: true,
    chords: [[65, 69, 72], [62, 65, 69], [58, 62, 65], [60, 64, 67], [65, 69, 72], [57, 60, 64], [58, 62, 65], [60, 64, 67]],
    melody: meadowMelody,
  },
  menu: {
    bpm: 96, bars: 4, drums: false, stabs: false, arp: true, lead: 'triangle', noteLen: 0.35,
    chords: [[65, 69, 72], [58, 62, 65], [62, 65, 69], [60, 64, 67]],
    melody: [
      72, _, _, _, 77, _, _, _, 76, _, 74, _, 72, _, _, _,
      70, _, _, _, 74, _, _, _, 72, _, 70, _, 69, _, _, _,
      69, _, _, _, 74, _, _, _, 72, _, 69, _, 65, _, _, _,
      67, _, _, _, 72, _, 74, _, 76, _, _, _, _, _, _, _,
    ],
  },
};
