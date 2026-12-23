import { WeaponCategory, WEAPONS } from '../data/weapons';

const SFX_FILES = [
  'ak47_shot',
  'ak47_silenced',
  'awp_shot',
  'mp5_shot',
  'tommy_shot',
  'remington_shot',
  'deagle_shot',
  'deagle_silenced',
  'ak47_reload',
  'awp_reload',
  'remington_reload',
  'explosion',
  'flashbang_boom',
  'grenade_throw',
  'smoke_hiss',
  'ak47_click'
] as const;

type SfxKey = (typeof SFX_FILES)[number];

export class ProceduralAudio {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private buffers = new Map<SfxKey, AudioBuffer>();
  private loadingSfx = false;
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
      if (!this.loadingSfx && this.buffers.size === 0 && typeof fetch !== 'undefined') {
        this.preloadRealSfx();
      }
    } catch {
      // ignore audio init failures in headless browsers
    }
  }

  private preloadRealSfx(): void {
    if (!this.ctx) return;
    this.loadingSfx = true;
    const ctx = this.ctx;
    for (const key of SFX_FILES) {
      fetch(`/audio/sfx/${key}.ogg`)
        .then(r => (r.ok ? r.arrayBuffer() : null))
        .then(ab => (ab ? ctx.decodeAudioData(ab) : null))
        .then(buf => {
          if (buf) this.buffers.set(key, buf);
        })
        .catch(() => {
          // Graceful fallback to synthesized audio
        });
    }
  }

  public getLoadedSfxCount(): number {
    return this.buffers.size;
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

  private playBuffer(
    key: SfxKey,
    gainVal: number,
    playbackRate = 1.0,
    lowpassHz = 18000,
    startOffset = 0,
    maxDur?: number
  ): boolean {
    if (!this.ctx) return false;
    const buf = this.buffers.get(key);
    if (!buf) return false;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.setValueAtTime(Math.max(0.4, Math.min(2.2, playbackRate)), now);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(Math.max(600, Math.min(20000, lowpassHz)), now);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(Math.max(0.001, gainVal), now);

    src.connect(filter);
    filter.connect(g);
    g.connect(this.ctx.destination);
    if (maxDur !== undefined) {
      src.start(now, startOffset, maxDur);
    } else {
      src.start(now, startOffset);
    }
    return true;
  }

  private addSubPunch(freqStart: number, freqEnd: number, dur: number, gainVal: number): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const og = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freqStart, now);
    osc.frequency.exponentialRampToValueAtTime(freqEnd, now + dur);
    og.gain.setValueAtTime(gainVal, now);
    og.gain.exponentialRampToValueAtTime(0.001, now + dur + 0.03);
    osc.connect(og);
    og.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + dur + 0.05);
  }

  public playGunshot(weaponId: string, suppressed = false, distanceFactor = 1.0): void {
    if (!this.ctx || !this.noiseBuffer || this.volume <= 0.01) return;
    const now = this.ctx.currentTime;
    const w = WEAPONS[weaponId];
    if (!w) return;
    const dist = Math.max(0.02, Math.min(1, distanceFactor));
    const gainVal = dist * this.volume * (suppressed ? 0.52 : 0.90);
    const lpHz = suppressed ? 2400 + dist * 4200 : 1100 + dist * 16900;
    const jitter = 0.97 + Math.random() * 0.06;

    // Experimental sci-fi guns (layer crisp real transient with electromagnetic discharge)
    if (w.ammoType === 'ENERGY') {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = w.id === 'railx' ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(w.id === 'railx' ? 980 : 620, now);
      osc.frequency.exponentialRampToValueAtTime(w.id === 'railx' ? 65 : 180, now + (w.id === 'railx' ? 0.28 : 0.11));
      gain.gain.setValueAtTime(gainVal * 0.45, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + (w.id === 'railx' ? 0.32 : 0.14));
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.35);
      if (w.id === 'railx') {
        this.playBuffer('awp_shot', gainVal * 0.45, 1.35 * jitter, lpHz);
        this.addSubPunch(140, 32, 0.22, gainVal * 0.5);
      } else {
        this.playBuffer('mp5_shot', gainVal * 0.35, 1.25 * jitter, lpHz);
      }
      return;
    }

    // Play real recorded CC0 firearm samples when decoded
    let played = false;
    if (suppressed) {
      if (w.category === 'SR' || w.category === 'DMR') {
        played = this.playBuffer('deagle_silenced', gainVal * 0.85, (w.category === 'SR' ? 0.82 : 0.96) * jitter, lpHz);
      } else {
        played = this.playBuffer('ak47_silenced', gainVal * 0.85, (w.category === 'SMG' ? 1.15 : w.ammoType === '5.56' ? 1.08 : 0.95) * jitter, lpHz);
      }
    } else {
      if (w.ammoType === '.50BMG') {
        played = this.playBuffer('awp_shot', gainVal * 1.12, 0.72 * jitter, lpHz);
        if (played) this.addSubPunch(110, 26, 0.34, gainVal * 0.75);
      } else if (w.category === 'SR') {
        const rate = w.id === 'kar98k' ? 1.04 : 0.92;
        played = this.playBuffer('awp_shot', gainVal * 1.02, rate * jitter, lpHz);
        if (played) this.addSubPunch(125, 32, 0.24, gainVal * 0.45);
      } else if (w.category === 'SG') {
        played = this.playBuffer('remington_shot', gainVal * 1.05, (w.id === 's686' ? 0.95 : 1.06) * jitter, lpHz);
        if (played) this.addSubPunch(130, 34, 0.20, gainVal * 0.42);
      } else if (w.category === 'DMR') {
        played = this.playBuffer('deagle_shot', gainVal * 0.95, (w.id === 'mini14' ? 1.14 : 0.90) * jitter, lpHz);
      } else if (w.category === 'LMG') {
        played = this.playBuffer('tommy_shot', gainVal * 0.85, (w.id === 'mg3' ? 0.94 : 1.04) * jitter, lpHz);
        this.playBuffer('ak47_shot', gainVal * 0.38, 0.92 * jitter, lpHz);
      } else if (w.category === 'SMG') {
        played = this.playBuffer('mp5_shot', gainVal * 0.88, (w.id === 'vector' ? 1.24 : 0.98) * jitter, lpHz);
      } else if (w.ammoType === '5.56') {
        played = this.playBuffer('mp5_shot', gainVal * 0.78, (w.id === 'aug' ? 1.06 : 1.0) * jitter, lpHz);
        this.playBuffer('ak47_shot', gainVal * 0.42, 1.12 * jitter, lpHz);
      } else {
        played = this.playBuffer('ak47_shot', gainVal * 0.96, (w.id === 'groza' ? 1.06 : 0.98) * jitter, lpHz);
      }
    }

    if (played) return;

    // Fallback synthesized shot (offline / before decode completes / headless tests)
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = suppressed ? 'bandpass' : 'lowpass';
    const isHeavy = w.ammoType === '.50BMG' || w.ammoType === '.300' || w.category === 'SG';
    const dur = w.ammoType === '.50BMG' ? 0.48 : isHeavy ? 0.34 : w.category === 'SMG' ? 0.09 : 0.16;
    filter.frequency.setValueAtTime(suppressed ? 750 : isHeavy ? 1800 : w.category === 'SMG' ? 2800 : 2200, now);
    filter.frequency.exponentialRampToValueAtTime(180, now + dur);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gainVal * 0.65 * (w.ammoType === '.50BMG' ? 1.25 : 0.9), now);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);

    src.connect(filter);
    filter.connect(g);
    g.connect(this.ctx.destination);
    src.start(now);
    src.stop(now + dur + 0.02);

    if (isHeavy || !suppressed) {
      this.addSubPunch(
        w.ammoType === '.50BMG' ? 115 : isHeavy ? 135 : 170,
        32,
        isHeavy ? 0.24 : 0.08,
        gainVal * 0.55 * (w.ammoType === '.50BMG' ? 1.1 : 0.55)
      );
    }
  }

  public playReload(category: WeaponCategory): void {
    if (!this.ctx || this.volume <= 0.01) return;
    const vol = this.volume * 0.6;
    const key: SfxKey = category === 'SG' ? 'remington_reload' : category === 'SR' ? 'awp_reload' : 'ak47_reload';
    if (this.playBuffer(key, vol, 1.0, 14000)) return;
    this.playPinPull();
  }

  public playThrow(): void {
    if (!this.ctx || this.volume <= 0.01) return;
    if (this.playBuffer('grenade_throw', this.volume * 0.65, 1.0, 14000)) return;
    this.playBeep(360, 0.08, 0.14);
  }

  public playFlashbang(distanceFactor = 1.0): void {
    if (!this.ctx || this.volume <= 0.01) return;
    const dist = Math.max(0.08, Math.min(1, distanceFactor));
    if (this.playBuffer('flashbang_boom', dist * this.volume * 0.95, 1.0, 2000 + dist * 16000)) return;
    this.playExplosion(dist * 0.7);
  }

  public playSmokeHiss(distanceFactor = 1.0): void {
    if (!this.ctx || this.volume <= 0.01) return;
    const dist = Math.max(0.08, Math.min(1, distanceFactor));
    this.playBuffer('smoke_hiss', dist * this.volume * 0.55, 1.0, 2500 + dist * 12000, 0, 2.2);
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
    if (stage === 'open' && this.playBuffer('awp_reload', this.volume * 0.42, 1.15, 12000, 0.02, 0.24)) return;
    if (stage === 'close' && this.playBuffer('ak47_click', this.volume * 0.45, 0.92, 12000, 0, 0.18)) return;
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
    const dist = Math.max(0.06, Math.min(1, distanceFactor));
    const vol = dist * this.volume;
    if (this.playBuffer('explosion', vol * 0.98, 0.92 + Math.random() * 0.14, 900 + dist * 14000)) {
      this.addSubPunch(90, 22, 0.45, vol * 0.65);
      return;
    }

    const now = this.ctx.currentTime;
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
