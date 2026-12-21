import { Vec3 } from '../core/types';
import { TerrainHeightfield } from './TerrainHeightfield';

export type ColliderTag = 'wall' | 'floor' | 'ramp' | 'rock' | 'cover' | 'shield' | 'vehicle' | 'tree' | 'container';

export interface ColliderBox {
  id: string;
  minX: number;
  minY: number;
  minZ: number;
  maxX: number;
  maxY: number;
  maxZ: number;
  tag: ColliderTag;
  vaultable?: boolean;
  penetrable?: boolean;
  rampAxis?: 'x+' | 'x-' | 'z+' | 'z-';
  hp?: number;
  maxHp?: number;
  ownerId?: string;
}

export interface RaycastHit {
  hit: boolean;
  distance: number;
  point: Vec3;
  normal: Vec3;
  collider: ColliderBox | null;
  isTerrain: boolean;
}

export interface VaultResult {
  canVault: boolean;
  apex: Vec3;
  endPos: Vec3;
  duration: number;
}

export class SpatialCollision {
  private readonly cellSize = 16;
  private grid = new Map<string, Set<ColliderBox>>();
  private boxById = new Map<string, ColliderBox>();
  public readonly terrain: TerrainHeightfield;

  constructor(terrain: TerrainHeightfield) {
    this.terrain = terrain;
  }

  private key(cx: number, cz: number): string {
    return `${cx},${cz}`;
  }

  public addBox(box: ColliderBox): void {
    if (this.boxById.has(box.id)) {
      this.removeBox(box.id);
    }
    this.boxById.set(box.id, box);
    const minCX = Math.floor(box.minX / this.cellSize);
    const maxCX = Math.floor(box.maxX / this.cellSize);
    const minCZ = Math.floor(box.minZ / this.cellSize);
    const maxCZ = Math.floor(box.maxZ / this.cellSize);
    for (let cx = minCX; cx <= maxCX; cx++) {
      for (let cz = minCZ; cz <= maxCZ; cz++) {
        const k = this.key(cx, cz);
        let set = this.grid.get(k);
        if (!set) {
          set = new Set();
          this.grid.set(k, set);
        }
        set.add(box);
      }
    }
  }

  public removeBox(id: string): boolean {
    const box = this.boxById.get(id);
    if (!box) return false;
    this.boxById.delete(id);
    const minCX = Math.floor(box.minX / this.cellSize);
    const maxCX = Math.floor(box.maxX / this.cellSize);
    const minCZ = Math.floor(box.minZ / this.cellSize);
    const maxCZ = Math.floor(box.maxZ / this.cellSize);
    for (let cx = minCX; cx <= maxCX; cx++) {
      for (let cz = minCZ; cz <= maxCZ; cz++) {
        const set = this.grid.get(this.key(cx, cz));
        if (set) {
          set.delete(box);
          if (set.size === 0) this.grid.delete(this.key(cx, cz));
        }
      }
    }
    return true;
  }

  public getBox(id: string): ColliderBox | undefined {
    return this.boxById.get(id);
  }

  public getAllBoxes(): ColliderBox[] {
    return Array.from(this.boxById.values());
  }

  public queryAABB(minX: number, minZ: number, maxX: number, maxZ: number): ColliderBox[] {
    const result: ColliderBox[] = [];
    const seen = new Set<string>();
    const minCX = Math.floor(minX / this.cellSize);
    const maxCX = Math.floor(maxX / this.cellSize);
    const minCZ = Math.floor(minZ / this.cellSize);
    const maxCZ = Math.floor(maxZ / this.cellSize);
    for (let cx = minCX; cx <= maxCX; cx++) {
      for (let cz = minCZ; cz <= maxCZ; cz++) {
        const set = this.grid.get(this.key(cx, cz));
        if (!set) continue;
        for (const box of set) {
          if (seen.has(box.id)) continue;
          seen.add(box.id);
          if (box.maxX >= minX && box.minX <= maxX && box.maxZ >= minZ && box.minZ <= maxZ) {
            result.push(box);
          }
        }
      }
    }
    return result;
  }

  private getRampSurfaceY(box: ColliderBox, x: number, z: number): number {
    const dx = Math.max(0, Math.min(1, (x - box.minX) / Math.max(0.001, box.maxX - box.minX)));
    const dz = Math.max(0, Math.min(1, (z - box.minZ) / Math.max(0.001, box.maxZ - box.minZ)));
    let t = 0;
    if (box.rampAxis === 'x+') t = dx;
    else if (box.rampAxis === 'x-') t = 1 - dx;
    else if (box.rampAxis === 'z+') t = dz;
    else t = 1 - dz;
    return box.minY + (box.maxY - box.minY) * t;
  }

