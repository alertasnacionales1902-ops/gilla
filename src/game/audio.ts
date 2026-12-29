import type { SurfaceType } from './types';

/**
 * Spatial 3D procedural Web Audio synthesizer.
 * Features stereo panning so Left Hand (LMB) slaps sound on the left,
 * Right Hand (RMB) slaps sound on the right, plus soft forest breeze ambience.
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private ambientGain: GainNode | null = null;
  private humGain: GainNode | null = null;
  private radioGain: GainNode | null = null;
  private radioPanner: StereoPannerNode | null = null;
  private radioTimer: number | null = null;
  private radioStep = 0;
  private radioEnabled = true;
  private muted = false;

  public unlock() {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.buildNoiseBuffer();
      this.startAmbientBreeze();
      this.startBackroomsHum();
      this.startRadioSequencer();
    }
    if (this.ctx.state === 'suspended' && !this.muted) {
      this.ctx.resume().catch(() => {});
    }
  }

  public setMuted(m: boolean) {
    this.muted = m;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    if (this.ambientGain) this.ambientGain.gain.setTargetAtTime(m ? 0 : 0.022, t, 0.1);
    if (this.humGain && m) this.humGain.gain.setTargetAtTime(0, t, 0.1);
    if (this.radioGain && m) this.radioGain.gain.setTargetAtTime(0, t, 0.08);
  }

  public isMuted() {
    return this.muted;
  }

  public setRadioEnabled(enabled: boolean) {
    this.radioEnabled = enabled;
    if (!enabled && this.radioGain && this.ctx) {
      this.radioGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.08);
    }
  }

  public toggleRadio(): boolean {
    this.setRadioEnabled(!this.radioEnabled);
    return this.radioEnabled;
  }

  public isRadioEnabled(): boolean {
    return this.radioEnabled;
  }

  private buildNoiseBuffer() {
    if (!this.ctx) return;
    const len = this.ctx.sampleRate * 2.0;
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buffer;
  }

  private startAmbientBreeze() {
    if (!this.ctx || !this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 420;
    filter.Q.value = 0.65;

    // Gentle wind swell LFO
    const lfo = this.ctx.createOscillator();
    const lfoGain = this.ctx.createGain();
    lfo.frequency.value = 0.11;
    lfoGain.gain.value = 180;
    lfo.connect(lfoGain).connect(filter.frequency);
    lfo.start();

    const gain = this.ctx.createGain();
    gain.gain.value = this.muted ? 0 : 0.022;
    this.ambientGain = gain;

    src.connect(filter).connect(gain).connect(this.ctx.destination);
    src.start();
  }

  private startBackroomsHum() {
    if (!this.ctx) return;
    const gain = this.ctx.createGain();
    gain.gain.value = 0;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 260;

    // Classic subtle Level 0 60Hz + 120Hz fluorescent ballast hum
    const osc1 = this.ctx.createOscillator();
    osc1.type = 'sawtooth';
    osc1.frequency.value = 60;
    const g1 = this.ctx.createGain();
    g1.gain.value = 0.25;

    const osc2 = this.ctx.createOscillator();
    osc2.type = 'triangle';
    osc2.frequency.value = 120.4;
    const g2 = this.ctx.createGain();
    g2.gain.value = 0.18;

    osc1.connect(g1).connect(filter);
    osc2.connect(g2).connect(filter);
    filter.connect(gain).connect(this.ctx.destination);
    osc1.start();
    osc2.start();
    this.humGain = gain;
  }

  private startRadioSequencer() {
    if (!this.ctx) return;
    const masterGain = this.ctx.createGain();
    masterGain.gain.value = 0;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 1950;
    lp.Q.value = 0.7;

    lp.connect(masterGain);
    if (this.ctx.createStereoPanner) {
      const panner = this.ctx.createStereoPanner();
      panner.pan.value = 0;
      masterGain.connect(panner).connect(this.ctx.destination);
      this.radioPanner = panner;
    } else {
      masterGain.connect(this.ctx.destination);
    }
    this.radioGain = masterGain;

    // Cozy 88 BPM lo-fi electric piano progression: Fmaj7 -> Em7 -> Dm7 -> Cmaj7
    const chords = [
      [174.61, 220.0, 261.63, 329.63],
      [164.81, 196.0, 246.94, 293.66],
      [146.83, 174.61, 220.0, 261.63],
      [130.81, 164.81, 196.0, 246.94],
    ];
    const bass = [87.31, 82.41, 73.42, 65.41];
    const melody = [523.25, 0, 440.0, 392.0, 493.88, 0, 392.0, 329.63, 440.0, 0, 349.23, 329.63, 392.0, 0, 329.63, 293.66];

    const stepMs = 340; // ~88 BPM eighth-note pulse
    this.radioTimer = window.setInterval(() => {
      if (!this.ctx || !this.radioEnabled || this.muted || this.ctx.state !== 'running') return;
      if (this.radioGain && this.radioGain.gain.value < 0.002) return;
      const now = this.ctx.currentTime;
      const step = this.radioStep % 16;
      const bar = Math.floor(step / 4);
      const beatInBar = step % 4;

      // Soft warm Rhodes chord pad on beat 0 of each bar
      if (beatInBar === 0) {
        for (const freq of chords[bar]) {
          const osc = this.ctx.createOscillator();
          const g = this.ctx.createGain();
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(freq, now);
          g.gain.setValueAtTime(0.001, now);
          g.gain.linearRampToValueAtTime(0.055, now + 0.06);
          g.gain.exponentialRampToValueAtTime(0.001, now + 1.3);
          osc.connect(g).connect(lp);
          osc.start(now);
          osc.stop(now + 1.34);
        }
        // Warm sub bass note
        const bOsc = this.ctx.createOscillator();
        const bG = this.ctx.createGain();
        bOsc.type = 'sine';
        bOsc.frequency.setValueAtTime(bass[bar], now);
        bG.gain.setValueAtTime(0.001, now);
        bG.gain.linearRampToValueAtTime(0.11, now + 0.04);
        bG.gain.exponentialRampToValueAtTime(0.001, now + 1.05);
        bOsc.connect(bG).connect(lp);
        bOsc.start(now);
        bOsc.stop(now + 1.1);
      }

      // Soft kick on beats 0 & 2
      if (beatInBar === 0 || beatInBar === 2) {
        const k = this.ctx.createOscillator();
        const kg = this.ctx.createGain();
        k.type = 'sine';
        k.frequency.setValueAtTime(118, now);
        k.frequency.exponentialRampToValueAtTime(42, now + 0.09);
        kg.gain.setValueAtTime(0.09, now);
        kg.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
        k.connect(kg).connect(lp);
        k.start(now);
        k.stop(now + 0.12);
      }

      // Soft hi-hat tick on off-beats
      if (this.noiseBuffer && (beatInBar === 1 || beatInBar === 3)) {
        const n = this.ctx.createBufferSource();
        n.buffer = this.noiseBuffer;
        const hp = this.ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = 5200;
        const ng = this.ctx.createGain();
        ng.gain.setValueAtTime(0.022, now);
        ng.gain.exponentialRampToValueAtTime(0.001, now + 0.04);
        n.connect(hp).connect(ng).connect(lp);
        n.start(now);
        n.stop(now + 0.05);
      }

      // Delicate bell-like melody note
      const mel = melody[step];
      if (mel > 0) {
        const m = this.ctx.createOscillator();
        const mg = this.ctx.createGain();
        m.type = 'sine';
        m.frequency.setValueAtTime(mel, now);
        mg.gain.setValueAtTime(0.001, now);
        mg.gain.linearRampToValueAtTime(0.036, now + 0.02);
        mg.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
        m.connect(mg).connect(lp);
        m.start(now);
        m.stop(now + 0.5);
      }

      this.radioStep = (this.radioStep + 1) % 16;
    }, stepMs);
  }

  public updateSpatialAmbience(
    camX: number,
    camY: number,
    camZ: number,
    camRightX: number,
    camRightZ: number,
    radioX: number | null,
    radioY: number | null,
    radioZ: number | null,
    mapId: 'playground' | 'backrooms',
  ) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    if (this.muted) {
      this.ambientGain?.gain.setTargetAtTime(0, t, 0.1);
      this.humGain?.gain.setTargetAtTime(0, t, 0.1);
      this.radioGain?.gain.setTargetAtTime(0, t, 0.1);
      return;
    }

    if (mapId === 'backrooms') {
      this.ambientGain?.gain.setTargetAtTime(0, t, 0.2);
      this.humGain?.gain.setTargetAtTime(0.032, t, 0.25);
      this.radioGain?.gain.setTargetAtTime(0, t, 0.12);
      return;
    }

    // Playground / Spawn Hall
    this.ambientGain?.gain.setTargetAtTime(0.02, t, 0.2);
    this.humGain?.gain.setTargetAtTime(0, t, 0.2);

    if (this.radioGain && this.radioEnabled && radioX !== null && radioY !== null && radioZ !== null) {
      const dx = radioX - camX;
      const dy = radioY - camY;
      const dz = radioZ - camZ;
      const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
      // Smoothly audible throughout Spawn Hall (~26m radius), fades out outdoors
      const att = Math.max(0, 1 - dist / 28);
      const gain = att * att * 0.42;
      this.radioGain.gain.setTargetAtTime(gain, t, 0.12);
      if (this.radioPanner && dist > 0.05) {
        const pan = ((dx * camRightX + dz * camRightZ) / dist) * 0.85;
        this.radioPanner.pan.setTargetAtTime(Math.max(-0.9, Math.min(0.9, pan)), t, 0.1);
      }
    } else {
      this.radioGain?.gain.setTargetAtTime(0, t, 0.12);
    }
  }

  private ready(): boolean {
    return !this.muted && !!this.ctx && this.ctx.state === 'running';
  }

  private connectPanned(node: AudioNode, pan: number) {
    if (!this.ctx) return;
    if (this.ctx.createStereoPanner) {
      const panner = this.ctx.createStereoPanner();
      panner.pan.value = Math.max(-0.9, Math.min(0.9, pan));
      node.connect(panner).connect(this.ctx.destination);
    } else {
      node.connect(this.ctx.destination);
    }
  }

  public playHandSlap(surface: SurfaceType, intensity = 0.6, pan = 0) {
    if (!this.ready() || !this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const vol = Math.min(0.32, 0.1 + intensity * 0.18);

    const osc = this.ctx.createOscillator();
    const oscGain = this.ctx.createGain();
    let startFreq = 148;
    let endFreq = 54;
    if (surface === 'wood') {
      startFreq = 225;
      endFreq = 86;
    } else if (surface === 'stone' || surface === 'metal') {
      startFreq = 278;
      endFreq = 112;
    } else if (surface === 'bark') {
      startFreq = 190;
      endFreq = 68;
    }
    const jitter = 0.9 + Math.random() * 0.2;
    osc.type = surface === 'wood' ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(startFreq * jitter, now);
    osc.frequency.exponentialRampToValueAtTime(endFreq * jitter, now + 0.075);
    oscGain.gain.setValueAtTime(vol, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    osc.connect(oscGain);
    this.connectPanned(oscGain, pan);
    osc.start(now);
    osc.stop(now + 0.095);

    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value =
      surface === 'grass' ? 920 : surface === 'stone' ? 2050 : surface === 'wood' ? 1420 : 1220;
    filter.Q.value = surface === 'grass' ? 1.0 : 2.2;
    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(vol * 0.72, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
    noise.connect(filter).connect(nGain);
    this.connectPanned(nGain, pan);
    noise.start(now);
    noise.stop(now + 0.06);
  }

  public playWallBounce(pan = 0) {
    if (!this.ready() || !this.ctx) return;
    this.playHandSlap('stone', 0.92, pan);
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(210, now);
    osc.frequency.exponentialRampToValueAtTime(390, now + 0.11);
    gain.gain.setValueAtTime(0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    osc.connect(gain);
    this.connectPanned(gain, pan);
    osc.start(now);
    osc.stop(now + 0.14);
  }

  public playJump(boosted = false) {
    if (!this.ready() || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    const base = boosted ? 175 : 132;
    osc.frequency.setValueAtTime(base, now);
    osc.frequency.exponentialRampToValueAtTime(base * 2.15, now + 0.13);
    gain.gain.setValueAtTime(0.15, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    osc.connect(gain).connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.16);
  }

  public playLand(surface: SurfaceType, impactSpeed: number) {
    if (!this.ready() || !this.ctx) return;
    const norm = Math.min(1, impactSpeed / 16);
    this.playHandSlap(surface, 0.35 + norm * 0.7, 0);
    if (norm > 0.32) {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(102, now);
      osc.frequency.exponentialRampToValueAtTime(38, now + 0.14);
      gain.gain.setValueAtTime(0.22 * norm, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
      osc.connect(gain).connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.16);
    }
  }

  public playBounce() {
    if (!this.ready() || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(560, now + 0.18);
    osc.frequency.exponentialRampToValueAtTime(300, now + 0.36);
    gain.gain.setValueAtTime(0.28, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
    osc.connect(gain).connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.4);
  }

  public playBell(pan = 0) {
    if (!this.ready() || !this.ctx) return;
    const now = this.ctx.currentTime;
    const freqs = [660, 990, 1320, 1985];
    freqs.forEach((f, idx) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, now);
      const peak = 0.16 / (idx + 1);
      gain.gain.setValueAtTime(peak, now);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + 1.25 - idx * 0.2);
      osc.connect(gain);
      this.connectPanned(gain, pan);
      osc.start(now);
      osc.stop(now + 1.3);
    });
  }

  public playSlapProp(pan = 0) {
    if (!this.ready() || !this.ctx) return;
    this.playHandSlap('wood', 0.9, pan);
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(245, now);
    osc.frequency.exponentialRampToValueAtTime(110, now + 0.11);
    gain.gain.setValueAtTime(0.2, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    osc.connect(gain);
    this.connectPanned(gain, pan);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  public playVoteTap(pan = 0) {
    if (!this.ready() || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(780, now + 0.08);
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    osc.connect(gain);
    this.connectPanned(gain, pan);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  public playRadioToggle(on: boolean, pan = 0) {
    if (!this.ready() || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(on ? 320 : 480, now);
    osc.frequency.exponentialRampToValueAtTime(on ? 640 : 210, now + 0.11);
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    osc.connect(gain);
    this.connectPanned(gain, pan);
    osc.start(now);
    osc.stop(now + 0.14);
  }

  public playMonsterReveal() {
    if (!this.ready() || !this.ctx) return;
    const now = this.ctx.currentTime;
    // Deep dread brass drone + metallic dissonance
    [55, 58.27, 110].forEach((freq, i) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const g = this.ctx.createGain();
      osc.type = i === 2 ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.linearRampToValueAtTime(freq * 0.92, now + 1.8);
      filter.type = 'lowpass';
      filter.frequency.value = 380;
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(i === 2 ? 0.08 : 0.18, now + 0.12);
      g.gain.exponentialRampToValueAtTime(0.001, now + 2.1);
      osc.connect(filter).connect(g).connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 2.15);
    });
  }

  public playSurvivorReveal() {
    if (!this.ready() || !this.ctx) return;
    const now = this.ctx.currentTime;
    // Tense cool notification pulse distinct from monster reveal
    [392, 466.16, 587.33].forEach((freq, idx) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.09);
      g.gain.setValueAtTime(0.001, now + idx * 0.09);
      g.gain.linearRampToValueAtTime(0.11, now + idx * 0.09 + 0.03);
      g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.09 + 0.72);
      osc.connect(g).connect(this.ctx.destination);
      osc.start(now + idx * 0.09);
      osc.stop(now + idx * 0.09 + 0.75);
    });
  }

  public playMonsterAttack() {
    if (!this.ready() || !this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    // Heavy low lunge swipe
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(145, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.34);
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 340;
    g.gain.setValueAtTime(0.22, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
    osc.connect(lp).connect(g).connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.38);

    const n = this.ctx.createBufferSource();
    n.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(850, now);
    bp.frequency.exponentialRampToValueAtTime(220, now + 0.24);
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.18, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    n.connect(bp).connect(ng).connect(this.ctx.destination);
    n.start(now);
    n.stop(now + 0.28);
  }

  public playMonsterGrab() {
    if (!this.ready() || !this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    // Sudden clamping thud + muffled low dread hit
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(110, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.22);
    g.gain.setValueAtTime(0.28, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
    osc.connect(g).connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.27);

    const n = this.ctx.createBufferSource();
    n.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(480, now);
    bp.frequency.exponentialRampToValueAtTime(160, now + 0.16);
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.16, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    n.connect(bp).connect(ng).connect(this.ctx.destination);
    n.start(now);
    n.stop(now + 0.2);
  }

  public playCaptureSting() {
    if (!this.ready() || !this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    [65.4, 92.5, 196, 207.65].forEach((freq, i) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = i < 2 ? 'sawtooth' : 'square';
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.linearRampToValueAtTime(freq * 0.85, now + 1.4);
      const f = this.ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = 620;
      g.gain.setValueAtTime(0.14, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 1.5);
      osc.connect(f).connect(g).connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 1.55);
    });
    const n = this.ctx.createBufferSource();
    n.buffer = this.noiseBuffer;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.24, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
    n.connect(g).connect(this.ctx.destination);
    n.start(now);
    n.stop(now + 0.48);
  }

  public playCameraSwitch() {
    if (!this.ready() || !this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    // Mechanical relay click + brief CRT static burst
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(980, now);
    osc.frequency.exponentialRampToValueAtTime(240, now + 0.04);
    g.gain.setValueAtTime(0.09, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    osc.connect(g).connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.055);

    const n = this.ctx.createBufferSource();
    n.buffer = this.noiseBuffer;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 1800;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.07, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    n.connect(hp).connect(ng).connect(this.ctx.destination);
    n.start(now);
    n.stop(now + 0.1);
  }

  public dispose() {
    if (this.radioTimer !== null) {
      window.clearInterval(this.radioTimer);
      this.radioTimer = null;
    }
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
