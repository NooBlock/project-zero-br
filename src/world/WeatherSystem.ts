import { MapId } from '../data/maps';

export type WeatherType = 'CLEAR' | 'RAIN' | 'FOG' | 'SANDSTORM' | 'BLIZZARD';

export interface WeatherSpec {
  id: WeatherType;
  name: string;
  icon: string;
  color: string;
  moveSpeedMult: number;
  sprintSpeedMult: number;
  fogNearMult: number;
  fogFarMult: number;
  fogColor?: string;
  sunIntensityMult: number;
  visionMult: number;
  particleType: 'none' | 'rain' | 'snow' | 'sand';
  ambientGain: number;
  description: string;
}

export const WEATHER_SPECS: Record<WeatherType, WeatherSpec> = {
  CLEAR: {
    id: 'CLEAR',
    name: '晴朗',
    icon: '☀',
    color: '#fde047',
    moveSpeedMult: 1.0,
    sprintSpeedMult: 1.0,
    fogNearMult: 1.0,
    fogFarMult: 1.0,
    sunIntensityMult: 1.0,
    visionMult: 1.0,
    particleType: 'none',
    ambientGain: 0.0,
    description: '能见度极佳，奔跑与视野不受影响'
  },
  RAIN: {
    id: 'RAIN',
    name: '暴雨',
    icon: '⛈',
    color: '#38bdf8',
    moveSpeedMult: 0.94,
    sprintSpeedMult: 0.88,
    fogNearMult: 0.44,
    fogFarMult: 0.48,
    fogColor: '#6b7f93',
    sunIntensityMult: 0.58,
    visionMult: 0.72,
    particleType: 'rain',
    ambientGain: 0.14,
    description: '地面泥泞奔跑 -12%，雨幕降低远距视野'
  },
  FOG: {
    id: 'FOG',
    name: '浓雾',
    icon: '🌫',
    color: '#cbd5e1',
    moveSpeedMult: 0.97,
    sprintSpeedMult: 0.95,
    fogNearMult: 0.13,
    fogFarMult: 0.22,
    fogColor: '#cbd5e1',
    sunIntensityMult: 0.66,
    visionMult: 0.45,
    particleType: 'none',
    ambientGain: 0.05,
    description: '浓雾弥漫，视野大幅缩减至约 250m，奔跑 -5%'
  },
  SANDSTORM: {
    id: 'SANDSTORM',
    name: '沙尘暴',
    icon: '🌪',
    color: '#f59e0b',
    moveSpeedMult: 0.90,
    sprintSpeedMult: 0.84,
    fogNearMult: 0.17,
    fogFarMult: 0.25,
    fogColor: '#c28852',
    sunIntensityMult: 0.60,
    visionMult: 0.48,
    particleType: 'sand',
    ambientGain: 0.18,
    description: '强风沙尘阻挡视野，逆风奔跑 -16%'
  },
  BLIZZARD: {
    id: 'BLIZZARD',
    name: '暴风雪',
    icon: '❄',
    color: '#bae6fd',
    moveSpeedMult: 0.88,
    sprintSpeedMult: 0.82,
    fogNearMult: 0.17,
    fogFarMult: 0.24,
    fogColor: '#d7e6f5',
    sunIntensityMult: 0.54,
    visionMult: 0.46,
    particleType: 'snow',
    ambientGain: 0.16,
    description: '积雪狂风导致奔跑 -18%，视野骤降'
  }
};

export const WEATHER_LIST: WeatherType[] = ['CLEAR', 'RAIN', 'FOG', 'SANDSTORM', 'BLIZZARD'];

export interface WeatherVisualParams {
  fogNearMult: number;
  fogFarMult: number;
  sunIntensityMult: number;
  fogTintHex: string | null;
  tintAlpha: number;
  particleType: 'none' | 'rain' | 'snow' | 'sand';
  particleStrength: number;
  ambientGain: number;
}

export class WeatherSystem {
  public current: WeatherType = 'CLEAR';
  public target: WeatherType = 'CLEAR';
  public blend = 1.0; // 0 = current, 1 = target
  public nextChangeTimer = 110;
  public locked = false;
  private pool: WeatherType[] = ['CLEAR', 'RAIN', 'FOG'];
  private readonly transitionDuration = 8.0;

