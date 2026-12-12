import type { BikeClass, WeatherType } from './types';

export class AudioManager {
  private ctx: AudioContext | null = null;
  private musicGain: GainNode | null = null;
  private musicSource: AudioBufferSourceNode | null = null;
  private musicBuffer: AudioBuffer | null = null;
  private musicLoading = false;
  private musicStarted = false;
  private fallbackTimer: number | null = null;
  private fallbackStep = 0;

  private engineOsc: OscillatorNode | null = null;
  private engineSubOsc: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private rainGain: GainNode | null = null;

  private initialized = false;
  public muted = false;
  public musicEnabled = true;
  public musicVolume = 0.36;

  unlock(): void {
    try {
      if (!this.initialized) {
        this.initialized = true;
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        this.ctx = new AudioCtx();
        this.setupEngineSynth();
        this.setupRainAmbience();
        this.setupMusicChannel();
      }
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume().then(() => {
          this.ensureMusicPlaying();
        });
      } else {
        this.ensureMusicPlaying();
      }
    } catch {
      // Ignore if audio context is unavailable in headless env
    }
  }

  private setupMusicChannel(): void {
    if (!this.ctx) return;
    this.musicGain = this.ctx.createGain();
    this.musicGain.gain.value = this.getEffectiveMusicGain();
    this.musicGain.connect(this.ctx.destination);
    void this.loadMusicTrack();
  }

  private async loadMusicTrack(): Promise<void> {
    if (!this.ctx || this.musicLoading || this.musicBuffer) return;
    this.musicLoading = true;
    try {
      const resp = await fetch('assets/audio/istanbul_groove.mp3');
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const arr = await resp.arrayBuffer();
      this.musicBuffer = await this.ctx.decodeAudioData(arr);
      this.ensureMusicPlaying();
    } catch {
      // Fallback to chill procedural Istanbul lo-fi groove if MP3 fails to load/decode
      this.startProceduralGroove();
    } finally {
      this.musicLoading = false;
    }
  }

  private ensureMusicPlaying(): void {
    if (!this.ctx || !this.musicGain) return;
    if (this.ctx.state !== 'running') return;
    this.updateMusicGain();

    if (this.musicBuffer && !this.musicStarted) {
      this.stopProceduralGroove();
      try {
        const src = this.ctx.createBufferSource();
        src.buffer = this.musicBuffer;
        src.loop = true;
        src.connect(this.musicGain);
        src.start(0);
        this.musicSource = src;
        this.musicStarted = true;
      } catch {
        this.startProceduralGroove();
      }
    }
  }

  /**
   * Lightweight procedural chill Istanbul lo-fi riding groove fallback
   * in case the MP3 track is unavailable or blocked.
   */
  private startProceduralGroove(): void {
    if (!this.ctx || !this.musicGain || this.fallbackTimer !== null) return;
    // Warm minor/Hijaz-flavored chord progression (Dm9 - Bbmaj7 - Gm7 - A7b9)
    const chords = [
      [293.66, 349.23, 440.0, 523.25],
      [233.08, 293.66, 349.23, 440.0],
      [196.0, 233.08, 293.66, 349.23],
      [220.0, 277.18, 329.63, 392.0],
    ];
    const bassNotes = [146.83, 116.54, 98.0, 110.0];

    const tick = () => {
      if (!this.ctx || !this.musicGain || this.ctx.state !== 'running') return;
      if (this.muted || !this.musicEnabled) return;
      const now = this.ctx.currentTime;
      const bar = Math.floor(this.fallbackStep / 4) % chords.length;
      const beat = this.fallbackStep % 4;

      if (beat === 0) {
        // Warm Rhodes-like chord pad
        for (const freq of chords[bar]) {
          const osc = this.ctx.createOscillator();
          const g = this.ctx.createGain();
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(freq, now);
          g.gain.setValueAtTime(0.001, now);
          g.gain.linearRampToValueAtTime(0.08, now + 0.06);
          g.gain.exponentialRampToValueAtTime(0.001, now + 1.85);
          osc.connect(g);
          g.connect(this.musicGain);
          osc.start(now);
          osc.stop(now + 1.9);
        }
      }

      // Soft muted bass pulse on beats 0 & 2
      if (beat === 0 || beat === 2) {
        const bOsc = this.ctx.createOscillator();
        const bg = this.ctx.createGain();
        bOsc.type = 'sine';
        bOsc.frequency.setValueAtTime(bassNotes[bar], now);
        bg.gain.setValueAtTime(0.001, now);
        bg.gain.linearRampToValueAtTime(0.18, now + 0.03);
        bg.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
        bOsc.connect(bg);
        bg.connect(this.musicGain);
        bOsc.start(now);
        bOsc.stop(now + 0.48);
      }

      this.fallbackStep += 1;
    };

    tick();
    this.fallbackTimer = window.setInterval(tick, 520);
  }

  private stopProceduralGroove(): void {
    if (this.fallbackTimer !== null) {
      window.clearInterval(this.fallbackTimer);
      this.fallbackTimer = null;
    }
  }

  private getEffectiveMusicGain(): number {
    if (this.muted || !this.musicEnabled) return 0;
    return this.musicVolume;
  }

  private updateMusicGain(): void {
    if (!this.ctx || !this.musicGain) return;
    this.musicGain.gain.setTargetAtTime(this.getEffectiveMusicGain(), this.ctx.currentTime, 0.08);
  }

  setMusicEnabled(enabled: boolean): void {
    this.musicEnabled = enabled;
    this.updateMusicGain();
    if (enabled) {
      this.ensureMusicPlaying();
    }
  }

  setMusicVolume(vol: number): void {
    this.musicVolume = Math.max(0, Math.min(0.8, vol));
    this.updateMusicGain();
  }

  private setupEngineSynth(): void {
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    const sub = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    osc.type = 'sawtooth';
    sub.type = 'triangle';
    osc.frequency.value = 54;
    sub.frequency.value = 27;

    filter.type = 'lowpass';
    filter.frequency.value = 220;
    filter.Q.value = 2.5;

    gain.gain.value = 0.0;

    osc.connect(filter);
    sub.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);

    osc.start();
    sub.start();

    this.engineOsc = osc;
    this.engineSubOsc = sub;
    this.engineFilter = filter;
    this.engineGain = gain;
  }

  private setupRainAmbience(): void {
    if (!this.ctx) return;
    const bufferSize = this.ctx.sampleRate * 2;
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * 0.5;
    }
    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1100;
    filter.Q.value = 0.7;

    const gain = this.ctx.createGain();
    gain.gain.value = 0;

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    noise.start();
    this.rainGain = gain;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    this.updateMusicGain();
    if (muted && this.engineGain && this.ctx) {
      this.engineGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
    }
    if (muted && this.rainGain && this.ctx) {
      this.rainGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
    }
  }

  updateContinuous(
    speedMs: number,
    bikeClass: BikeClass,
    weather: WeatherType,
    isPlaying: boolean
  ): void {
    if (!this.ctx || !this.engineOsc || !this.engineSubOsc || !this.engineFilter || !this.engineGain) {
      return;
    }
    const now = this.ctx.currentTime;
    if (this.muted || !isPlaying) {
      this.engineGain.gain.setTargetAtTime(0, now, 0.08);
      if (this.rainGain) this.rainGain.gain.setTargetAtTime(0, now, 0.1);
      return;
    }

    const baseHz = bikeClass === '250cc' ? 42 : bikeClass === '125cc' ? 52 : 64;
    const absSpeed = Math.abs(speedMs);
    const rpmNorm = Math.min(1, absSpeed / 26);
    const freq = baseHz + rpmNorm * (bikeClass === '250cc' ? 115 : 95);

    this.engineOsc.frequency.setTargetAtTime(freq, now, 0.06);
    this.engineSubOsc.frequency.setTargetAtTime(freq * 0.5, now, 0.06);
    this.engineFilter.frequency.setTargetAtTime(180 + rpmNorm * 650, now, 0.08);
    this.engineGain.gain.setTargetAtTime(0.025 + rpmNorm * 0.045, now, 0.08);

    if (this.rainGain) {
      const targetRain = weather === 'rainy' ? 0.045 : weather === 'snowy' ? 0.02 : 0;
      this.rainGain.gain.setTargetAtTime(targetRain, now, 0.3);
    }
  }

  playHorn(): void {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc2.type = 'triangle';
    osc.frequency.setValueAtTime(420, now);
    osc2.frequency.setValueAtTime(530, now);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    osc.connect(gain);
    osc2.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc2.start(now);
    osc.stop(now + 0.3);
    osc2.stop(now + 0.3);
  }

  playCash(): void {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    [880, 1318.5, 1760].forEach((freq, idx) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.06);
      gain.gain.setValueAtTime(0.07, now + idx * 0.06);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.06 + 0.24);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now + idx * 0.06);
      osc.stop(now + idx * 0.06 + 0.25);
    });
  }

  playNotification(): void {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    [660, 990].forEach((freq, idx) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + idx * 0.08);
      gain.gain.setValueAtTime(0.06, now + idx * 0.08);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.08 + 0.18);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now + idx * 0.08);
      osc.stop(now + idx * 0.08 + 0.2);
    });
  }

  playCrash(): void {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.28);
    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.34);
  }

  playBrakeScreech(): void {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(720, now);
    osc.frequency.linearRampToValueAtTime(510, now + 0.14);
    gain.gain.setValueAtTime(0.025, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.18);
  }
}