  /**
   * Returns the highest valid landing surface (terrain, rooftop slab, balcony, container, ramp, rock)
   * at (x, z) whose top is at or below maxY. Prevents parachuting players/AI from clipping through roofs.
   */
  public getLandingSurfaceY(x: number, z: number, maxY = Infinity, radius = 0.32): number {
    let bestY = this.terrain.getHeight(x, z);
    if (this.terrain.config.waterLevel > -50 && bestY < this.terrain.config.waterLevel - 1.0) {
      bestY = this.terrain.config.waterLevel - 1.0;
    }
    const candidates = this.queryAABB(x - radius, z - radius, x + radius, z + radius);
    for (let i = 0; i < candidates.length; i++) {
      const b = candidates[i];
      if (b.tag === 'tree') continue;
      if (b.tag === 'ramp') {
        if (x >= b.minX - radius * 0.3 && x <= b.maxX + radius * 0.3 &&
            z >= b.minZ - radius * 0.3 && z <= b.maxZ + radius * 0.3) {
          const ry = this.getRampSurfaceY(b, x, z);
          if (ry <= maxY + 0.25 && ry > bestY) bestY = ry;
        }
        continue;
      }
      if (x >= b.minX - radius && x <= b.maxX + radius &&
          z >= b.minZ - radius && z <= b.maxZ + radius) {
        if (b.maxY <= maxY + 0.25 && b.maxY > bestY) {
          bestY = b.maxY;
        }
      }
    }
    return bestY;
  }

  /**
   * Resolves a vertical capsule (approximated with cylinder feet-to-head) against terrain and AABBs.
   * Mutates pos in place and returns { grounded, groundY }.
   */
  public resolveCapsule(
    pos: Vec3,
    radius: number,
    height: number,
    stepHeight = 0.55,
    ignoreTag?: ColliderTag
  ): { grounded: boolean; groundY: number } {
    // Clamp inside world boundary
    const bound = this.terrain.config.halfSize - 6;
    if (pos.x < -bound) pos.x = -bound;
    if (pos.x > bound) pos.x = bound;
    if (pos.z < -bound) pos.z = -bound;
    if (pos.z > bound) pos.z = bound;

    const candidates = this.queryAABB(pos.x - radius - 0.5, pos.z - radius - 0.5, pos.x + radius + 0.5, pos.z + radius + 0.5);

    let supportY = this.terrain.getHeight(pos.x, pos.z);
    if (this.terrain.config.waterLevel > -50 && supportY < this.terrain.config.waterLevel - 1.0) {
      supportY = this.terrain.config.waterLevel - 1.0; // shallow wade cap
    }

    // Two iterations for clean corner sliding
    for (let iter = 0; iter < 2; iter++) {
      for (let i = 0; i < candidates.length; i++) {
        const b = candidates[i];
        if (ignoreTag && b.tag === ignoreTag) continue;

        // Ramp handling: smooth elevation when center inside horizontal footprint
        if (b.tag === 'ramp') {
          if (pos.x >= b.minX - radius * 0.35 && pos.x <= b.maxX + radius * 0.35 &&
              pos.z >= b.minZ - radius * 0.35 && pos.z <= b.maxZ + radius * 0.35) {
            const ry = this.getRampSurfaceY(b, pos.x, pos.z);
            if (pos.y >= ry - 1.1 && pos.y <= ry + 0.8) {
              if (ry > supportY) supportY = ry;
            }
          }
          continue;
        }

        // Closest point on AABB XZ
        const cx = Math.max(b.minX, Math.min(pos.x, b.maxX));
        const cz = Math.max(b.minZ, Math.min(pos.z, b.maxZ));
        const dx = pos.x - cx;
        const dz = pos.z - cz;
        const distSq = dx * dx + dz * dz;

        if (distSq >= radius * radius) continue;

        // Vertical overlap check
        const feetY = pos.y;
        const headY = pos.y + height;
        if (headY <= b.minY + 0.02 || feetY >= b.maxY + 0.02) continue;

        // Stand on top if feet are near or above top (step up / floor)
        if (b.maxY - feetY <= stepHeight || b.tag === 'floor') {
          if (b.maxY <= feetY + stepHeight + 0.15 && feetY >= b.minY - 0.15) {
            if (b.maxY > supportY) supportY = b.maxY;
            continue;
          }
        }

        // Ceiling hit
        if (headY - b.minY < 0.35 && feetY < b.minY) {
          pos.y = b.minY - height;
          continue;
        }

        // Horizontal push-out
        if (distSq > 1e-6) {
          const dist = Math.sqrt(distSq);
          const push = radius - dist;
          pos.x += (dx / dist) * push;
          pos.z += (dz / dist) * push;
        } else {
          // Center inside box: push along shallowest axis
          const penLeft = Math.abs(pos.x - b.minX);
          const penRight = Math.abs(b.maxX - pos.x);
          const penBack = Math.abs(pos.z - b.minZ);
          const penFront = Math.abs(b.maxZ - pos.z);
          const m = Math.min(penLeft, penRight, penBack, penFront);
          if (m === penLeft) pos.x = b.minX - radius;
          else if (m === penRight) pos.x = b.maxX + radius;
          else if (m === penBack) pos.z = b.minZ - radius;
          else pos.z = b.maxZ + radius;
        }
      }
    }

    let grounded = false;
    if (pos.y <= supportY + 0.06) {
      if (pos.y < supportY) pos.y = supportY;
      grounded = true;
    }
    return { grounded, groundY: supportY };
  }