  public initForMap(mapId: MapId): void {
    this.blend = 1.0;
    if (mapId === 'training_range') {
      this.pool = ['CLEAR'];
      this.current = 'CLEAR';
      this.target = 'CLEAR';
      this.locked = true;
      this.nextChangeTimer = 9999;
      return;
    }

    this.locked = false;
    if (mapId === 'emerald_isle') {
      this.pool = ['CLEAR', 'RAIN', 'FOG'];
    } else if (mapId === 'crimson_mesa') {
      this.pool = ['CLEAR', 'SANDSTORM', 'FOG'];
    } else {
      this.pool = ['CLEAR', 'BLIZZARD', 'FOG'];
    }

    const r = Math.random();
    const initial: WeatherType = r < 0.45 ? this.pool[0] : r < 0.80 ? this.pool[1] : this.pool[2];
    this.current = initial;
    this.target = initial;
    this.nextChangeTimer = 95 + Math.random() * 55;
  }

  public setWeather(type: WeatherType, instant = false): void {
    if (instant) {
      this.current = type;
      this.target = type;
      this.blend = 1.0;
    } else if (type !== this.target) {
      this.current = this.blend >= 0.5 ? this.target : this.current;
      this.target = type;
      this.blend = 0.0;
    }
    this.nextChangeTimer = 180;
  }

  public update(dt: number): WeatherType | null {
    if (this.blend < 1.0) {
      this.blend = Math.min(1.0, this.blend + dt / this.transitionDuration);
      if (this.blend >= 1.0) {
        this.current = this.target;
      }
    }

    if (this.locked || this.pool.length <= 1) return null;

    this.nextChangeTimer -= dt;
    if (this.nextChangeTimer <= 0) {
      const choices = this.pool.filter(w => w !== this.target);
      const next = choices[Math.floor(Math.random() * choices.length)] ?? 'CLEAR';
      this.current = this.target;
      this.target = next;
      this.blend = 0.0;
      this.nextChangeTimer = 95 + Math.random() * 65;
      return next;
    }
    return null;
  }

  public getActiveWeather(): WeatherType {
    return this.target;
  }

  public getActiveSpec(): WeatherSpec {
    return WEATHER_SPECS[this.getActiveWeather()];
  }

  public getSpeedMult(sprinting: boolean): number {
    const a = WEATHER_SPECS[this.current];
    const b = WEATHER_SPECS[this.target];
    const va = sprinting ? a.sprintSpeedMult : a.moveSpeedMult;
    const vb = sprinting ? b.sprintSpeedMult : b.moveSpeedMult;
    return va + (vb - va) * this.blend;
  }

  public getVisionMult(): number {
    const a = WEATHER_SPECS[this.current];
    const b = WEATHER_SPECS[this.target];
    return a.visionMult + (b.visionMult - a.visionMult) * this.blend;
  }

  public getVisualParams(): WeatherVisualParams {
    const a = WEATHER_SPECS[this.current];
    const b = WEATHER_SPECS[this.target];
    const t = this.blend;
    const dominant = t >= 0.35 && b.particleType !== 'none' ? b : a;
    const particleStrength =
      b.particleType !== 'none' && a.particleType === b.particleType
        ? 1.0
        : b.particleType !== 'none'
          ? t
          : a.particleType !== 'none'
            ? 1.0 - t
            : 0.0;

    return {
      fogNearMult: a.fogNearMult + (b.fogNearMult - a.fogNearMult) * t,
      fogFarMult: a.fogFarMult + (b.fogFarMult - a.fogFarMult) * t,
      sunIntensityMult: a.sunIntensityMult + (b.sunIntensityMult - a.sunIntensityMult) * t,
      fogTintHex: t >= 0.5 ? (b.fogColor ?? null) : (a.fogColor ?? b.fogColor ?? null),
      tintAlpha: (b.fogColor ? t : 0) + (a.fogColor ? (1 - t) : 0),
      particleType: dominant.particleType,
      particleStrength: Math.max(0, Math.min(1, particleStrength)),
      ambientGain: a.ambientGain + (b.ambientGain - a.ambientGain) * t
    };
  }
}
