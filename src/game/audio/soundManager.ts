export type SoundInstrument = 'piano' | 'marimba' | 'musicbox' | 'pad';

export interface AudioSettings {
  bgmVolume: number; // 0..1
  ambienceVolume: number; // 0..1
  sfxVolume: number; // 0..1
  muted: boolean;
}

export const DEFAULT_AUDIO_SETTINGS: AudioSettings = {
  bgmVolume: 0.45,
  ambienceVolume: 0.55,
  sfxVolume: 0.65,
  muted: false,
};

// Warm C-major / A-minor healing pentatonic & maj7 voicings (Hz)
const CHORD_PROGRESSION: number[][] = [
  [261.63, 329.63, 392.0, 493.88], // Cmaj7
  [220.0, 261.63, 329.63, 392.0], // Am7
  [174.61, 220.0, 261.63, 329.63], // Fmaj7
  [196.0, 246.94, 293.66, 392.0], // G6
];

const MELODY_SCALE = [
  523.25, // C5
  587.33, // D5
  659.25, // E5
  783.99, // G5
  880.0, // A5
  1046.5, // C6
];

/**
 * Pure Web Audio API healing soundscape + retro cozy SFX synthesizer.
 * Zero external files; safely unlocks on first user gesture and never scales with game speed.
 */
export class SoundManager {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private bgmGain: GainNode | null = null;
  private ambienceGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;

  // Continuous ambience layers
  private surfGain: GainNode | null = null;
  private windGain: GainNode | null = null;
  private rainGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private settings: AudioSettings = { ...DEFAULT_AUDIO_SETTINGS };
  private unlocked = false;
  private disposed = false;

  // Real-time generative music & ambience schedulers
  private bgmTimer: number | null = null;
  private ambienceTimer: number | null = null;
  private chordIndex = 0;
  private noteStep = 0;
  private instrumentIndex = 0;
  private readonly instruments: SoundInstrument[] = [
    'piano',
    'marimba',
    'musicbox',
    'pad',
  ];

  // Live world state snapshot for ambience modulation
  private worldHour = 10;
  private rainIntensity = 0;
  private cloudCover = 0.2;
  private lastStepTime = 0;

  constructor(initialSettings: AudioSettings = DEFAULT_AUDIO_SETTINGS) {
    this.settings = { ...initialSettings };
  }

  public unlock = () => {
    if (this.disposed) return;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.setupGraph();
      this.startSchedulers();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    this.unlocked = true;
  };

  private setupGraph() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;

    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.setValueAtTime(this.settings.muted ? 0 : 1, now);
    this.masterGain.connect(this.ctx.destination);

    this.bgmGain = this.ctx.createGain();
    this.bgmGain.gain.setValueAtTime(this.settings.bgmVolume * 0.42, now);
    this.bgmGain.connect(this.masterGain);

    this.ambienceGain = this.ctx.createGain();
    this.ambienceGain.gain.setValueAtTime(this.settings.ambienceVolume * 0.52, now);
    this.ambienceGain.connect(this.masterGain);

    this.sfxGain = this.ctx.createGain();
    this.sfxGain.gain.setValueAtTime(this.settings.sfxVolume * 0.62, now);
    this.sfxGain.connect(this.masterGain);