  public hasHeadClearance(pos: Vec3, targetHeight: number, radius = 0.32): boolean {
    const candidates = this.queryAABB(pos.x - radius, pos.z - radius, pos.x + radius, pos.z + radius);
    const feetY = pos.y + 0.1;
    const headY = pos.y + targetHeight;
    for (const b of candidates) {
      if (b.tag === 'ramp') continue;
      if (headY > b.minY + 0.05 && feetY < b.maxY - 0.05) {
        // Ignore floor we're standing on
        if (Math.abs(b.maxY - pos.y) < 0.25) continue;
        return false;
      }
    }
    return true;
  }

  public checkVault(pos: Vec3, yaw: number, fastVault = false): VaultResult {
    const noVault: VaultResult = { canVault: false, apex: { ...pos }, endPos: { ...pos }, duration: 0.45 };
    const fwdX = -Math.sin(yaw);
    const fwdZ = -Math.cos(yaw);
    const origin = { x: pos.x, y: pos.y + 0.9, z: pos.z };
    const hit = this.raycast(origin, { x: fwdX, y: 0, z: fwdZ }, 1.65, { ignoreTerrain: true });
    if (!hit.hit || !hit.collider) return noVault;

    const b = hit.collider;
    if (b.tag === 'tree' || b.tag === 'floor' || b.tag === 'ramp') return noVault;
    const obstacleTop = b.maxY;
    const rise = obstacleTop - pos.y;
    if (rise < 0.45 || rise > 2.25) return noVault;

    // Also allow vaulting non-vaultable boxes if <= 2.15m tall (feels great in BR!)
    const depth = Math.max(
      Math.abs(fwdX) > Math.abs(fwdZ) ? b.maxX - b.minX : b.maxZ - b.minZ,
      0.35
    );
    // Stand on top if wide roof/container, else hop over thin wall
    const shouldLandOnTop = depth > 1.35 || !b.vaultable;
    const apex: Vec3 = {
      x: hit.point.x + fwdX * 0.45,
      y: obstacleTop + 0.15,
      z: hit.point.z + fwdZ * 0.45
    };

    const terrainY = this.terrain.getHeight(hit.point.x + fwdX * (depth + 0.85), hit.point.z + fwdZ * (depth + 0.85));
    const endPos: Vec3 = shouldLandOnTop
      ? {
          x: hit.point.x + fwdX * 0.95,
          y: obstacleTop + 0.02,
          z: hit.point.z + fwdZ * 0.95
        }
      : {
          x: hit.point.x + fwdX * (depth + 0.9),
          // For 2F/3F upper windows (far above terrain), release outside at sill height so gravity drops player naturally!
          y: terrainY < pos.y - 0.8 ? obstacleTop - 0.12 : Math.max(terrainY, pos.y),
          z: hit.point.z + fwdZ * (depth + 0.9)
        };

    // Check head clearance at apex (crouched vault posture = 1.22m so standard window lintels pass smoothly)
    if (!this.hasHeadClearance(apex, 1.22, 0.25)) return noVault;
    if (!this.hasHeadClearance(endPos, 1.5, 0.25)) return noVault;

    return {
      canVault: true,
      apex,
      endPos,
      duration: fastVault ? 0.30 : 0.44
    };
  }

