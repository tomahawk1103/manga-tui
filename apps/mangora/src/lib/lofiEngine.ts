export type LofiStationId = "kissaten" | "rainy_tokyo" | "kyoto_zen";

export interface LofiStationSpec {
  id: LofiStationId;
  bpm: number;
  nameEs: string;
  nameEn: string;
  descEs: string;
  descEn: string;
  cutoffHz: number;
  swing: number;
  vinylLevel: number;
  rainLevel: number;
}

export const LOFI_STATIONS: LofiStationSpec[] = [
  {
    id: "kissaten",
    bpm: 74,
    nameEs: "Kissaten · Café Jazz",
    nameEn: "Kissaten · Coffee Jazz",
    descEs: "Piano Rhodes cálido, boom-bap suave y crujido de vinilo.",
    descEn: "Warm Rhodes chords, soft boom-bap and vinyl crackle.",
    cutoffHz: 2400,
    swing: 0.16,
    vinylLevel: 0.42,
    rainLevel: 0.06,
  },
  {
    id: "rainy_tokyo",
    bpm: 65,
    nameEs: "Lluvia en Tokio · Nocturno",
    nameEn: "Rainy Tokyo · Nocturne",
    descEs: "Piano de fieltro íntimo, lluvia nocturna y pulso minimalista.",
    descEn: "Intimate felt piano, night rain and minimalist pulse.",
    cutoffHz: 1850,
    swing: 0.12,
    vinylLevel: 0.24,
    rainLevel: 0.38,
  },
  {
    id: "kyoto_zen",
    bpm: 60,
    nameEs: "Brisa de Kioto · Zen",
    nameEn: "Kyoto Breeze · Zen",
    descEs: "Acordes serenos, arpegios pentatónicos y escobillas ligeras.",
    descEn: "Serene pads, pentatonic plucks and airy brush percussion.",
    cutoffHz: 2550,
    swing: 0.08,
    vinylLevel: 0.16,
    rainLevel: 0.12,
  },
];

interface ChordBar {
  chord: number[];
  bassMain: number;
  bassAlt: number;
}

interface StationProgram {
  timbre: "rhodes" | "felt" | "pad";
  bars: ChordBar[];
  melodyPool: number[];
  melodySteps: number[];
  melodyProb: number;
}

const STATION_PROGRAMS: Record<LofiStationId, StationProgram> = {
  kissaten: {
    timbre: "rhodes",
    bars: [
      { chord: [53, 57, 60, 64, 67], bassMain: 41, bassAlt: 48 }, // Fmaj9
      { chord: [52, 55, 59, 62, 67], bassMain: 40, bassAlt: 47 }, // Em7
      { chord: [50, 53, 57, 60, 64], bassMain: 38, bassAlt: 45 }, // Dm9
      { chord: [48, 55, 59, 62, 64], bassMain: 36, bassAlt: 43 }, // Cmaj9
      { chord: [46, 53, 57, 60, 62], bassMain: 46, bassAlt: 41 }, // Bbmaj9
      { chord: [45, 52, 55, 60, 64], bassMain: 45, bassAlt: 40 }, // Am7
      { chord: [43, 50, 53, 57, 62], bassMain: 43, bassAlt: 38 }, // Gm9
      { chord: [48, 55, 58, 62, 65], bassMain: 36, bassAlt: 43 }, // C9sus4
    ],
    melodyPool: [65, 67, 69, 72, 74, 76, 79],
    melodySteps: [3, 6, 11, 14],
    melodyProb: 0.26,
  },
  rainy_tokyo: {
    timbre: "felt",
    bars: [
      { chord: [53, 56, 60, 63, 67], bassMain: 41, bassAlt: 48 }, // Fm9
      { chord: [46, 53, 56, 60, 63], bassMain: 46, bassAlt: 41 }, // Bb9sus4
      { chord: [51, 55, 58, 62, 65], bassMain: 39, bassAlt: 46 }, // Ebmaj9
      { chord: [48, 55, 58, 62, 63], bassMain: 36, bassAlt: 43 }, // Cm9
      { chord: [44, 51, 55, 58, 60], bassMain: 44, bassAlt: 39 }, // Abmaj9
      { chord: [43, 50, 55, 58, 62], bassMain: 43, bassAlt: 38 }, // Gm7
      { chord: [53, 56, 60, 63, 67], bassMain: 41, bassAlt: 48 }, // Fm9
      { chord: [46, 53, 56, 60, 65], bassMain: 46, bassAlt: 41 }, // Bb13sus4
    ],
    melodyPool: [67, 68, 70, 72, 75, 77, 79],
    melodySteps: [2, 6, 9, 13, 15],
    melodyProb: 0.3,
  },
  kyoto_zen: {
    timbre: "pad",
    bars: [
      { chord: [48, 55, 59, 62, 64], bassMain: 36, bassAlt: 43 }, // Cmaj9
      { chord: [47, 54, 57, 62, 66], bassMain: 47, bassAlt: 42 }, // Bm7
      { chord: [52, 55, 59, 62, 66], bassMain: 40, bassAlt: 47 }, // Em9
      { chord: [43, 50, 54, 57, 59], bassMain: 43, bassAlt: 38 }, // Gmaj9
      { chord: [45, 52, 55, 59, 60], bassMain: 45, bassAlt: 40 }, // Am9
      { chord: [47, 54, 57, 62, 66], bassMain: 47, bassAlt: 42 }, // Bm7
      { chord: [48, 55, 59, 62, 64], bassMain: 36, bassAlt: 43 }, // Cmaj9
      { chord: [50, 57, 60, 64, 67], bassMain: 38, bassAlt: 45 }, // D9sus4
    ],
    melodyPool: [64, 66, 67, 69, 71, 74, 76, 79],
    melodySteps: [0, 3, 6, 8, 11, 14],
    melodyProb: 0.42,
  },
};

