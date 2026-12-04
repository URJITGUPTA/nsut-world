import type { Weather } from '@nsut/shared';

/**
 * Procedural audio: ambience (birds by day, crickets at night, rain) and
 * small UI/world sound effects synthesised with WebAudio — no audio files
 * to load or license. Requires a user gesture to start (the Play button).
 */
export class AudioManager {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private sfxBus!: GainNode;
  private ambBus!: GainNode;
  private rainGain!: GainNode;
  private rainFilter!: BiquadFilterNode;
  private noise!: AudioBuffer;
  private nextChirp = 0;
  private nextCricket = 0;
  ambienceOn = true;
  private engineOsc: OscillatorNode | null = null;
  private engineOsc2: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private engineKind: string | null = null;

  start() {
    if (this.ctx) {
      if (this.ctx.state !== 'running') void this.ctx.resume().catch(() => {});
      return;
    }
    try {
      this.ctx = new AudioContext();
    } catch {
      return;
    }
    const c = this.ctx;
    this.master = c.createGain();
    this.master.gain.value = 0.6;
    this.master.connect(c.destination);
    this.sfxBus = c.createGain();
    this.sfxBus.connect(this.master);
    this.ambBus = c.createGain();
    this.ambBus.gain.value = 0.7;
    this.ambBus.connect(this.master);

    // White noise buffer for rain and percussive sfx
    this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

    const src = c.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    this.rainFilter = c.createBiquadFilter();
    this.rainFilter.type = 'lowpass';
    this.rainFilter.frequency.value = 2200;
    this.rainGain = c.createGain();
    this.rainGain.gain.value = 0;
    src.connect(this.rainFilter).connect(this.rainGain).connect(this.ambBus);
    src.start();
  }