  private rayAABB(
    ox: number, oy: number, oz: number,
    dx: number, dy: number, dz: number,
    b: ColliderBox,
    maxDist: number
  ): { dist: number; nx: number; ny: number; nz: number } | null {
    let tmin = 0;
    let tmax = maxDist;
    let nx = 0, ny = 0, nz = 0;

    // X slab
    if (Math.abs(dx) < 1e-8) {
      if (ox < b.minX || ox > b.maxX) return null;
    } else {
      const inv = 1 / dx;
      let t1 = (b.minX - ox) * inv;
      let t2 = (b.maxX - ox) * inv;
      let sign = -1;
      if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; sign = 1; }
      if (t1 > tmin) { tmin = t1; nx = sign; ny = 0; nz = 0; }
      if (t2 < tmax) tmax = t2;
      if (tmin > tmax) return null;
    }
    // Y slab
    if (Math.abs(dy) < 1e-8) {
      if (oy < b.minY || oy > b.maxY) return null;
    } else {
      const inv = 1 / dy;
      let t1 = (b.minY - oy) * inv;
      let t2 = (b.maxY - oy) * inv;
      let sign = -1;
      if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; sign = 1; }
      if (t1 > tmin) { tmin = t1; nx = 0; ny = sign; nz = 0; }
      if (t2 < tmax) tmax = t2;
      if (tmin > tmax) return null;
    }
    // Z slab
    if (Math.abs(dz) < 1e-8) {
      if (oz < b.minZ || oz > b.maxZ) return null;
    } else {
      const inv = 1 / dz;
      let t1 = (b.minZ - oz) * inv;
      let t2 = (b.maxZ - oz) * inv;
      let sign = -1;
      if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; sign = 1; }
      if (t1 > tmin) { tmin = t1; nx = 0; ny = 0; nz = sign; }
      if (t2 < tmax) tmax = t2;
      if (tmin > tmax) return null;
    }
    if (tmin < 0 || tmin > maxDist) return null;
    return { dist: tmin, nx, ny, nz };
  }

  public raycast(
    origin: Vec3,
    dir: Vec3,
    maxDist: number,
    options?: {
      ignoreTerrain?: boolean;
      ignoreIds?: Set<string>;
      ignorePenetrable?: boolean;
      ignoreTag?: ColliderTag;
    }
  ): RaycastHit {
    const len = Math.hypot(dir.x, dir.y, dir.z) || 1;
    const dx = dir.x / len;
    const dy = dir.y / len;
    const dz = dir.z / len;

    const endX = origin.x + dx * maxDist;
    const endZ = origin.z + dz * maxDist;
    const boxes = this.queryAABB(
      Math.min(origin.x, endX) - 0.5,
      Math.min(origin.z, endZ) - 0.5,
      Math.max(origin.x, endX) + 0.5,
      Math.max(origin.z, endZ) + 0.5
    );

    let bestDist = maxDist;
    let bestBox: ColliderBox | null = null;
    let bestNormal: Vec3 = { x: 0, y: 1, z: 0 };
    let isTerrain = false;

    for (let i = 0; i < boxes.length; i++) {
      const b = boxes[i];
      if (options?.ignoreIds?.has(b.id)) continue;
      if (options?.ignorePenetrable && b.penetrable) continue;
      if (options?.ignoreTag && b.tag === options.ignoreTag) continue;
      if (b.tag === 'ramp') continue;
      const r = this.rayAABB(origin.x, origin.y, origin.z, dx, dy, dz, b, bestDist);
      if (r && r.dist < bestDist) {
        bestDist = r.dist;
        bestBox = b;
        bestNormal = { x: r.nx, y: r.ny, z: r.nz };
        isTerrain = false;
      }
    }

    if (!options?.ignoreTerrain) {
      const step = Math.max(0.5, Math.min(1.5, bestDist / 60));
      let prevT = 0;
      let prevDiff = origin.y - this.terrain.getHeight(origin.x, origin.z);
      for (let t = step; t <= bestDist + step; t += step) {
        const clampedT = Math.min(t, bestDist);
        const px = origin.x + dx * clampedT;
        const py = origin.y + dy * clampedT;
        const pz = origin.z + dz * clampedT;
        const th = this.terrain.getHeight(px, pz);
        const diff = py - th;
        if (diff <= 0 && prevDiff > 0) {
          // Binary refine
          let lo = prevT;
          let hi = clampedT;
          for (let k = 0; k < 5; k++) {
            const mid = (lo + hi) * 0.5;
            const mx = origin.x + dx * mid;
            const my = origin.y + dy * mid;
            const mz = origin.z + dz * mid;
            if (my <= this.terrain.getHeight(mx, mz)) hi = mid;
            else lo = mid;
          }
          if (hi < bestDist) {
            bestDist = hi;
            bestBox = null;
            bestNormal = this.terrain.getNormal(origin.x + dx * hi, origin.z + dz * hi);
            isTerrain = true;
          }
          break;
        }
        prevT = clampedT;
        prevDiff = diff;
        if (clampedT >= bestDist) break;
      }
    }

    const hit = bestBox !== null || isTerrain;
    return {
      hit,
      distance: bestDist,
      point: {
        x: origin.x + dx * bestDist,
        y: origin.y + dy * bestDist,
        z: origin.z + dz * bestDist
      },
      normal: bestNormal,
      collider: bestBox,
      isTerrain
    };
  }
}
