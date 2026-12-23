import * as THREE from 'three';
import { FireZone, SmokeCloud, Vec3 } from '../core/types';

type VFXTexName =
  | 'smoke_01'
  | 'smoke_02'
  | 'smoke_03'
  | 'fire_01'
  | 'fire_02'
  | 'flame_01'
  | 'flame_02'
  | 'flame_04'
  | 'flare_01'
  | 'light_02'
  | 'circle_03'
  | 'scorch_01'
  | 'dirt_02'
  | 'spark_05';

const VFX_FILES: VFXTexName[] = [
  'smoke_01', 'smoke_02', 'smoke_03',
  'fire_01', 'fire_02',
  'flame_01', 'flame_02', 'flame_04',
  'flare_01', 'light_02',
  'circle_03', 'scorch_01',
  'dirt_02', 'spark_05'
];

interface ActiveSprite {
  sprite: THREE.Sprite;
  mat: THREE.SpriteMaterial;
  vel: THREE.Vector3;
  drag: number;
  gravity: number;
  age: number;
  maxAge: number;
  sizeStart: number;
  sizeEnd: number;
  opacityStart: number;
  opacityEnd: number;
  colorStart: THREE.Color;
  colorEnd: THREE.Color;
  rotSpeed: number;
}

interface ShockRing {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  age: number;
  maxAge: number;
  maxScale: number;
}

interface ScorchDecal {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  age: number;
  maxAge: number;
}

interface TransientLight {
  light: THREE.PointLight;
  age: number;
  maxAge: number;
  peakIntensity: number;
}

interface SmokeVisual {
  group: THREE.Group;
  puffs: {
    sprite: THREE.Sprite;
    mat: THREE.SpriteMaterial;
    offset: THREE.Vector3;
    baseScale: number;
    phase: number;
    rotSpeed: number;
  }[];
}

interface FireVisual {
  group: THREE.Group;
  scorchMat: THREE.MeshBasicMaterial;
  glowMat: THREE.MeshBasicMaterial;
  light: THREE.PointLight;
  emitTimer: number;
}

/**
 * Ensures Kenney black-background grayscale PNGs have true luminance alpha
 * so NormalBlending smoke/dirt/scorch never render dark boxes!
 */