function midiToHz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function getStationSpec(id: LofiStationId): LofiStationSpec {
  return LOFI_STATIONS.find((s) => s.id === id) ?? LOFI_STATIONS[0];
}

function createSaturationCurve(drive: number): Float32Array<ArrayBuffer> {
  const samples = 1024;
  const curve = new Float32Array(new ArrayBuffer(samples * 4));
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / samples - 1;
    curve[i] = Math.tanh(x * drive) / Math.tanh(drive);
  }
  return curve;
}

function crossfadeLoopEnds(data: Float32Array, fadeSamples: number): void {
  const len = data.length;
  const fade = Math.min(fadeSamples, Math.floor(len / 4));
  for (let i = 0; i < fade; i++) {
    const t = i / fade;
    const head = data[i];
    const tail = data[len - fade + i];
    data[i] = head * t + tail * (1 - t);
    data[len - fade + i] = tail * t + head * (1 - t);
  }
}

export class LofiSynthEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private tapeWarmthFilter: BiquadFilterNode | null = null;
  private reverbSend: GainNode | null = null;
  private delaySend: GainNode | null = null;
  private vinylGain: GainNode | null = null;
  private rainGain: GainNode | null = null;
  private wowGain: GainNode | null = null;
  private wowOsc: OscillatorNode | null = null;

  private snareNoiseBuffer: AudioBuffer | null = null;
  private vinylBuffer: AudioBuffer | null = null;
  private rainBuffer: AudioBuffer | null = null;
  private vinylSource: AudioBufferSourceNode | null = null;
  private rainSource: AudioBufferSourceNode | null = null;

  private schedulerTimer: number | null = null;
  private pauseTimer: number | null = null;
  private isPlaying = false;
  private stationId: LofiStationId = "kissaten";
  private volume = 0.45;
  private muted = false;
  private rainBoost = false;
  private stepIndex = 0;
  private barIndex = 0;
  private nextStepTime = 0;

  public async play(): Promise<void> {
    if (this.pauseTimer !== null) {
      window.clearTimeout(this.pauseTimer);
      this.pauseTimer = null;
    }

    const ctx = this.ensureGraph();
    if (!ctx) return;

    if (ctx.state === "suspended") {
      await ctx.resume();
    }

    this.ensureAmbientLoops(ctx);
    this.isPlaying = true;
    this.nextStepTime = ctx.currentTime + 0.05;

    if (this.schedulerTimer === null) {
      this.schedulerTimer = window.setInterval(() => this.schedulerTick(), 80);
    }

    this.applyOutputLevels(ctx);
    this.schedulerTick();
  }

  public pause(): void {
    this.isPlaying = false;
    if (this.schedulerTimer !== null) {
      window.clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }

    const ctx = this.ctx;
    if (!ctx || !this.masterGain) return;

    this.masterGain.gain.setTargetAtTime(0, ctx.currentTime, 0.07);
    if (this.pauseTimer !== null) {
      window.clearTimeout(this.pauseTimer);
    }
    this.pauseTimer = window.setTimeout(() => {
      this.pauseTimer = null;
      if (!this.isPlaying && this.ctx && this.ctx.state === "running") {
        void this.ctx.suspend();
      }
    }, 260);
  }

  public setStation(id: LofiStationId): void {
    this.stationId = id;
    this.stepIndex = 0;
    this.barIndex = 0;

    const ctx = this.ctx;
    if (!ctx) return;

    const spec = getStationSpec(id);
    if (this.tapeWarmthFilter) {
      this.tapeWarmthFilter.frequency.setTargetAtTime(spec.cutoffHz, ctx.currentTime, 0.14);
    }
    if (this.reverbSend) {
      const targetRev = id === "rainy_tokyo" ? 0.34 : id === "kyoto_zen" ? 0.38 : 0.24;
      this.reverbSend.gain.setTargetAtTime(targetRev, ctx.currentTime, 0.14);
    }
    if (this.delaySend) {
      const targetDel = id === "kyoto_zen" ? 0.28 : id === "rainy_tokyo" ? 0.2 : 0.15;
      this.delaySend.gain.setTargetAtTime(targetDel, ctx.currentTime, 0.14);
    }

    this.applyOutputLevels(ctx);
    if (this.isPlaying) {
      this.nextStepTime = ctx.currentTime + 0.05;
    }
  }

  public setVolume(value: number): void {
    this.volume = Math.max(0, Math.min(1, value));
    if (this.ctx) {
      this.applyOutputLevels(this.ctx);
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.ctx) {
      this.applyOutputLevels(this.ctx);
    }
  }

  public setRainBoost(boost: boolean): void {
    this.rainBoost = boost;
    if (this.ctx) {
      this.applyOutputLevels(this.ctx);
    }
  }

  public dispose(): void {
    this.isPlaying = false;
    if (this.schedulerTimer !== null) {
      window.clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
    if (this.pauseTimer !== null) {
      window.clearTimeout(this.pauseTimer);
      this.pauseTimer = null;
    }
    try {
      this.vinylSource?.stop();
    } catch {
      // Ignore already-stopped source
    }
    try {
      this.rainSource?.stop();
    } catch {
      // Ignore already-stopped source
    }
    try {
      this.wowOsc?.stop();
    } catch {
      // Ignore already-stopped oscillator
    }
    this.vinylSource = null;
    this.rainSource = null;
    this.wowOsc = null;

    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
    this.masterGain = null;
    this.musicBus = null;
    this.tapeWarmthFilter = null;
    this.reverbSend = null;
    this.delaySend = null;
    this.vinylGain = null;
    this.rainGain = null;
    this.wowGain = null;
  }

  private ensureGraph(): AudioContext | null {
    if (this.ctx) return this.ctx;
    if (typeof window === "undefined") return null;

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    const ctx = new AudioCtx();
    const spec = getStationSpec(this.stationId);

    // Master output & compression
    const masterGain = ctx.createGain();
    masterGain.gain.value = 0;

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -16;
    compressor.knee.value = 18;
    compressor.ratio.value = 3.2;
    compressor.attack.value = 0.012;
    compressor.release.value = 0.24;

    // Analog tape chain: sub-bass trim -> lowpass warmth -> soft saturation
    const subCut = ctx.createBiquadFilter();
    subCut.type = "highpass";
    subCut.frequency.value = 36;
    subCut.Q.value = 0.7;

    const warmth = ctx.createBiquadFilter();
    warmth.type = "lowpass";
    warmth.frequency.value = spec.cutoffHz;
    warmth.Q.value = 0.65;

    const shaper = ctx.createWaveShaper();
    shaper.curve = createSaturationCurve(1.45);
    shaper.oversample = "2x";

    const musicBus = ctx.createGain();
    musicBus.gain.value = 0.9;

    // Velvet stereo convolution reverb
    const reverbSend = ctx.createGain();
    reverbSend.gain.value = this.stationId === "rainy_tokyo" ? 0.34 : this.stationId === "kyoto_zen" ? 0.38 : 0.24;
    const convolver = ctx.createConvolver();
    convolver.buffer = this.createImpulseBuffer(ctx, 2.2);
    const reverbWet = ctx.createGain();
    reverbWet.gain.value = 0.72;

    // Filtered tape echo delay
    const delaySend = ctx.createGain();
    delaySend.gain.value = this.stationId === "kyoto_zen" ? 0.28 : this.stationId === "rainy_tokyo" ? 0.2 : 0.15;
    const delayNode = ctx.createDelay(1.5);
    delayNode.delayTime.value = 0.375;
    const delayFeedbackFilter = ctx.createBiquadFilter();
    delayFeedbackFilter.type = "lowpass";
    delayFeedbackFilter.frequency.value = 1350;
    const delayFeedbackGain = ctx.createGain();
    delayFeedbackGain.gain.value = 0.36;
    const delayWet = ctx.createGain();
    delayWet.gain.value = 0.55;

    delayNode.connect(delayFeedbackFilter);
    delayFeedbackFilter.connect(delayFeedbackGain);
    delayFeedbackGain.connect(delayNode);
    delayFeedbackFilter.connect(delayWet);

    // Subtle tape wow/flutter LFO
    const wowOsc = ctx.createOscillator();
    wowOsc.type = "sine";
    wowOsc.frequency.value = 0.38;
    const wowGain = ctx.createGain();
    wowGain.gain.value = 4.5; // +/- 4.5 cents
    wowOsc.connect(wowGain);
    wowOsc.start();

    // Ambient noise busses (bypass saturation slightly for crisp air)
    const vinylGain = ctx.createGain();
    vinylGain.gain.value = 0;
    const rainGain = ctx.createGain();
    rainGain.gain.value = 0;

    // Connect routing
    musicBus.connect(subCut);
    subCut.connect(warmth);
    warmth.connect(shaper);
    shaper.connect(compressor);

    musicBus.connect(reverbSend);
    reverbSend.connect(convolver);
    convolver.connect(reverbWet);
    reverbWet.connect(compressor);

    musicBus.connect(delaySend);
    delaySend.connect(delayNode);
    delayWet.connect(compressor);

    vinylGain.connect(compressor);
    rainGain.connect(compressor);

    compressor.connect(masterGain);
    masterGain.connect(ctx.destination);

    // Reusable noise buffers
    this.snareNoiseBuffer = this.createWhiteNoiseBuffer(ctx, 0.35);
    this.vinylBuffer = this.createVinylBuffer(ctx, 6);
    this.rainBuffer = this.createRainBuffer(ctx, 6);

    this.ctx = ctx;
    this.masterGain = masterGain;
    this.musicBus = musicBus;
    this.tapeWarmthFilter = warmth;
    this.reverbSend = reverbSend;
    this.delaySend = delaySend;
    this.vinylGain = vinylGain;
    this.rainGain = rainGain;
    this.wowGain = wowGain;
    this.wowOsc = wowOsc;

    return ctx;
  }

  private ensureAmbientLoops(ctx: AudioContext): void {
    if (!this.vinylSource && this.vinylBuffer && this.vinylGain) {
      const src = ctx.createBufferSource();
      src.buffer = this.vinylBuffer;
      src.loop = true;

      const hp = ctx.createBiquadFilter();
      hp.type = "highpass";
      hp.frequency.value = 720;

      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 5400;

      src.connect(hp);
      hp.connect(lp);
      lp.connect(this.vinylGain);
      src.start();
      this.vinylSource = src;
    }

    if (!this.rainSource && this.rainBuffer && this.rainGain) {
      const src = ctx.createBufferSource();
      src.buffer = this.rainBuffer;
      src.loop = true;

      const bp = ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.value = 1150;
      bp.Q.value = 0.55;

      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 3200;

      src.connect(bp);
      bp.connect(lp);
      lp.connect(this.rainGain);
      src.start();
      this.rainSource = src;
    }
  }

  private applyOutputLevels(ctx: AudioContext): void {
    const spec = getStationSpec(this.stationId);
    const now = ctx.currentTime;

    if (this.masterGain) {
      const targetMaster = this.isPlaying && !this.muted ? this.volume * 0.72 : 0;
      this.masterGain.gain.setTargetAtTime(targetMaster, now, 0.08);
    }
    if (this.vinylGain) {
      this.vinylGain.gain.setTargetAtTime(spec.vinylLevel * 0.14, now, 0.12);
    }
    if (this.rainGain) {
      const effectiveRain = this.rainBoost ? Math.min(0.85, spec.rainLevel + 0.36) : spec.rainLevel;
      this.rainGain.gain.setTargetAtTime(effectiveRain * 0.24, now, 0.15);
    }
  }

  private schedulerTick(): void {
    const ctx = this.ctx;
    if (!ctx || !this.isPlaying) return;

    const now = ctx.currentTime;
    // Anti-burst guard after background tab throttling
    if (this.nextStepTime < now - 0.1) {
      this.nextStepTime = now + 0.04;
    }

    const spec = getStationSpec(this.stationId);
    const sixteenthSec = 60 / spec.bpm / 4;
    const lookaheadEnd = now + 0.22;

    while (this.nextStepTime < lookaheadEnd) {
      const swingOffset = this.stepIndex % 2 === 1 ? sixteenthSec * spec.swing : 0;
      this.scheduleStep(ctx, this.stationId, this.barIndex, this.stepIndex, this.nextStepTime + swingOffset);

      this.nextStepTime += sixteenthSec;
      this.stepIndex += 1;
      if (this.stepIndex >= 16) {
        this.stepIndex = 0;
        this.barIndex = (this.barIndex + 1) % 8;
      }
    }
  }

  private scheduleStep(
    ctx: AudioContext,
    station: LofiStationId,
    barIdx: number,
    step: number,
    time: number,
  ): void {
    const prog = STATION_PROGRAMS[station];
    const bar = prog.bars[barIdx % prog.bars.length];

    // Harmony & bass
    if (step === 0) {
      this.triggerChord(ctx, bar.chord, time, prog.timbre);
      this.triggerBass(ctx, bar.bassMain, time, station === "kyoto_zen" ? 1.8 : 1.15, 0.25);
    } else if (step === 10 && station === "kissaten" && Math.random() < 0.65) {
      this.triggerChord(ctx, bar.chord.slice(-3), time, prog.timbre, 0.55);
    }

    if (step === 8 && station !== "kyoto_zen") {
      this.triggerBass(ctx, bar.bassAlt, time, 0.85, 0.17);
    }

    // Percussion
    if (station === "kissaten") {
      if (step === 0 || step === 10) {
        this.triggerKick(ctx, time, 0.42);
      } else if (step === 7 && Math.random() < 0.55) {
        this.triggerKick(ctx, time, 0.22);
      }
      if (step === 4 || step === 12) {
        this.triggerSnare(ctx, time + 0.012, 0.18);
      }
      if (step % 2 === 0) {
        this.triggerHat(ctx, time, step % 4 === 0 ? 0.075 : 0.042);
      } else if (step === 15 && Math.random() < 0.45) {
        this.triggerHat(ctx, time, 0.032);
      }
    } else if (station === "rainy_tokyo") {
      if (step === 0 || step === 10) {
        this.triggerKick(ctx, time, 0.3);
      }
      if (step === 12) {
        this.triggerRimClick(ctx, time + 0.01, 0.1);
      }
      if (step % 4 === 0) {
        this.triggerHat(ctx, time, 0.038);
      }
    } else {
      // kyoto_zen
      if (step === 4 || step === 8 || step === 12) {
        this.triggerHat(ctx, time, 0.026);
      }
    }

    // Occasional pentatonic melody notes
    if (prog.melodySteps.includes(step) && Math.random() < prog.melodyProb) {
      const note = prog.melodyPool[Math.floor(Math.random() * prog.melodyPool.length)];
      this.triggerMelodyNote(ctx, note, time, station);
    }
  }

  private triggerChord(
    ctx: AudioContext,
    notes: number[],
    time: number,
    timbre: "rhodes" | "felt" | "pad",
    gainScale = 1,
  ): void {
    if (!this.musicBus) return;

    const strumSec = timbre === "rhodes" ? 0.018 : timbre === "felt" ? 0.028 : 0.036;
    const attackSec = timbre === "pad" ? 0.08 : timbre === "felt" ? 0.018 : 0.01;
    const releaseSec = timbre === "pad" ? 2.8 : timbre === "felt" ? 2.3 : 1.9;
    const noteGainPeak = (timbre === "pad" ? 0.065 : timbre === "felt" ? 0.075 : 0.082) * gainScale;

    notes.forEach((midi, idx) => {
      const start = time + idx * strumSec;
      const end = start + attackSec + releaseSec;

      const osc = ctx.createOscillator();
      osc.type = timbre === "rhodes" ? "triangle" : "sine";
      osc.frequency.setValueAtTime(midiToHz(midi), start);
      if (this.wowGain) {
        this.wowGain.connect(osc.detune);
      }

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, start);
      env.gain.linearRampToValueAtTime(noteGainPeak, start + attackSec);
      env.gain.exponentialRampToValueAtTime(0.0001, end);

      let subOsc: OscillatorNode | null = null;
      let subGain: GainNode | null = null;
      if (timbre === "rhodes") {
        subOsc = ctx.createOscillator();
        subOsc.type = "sine";
        subOsc.frequency.setValueAtTime(midiToHz(midi) * 2, start);
        subGain = ctx.createGain();
        subGain.gain.setValueAtTime(noteGainPeak * 0.25, start);
        subGain.gain.exponentialRampToValueAtTime(0.0001, start + 0.35);
        subOsc.connect(subGain);
        subGain.connect(env);
        subOsc.start(start);
        subOsc.stop(start + 0.38);
      }

      osc.connect(env);
      env.connect(this.musicBus!);
      osc.start(start);
      osc.stop(end + 0.02);

      osc.onended = () => {
        if (this.wowGain) {
          try {
            this.wowGain.disconnect(osc.detune);
          } catch {
            // Ignore if already disconnected
          }
        }
        osc.disconnect();
        env.disconnect();
        subOsc?.disconnect();
        subGain?.disconnect();
      };
    });
  }

  private triggerBass(
    ctx: AudioContext,
    midi: number,
    time: number,
    durationSec: number,
    peakGain: number,
  ): void {
    if (!this.musicBus) return;

    const end = time + durationSec;
    const osc = ctx.createOscillator();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(midiToHz(midi), time);

    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(340, time);
    lp.Q.value = 0.8;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(peakGain, time + 0.022);
    env.gain.exponentialRampToValueAtTime(0.0001, end);

    osc.connect(lp);
    lp.connect(env);
    env.connect(this.musicBus);
    osc.start(time);
    osc.stop(end + 0.02);

    osc.onended = () => {
      osc.disconnect();
      lp.disconnect();
      env.disconnect();
    };
  }

  private triggerMelodyNote(
    ctx: AudioContext,
    midi: number,
    time: number,
    station: LofiStationId,
  ): void {
    if (!this.musicBus) return;

    const isPluck = station === "kyoto_zen";
    const dur = isPluck ? 1.55 : 1.1;
    const end = time + dur;

    const osc = ctx.createOscillator();
    osc.type = isPluck ? "triangle" : "sine";
    osc.frequency.setValueAtTime(midiToHz(midi), time);
    if (this.wowGain) {
      this.wowGain.connect(osc.detune);
    }

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(isPluck ? 0.095 : 0.072, time + (isPluck ? 0.008 : 0.02));
    env.gain.exponentialRampToValueAtTime(0.0001, end);

    osc.connect(env);
    env.connect(this.musicBus);
    osc.start(time);
    osc.stop(end + 0.02);

    osc.onended = () => {
      if (this.wowGain) {
        try {
          this.wowGain.disconnect(osc.detune);
        } catch {
          // Ignore if already disconnected
        }
      }
      osc.disconnect();
      env.disconnect();
    };
  }

  private triggerKick(ctx: AudioContext, time: number, level: number): void {
    if (!this.musicBus) return;

    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(118, time);
    osc.frequency.exponentialRampToValueAtTime(44, time + 0.11);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(level, time + 0.006);
    env.gain.exponentialRampToValueAtTime(0.0001, time + 0.24);

    osc.connect(env);
    env.connect(this.musicBus);
    osc.start(time);
    osc.stop(time + 0.26);

    osc.onended = () => {
      osc.disconnect();
      env.disconnect();
    };
  }

  private triggerSnare(ctx: AudioContext, time: number, level: number): void {
    if (!this.musicBus || !this.snareNoiseBuffer) return;

    const src = ctx.createBufferSource();
    src.buffer = this.snareNoiseBuffer;

    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(1450, time);
    bp.Q.value = 0.85;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(level, time + 0.005);
    env.gain.exponentialRampToValueAtTime(0.0001, time + 0.16);

    src.connect(bp);
    bp.connect(env);
    env.connect(this.musicBus);
    src.start(time);
    src.stop(time + 0.18);

    // Warm snare body
    const bodyOsc = ctx.createOscillator();
    bodyOsc.type = "triangle";
    bodyOsc.frequency.setValueAtTime(175, time);
    bodyOsc.frequency.exponentialRampToValueAtTime(115, time + 0.07);
    const bodyEnv = ctx.createGain();
    bodyEnv.gain.setValueAtTime(level * 0.45, time);
    bodyEnv.gain.exponentialRampToValueAtTime(0.0001, time + 0.085);
    bodyOsc.connect(bodyEnv);
    bodyEnv.connect(this.musicBus);
    bodyOsc.start(time);
    bodyOsc.stop(time + 0.1);

    src.onended = () => {
      src.disconnect();
      bp.disconnect();
      env.disconnect();
      bodyOsc.disconnect();
      bodyEnv.disconnect();
    };
  }

  private triggerRimClick(ctx: AudioContext, time: number, level: number): void {
    if (!this.musicBus) return;

    const osc = ctx.createOscillator();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(420, time);
    osc.frequency.exponentialRampToValueAtTime(240, time + 0.035);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(level, time + 0.002);
    env.gain.exponentialRampToValueAtTime(0.0001, time + 0.055);

    osc.connect(env);
    env.connect(this.musicBus);
    osc.start(time);
    osc.stop(time + 0.07);

    osc.onended = () => {
      osc.disconnect();
      env.disconnect();
    };
  }

  private triggerHat(ctx: AudioContext, time: number, level: number): void {
    if (!this.musicBus || !this.snareNoiseBuffer) return;

    const src = ctx.createBufferSource();
    src.buffer = this.snareNoiseBuffer;

    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(5200, time);
    bp.Q.value = 1.4;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(level, time + 0.003);
    env.gain.exponentialRampToValueAtTime(0.0001, time + 0.065);

    src.connect(bp);
    bp.connect(env);
    env.connect(this.musicBus);
    src.start(time);
    src.stop(time + 0.08);

    src.onended = () => {
      src.disconnect();
      bp.disconnect();
      env.disconnect();
    };
  }

  private createWhiteNoiseBuffer(ctx: AudioContext, seconds: number): AudioBuffer {
    const length = Math.max(1, Math.floor(ctx.sampleRate * seconds));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  private createImpulseBuffer(ctx: AudioContext, seconds: number): AudioBuffer {
    const length = Math.max(1, Math.floor(ctx.sampleRate * seconds));
    const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = buffer.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < length; i++) {
        const decay = Math.pow(1 - i / length, 2.8);
        const white = (Math.random() * 2 - 1) * decay;
        lp = lp * 0.72 + white * 0.28;
        data[i] = lp;
      }
    }
    return buffer;
  }

  private createVinylBuffer(ctx: AudioContext, seconds: number): AudioBuffer {
    const length = Math.max(1, Math.floor(ctx.sampleRate * seconds));
    const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = buffer.getChannelData(ch);
      let brown = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        brown = (brown + 0.02 * white) / 1.02;
        const crackle = Math.random() < 0.0014 ? (Math.random() * 2 - 1) * 0.42 : 0;
        const hiss = white * 0.032;
        data[i] = brown * 0.14 + hiss + crackle;
      }
      crossfadeLoopEnds(data, 4096);
    }
    return buffer;
  }

  private createRainBuffer(ctx: AudioContext, seconds: number): AudioBuffer {
    const length = Math.max(1, Math.floor(ctx.sampleRate * seconds));
    const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = buffer.getChannelData(ch);
      let pink0 = 0;
      let pink1 = 0;
      let pink2 = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        pink0 = 0.997 * pink0 + white * 0.029;
        pink1 = 0.985 * pink1 + white * 0.032;
        pink2 = 0.95 * pink2 + white * 0.048;
        const droplet = Math.random() < 0.0008 ? (Math.random() * 2 - 1) * 0.16 : 0;
        data[i] = (pink0 + pink1 + pink2) * 0.24 + droplet;
      }
      crossfadeLoopEnds(data, 4096);
    }
    return buffer;
  }
}
