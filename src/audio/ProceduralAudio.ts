import { WEAPONS } from '../data/weapons';

export class ProceduralAudio {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  public volume = 0.65;

  public unlock(): void {
    try {
      if (!this.ctx) {
        const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AC) return;
        this.ctx = new AC();
        this.createNoiseBuffer();
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
    } catch {
      // ignore audio init failures in headless browsers
    }
  }

  private createNoiseBuffer(): void {
    if (!this.ctx) return;
    const len = this.ctx.sampleRate * 1.2;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buf;
  }

  public playGunshot(weaponId: string, suppressed = false, distanceFactor = 1.0): void {
    if (!this.ctx || !this.noiseBuffer || this.volume <= 0.01) return;
    const now = this.ctx.currentTime;
    const w = WEAPONS[weaponId];
    if (!w) return;
    const gainVal = Math.max(0.02, Math.min(1, distanceFactor)) * this.volume * (suppressed ? 0.35 : 0.62);

    // Experimental sci-fi guns
    if (w.ammoType === 'ENERGY') {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = w.id === 'railx' ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(w.id === 'railx' ? 980 : 620, now);
      osc.frequency.exponentialRampToValueAtTime(w.id === 'railx' ? 65 : 180, now + (w.id === 'railx' ? 0.28 : 0.11));
      gain.gain.setValueAtTime(gainVal * 0.7, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + (w.id === 'railx' ? 0.32 : 0.14));
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.35);
      return;
    }

    // Filtered noise burst
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = suppressed ? 'bandpass' : 'lowpass';
    const isHeavy = w.ammoType === '.50BMG' || w.ammoType === '.300' || w.category === 'SG';
    const dur = w.ammoType === '.50BMG' ? 0.48 : isHeavy ? 0.34 : w.category === 'SMG' ? 0.09 : 0.16;
    filter.frequency.setValueAtTime(suppressed ? 750 : isHeavy ? 1800 : w.category === 'SMG' ? 2800 : 2200, now);
    filter.frequency.exponentialRampToValueAtTime(180, now + dur);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gainVal * (w.ammoType === '.50BMG' ? 1.25 : 0.9), now);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);

    src.connect(filter);
    filter.connect(g);
    g.connect(this.ctx.destination);
    src.start(now);
    src.stop(now + dur + 0.02);

    // Sub-bass punch for heavy rifles / AMR
    if (isHeavy || !suppressed) {
      const osc = this.ctx.createOscillator();
      const og = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(w.ammoType === '.50BMG' ? 115 : isHeavy ? 135 : 170, now);
      osc.frequency.exponentialRampToValueAtTime(32, now + (isHeavy ? 0.24 : 0.08));
      og.gain.setValueAtTime(gainVal * (w.ammoType === '.50BMG' ? 1.1 : 0.55), now);
      og.gain.exponentialRampToValueAtTime(0.001, now + (isHeavy ? 0.28 : 0.1));
      osc.connect(og);
      og.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.3);
    }
  }

  public playHitmarker(headshot: boolean, killed: boolean): void {
    if (!this.ctx || this.volume <= 0.01) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(headshot ? 1480 : killed ? 980 : 1120, now);
    osc.frequency.exponentialRampToValueAtTime(headshot ? 680 : 420, now + (killed ? 0.12 : 0.055));
    g.gain.setValueAtTime(this.volume * (headshot || killed ? 0.35 : 0.22), now);
    g.gain.exponentialRampToValueAtTime(0.001, now + (killed ? 0.14 : 0.065));
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  public playBoltCycle(stage: 'open' | 'close'): void {
    if (!this.ctx || this.volume <= 0.01) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    if (stage === 'open') {
      osc.frequency.setValueAtTime(1450, now);
      osc.frequency.exponentialRampToValueAtTime(2250, now + 0.045);
      g.gain.setValueAtTime(this.volume * 0.16, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    } else {
      osc.frequency.setValueAtTime(1850, now);
      osc.frequency.exponentialRampToValueAtTime(980, now + 0.05);
      g.gain.setValueAtTime(this.volume * 0.18, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    }
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.085);
  }

  public playPinPull(): void {
    if (!this.ctx || this.volume <= 0.01) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(2400, now);
    osc.frequency.exponentialRampToValueAtTime(4200, now + 0.045);
    g.gain.setValueAtTime(this.volume * 0.18, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.07);
  }

  public playExplosion(distanceFactor = 1.0): void {
    if (!this.ctx || !this.noiseBuffer || this.volume <= 0.01) return;
    const now = this.ctx.currentTime;
    const vol = Math.max(0.06, Math.min(1, distanceFactor)) * this.volume;

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(950, now);
    filter.frequency.exponentialRampToValueAtTime(65, now + 0.9);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol * 0.95, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 1.05);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.ctx.destination);
    src.start(now);
    src.stop(now + 1.1);
  }

  public playBeep(freq = 640, dur = 0.06, volScale = 0.15): void {
    if (!this.ctx || this.volume <= 0.01) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);
    g.gain.setValueAtTime(this.volume * volScale, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + dur + 0.01);
  }

  public playFootstep(onIce = false): void {
    if (!this.ctx || !this.noiseBuffer || this.volume <= 0.01) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(onIce ? 2200 : 420 + Math.random() * 180, now);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(this.volume * 0.06, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    src.connect(f);
    f.connect(g);
    g.connect(this.ctx.destination);
    src.start(now);
    src.stop(now + 0.07);
  }

  public playChipActivate(): void {
    if (!this.ctx || this.volume <= 0.01) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(280, now);
    osc.frequency.exponentialRampToValueAtTime(1120, now + 0.25);
    g.gain.setValueAtTime(this.volume * 0.25, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.36);
  }

  private ambientSource: AudioBufferSourceNode | null = null;
  private ambientFilter: BiquadFilterNode | null = null;
  private ambientGain: GainNode | null = null;

  public setWeatherAmbient(type: 'none' | 'rain' | 'snow' | 'sand', level: number): void {
    if (!this.ctx || !this.noiseBuffer) return;
    const targetGain = type === 'none' || this.volume <= 0.01 ? 0 : Math.min(0.22, level * this.volume * 0.55);
    if (!this.ambientSource) {
      if (targetGain <= 0.001) return;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      src.loop = true;
      const f = this.ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = 1200;
      f.Q.value = 0.7;
      const g = this.ctx.createGain();
      g.gain.value = 0;
      src.connect(f);
      f.connect(g);
      g.connect(this.ctx.destination);
      src.start();
      this.ambientSource = src;
      this.ambientFilter = f;
      this.ambientGain = g;
    }
    const now = this.ctx.currentTime;
    if (this.ambientFilter) {
      this.ambientFilter.type = type === 'rain' ? 'highpass' : 'lowpass';
      this.ambientFilter.frequency.setTargetAtTime(type === 'rain' ? 1400 : 420, now, 0.35);
    }
    if (this.ambientGain) {
      this.ambientGain.gain.setTargetAtTime(targetGain, now, 0.35);
    }
  }
}
