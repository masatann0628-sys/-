import { GameSettings, MessagePriority, WeatherType } from '../types/game';

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private ambientGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  // Continuous loop nodes
  private engineOscA: OscillatorNode | null = null;
  private engineOscB: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;

  private oceanFilter: BiquadFilterNode | null = null;
  private oceanGain: GainNode | null = null;

  private machineOsc: OscillatorNode | null = null;
  private machineGain: GainNode | null = null;

  private rainFilter: BiquadFilterNode | null = null;
  private rainGain: GainNode | null = null;

  private unlocked = false;
  private alarmTimer = 0;
  private faultAlarmTimer = 0;
  private stepTimer = 0;

  private masterVolume = 0.75;
  private sfxVolume = 0.85;
  private ambientVolume = 0.65;
  private voiceVolume = 0.8;
  private voiceEnabled = false;
  private lastSpokenAt = 0;

  applySettings(settings: GameSettings): void {
    this.masterVolume = settings.masterVolume;
    this.sfxVolume = settings.sfxVolume;
    this.ambientVolume = settings.ambientVolume;
    this.voiceVolume = settings.voiceVolume;
    this.voiceEnabled = settings.voiceEnabled;
    if (!this.voiceEnabled && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    this.syncGains();
  }

  private syncGains(): void {
    if (!this.ctx || !this.masterGain || !this.sfxGain || !this.ambientGain) return;
    const now = this.ctx.currentTime;
    this.masterGain.gain.setTargetAtTime(this.masterVolume, now, 0.05);
    this.sfxGain.gain.setTargetAtTime(this.sfxVolume, now, 0.05);
    this.ambientGain.gain.setTargetAtTime(this.ambientVolume, now, 0.05);
  }

  unlock(): void {
    if (this.unlocked) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      this.ctx = ctx;

      this.masterGain = ctx.createGain();
      this.sfxGain = ctx.createGain();
      this.ambientGain = ctx.createGain();

      this.sfxGain.connect(this.masterGain);
      this.ambientGain.connect(this.masterGain);
      this.masterGain.connect(ctx.destination);
      this.syncGains();

      // Shared 3-second soft pink-brown procedural noise buffer
      const length = ctx.sampleRate * 3;
      const buf = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buf.getChannelData(0);
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.997 * b0 + white * 0.029;
        b1 = 0.985 * b1 + white * 0.032;
        b2 = 0.95 * b2 + white * 0.048;
        data[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + white * 0.14) * 1.6));
      }
      this.noiseBuffer = buf;

      // Engine harmonic hum
      this.engineOscA = ctx.createOscillator();
      this.engineOscB = ctx.createOscillator();
      this.engineOscA.type = 'sawtooth';
      this.engineOscB.type = 'triangle';
      this.engineOscA.frequency.value = 34;
      this.engineOscB.frequency.value = 68;
      this.engineFilter = ctx.createBiquadFilter();
      this.engineFilter.type = 'lowpass';
      this.engineFilter.frequency.value = 105;
      this.engineGain = ctx.createGain();
      this.engineGain.gain.value = 0.0;
      this.engineOscA.connect(this.engineFilter);
      this.engineOscB.connect(this.engineFilter);
      this.engineFilter.connect(this.engineGain);
      this.engineGain.connect(this.ambientGain);
      this.engineOscA.start();
      this.engineOscB.start();

      // Interior hull / electric transformer drone
      this.machineOsc = ctx.createOscillator();
      this.machineOsc.type = 'sine';
      this.machineOsc.frequency.value = 58;
      this.machineGain = ctx.createGain();
      this.machineGain.gain.value = 0.0;
      this.machineOsc.connect(this.machineGain);
      this.machineGain.connect(this.ambientGain);
      this.machineOsc.start();

      // Underwater deep pressure noise
      const oceanSrc = ctx.createBufferSource();
      oceanSrc.buffer = buf;
      oceanSrc.loop = true;
      this.oceanFilter = ctx.createBiquadFilter();
      this.oceanFilter.type = 'lowpass';
      this.oceanFilter.frequency.value = 180;
      this.oceanGain = ctx.createGain();
      this.oceanGain.gain.value = 0.0;
      oceanSrc.connect(this.oceanFilter);
      this.oceanFilter.connect(this.oceanGain);
      this.oceanGain.connect(this.ambientGain);
      oceanSrc.start();

      // Surface rain & spray hiss
      const rainSrc = ctx.createBufferSource();
      rainSrc.buffer = buf;
      rainSrc.loop = true;
      this.rainFilter = ctx.createBiquadFilter();
      this.rainFilter.type = 'bandpass';
      this.rainFilter.frequency.value = 1600;
      this.rainFilter.Q.value = 0.7;
      this.rainGain = ctx.createGain();
      this.rainGain.gain.value = 0.0;
      rainSrc.connect(this.rainFilter);
      this.rainFilter.connect(this.rainGain);
      this.rainGain.connect(this.ambientGain);
      rainSrc.start();

      this.unlocked = true;
    } catch {
      // Headless or blocked audio context
    }
  }

  updateContinuous(
    dt: number,
    active: boolean,
    params: {
      rpm: number;
      depth: number;
      silent: boolean;
      inInterior: boolean;
      weather: WeatherType;
      incomingTorpedo: boolean;
      hasFault: boolean;
      flooding: boolean;
      engineFault: boolean;
    },
  ): void {
    if (!this.ctx || !this.unlocked || !this.engineGain || !this.oceanGain || !this.machineGain || !this.rainGain) {
      return;
    }
    const now = this.ctx.currentTime;
    if (!active) {
      this.engineGain.gain.setTargetAtTime(0.012, now, 0.2);
      this.oceanGain.gain.setTargetAtTime(0.06, now, 0.2);
      this.machineGain.gain.setTargetAtTime(0.0, now, 0.2);
      this.rainGain.gain.setTargetAtTime(0.0, now, 0.2);
      return;
    }

    const rpmAbs = Math.min(1, Math.abs(params.rpm));
    const stutter = params.engineFault ? 1 + Math.sin(now * 19) * 0.25 : 1;
    const baseFreq = (28 + rpmAbs * 56) * stutter;
    this.engineOscA?.frequency.setTargetAtTime(baseFreq, now, 0.08);
    this.engineOscB?.frequency.setTargetAtTime(baseFreq * 1.98, now, 0.08);
    this.engineFilter?.frequency.setTargetAtTime(75 + rpmAbs * 190 + (params.silent ? -25 : 0), now, 0.1);
    const engLevel = (params.silent ? 0.025 : 0.045) + rpmAbs * (params.inInterior ? 0.12 : 0.09);
    this.engineGain.gain.setTargetAtTime(engLevel, now, 0.12);

    // Interior machinery hum drops notably in silent running
    this.machineGain.gain.setTargetAtTime(params.inInterior ? (params.silent ? 0.012 : 0.045) : 0.008, now, 0.15);

    // Ocean turbulence increases slightly at higher speed and shallower stormy sea
    const surfaceFactor = Math.max(0, 1 - params.depth / 55);
    const stormBoost = params.weather === 'storm' ? 0.11 : params.weather === 'rain' ? 0.05 : 0;
    this.oceanFilter?.frequency.setTargetAtTime(params.inInterior ? 130 : 210 + surfaceFactor * 260, now, 0.2);
    this.oceanGain.gain.setTargetAtTime(0.08 + rpmAbs * 0.1 + stormBoost * surfaceFactor, now, 0.2);

    // Rain audibility near surface or in periscope
    const rainWeight = params.weather === 'storm' ? 0.16 : params.weather === 'rain' ? 0.095 : 0;
    const rainFinal = rainWeight * Math.max(0, 1 - params.depth / 26) * (params.inInterior ? 0.2 : 1.0);
    this.rainGain.gain.setTargetAtTime(rainFinal, now, 0.2);

    // Torpedo dive-klaxon alarm
    if (params.incomingTorpedo) {
      this.alarmTimer -= dt;
      if (this.alarmTimer <= 0) {
        this.playTorpedoAlarmPulse();
        this.alarmTimer = 1.25;
      }
    } else {
      this.alarmTimer = 0.1;
    }

    // Malfunction / flooding caution beep
    if (params.flooding || params.hasFault) {
      this.faultAlarmTimer -= dt;
      if (this.faultAlarmTimer <= 0) {
        this.playFaultBeep(params.flooding);
        this.faultAlarmTimer = params.flooding ? 2.4 : 4.8;
      }
    } else {
      this.faultAlarmTimer = 0.6;
    }
  }

  playSwitch(): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1120, now);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.045);
    g.gain.setValueAtTime(0.11, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.055);
  }

  playFootstep(dt: number, sprint: boolean): void {
    this.stepTimer -= dt;
    if (this.stepTimer > 0) return;
    this.stepTimer = sprint ? 0.34 : 0.49;
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 340 + Math.random() * 140;
    filter.Q.value = 3.2;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.12, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.sfxGain);
    src.start(now, Math.random() * 1.5, 0.1);
  }

  playSonarPing(echoDelaySec?: number, isEnemy = false): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const freq = isEnemy ? 1640 : 1280;
    const peak = isEnemy ? 0.09 : 0.24;

    const triggerTone = (startTime: number, f: number, gainAmp: number, duration: number) => {
      if (!this.ctx || !this.sfxGain) return;
      const osc = this.ctx.createOscillator();
      const over = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      over.type = 'sine';
      osc.frequency.setValueAtTime(f, startTime);
      over.frequency.setValueAtTime(f * 2.004, startTime);
      g.gain.setValueAtTime(0.0001, startTime);
      g.gain.linearRampToValueAtTime(gainAmp, startTime + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0008, startTime + duration);

      const overGain = this.ctx.createGain();
      overGain.gain.value = 0.18;
      osc.connect(g);
      over.connect(overGain);
      overGain.connect(g);
      g.connect(this.sfxGain);
      osc.start(startTime);
      over.start(startTime);
      osc.stop(startTime + duration + 0.05);
      over.stop(startTime + duration + 0.05);
    };

    triggerTone(now, freq, peak, isEnemy ? 0.9 : 1.75);
    if (echoDelaySec && echoDelaySec > 0.15 && echoDelaySec < 3.6) {
      triggerTone(now + echoDelaySec, freq * 0.985, peak * 0.28, 1.15);
    }
  }

  playContactBlip(): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(760, now);
    osc.frequency.setValueAtTime(980, now + 0.07);
    g.gain.setValueAtTime(0.09, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.24);
  }

  private playTorpedoAlarmPulse(): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(480, now);
    osc.frequency.linearRampToValueAtTime(760, now + 0.28);
    osc.frequency.linearRampToValueAtTime(460, now + 0.56);
    filter.type = 'bandpass';
    filter.frequency.value = 920;
    filter.Q.value = 1.4;
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.16, now + 0.04);
    g.gain.setValueAtTime(0.16, now + 0.46);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.62);
    osc.connect(filter);
    filter.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.65);
  }

  private playFaultBeep(urgent: boolean): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const count = urgent ? 2 : 1;
    for (let i = 0; i < count; i++) {
      const t = now + i * 0.19;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(urgent ? 640 : 520, t);
      g.gain.setValueAtTime(0.055, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.13);
      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + 0.14);
    }
  }

  playTorpedoLaunch(): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    // Pneumatic tube thump
    const osc = this.ctx.createOscillator();
    const og = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(36, now + 0.35);
    og.gain.setValueAtTime(0.32, now);
    og.gain.exponentialRampToValueAtTime(0.001, now + 0.4);
    osc.connect(og);
    og.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.42);

    // Bubble expulsion roar
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(520, now);
    filter.frequency.exponentialRampToValueAtTime(220, now + 1.1);
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.01, now);
    ng.gain.linearRampToValueAtTime(0.28, now + 0.08);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 1.25);
    src.connect(filter);
    filter.connect(ng);
    ng.connect(this.sfxGain);
    src.start(now, 0, 1.3);
  }

  playMissileLaunch(): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(260, now);
    filter.frequency.exponentialRampToValueAtTime(1450, now + 0.95);
    filter.frequency.exponentialRampToValueAtTime(600, now + 1.9);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.02, now);
    g.gain.linearRampToValueAtTime(0.35, now + 0.22);
    g.gain.exponentialRampToValueAtTime(0.001, now + 2.0);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.sfxGain);
    src.start(now, 0, 2.05);
  }

  playExplosion(distanceMeters: number, scale = 1): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const atten = Math.max(0.09, Math.min(1, 520 / (distanceMeters + 220))) * scale;
    const now = this.ctx.currentTime;

    const sub = this.ctx.createOscillator();
    const sg = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(92, now);
    sub.frequency.exponentialRampToValueAtTime(21, now + 1.15);
    sg.gain.setValueAtTime(0.48 * atten, now);
    sg.gain.exponentialRampToValueAtTime(0.001, now + 1.3);
    sub.connect(sg);
    sg.connect(this.sfxGain);
    sub.start(now);
    sub.stop(now + 1.35);

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(Math.max(260, 1200 * atten), now);
    lp.frequency.exponentialRampToValueAtTime(95, now + 1.9);
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.45 * atten, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 2.0);
    src.connect(lp);
    lp.connect(ng);
    ng.connect(this.sfxGain);
    src.start(now, 0, 2.05);
  }

  playCountermeasure(kind: 'flare' | 'chaff'): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = kind === 'chaff' ? 1900 : 880;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(kind === 'chaff' ? 0.26 : 0.22, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + (kind === 'chaff' ? 0.55 : 0.9));
    src.connect(filter);
    filter.connect(g);
    g.connect(this.sfxGain);
    src.start(now, 0.2, 0.95);
  }

  playEmergencyBlow(): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(420, now);
    filter.frequency.linearRampToValueAtTime(950, now + 1.8);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.02, now);
    g.gain.linearRampToValueAtTime(0.34, now + 0.2);
    g.gain.exponentialRampToValueAtTime(0.001, now + 2.6);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.sfxGain);
    src.start(now, 0, 2.7);
  }

  playThunder(): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(420, now);
    lp.frequency.exponentialRampToValueAtTime(70, now + 2.8);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.01, now);
    g.gain.linearRampToValueAtTime(0.28, now + 0.14);
    g.gain.exponentialRampToValueAtTime(0.001, now + 2.9);
    src.connect(lp);
    lp.connect(g);
    g.connect(this.sfxGain);
    src.start(now, 0, 2.95);
  }

  playCrewBroadcast(text: string, priority: MessagePriority, whispered: boolean): void {
    if (this.ctx && this.sfxGain) {
      const now = this.ctx.currentTime;
      const amp = whispered ? 0.025 : priority === 'urgent' ? 0.08 : 0.045;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(priority === 'urgent' ? 880 : 620, now);
      osc.frequency.setValueAtTime(priority === 'urgent' ? 1170 : 780, now + 0.06);
      g.gain.setValueAtTime(amp, now);
      g.gain.exponentialRampToValueAtTime(0.0008, now + 0.16);
      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.18);
    }

    if (
      this.voiceEnabled &&
      this.masterVolume > 0.02 &&
      this.voiceVolume > 0.02 &&
      typeof window !== 'undefined' &&
      'speechSynthesis' in window
    ) {
      const perfNow = performance.now();
      if (priority !== 'urgent' && perfNow - this.lastSpokenAt < 3400) return;
      this.lastSpokenAt = perfNow;
      try {
        if (priority === 'urgent') {
          window.speechSynthesis.cancel();
        }
        const utter = new SpeechSynthesisUtterance(text);
        utter.lang = 'ja-JP';
        utter.volume = Math.min(1, this.masterVolume * this.voiceVolume * (whispered ? 0.45 : 0.92));
        utter.rate = priority === 'urgent' ? 1.18 : whispered ? 0.9 : 1.04;
        utter.pitch = whispered ? 0.85 : 0.96;
        window.speechSynthesis.speak(utter);
      } catch {
        // Ignore browser TTS unavailability
      }
    }
  }

  dispose(): void {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
    this.unlocked = false;
  }
}