  setVolume(v: number) {
    if (this.ctx) this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05);
  }

  setAmbience(on: boolean) {
    this.ambienceOn = on;
    if (this.ctx) this.ambBus.gain.setTargetAtTime(on ? 0.7 : 0, this.ctx.currentTime, 0.2);
  }

  private tone(freq: number, dur: number, type: OscillatorType = 'square', vol = 0.08, slideTo?: number, bus?: GainNode, delay = 0) {
    const c = this.ctx;
    if (!c) return;
    const t = c.currentTime + delay;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(bus ?? this.sfxBus);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  private burst(dur: number, freq: number, vol: number, q = 1, delay = 0) {
    const c = this.ctx;
    if (!c) return;
    const t = c.currentTime + delay;
    const s = c.createBufferSource();
    s.buffer = this.noise;
    const f = c.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = freq;
    f.Q.value = q;
    const g = c.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(this.sfxBus);
    s.start(t, Math.random());
    s.stop(t + dur + 0.05);
  }

  step() {
    this.burst(0.05, 900 + Math.random() * 300, 0.05, 3);
  }
  blip() {
    this.tone(880, 0.07, 'square', 0.05, 1320);
  }
  pop() {
    this.tone(520, 0.09, 'triangle', 0.08, 980);
  }
  door() {
    this.burst(0.18, 180, 0.4, 1.5);
    this.tone(140, 0.14, 'sine', 0.12);
  }
  sit() {
    this.burst(0.12, 300, 0.2, 2);
  }
  kick() {
    this.burst(0.08, 250, 0.5, 1);
    this.tone(90, 0.1, 'sine', 0.2, 50);
  }
  bell() {
    this.tone(1760, 0.25, 'sine', 0.07);
    this.tone(1760, 0.25, 'sine', 0.07, undefined, undefined, 0.14);
  }
  cheer() {
    this.burst(1.2, 1400, 0.25, 0.6);
    [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.18, 'square', 0.05, undefined, undefined, i * 0.09));
  }
  thunder() {
    this.burst(2.2, 90, 0.9, 0.7);
    this.burst(1.4, 160, 0.4, 0.8, 0.15);
  }
  ignition(kind: string) {
    if (kind === 'car') {
      this.burst(0.35, 120, 0.5, 1.2);
      this.tone(70, 0.4, 'sawtooth', 0.06, 110);
    } else {
      this.tone(160, 0.25, 'sawtooth', 0.05, 240);
    }
  }

  horn(kind: string, vol = 1) {
    if (kind === 'cycle') return this.bell();
    if (kind === 'car') {
      this.tone(392, 0.32, 'square', 0.06 * vol);
      this.tone(494, 0.32, 'square', 0.05 * vol);
    } else {
      this.tone(880, 0.1, 'square', 0.05 * vol);
      this.tone(880, 0.1, 'square', 0.05 * vol, undefined, undefined, 0.14);
    }
  }

  /** Continuous engine hum whose pitch follows speed (0..1). Pass null to stop. */
  engine(kind: 'car' | 'scooter' | null, speed: number) {
    const c = this.ctx;
    if (!c) return;
    if (kind !== this.engineKind) {
      this.engineGain?.gain.setTargetAtTime(0, c.currentTime, 0.05);
      const oldA = this.engineOsc,
        oldB = this.engineOsc2;
      setTimeout(() => {
        oldA?.stop();
        oldB?.stop();
      }, 300);
      this.engineOsc = this.engineOsc2 = this.engineGain = null;
      this.engineKind = kind;
      if (!kind) return;
      const g = c.createGain();
      g.gain.value = 0;
      const f = c.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = kind === 'car' ? 420 : 900;
      const a = c.createOscillator();
      a.type = 'sawtooth';
      const b = c.createOscillator();
      b.type = 'square';
      a.connect(f);
      b.connect(f);
      f.connect(g).connect(this.sfxBus);
      a.start();
      b.start();
      this.engineOsc = a;
      this.engineOsc2 = b;
      this.engineGain = g;
    }
    if (!kind || !this.engineOsc || !this.engineOsc2 || !this.engineGain) return;
    const base = kind === 'car' ? 48 : 95,
      range = kind === 'car' ? 70 : 150;
    const f = base + range * Math.min(1, speed);
    this.engineOsc.frequency.setTargetAtTime(f, c.currentTime, 0.08);
    this.engineOsc2.frequency.setTargetAtTime(f * 0.5 + 1.5, c.currentTime, 0.08);
    this.engineGain.gain.setTargetAtTime(kind === 'car' ? 0.035 + speed * 0.03 : 0.02 + speed * 0.025, c.currentTime, 0.1);
  }

  /** Animal calls (vol 0..1 by distance). */
  animal(kind: string, vol = 1) {
    if (!this.ctx || vol <= 0) return;
    if (kind === 'cat') {
      this.tone(620, 0.16, 'sine', 0.07 * vol, 880);
      this.tone(880, 0.22, 'sine', 0.06 * vol, 520, undefined, 0.15);
    } else if (kind === 'peacock') {
      this.tone(950, 0.16, 'sawtooth', 0.05 * vol, 1450);
      this.tone(1300, 0.32, 'sawtooth', 0.045 * vol, 700, undefined, 0.17);
    } else if (kind === 'monkey') {
      for (let i = 0; i < 4; i++) this.tone(560 + Math.random() * 380, 0.07, 'square', 0.04 * vol, 900, undefined, i * 0.09);
    }
  }

  slurp() {
    this.tone(420, 0.22, 'sine', 0.06, 180);
  }

  /** Called every frame with the current environment. */
  ambience(hour: number, weather: Weather, indoor: boolean, timeMs: number) {
    const c = this.ctx;
    if (!c || !this.ambienceOn) return;
    const rain = indoor ? 0 : weather === 'rain' ? 0.18 : weather === 'storm' ? 0.32 : 0;
    const rainIndoor = indoor && (weather === 'rain' || weather === 'storm') ? 0.06 : 0;
    this.rainGain.gain.setTargetAtTime(rain + rainIndoor, c.currentTime, 0.8);
    this.rainFilter.frequency.setTargetAtTime(indoor ? 500 : 2200, c.currentTime, 0.3);

    const day = hour > 6 && hour < 18.5;
    if (!indoor && day && weather !== 'rain' && weather !== 'storm' && timeMs > this.nextChirp) {
      this.nextChirp = timeMs + 1800 + Math.random() * 4200;
      const base = 2200 + Math.random() * 1600;
      const n = 2 + Math.floor(Math.random() * 3);
      for (let i = 0; i < n; i++) this.tone(base, 0.09, 'sine', 0.025, base * 1.35, this.ambBus, i * 0.13);
    }
    if (!indoor && !day && weather !== 'storm' && timeMs > this.nextCricket) {
      this.nextCricket = timeMs + 900 + Math.random() * 1600;
      for (let i = 0; i < 4; i++) this.tone(4200, 0.03, 'square', 0.008, undefined, this.ambBus, i * 0.05);
    }
  }
}