    // Pre-generate 3-second soft pink-tinted noise buffer for ocean/wind/rain
    const sampleRate = this.ctx.sampleRate;
    const length = sampleRate * 3;
    const buffer = this.ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    let b0 = 0,
      b1 = 0,
      b2 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.95 * b2 + white * 0.048;
      data[i] = (b0 + b1 + b2 + white * 0.08) * 0.35;
    }
    this.noiseBuffer = buffer;

    // 1. Ocean wave surf (slowly breathing lowpass-filtered noise)
    const surfSrc = this.ctx.createBufferSource();
    surfSrc.buffer = buffer;
    surfSrc.loop = true;
    const surfFilter = this.ctx.createBiquadFilter();
    surfFilter.type = 'lowpass';
    surfFilter.frequency.setValueAtTime(340, now);
    const surfLfo = this.ctx.createOscillator();
    surfLfo.frequency.setValueAtTime(0.11, now);
    const surfLfoDepth = this.ctx.createGain();
    surfLfoDepth.gain.setValueAtTime(175, now);
    surfLfo.connect(surfLfoDepth);
    surfLfoDepth.connect(surfFilter.frequency);

    this.surfGain = this.ctx.createGain();
    this.surfGain.gain.setValueAtTime(0.24, now);
    surfSrc.connect(surfFilter);
    surfFilter.connect(this.surfGain);
    this.surfGain.connect(this.ambienceGain);
    surfSrc.start(now);
    surfLfo.start(now);

    // 2. Gentle island breeze
    const windSrc = this.ctx.createBufferSource();
    windSrc.buffer = buffer;
    windSrc.loop = true;
    const windFilter = this.ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.setValueAtTime(620, now);
    windFilter.Q.setValueAtTime(1.4, now);
    this.windGain = this.ctx.createGain();
    this.windGain.gain.setValueAtTime(0.06, now);
    windSrc.connect(windFilter);
    windFilter.connect(this.windGain);
    this.windGain.connect(this.ambienceGain);
    windSrc.start(now + 0.3);

    // 3. Rain patter layer (scaled smoothly by rainIntensity)
    const rainSrc = this.ctx.createBufferSource();
    rainSrc.buffer = buffer;
    rainSrc.loop = true;
    const rainFilter = this.ctx.createBiquadFilter();
    rainFilter.type = 'bandpass';
    rainFilter.frequency.setValueAtTime(1650, now);
    rainFilter.Q.setValueAtTime(0.7, now);
    this.rainGain = this.ctx.createGain();
    this.rainGain.gain.setValueAtTime(0.0, now);
    rainSrc.connect(rainFilter);
    rainFilter.connect(this.rainGain);
    this.rainGain.connect(this.ambienceGain);
    rainSrc.start(now + 0.7);
  }

  private startSchedulers() {
    if (this.bgmTimer !== null) window.clearInterval(this.bgmTimer);
    if (this.ambienceTimer !== null) window.clearInterval(this.ambienceTimer);

    // Real-time gentle healing melody every 1.15s (~52 BPM soothing pacing)
    this.bgmTimer = window.setInterval(() => {
      if (this.disposed || !this.ctx || !this.unlocked || this.ctx.state !== 'running') return;
      if (this.settings.muted || this.settings.bgmVolume <= 0.01) return;
      this.scheduleNextMusicStep();
    }, 1150);

    // Real-time birds, crickets, rain droplets & campfire crackles every 1.6s
    this.ambienceTimer = window.setInterval(() => {
      if (this.disposed || !this.ctx || !this.unlocked || this.ctx.state !== 'running') return;
      if (this.settings.muted || this.settings.ambienceVolume <= 0.01) return;
      this.scheduleAmbientDetails();
    }, 1600);
  }

  public updateSettings(next: AudioSettings) {
    this.settings = { ...next };
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.masterGain?.gain.setTargetAtTime(next.muted ? 0 : 1, now, 0.06);
    this.bgmGain?.gain.setTargetAtTime(next.bgmVolume * 0.42, now, 0.08);
    this.ambienceGain?.gain.setTargetAtTime(next.ambienceVolume * 0.52, now, 0.08);
    this.sfxGain?.gain.setTargetAtTime(next.sfxVolume * 0.62, now, 0.08);
  }

  public updateWorldAmbience(hourFloat: number, rainIntensity: number, cloudCover: number) {
    this.worldHour = hourFloat;
    this.rainIntensity = rainIntensity;
    this.cloudCover = cloudCover;

    if (!this.ctx || !this.unlocked) return;
    const now = this.ctx.currentTime;
    this.rainGain?.gain.setTargetAtTime(rainIntensity * 0.32, now, 0.25);
    this.windGain?.gain.setTargetAtTime(0.05 + cloudCover * 0.08, now, 0.4);
    this.surfGain?.gain.setTargetAtTime(0.22 + (1 - rainIntensity * 0.35) * 0.04, now, 0.4);
  }

  private scheduleNextMusicStep() {
    if (!this.ctx || !this.bgmGain) return;
    const now = this.ctx.currentTime;
    const inst = this.instruments[this.instrumentIndex];
    const chord = CHORD_PROGRESSION[this.chordIndex];

    // On beat 0 of every 8-step phrase, gently bloom the chord pad/bass
    if (this.noteStep === 0) {
      this.playChordVoice(chord[0] * 0.5, now, 4.5, 'pad', 0.14);
      this.playChordVoice(chord[1], now + 0.04, 3.8, inst === 'musicbox' ? 'piano' : inst, 0.1);
      this.playChordVoice(chord[2], now + 0.1, 3.5, inst, 0.09);
    }

    // Sparse delicate melody notes (rests ~32% of steps for breathing space)
    if (Math.random() > 0.32) {
      const noteFreq =
        MELODY_SCALE[Math.floor(Math.random() * MELODY_SCALE.length)] *
        (inst === 'musicbox' ? 1.0 : 0.5);
      const gain = inst === 'musicbox' ? 0.07 : inst === 'marimba' ? 0.11 : 0.095;
      this.playChordVoice(noteFreq, now + 0.05, inst === 'pad' ? 2.4 : 1.65, inst, gain);
    }

    this.noteStep++;
    if (this.noteStep >= 8) {
      this.noteStep = 0;
      this.chordIndex = (this.chordIndex + 1) % CHORD_PROGRESSION.length;
      if (this.chordIndex === 0) {
        this.instrumentIndex = (this.instrumentIndex + 1) % this.instruments.length;
      }
    }
  }

  private playChordVoice(
    freq: number,
    startTime: number,
    duration: number,
    inst: SoundInstrument,
    peakGain: number,
  ) {
    if (!this.ctx || !this.bgmGain) return;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const env = this.ctx.createGain();

    filter.type = 'lowpass';
    if (inst === 'piano') {
      osc.type = 'triangle';
      filter.frequency.setValueAtTime(1400, startTime);
      filter.frequency.exponentialRampToValueAtTime(520, startTime + duration);
      env.gain.setValueAtTime(0.0001, startTime);
      env.gain.linearRampToValueAtTime(peakGain, startTime + 0.025);
      env.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);
    } else if (inst === 'marimba') {
      osc.type = 'sine';
      filter.frequency.setValueAtTime(1800, startTime);
      env.gain.setValueAtTime(0.0001, startTime);
      env.gain.linearRampToValueAtTime(peakGain * 1.15, startTime + 0.012);
      env.gain.exponentialRampToValueAtTime(0.0001, startTime + duration * 0.65);
    } else if (inst === 'musicbox') {
      osc.type = 'sine';
      filter.frequency.setValueAtTime(3200, startTime);
      env.gain.setValueAtTime(0.0001, startTime);
      env.gain.linearRampToValueAtTime(peakGain, startTime + 0.008);
      env.gain.exponentialRampToValueAtTime(0.0001, startTime + duration * 0.85);
    } else {
      osc.type = 'sine';
      filter.frequency.setValueAtTime(900, startTime);
      env.gain.setValueAtTime(0.0001, startTime);
      env.gain.linearRampToValueAtTime(peakGain * 0.85, startTime + 0.65);
      env.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);
    }

    osc.frequency.setValueAtTime(freq, startTime);
    osc.connect(filter);
    filter.connect(env);
    env.connect(this.bgmGain);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.08);
  }

  private scheduleAmbientDetails() {
    if (!this.ctx || !this.ambienceGain) return;
    const now = this.ctx.currentTime;

    // Daytime birdsong chirps
    if (this.worldHour >= 6 && this.worldHour <= 18 && this.rainIntensity < 0.3 && Math.random() < 0.42) {
      const base = 1950 + Math.random() * 900;
      for (let i = 0; i < 2; i++) {
        const t = now + i * 0.14 + Math.random() * 0.08;
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(base, t);
        osc.frequency.exponentialRampToValueAtTime(base * 1.32, t + 0.055);
        osc.frequency.exponentialRampToValueAtTime(base * 0.96, t + 0.11);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.055, t + 0.015);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
        osc.connect(g);
        g.connect(this.ambienceGain);
        osc.start(t);
        osc.stop(t + 0.14);
      }
    }

    // Nighttime cricket chirps
    if ((this.worldHour >= 20 || this.worldHour < 5) && this.rainIntensity < 0.25 && Math.random() < 0.5) {
      const f = 3600 + Math.random() * 350;
      for (let i = 0; i < 3; i++) {
        const t = now + i * 0.085;
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(f, t);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.025, t + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.055);
        osc.connect(g);
        g.connect(this.ambienceGain);
        osc.start(t);
        osc.stop(t + 0.07);
      }
    }

    // Evening/Night campfire crackle
    if ((this.worldHour >= 18.5 || this.worldHour < 5) && this.rainIntensity < 0.45 && Math.random() < 0.55) {
      this.playCrackle(now + Math.random() * 0.4);
    }

    // Soft water drop ticks when raining
    if (this.rainIntensity > 0.35 && Math.random() < 0.6) {
      const t = now + Math.random() * 0.5;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1100 + Math.random() * 500, t);
      osc.frequency.exponentialRampToValueAtTime(520, t + 0.055);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.035 * this.rainIntensity, t + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.065);
      osc.connect(g);
      g.connect(this.ambienceGain);
      osc.start(t);
      osc.stop(t + 0.08);
    }
  }

  private playCrackle(t: number) {
    if (!this.ctx || !this.ambienceGain || !this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(2200 + Math.random() * 1400, t);
    filter.Q.setValueAtTime(2.5, t);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.065, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.032);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.ambienceGain);
    src.start(t, Math.random() * 2, 0.05);
  }

  private canPlaySfx(): boolean {
    if (this.disposed || !this.ctx || !this.sfxGain || !this.unlocked) return false;
    if (this.ctx.state !== 'running') return false;
    return !this.settings.muted && this.settings.sfxVolume > 0.01;
  }

  public playUiClick() {
    if (!this.canPlaySfx() || !this.ctx || !this.sfxGain) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(680, t);
    osc.frequency.exponentialRampToValueAtTime(420, t + 0.035);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.11, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.045);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + 0.055);
  }

  public playMeow() {
    if (!this.canPlaySfx() || !this.ctx || !this.sfxGain) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();

    osc.type = 'triangle';
    osc2.type = 'sine';
    const base = 540 + Math.random() * 80;
    osc.frequency.setValueAtTime(base * 0.85, t);
    osc.frequency.exponentialRampToValueAtTime(base * 1.32, t + 0.11);
    osc.frequency.exponentialRampToValueAtTime(base * 0.92, t + 0.34);

    osc2.frequency.setValueAtTime(base * 1.7, t);
    osc2.frequency.exponentialRampToValueAtTime(base * 2.5, t + 0.11);
    osc2.frequency.exponentialRampToValueAtTime(base * 1.8, t + 0.34);

    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1150, t);
    filter.Q.setValueAtTime(1.6, t);

    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.18, t + 0.045);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.36);

    osc.connect(filter);
    osc2.connect(filter);
    filter.connect(g);
    g.connect(this.sfxGain);

    osc.start(t);
    osc2.start(t);
    osc.stop(t + 0.38);
    osc2.stop(t + 0.38);
  }

  public playPurr() {
    if (!this.canPlaySfx() || !this.ctx || !this.sfxGain) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const lfo = this.ctx.createOscillator();
    const lfoGain = this.ctx.createGain();
    const g = this.ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(108, t);

    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(24, t);
    lfoGain.gain.setValueAtTime(0.045, t);

    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.09, t + 0.18);
    g.gain.linearRampToValueAtTime(0.08, t + 0.75);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.15);

    lfo.connect(lfoGain);
    lfoGain.connect(g.gain);
    osc.connect(g);
    g.connect(this.sfxGain);

    lfo.start(t);
    osc.start(t);
    lfo.stop(t + 1.2);
    osc.stop(t + 1.2);
  }

  public playStep(heavy = false) {
    if (!this.canPlaySfx() || !this.ctx || !this.sfxGain) return;
    const nowMs = performance.now();
    if (nowMs - this.lastStepTime < 220) return;
    this.lastStepTime = nowMs;

    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(heavy ? 140 : 210, t);
    osc.frequency.exponentialRampToValueAtTime(75, t + 0.04);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(heavy ? 0.05 : 0.032, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.045);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + 0.055);
  }

  public playFishCast() {
    if (!this.canPlaySfx() || !this.ctx || !this.sfxGain) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(340, t);
    osc.frequency.exponentialRampToValueAtTime(720, t + 0.14);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.08, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + 0.2);
  }

  public playFishSplash() {
    if (!this.canPlaySfx() || !this.ctx || !this.sfxGain) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, t);
    osc.frequency.exponentialRampToValueAtTime(220, t + 0.09);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.11, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + 0.16);
  }

  public playFishCatch() {
    if (!this.canPlaySfx() || !this.ctx || !this.sfxGain) return;
    const t = this.ctx.currentTime;
    const notes = [587.33, 783.99, 1046.5];
    notes.forEach((f, i) => {
      if (!this.ctx || !this.sfxGain) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      const st = t + i * 0.075;
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, st);
      g.gain.setValueAtTime(0.0001, st);
      g.gain.linearRampToValueAtTime(0.11, st + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, st + 0.26);
      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(st);
      osc.stop(st + 0.28);
    });
  }

  public playBuildComplete() {
    if (!this.canPlaySfx() || !this.ctx || !this.sfxGain) return;
    const t = this.ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, i) => {
      if (!this.ctx || !this.sfxGain) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      const st = t + i * 0.09;
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, st);
      g.gain.setValueAtTime(0.0001, st);
      g.gain.linearRampToValueAtTime(0.14, st + 0.018);
      g.gain.exponentialRampToValueAtTime(0.0001, st + 0.45);
      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(st);
      osc.stop(st + 0.48);
    });
  }

  public dispose() {
    this.disposed = true;
    if (this.bgmTimer !== null) window.clearInterval(this.bgmTimer);
    if (this.ambienceTimer !== null) window.clearInterval(this.ambienceTimer);
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
