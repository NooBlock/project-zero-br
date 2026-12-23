import * as THREE from 'three';

export type PBRSetName =
  | 'grass'
  | 'sand'
  | 'snow'
  | 'asphalt'
  | 'concrete'
  | 'brick'
  | 'metal'
  | 'wood'
  | 'rock'
  | 'gunmetal';

export type PBRMapRole = 'albedo' | 'normal' | 'roughness';

export interface PBRTextureSet {
  diff: THREE.Texture;
  nor: THREE.Texture;
  rough: THREE.Texture;
}

export interface PBRBindOptions {
  repeatX?: number;
  repeatY?: number;
  normalScale?: number;
  tintColor?: string;
  roughness?: number;
  metalness?: number;
}

export const ALL_PBR_SETS: PBRSetName[] = [
  'grass',
  'sand',
  'snow',
  'asphalt',
  'concrete',
  'brick',
  'metal',
  'wood',
  'rock',
  'gunmetal'
];

/**
 * Enforces physically accurate color space per PBR texture role:
 * - Albedo / Diffuse maps live in sRGB color space.
 * - Normal and Roughness/ARM data maps must stay linear (NoColorSpace).
 */
export function configurePBRTextureColorSpace(tex: THREE.Texture, role: PBRMapRole): THREE.Texture {
  tex.colorSpace = role === 'albedo' ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  return tex;
}

function configureSampling(tex: THREE.Texture, anisotropy: number): void {
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = Math.max(1, Math.min(8, anisotropy));
}

function cloneWithRepeat(src: THREE.Texture, role: PBRMapRole, rx: number, ry: number): THREE.Texture {
  const c = src.clone();
  c.wrapS = THREE.RepeatWrapping;
  c.wrapT = THREE.RepeatWrapping;
  c.repeat.set(rx, ry);
  configurePBRTextureColorSpace(c, role);
  c.needsUpdate = true;
  return c;
}

export class PBRMaterialLibrary {
  private loader: THREE.TextureLoader | null = null;
  private cache = new Map<PBRSetName, PBRTextureSet>();
  private inflight = new Map<PBRSetName, Promise<PBRTextureSet | null>>();
  private maxAnisotropy = 4;
  private loadedCount = 0;
  private listeners = new Set<() => void>();

  public isReady(): boolean {
    return this.loadedCount >= ALL_PBR_SETS.length;
  }

  public getProgress(): { loaded: number; total: number } {
    return { loaded: this.loadedCount, total: ALL_PBR_SETS.length };
  }

  public onProgress(cb: () => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  private emit(): void {
    for (const cb of this.listeners) cb();
  }

  public loadSet(setName: PBRSetName): Promise<PBRTextureSet | null> {
    if (this.cache.has(setName)) return Promise.resolve(this.cache.get(setName)!);
    const existing = this.inflight.get(setName);
    if (existing) return existing;

    if (typeof window === 'undefined' || typeof Image === 'undefined') {
      return Promise.resolve(null);
    }

    if (!this.loader) this.loader = new THREE.TextureLoader();
    const base = `/textures/pbr/${setName}`;
    const p = Promise.all([
      this.loader.loadAsync(`${base}/diff.jpg`),
      this.loader.loadAsync(`${base}/nor.jpg`),
      this.loader.loadAsync(`${base}/rough.jpg`)
    ])
      .then(([diff, nor, rough]) => {
        configurePBRTextureColorSpace(diff, 'albedo');
        configurePBRTextureColorSpace(nor, 'normal');
        configurePBRTextureColorSpace(rough, 'roughness');
        configureSampling(diff, this.maxAnisotropy);
        configureSampling(nor, this.maxAnisotropy);
        configureSampling(rough, this.maxAnisotropy);
        diff.needsUpdate = true;
        nor.needsUpdate = true;
        rough.needsUpdate = true;

        const set: PBRTextureSet = { diff, nor, rough };
        this.cache.set(setName, set);
        this.loadedCount = this.cache.size;
        this.emit();
        return set;
      })
      .catch(() => {
        this.inflight.delete(setName);
        return null;
      });

    this.inflight.set(setName, p);
    return p;
  }

  public async preloadAll(maxAnisotropy = 8): Promise<void> {
    this.maxAnisotropy = Math.max(1, Math.min(8, maxAnisotropy));
    await Promise.all(ALL_PBR_SETS.map(name => this.loadSet(name)));
  }

  /**
   * Binds a PBR texture set to a MeshStandardMaterial immediately if cached,
   * or cleanly upgrades it once the async texture fetch completes (preventing black frames).
   */
  public bindPBR(mat: THREE.MeshStandardMaterial, setName: PBRSetName, opts: PBRBindOptions = {}): void {
    const rx = opts.repeatX ?? 1;
    const ry = opts.repeatY ?? 1;
    const nScale = opts.normalScale ?? 0.9;

    const apply = (set: PBRTextureSet) => {
      mat.map = cloneWithRepeat(set.diff, 'albedo', rx, ry);
      mat.normalMap = cloneWithRepeat(set.nor, 'normal', rx, ry);
      mat.normalScale.set(nScale, nScale);
      mat.roughnessMap = cloneWithRepeat(set.rough, 'roughness', rx, ry);
      if (opts.tintColor !== undefined) mat.color.set(opts.tintColor);
      if (opts.roughness !== undefined) mat.roughness = opts.roughness;
      if (opts.metalness !== undefined) mat.metalness = opts.metalness;
      mat.needsUpdate = true;
    };

    const cached = this.cache.get(setName);
    if (cached) {
      apply(cached);
      return;
    }

    void this.loadSet(setName).then(set => {
      if (set) apply(set);
    });
  }
}

export const pbrMaterials = new PBRMaterialLibrary();