function ensureAlphaFromLuminance(tex: THREE.Texture): THREE.Texture {
  const img = tex.image as HTMLImageElement | undefined;
  if (!img || typeof document === 'undefined' || !img.width || !img.height) return tex;
  try {
    const c = document.createElement('canvas');
    c.width = img.width;
    c.height = img.height;
    const ctx = c.getContext('2d');
    if (!ctx) return tex;
    ctx.drawImage(img, 0, 0);
    const id = ctx.getImageData(0, 0, c.width, c.height);
    const d = id.data;
    let hasTransparent = false;
    for (let i = 3; i < d.length; i += 16) {
      if (d[i] < 240) { hasTransparent = true; break; }
    }
    if (!hasTransparent) {
      for (let i = 0; i < d.length; i += 4) {
        const lum = Math.max(d[i], d[i + 1], d[i + 2]);
        d[i + 3] = lum;
        d[i] = 255;
        d[i + 1] = 255;
        d[i + 2] = 255;
      }
      ctx.putImageData(id, 0, 0);
      const out = new THREE.CanvasTexture(c);
      out.colorSpace = THREE.SRGBColorSpace;
      out.needsUpdate = true;
      return out;
    }
  } catch {
    // ignore canvas conversion errors
  }
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeFallbackSoftTex(): THREE.Texture {
  if (typeof document === 'undefined') return new THREE.Texture();
  const c = document.createElement('canvas');
  c.width = 64; c.height = 64;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.55, 'rgba(255,255,255,0.55)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class VFXSystem {
  private group: THREE.Group;
  private textures = new Map<VFXTexName, THREE.Texture>();
  private fallbackTex: THREE.Texture;
  private loading = false;

  private sprites: ActiveSprite[] = [];
  private rings: ShockRing[] = [];
  private decals: ScorchDecal[] = [];
  private lights: TransientLight[] = [];
  private smokeVisuals = new Map<number, SmokeVisual>();
  private fireVisuals = new Map<number, FireVisual>();
  private ringGeo = new THREE.PlaneGeometry(1, 1);

  constructor(parent: THREE.Group) {
    this.group = parent;
    this.ringGeo.rotateX(-Math.PI / 2);
    this.fallbackTex = makeFallbackSoftTex();
    this.preload();
  }

  public preload(): void {
    if (this.loading || typeof window === 'undefined' || typeof Image === 'undefined') return;
    this.loading = true;
    const loader = new THREE.TextureLoader();
    for (const name of VFX_FILES) {
      loader.load(
        `/textures/vfx/${name}.png`,
        tex => {
          const isAdditiveOnly = name === 'flare_01' || name === 'light_02' || name === 'circle_03' || name === 'spark_05';
          const processed = isAdditiveOnly ? (() => { tex.colorSpace = THREE.SRGBColorSpace; return tex; })() : ensureAlphaFromLuminance(tex);
          this.textures.set(name, processed);
        },
        undefined,
        () => {}
      );
    }
  }

  private getTex(name: VFXTexName): THREE.Texture {
    return this.textures.get(name) ?? this.fallbackTex;
  }

  public clear(): void {
    for (const s of this.sprites) { this.group.remove(s.sprite); s.mat.dispose(); }
    for (const r of this.rings) { this.group.remove(r.mesh); r.mat.dispose(); }
    for (const d of this.decals) { this.group.remove(d.mesh); d.mat.dispose(); }
    for (const l of this.lights) { this.group.remove(l.light); }
    for (const sm of this.smokeVisuals.values()) {
      this.group.remove(sm.group);
      sm.puffs.forEach(p => p.mat.dispose());
    }
    for (const fv of this.fireVisuals.values()) {
      this.group.remove(fv.group);
      fv.scorchMat.dispose();
      fv.glowMat.dispose();
    }
    this.sprites = [];
    this.rings = [];
    this.decals = [];
    this.lights = [];
    this.smokeVisuals.clear();
    this.fireVisuals.clear();
  }

  private spawnSprite(opts: {
    tex: VFXTexName;
    pos: Vec3;
    vel: THREE.Vector3;
    maxAge: number;
    sizeStart: number;
    sizeEnd: number;
    colorStart: string;
    colorEnd?: string;
    opacityStart?: number;
    opacityEnd?: number;
    gravity?: number;
    drag?: number;
    additive?: boolean;
    rotSpeed?: number;
  }): void {
    if (this.sprites.length > 320) {
      const oldest = this.sprites.shift();
      if (oldest) { this.group.remove(oldest.sprite); oldest.mat.dispose(); }
    }
    const mat = new THREE.SpriteMaterial({
      map: this.getTex(opts.tex),
      color: opts.colorStart,
      transparent: true,
      opacity: opts.opacityStart ?? 1.0,
      depthWrite: false,
      blending: opts.additive ? THREE.AdditiveBlending : THREE.NormalBlending
    });
    mat.rotation = Math.random() * Math.PI * 2;
    const sp = new THREE.Sprite(mat);
    sp.position.set(opts.pos.x, opts.pos.y, opts.pos.z);
    sp.scale.setScalar(opts.sizeStart);
    this.group.add(sp);
    this.sprites.push({
      sprite: sp,
      mat,
      vel: opts.vel,
      drag: opts.drag ?? 2.2,
      gravity: opts.gravity ?? 0,
      age: 0,
      maxAge: opts.maxAge,
      sizeStart: opts.sizeStart,
      sizeEnd: opts.sizeEnd,
      opacityStart: opts.opacityStart ?? 1.0,
      opacityEnd: opts.opacityEnd ?? 0,
      colorStart: new THREE.Color(opts.colorStart),
      colorEnd: new THREE.Color(opts.colorEnd ?? opts.colorStart),
      rotSpeed: opts.rotSpeed ?? (Math.random() - 0.5) * 2.2
    });
  }

  private spawnLight(pos: Vec3, color: string, intensity: number, distance: number, maxAge: number): void {
    if (this.lights.length >= 4) {
      const old = this.lights.shift();
      if (old) this.group.remove(old.light);
    }
    const light = new THREE.PointLight(color, intensity, distance, 1.6);
    light.position.set(pos.x, pos.y + 1.0, pos.z);
    this.group.add(light);
    this.lights.push({ light, age: 0, maxAge, peakIntensity: intensity });
  }

  private spawnRing(pos: Vec3, color: string, maxScale: number, maxAge: number): void {
    const mat = new THREE.MeshBasicMaterial({
      map: this.getTex('circle_03'),
      color,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    const mesh = new THREE.Mesh(this.ringGeo, mat);
    mesh.position.set(pos.x, pos.y + 0.14, pos.z);
    mesh.scale.setScalar(0.6);
    this.group.add(mesh);
    this.rings.push({ mesh, mat, age: 0, maxAge, maxScale });
  }

  private spawnScorch(pos: Vec3, scale: number): void {
    if (this.decals.length > 18) {
      const old = this.decals.shift();
      if (old) { this.group.remove(old.mesh); old.mat.dispose(); }
    }
    const mat = new THREE.MeshBasicMaterial({
      map: this.getTex('scorch_01'),
      color: '#0c0a09',
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1
    });
    const mesh = new THREE.Mesh(this.ringGeo, mat);
    mesh.position.set(pos.x, pos.y + 0.06, pos.z);
    mesh.rotation.y = Math.random() * Math.PI * 2;
    mesh.scale.setScalar(scale);
    this.group.add(mesh);
    this.decals.push({ mesh, mat, age: 0, maxAge: 26 });
  }

  public spawnExplosion(pos: Vec3, scale = 1.0): void {
    // 1. Bright瞬闪 PointLight + expanding shockwave ring + ground scorch mark
    this.spawnLight(pos, '#ffedd5', 22 * scale, 34 * scale, 0.45);
    this.spawnRing(pos, '#fed7aa', 17 * scale, 0.42);
    this.spawnRing(pos, '#f97316', 11 * scale, 0.28);
    this.spawnScorch(pos, 6.2 * scale);

    // 2. Core blinding flash flare
    this.spawnSprite({
      tex: 'flare_01',
      pos: { x: pos.x, y: pos.y + 1.0 * scale, z: pos.z },
      vel: new THREE.Vector3(0, 0.6, 0),
      maxAge: 0.22,
      sizeStart: 3.5 * scale,
      sizeEnd: 11.5 * scale,
      colorStart: '#ffffff',
      colorEnd: '#fb923c',
      opacityStart: 1.0,
      opacityEnd: 0,
      additive: true
    });

    // 3. Layered rising fireball (yellow -> orange -> crimson)
    const fireTexes: VFXTexName[] = ['fire_01', 'fire_02', 'flame_01'];
    for (let i = 0; i < 14; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = (1.5 + Math.random() * 6.5) * scale;
      this.spawnSprite({
        tex: fireTexes[i % fireTexes.length],
        pos: { x: pos.x + (Math.random() - 0.5) * 1.4, y: pos.y + 0.5 + Math.random() * 0.8, z: pos.z + (Math.random() - 0.5) * 1.4 },
        vel: new THREE.Vector3(Math.cos(ang) * spd, (3.2 + Math.random() * 5.8) * scale, Math.sin(ang) * spd),
        maxAge: 0.48 + Math.random() * 0.36,
        sizeStart: (1.8 + Math.random() * 1.4) * scale,
        sizeEnd: (5.8 + Math.random() * 2.5) * scale,
        colorStart: '#fef08a',
        colorEnd: '#dc2626',
        opacityStart: 0.95,
        opacityEnd: 0,
        drag: 2.6,
        gravity: -1.8,
        additive: true
      });
    }

    // 4. Rolling dark smoke plume
    const smokeTexes: VFXTexName[] = ['smoke_01', 'smoke_02', 'smoke_03'];
    for (let i = 0; i < 10; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = (1.2 + Math.random() * 4.2) * scale;
      this.spawnSprite({
        tex: smokeTexes[i % smokeTexes.length],
        pos: { x: pos.x + (Math.random() - 0.5) * 1.6, y: pos.y + 0.8 + Math.random() * 0.9, z: pos.z + (Math.random() - 0.5) * 1.6 },
        vel: new THREE.Vector3(Math.cos(ang) * spd, (2.4 + Math.random() * 4.2) * scale, Math.sin(ang) * spd),
        maxAge: 1.8 + Math.random() * 1.4,
        sizeStart: (2.2 + Math.random() * 1.2) * scale,
        sizeEnd: (8.5 + Math.random() * 3.2) * scale,
        colorStart: '#44403c',
        colorEnd: '#1c1917',
        opacityStart: 0.78,
        opacityEnd: 0,
        drag: 1.9,
        gravity: -0.9,
        rotSpeed: (Math.random() - 0.5) * 0.9
      });
    }

    // 5. Flying sparks & dirt debris under real gravity
    for (let i = 0; i < 18; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = (6 + Math.random() * 16) * scale;
      const isSpark = i < 11;
      this.spawnSprite({
        tex: isSpark ? 'spark_05' : 'dirt_02',
        pos: { x: pos.x, y: pos.y + 0.5, z: pos.z },
        vel: new THREE.Vector3(Math.cos(ang) * spd, (6 + Math.random() * 11) * scale, Math.sin(ang) * spd),
        maxAge: isSpark ? 0.55 + Math.random() * 0.35 : 0.85 + Math.random() * 0.45,
        sizeStart: isSpark ? 0.85 * scale : 0.95 * scale,
        sizeEnd: isSpark ? 0.15 * scale : 1.8 * scale,
        colorStart: isSpark ? '#fde047' : '#57534e',
        colorEnd: isSpark ? '#f97316' : '#292524',
        opacityStart: 0.95,
        opacityEnd: 0,
        drag: 1.1,
        gravity: 16.5,
        additive: isSpark
      });
    }
  }

  public spawnFlashbang(pos: Vec3): void {
    this.spawnLight(pos, '#ffffff', 30, 36, 0.38);
    this.spawnRing(pos, '#e0f2fe', 16, 0.32);
    this.spawnSprite({
      tex: 'flare_01',
      pos: { x: pos.x, y: pos.y + 0.8, z: pos.z },
      vel: new THREE.Vector3(0, 0, 0),
      maxAge: 0.32,
      sizeStart: 4.5,
      sizeEnd: 16.0,
      colorStart: '#ffffff',
      colorEnd: '#bae6fd',
      opacityStart: 1.0,
      opacityEnd: 0,
      additive: true
    });
    this.spawnSprite({
      tex: 'light_02',
      pos: { x: pos.x, y: pos.y + 0.8, z: pos.z },
      vel: new THREE.Vector3(0, 0, 0),
      maxAge: 0.42,
      sizeStart: 2.8,
      sizeEnd: 12.5,
      colorStart: '#ffffff',
      colorEnd: '#e0f2fe',
      opacityStart: 0.9,
      opacityEnd: 0,
      additive: true
    });
    for (let i = 0; i < 16; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 8 + Math.random() * 14;
      this.spawnSprite({
        tex: 'spark_05',
        pos: { x: pos.x, y: pos.y + 0.5, z: pos.z },
        vel: new THREE.Vector3(Math.cos(ang) * spd, 4 + Math.random() * 8, Math.sin(ang) * spd),
        maxAge: 0.35 + Math.random() * 0.25,
        sizeStart: 0.75,
        sizeEnd: 0.1,
        colorStart: '#ffffff',
        colorEnd: '#38bdf8',
        opacityStart: 1.0,
        opacityEnd: 0,
        drag: 2.4,
        gravity: 9.0,
        additive: true
      });
    }
  }

  public spawnMolotovBurst(pos: Vec3): void {
    this.spawnLight(pos, '#fb923c', 16, 20, 0.45);
    this.spawnRing(pos, '#f97316', 9.5, 0.35);
    for (let i = 0; i < 12; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 2.5 + Math.random() * 6.0;
      this.spawnSprite({
        tex: i % 2 === 0 ? 'flame_02' : 'fire_01',
        pos: { x: pos.x, y: pos.y + 0.4, z: pos.z },
        vel: new THREE.Vector3(Math.cos(ang) * spd, 2.2 + Math.random() * 4.5, Math.sin(ang) * spd),
        maxAge: 0.55 + Math.random() * 0.35,
        sizeStart: 1.4,
        sizeEnd: 3.6,
        colorStart: '#fef08a',
        colorEnd: '#ea580c',
        opacityStart: 0.92,
        opacityEnd: 0,
        drag: 2.2,
        gravity: 4.5,
        additive: true
      });
    }
  }

  public spawnImpactParticles(pos: Vec3, color = '#d6d3d1', count = 5): void {
    const c = color.toLowerCase();
    const isSmoke = c === '#27272a' || c === '#cbd5e1' || c === '#94a3b8';
    const isFire = c === '#f97316' || c === '#fbbf24' || c === '#fde047';
    for (let i = 0; i < count; i++) {
      const tex: VFXTexName = isSmoke ? 'smoke_02' : isFire ? 'spark_05' : 'dirt_02';
      this.spawnSprite({
        tex,
        pos,
        vel: new THREE.Vector3((Math.random() - 0.5) * (isSmoke ? 1.8 : 6.5), (isSmoke ? 2.2 : 1.5) + Math.random() * 3.8, (Math.random() - 0.5) * (isSmoke ? 1.8 : 6.5)),
        maxAge: isSmoke ? 0.65 + Math.random() * 0.35 : 0.25 + Math.random() * 0.22,
        sizeStart: isSmoke ? 0.65 : 0.34,
        sizeEnd: isSmoke ? 2.1 : 0.08,
        colorStart: color,
        colorEnd: isSmoke ? '#1c1917' : color,
        opacityStart: isSmoke ? 0.68 : 0.92,
        opacityEnd: 0,
        drag: isSmoke ? 1.5 : 2.5,
        gravity: isSmoke ? -1.4 : 11.5,
        additive: isFire
      });
    }
  }

  public syncSmokeClouds(clouds: SmokeCloud[], dt: number, time: number): void {
    const seen = new Set<number>();
    const smokeTexes: VFXTexName[] = ['smoke_01', 'smoke_02', 'smoke_03'];

    for (const s of clouds) {
      seen.add(s.id);
      let vis = this.smokeVisuals.get(s.id);
      if (!vis) {
        const grp = new THREE.Group();
        const puffs: SmokeVisual['puffs'] = [];
        for (let k = 0; k < 18; k++) {
          const mat = new THREE.SpriteMaterial({
            map: this.getTex(smokeTexes[k % smokeTexes.length]),
            color: k % 3 === 0 ? '#e2e8f0' : '#cbd5e1',
            transparent: true,
            opacity: 0.72,
            depthWrite: false
          });
          mat.rotation = Math.random() * Math.PI * 2;
          const sp = new THREE.Sprite(mat);
          const ang = (k / 18) * Math.PI * 2 + Math.random() * 0.5;
          const rad = (k < 5 ? 0.15 : 0.35 + Math.random() * 0.45) * s.radius;
          const oy = 0.6 + (k % 4) * (s.radius * 0.24);
          const offset = new THREE.Vector3(Math.cos(ang) * rad, oy, Math.sin(ang) * rad);
          sp.position.copy(offset);
          grp.add(sp);
          puffs.push({
            sprite: sp,
            mat,
            offset,
            baseScale: s.radius * (0.88 + Math.random() * 0.55),
            phase: Math.random() * Math.PI * 2,
            rotSpeed: (Math.random() - 0.5) * 0.28
          });
        }
        this.group.add(grp);
        vis = { group: grp, puffs };
        this.smokeVisuals.set(s.id, vis);
      }

      const grow = Math.min(1, s.age / 1.8 + 0.18);
      const fade = s.age > s.maxAge - 3.0 ? Math.max(0, (s.maxAge - s.age) / 3.0) : 1.0;
      vis.group.position.set(s.x, s.y, s.z);
      for (let i = 0; i < vis.puffs.length; i++) {
        const pf = vis.puffs[i];
        pf.mat.rotation += pf.rotSpeed * dt;
        const driftX = Math.sin(time * 0.55 + pf.phase) * 0.45;
        const driftY = Math.cos(time * 0.42 + pf.phase) * 0.28;
        pf.sprite.position.set(pf.offset.x * grow + driftX, pf.offset.y * grow + driftY, pf.offset.z * grow);
        const pulse = 1.0 + Math.sin(time * 0.8 + pf.phase) * 0.08;
        pf.sprite.scale.setScalar(pf.baseScale * grow * pulse);
        pf.mat.opacity = 0.68 * fade * (0.82 + 0.18 * Math.sin(time * 0.6 + pf.phase));
      }
    }

    for (const [id, vis] of this.smokeVisuals.entries()) {
      if (!seen.has(id)) {
        this.group.remove(vis.group);
        vis.puffs.forEach(p => p.mat.dispose());
        this.smokeVisuals.delete(id);
      }
    }
  }

  public syncFireZones(zones: FireZone[], dt: number, time: number): void {
    const seen = new Set<number>();
    const flameTexes: VFXTexName[] = ['flame_01', 'flame_02', 'flame_04'];

    for (const f of zones) {
      seen.add(f.id);
      let vis = this.fireVisuals.get(f.id);
      if (!vis) {
        const grp = new THREE.Group();
        const scorchMat = new THREE.MeshBasicMaterial({
          map: this.getTex('scorch_01'),
          color: '#1c1917',
          transparent: true,
          opacity: 0.72,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -1
        });
        const scorch = new THREE.Mesh(this.ringGeo, scorchMat);
        scorch.scale.setScalar(f.radius * 2.25);
        scorch.position.y = 0.05;

        const glowMat = new THREE.MeshBasicMaterial({
          map: this.getTex('light_02'),
          color: '#f97316',
          transparent: true,
          opacity: 0.55,
          blending: THREE.AdditiveBlending,
          depthWrite: false
        });
        const glow = new THREE.Mesh(this.ringGeo, glowMat);
        glow.scale.setScalar(f.radius * 2.0);
        glow.position.y = 0.12;

        const light = new THREE.PointLight('#fb923c', 12, f.radius * 3.8, 1.5);
        light.position.y = 1.4;

        grp.add(scorch, glow, light);
        this.group.add(grp);
        vis = { group: grp, scorchMat, glowMat, light, emitTimer: 0 };
        this.fireVisuals.set(f.id, vis);
      }

      vis.group.position.set(f.x, f.y, f.z);
      const fade = f.age > f.maxAge - 1.5 ? Math.max(0, (f.maxAge - f.age) / 1.5) : 1.0;
      const flicker = 0.85 + Math.sin(time * 22 + f.id) * 0.15;
      vis.glowMat.opacity = 0.58 * fade * flicker;
      vis.scorchMat.opacity = 0.72 * fade;
      vis.light.intensity = 12 * fade * flicker;

      vis.emitTimer -= dt;
      if (vis.emitTimer <= 0 && fade > 0.1) {
        vis.emitTimer = 0.045;
        const ang = Math.random() * Math.PI * 2;
        const r = Math.random() * f.radius * 0.88;
        const fx = f.x + Math.cos(ang) * r;
        const fz = f.z + Math.sin(ang) * r;
        this.spawnSprite({
          tex: flameTexes[Math.floor(Math.random() * flameTexes.length)],
          pos: { x: fx, y: f.y + 0.35, z: fz },
          vel: new THREE.Vector3((Math.random() - 0.5) * 0.8, 2.2 + Math.random() * 2.8, (Math.random() - 0.5) * 0.8),
          maxAge: 0.42 + Math.random() * 0.28,
          sizeStart: 1.05 + Math.random() * 0.6,
          sizeEnd: 2.2 + Math.random() * 0.9,
          colorStart: '#fef08a',
          colorEnd: '#dc2626',
          opacityStart: 0.88 * fade,
          opacityEnd: 0,
          drag: 1.4,
          gravity: -1.5,
          additive: true
        });
        if (Math.random() < 0.35) {
          this.spawnSprite({
            tex: 'spark_05',
            pos: { x: fx, y: f.y + 0.5, z: fz },
            vel: new THREE.Vector3((Math.random() - 0.5) * 1.6, 3.8 + Math.random() * 3.5, (Math.random() - 0.5) * 1.6),
            maxAge: 0.55 + Math.random() * 0.35,
            sizeStart: 0.36,
            sizeEnd: 0.08,
            colorStart: '#fde047',
            colorEnd: '#f97316',
            opacityStart: 0.95 * fade,
            opacityEnd: 0,
            drag: 0.8,
            gravity: -0.6,
            additive: true
          });
        }
        if (Math.random() < 0.24) {
          this.spawnSprite({
            tex: 'smoke_02',
            pos: { x: fx, y: f.y + 1.2, z: fz },
            vel: new THREE.Vector3((Math.random() - 0.5) * 0.7, 1.8 + Math.random() * 1.6, (Math.random() - 0.5) * 0.7),
            maxAge: 1.1 + Math.random() * 0.6,
            sizeStart: 1.1,
            sizeEnd: 3.1,
            colorStart: '#3f3f46',
            colorEnd: '#18181b',
            opacityStart: 0.48 * fade,
            opacityEnd: 0,
            drag: 1.0,
            gravity: -0.5
          });
        }
      }
    }

    for (const [id, vis] of this.fireVisuals.entries()) {
      if (!seen.has(id)) {
        this.group.remove(vis.group);
        vis.scorchMat.dispose();
        vis.glowMat.dispose();
        this.fireVisuals.delete(id);
      }
    }
  }

  public update(dt: number): void {
    // Update sprites
    for (let i = this.sprites.length - 1; i >= 0; i--) {
      const s = this.sprites[i];
      s.age += dt;
      if (s.age >= s.maxAge) {
        this.group.remove(s.sprite);
        s.mat.dispose();
        this.sprites.splice(i, 1);
        continue;
      }
      const t = s.age / s.maxAge;
      const damp = Math.exp(-s.drag * dt);
      s.vel.x *= damp;
      s.vel.z *= damp;
      s.vel.y -= s.gravity * dt;
      s.sprite.position.addScaledVector(s.vel, dt);
      s.sprite.scale.setScalar(s.sizeStart + (s.sizeEnd - s.sizeStart) * t);
      s.mat.opacity = s.opacityStart + (s.opacityEnd - s.opacityStart) * t;
      s.mat.color.copy(s.colorStart).lerp(s.colorEnd, t);
      s.mat.rotation += s.rotSpeed * dt;
    }

    // Update shockwave rings
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.age += dt;
      if (r.age >= r.maxAge) {
        this.group.remove(r.mesh);
        r.mat.dispose();
        this.rings.splice(i, 1);
        continue;
      }
      const t = r.age / r.maxAge;
      r.mesh.scale.setScalar(0.6 + r.maxScale * Math.pow(t, 0.55));
      r.mat.opacity = (1 - t) * 0.85;
    }

    // Update scorch decals
    for (let i = this.decals.length - 1; i >= 0; i--) {
      const d = this.decals[i];
      d.age += dt;
      if (d.age >= d.maxAge) {
        this.group.remove(d.mesh);
        d.mat.dispose();
        this.decals.splice(i, 1);
        continue;
      }
      if (d.age > d.maxAge - 4) {
        d.mat.opacity = 0.78 * Math.max(0, (d.maxAge - d.age) / 4);
      }
    }

    // Update transient lights
    for (let i = this.lights.length - 1; i >= 0; i--) {
      const l = this.lights[i];
      l.age += dt;
      if (l.age >= l.maxAge) {
        this.group.remove(l.light);
        this.lights.splice(i, 1);
        continue;
      }
      const t = l.age / l.maxAge;
      l.light.intensity = l.peakIntensity * Math.pow(1 - t, 1.8);
    }
  }
}
