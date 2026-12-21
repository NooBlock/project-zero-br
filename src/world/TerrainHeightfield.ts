import { MapConfig } from '../data/maps';

function hash2D(ix: number, iz: number, seed: number): number {
  let n = Math.imul(ix, 374761393) + Math.imul(iz, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function smoothstep(t: number): number {
  return t * t * (3 - 2 * t);
}

function valueNoise2D(x: number, z: number, seed: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = smoothstep(x - ix);
  const fz = smoothstep(z - iz);

  const v00 = hash2D(ix, iz, seed);
  const v10 = hash2D(ix + 1, iz, seed);
  const v01 = hash2D(ix, iz + 1, seed);
  const v11 = hash2D(ix + 1, iz + 1, seed);

  const a = v00 + (v10 - v00) * fx;
  const b = v01 + (v11 - v01) * fx;
  return a + (b - a) * fz;
}

export class TerrainHeightfield {
  public readonly config: MapConfig;
  public readonly gridSegs: number;
  public readonly gridStride: number;
  public readonly gridHeights: Float32Array;

  constructor(config: MapConfig) {
    this.config = config;
    this.gridSegs = config.isTrainingRange ? 80 : 240;
    this.gridStride = this.gridSegs + 1;
    this.gridHeights = new Float32Array(this.gridStride * this.gridStride);
    // Pre-bake exact vertex heights matching THREE.PlaneGeometry(size, size, gridSegs, gridSegs).rotateX(-PI/2)
    // so physics heightfield & rendered hillside triangles have 0.000m mismatch everywhere!
    for (let iz = 0; iz <= this.gridSegs; iz++) {
      const vz = -config.halfSize + (iz / this.gridSegs) * config.size;
      for (let ix = 0; ix <= this.gridSegs; ix++) {
        const vx = -config.halfSize + (ix / this.gridSegs) * config.size;
        this.gridHeights[iz * this.gridStride + ix] = this.computeAnalyticHeight(vx, vz);
      }
    }
  }

  private fbm(x: number, z: number, octaves: number, freq: number): number {
    let sum = 0;
    let amp = 0.5;
    let norm = 0;
    let f = freq;
    for (let i = 0; i < octaves; i++) {
      sum += amp * (valueNoise2D(x * f, z * f, this.config.seed + i * 97) * 2 - 1);
      norm += amp;
      amp *= 0.5;
      f *= 2.02;
    }
    return sum / norm;
  }

  /**
   * Returns 0..1 indicating proximity to paved asphalt highways & ring roads.
   * Emerald Isle aligns north-south avenues directly across its 4 river bridges.
   */
  public getRoadFactor(x: number, z: number): number {
    const cfg = this.config;
    if (cfg.isTrainingRange) {
      const dTrack = Math.abs(x - 62);
      const dCross = Math.abs(z - 22);
      if (dTrack < 5.5 && z > -80 && z < 80) return 1.0 - Math.max(0, (dTrack - 4.0) / 1.5);
      if (dCross < 4.5 && x > -80 && x < 100) return 1.0 - Math.max(0, (dCross - 3.2) / 1.3);
      return 0;
    }

    const roadHalfW = 7.5;
    const roadFeather = 11.5;
    let best = roadFeather;

    // 1. Central E-W winding highway
    const ewCenter = cfg.id === 'emerald_isle' ? Math.sin(x * 0.0011) * 140 - 110
      : cfg.id === 'crimson_mesa' ? 0
      : Math.sin(x * 0.001) * 180 - 520;
    best = Math.min(best, Math.abs(z - ewCenter));

    // 2. Main ring road connecting outer POIs
    const rRing = 960;
    const radial = Math.hypot(x * 0.96, z * 1.04);
    best = Math.min(best, Math.abs(radial - rRing));

    // 3. N-S arterial roads (Emerald Isle matches the 4 river bridges!)
    const nsRoads = cfg.id === 'emerald_isle' ? [-1050, -360, 380, 1080] : [-720, 40, 740];
    for (let i = 0; i < nsRoads.length; i++) {
      best = Math.min(best, Math.abs(x - nsRoads[i]));
    }

    if (best <= roadHalfW) return 1.0;
    if (best >= roadFeather) return 0.0;
    return 1.0 - smoothstep((best - roadHalfW) / (roadFeather - roadHalfW));
  }

  /**
   * Exact barycentric triangle interpolation over the pre-baked gridHeights.
   * Matches THREE.PlaneGeometry.rotateX(-Math.PI / 2) diagonal split (B(0,1) — D(1,0)).
   */
  public getHeight(x: number, z: number): number {
    const cfg = this.config;
    const half = cfg.halfSize;
    const cell = cfg.size / this.gridSegs;
    const gx = Math.max(0, Math.min(this.gridSegs - 1e-6, (x + half) / cell));
    const gz = Math.max(0, Math.min(this.gridSegs - 1e-6, (z + half) / cell));
    const ix = Math.floor(gx);
    const iz = Math.floor(gz);
    const fx = gx - ix;
    const fz = gz - iz;
    const stride = this.gridStride;
    const hA = this.gridHeights[iz * stride + ix];         // (0, 0)
    const hD = this.gridHeights[iz * stride + ix + 1];     // (1, 0)
    const hB = this.gridHeights[(iz + 1) * stride + ix];   // (0, 1)
    const hC = this.gridHeights[(iz + 1) * stride + ix + 1]; // (1, 1)
    if (fx + fz <= 1) {
      return hA + (hD - hA) * fx + (hB - hA) * fz;
    }
    return hC + (hB - hC) * (1 - fx) + (hD - hC) * (1 - fz);
  }

  private computeAnalyticHeight(x: number, z: number): number {
    const cfg = this.config;
    if (cfg.isTrainingRange) {
      const edgeDist = Math.max(Math.abs(x), Math.abs(z));
      if (edgeDist > cfg.halfSize - 30) {
        const t = Math.min(1, (edgeDist - (cfg.halfSize - 30)) / 30);
        return t * t * 18;
      }
      return 0;
    }

    // Layered ridges & rolling hills for rich elevation silhouettes & reverse slopes!
    let h = this.fbm(x, z, 4, 0.00095) * cfg.heightScale + 9.0;
    h += this.fbm(x + 317, z - 511, 3, 0.0032) * (cfg.heightScale * 0.24);
    const ridge = 1.0 - Math.abs(this.fbm(x - 811, z + 233, 2, 0.0021));
    h += ridge * ridge * (cfg.heightScale * 0.28);

    if (cfg.id === 'emerald_isle') {
      // Sweeping central river running W-E
      const riverZ = Math.sin(x * 0.0017) * 220 + 280;
      const dRiver = Math.abs(z - riverZ);
      if (dRiver < 95) {
        const t = smoothstep(dRiver / 95);
        const bed = -7.5;
        h = bed + (h - bed) * t;
      }
      // Coastal drop at outer island edges
      const edgeDist = Math.max(Math.abs(x), Math.abs(z)) / cfg.halfSize;
      if (edgeDist > 0.88) {
        const t = Math.min(1, (edgeDist - 0.88) / 0.12);
        h = h * (1 - t) + -6.5 * t;
      }
    } else if (cfg.id === 'crimson_mesa') {
      const step = 8.0;
      const terraced = Math.floor(h / step) * step + smoothstep(Math.max(0, Math.min(1, ((h % step) / step - 0.72) / 0.28))) * step;
      h = h * 0.54 + terraced * 0.46;
      // Wide main highway corridor E-W
      if (Math.abs(z) < 42) {
        const t = smoothstep(Math.abs(z) / 42);
        h = 6.5 * (1 - t) + h * t;
      }
      const edgeDist = Math.max(Math.abs(x), Math.abs(z)) / cfg.halfSize;
      if (edgeDist > 0.90) {
        const t = Math.min(1, (edgeDist - 0.90) / 0.10);
        h += t * t * 44;
      }
    } else if (cfg.id === 'aurora_tundra') {
      if (cfg.lakeCenter) {
        const dx = (x - cfg.lakeCenter.x) / cfg.lakeCenter.rx;
        const dz = (z - cfg.lakeCenter.z) / cfg.lakeCenter.rz;
        const d = Math.sqrt(dx * dx + dz * dz);
        if (d < 1.25) {
          const t = d <= 0.85 ? 0 : smoothstep((d - 0.85) / 0.40);
          h = 0.0 * (1 - t) + h * t;
        }
      }
      const edgeDist = Math.max(Math.abs(x), Math.abs(z)) / cfg.halfSize;
      if (edgeDist > 0.89) {
        const t = Math.min(1, (edgeDist - 0.89) / 0.11);
        h += t * t * 52;
      }
    }

    // Smooth road beds above water BEFORE flattening POI pads so building foundations stay perfectly level!
    const rf = this.getRoadFactor(x, z);
    const inWaterNow = cfg.waterLevel > -50 && h < cfg.waterLevel - 0.1;
    if (rf > 0.01 && !inWaterNow) {
      const avg = (this.fbm(x, z, 2, 0.00045) * cfg.heightScale * 0.55) + 8.5;
      const safeAvg = cfg.waterLevel > -50 ? Math.max(cfg.waterLevel + 3.2, avg) : avg;
      h = h * (1 - rf * 0.42) + safeAvg * (rf * 0.42);
    }

    // Smoothly flatten POI pads
    for (let i = 0; i < cfg.pois.length; i++) {
      const p = cfg.pois[i];
      const dx = x - p.x;
      const dz = z - p.z;
      const dist = Math.sqrt(dx * dx + dz * dz);
      const flatR = p.radius * 0.72;
      const blendR = p.radius * 1.28;
      if (dist < blendR) {
        if (dist <= flatR) {
          h = p.elevation;
        } else {
          const t = smoothstep((dist - flatR) / (blendR - flatR));
          h = p.elevation * (1 - t) + h * t;
        }
      }
    }

    return h;
  }

  /**
   * Unified terrain color (elevation + cliff + ice + water + asphalt road + directional hillshade)
   * shared identically by both 3D Terrain Mesh AND Minimap / Full Map!
   */
  public getTerrainMapColor(x: number, z: number): [number, number, number] {
    const cfg = this.config;
    const h = this.getHeight(x, z);
    const n = this.getNormal(x, z);
    const road = this.getRoadFactor(x, z);

    const parseHex = (hex: string): [number, number, number] => {
      const v = parseInt(hex.replace('#', ''), 16);
      return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
    };
    const lerpC = (a: [number, number, number], b: [number, number, number], t: number): [number, number, number] => [
      a[0] + (b[0] - a[0]) * t,
      a[1] + (b[1] - a[1]) * t,
      a[2] + (b[2] - a[2]) * t
    ];

    let col: [number, number, number];
    if (cfg.waterLevel > -50 && h < cfg.waterLevel) {
      const depth = Math.min(1, (cfg.waterLevel - h) / 6.0);
      return lerpC([56, 189, 248], [12, 74, 148], depth);
    }

    if (this.isOnIce(x, z)) {
      col = [186, 230, 253];
    } else if (n.y < 0.78) {
      col = parseHex(cfg.cliffColor);
    } else {
      const cLow = parseHex(cfg.groundColorLow);
      const cMid = parseHex(cfg.groundColorMid);
      const cHigh = parseHex(cfg.groundColorHigh);
      if (h < 2.2) {
        col = cLow;
      } else if (h > cfg.heightScale * 0.65) {
        col = cHigh;
      } else {
        const t = Math.max(0, Math.min(1, (h - 2.2) / Math.max(8, cfg.heightScale * 0.55)));
        col = lerpC(cMid, cHigh, t);
      }
    }

    if (road > 0.05) {
      const asphalt: [number, number, number] = [84, 92, 102];
      const lineYellow: [number, number, number] = [196, 178, 120];
      const rc = road > 0.92 ? lineYellow : asphalt;
      col = lerpC(col, rc, road * 0.9);
    }

    // Real directional slope hillshade so hills/ridges/valleys pop on 3D & minimap!
    const shade = Math.max(0.55, Math.min(1.22, 0.72 + (n.x * 0.52 + n.y * 0.42 + n.z * 0.36) * 0.55));
    return [
      Math.max(0, Math.min(255, Math.round(col[0] * shade))),
      Math.max(0, Math.min(255, Math.round(col[1] * shade))),
      Math.max(0, Math.min(255, Math.round(col[2] * shade)))
    ];
  }

  public getNormal(x: number, z: number): { x: number; y: number; z: number } {
    const e = 1.5;
    const hL = this.getHeight(x - e, z);
    const hR = this.getHeight(x + e, z);
    const hD = this.getHeight(x, z - e);
    const hU = this.getHeight(x, z + e);
    const nx = hL - hR;
    const ny = 2 * e;
    const nz = hD - hU;
    const len = Math.hypot(nx, ny, nz) || 1;
    return { x: nx / len, y: ny / len, z: nz / len };
  }

  public isOnIce(x: number, z: number): boolean {
    if (!this.config.hasFrozenLake || !this.config.lakeCenter) return false;
    const lc = this.config.lakeCenter;
    const dx = (x - lc.x) / (lc.rx * 0.92);
    const dz = (z - lc.z) / (lc.rz * 0.92);
    return dx * dx + dz * dz <= 1.0;
  }

  public isInWater(x: number, z: number): boolean {
    if (this.config.waterLevel < -50) return false;
    return this.getHeight(x, z) < this.config.waterLevel - 0.1;
  }

  public getSurfaceY(x: number, z: number): number {
    const h = this.getHeight(x, z);
    if (this.config.waterLevel > -50 && h < this.config.waterLevel) {
      return this.config.waterLevel;
    }
    return h;
  }
}
