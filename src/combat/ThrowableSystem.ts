import { THROWABLES, ThrowableId } from '../data/items';
import { FireZone, SmokeCloud, Vec3 } from '../core/types';
import { SpatialCollision } from '../world/SpatialCollision';

export interface ThrownProjectile {
  id: number;
  type: ThrowableId;
  ownerId: string;
  ownerName: string;
  isPlayer: boolean;
  position: Vec3;
  velocity: Vec3;
  fuseRemaining: number;
  bounces: number;
  alive: boolean;
}

export interface ThrowableDetonationEvent {
  type: ThrowableId;
  position: Vec3;
  radius: number;
  maxDamage: number;
  ownerId: string;
  ownerName: string;
  isPlayer: boolean;
}

const GRAVITY = 9.81;

/**
 * PUBG-grade frag grenade falloff curve:
 * - Inner lethal core (<= 5.5m): 135..maxDamage (guaranteed lethal vs 100HP)
 * - Outer shrapnel ring (5.5m..radius): smooth power falloff remaining dangerous past 10m
 */
export function computeFragDamage(dist: number, radius: number, maxDamage: number): number {
  if (dist >= radius || radius <= 0) return 0;
  const innerCore = Math.min(5.5, radius * 0.4);
  if (dist <= innerCore) {
    const coreMin = Math.min(maxDamage, 135);
    return maxDamage - (dist / Math.max(0.01, innerCore)) * (maxDamage - coreMin);
  }
  const t = (dist - innerCore) / Math.max(0.01, radius - innerCore);
  const coreMin = Math.min(maxDamage, 135);
  return coreMin * Math.pow(Math.max(0, 1 - t), 1.35);
}

export class ThrowableSystem {
  public activeProjectiles: ThrownProjectile[] = [];
  public smokeClouds: SmokeCloud[] = [];
  public fireZones: FireZone[] = [];

  // Player cook/aim state
  public isAiming = false;
  public isCooked = false;
  public lowThrow = false;
  public cookType: ThrowableId = 'frag';
  public cookFuseRemaining = 5.0;

  private seq = 1;
  private collision: SpatialCollision;

  constructor(collision: SpatialCollision) {
    this.collision = collision;
  }

  public startAim(type: ThrowableId): void {
    this.isAiming = true;
    this.cookType = type;
    this.isCooked = false;
    this.cookFuseRemaining = THROWABLES[type].fuseTime;
  }

  public pullPin(): boolean {
    if (!this.isAiming || this.isCooked) return false;
    if (this.cookType === 'molotov') return false; // molotov bursts on impact
    this.isCooked = true;
    this.cookFuseRemaining = THROWABLES[this.cookType].fuseTime; // Frag = exactly 5.00s!
    return true;
  }

  public toggleThrowMode(): boolean {
    this.lowThrow = !this.lowThrow;
    return this.lowThrow;
  }

  public cancelAim(): void {
    if (this.isCooked) return; // Can't un-pull a live grenade pin!
    this.isAiming = false;
    this.isCooked = false;
  }

  public updatePlayerCook(
    dt: number,
    playerPos: Vec3,
    playerId: string,
    playerName: string,
    onDetonate: (ev: ThrowableDetonationEvent) => void
  ): boolean {
    if (!this.isAiming || !this.isCooked) return false;
    this.cookFuseRemaining -= dt;
    if (this.cookFuseRemaining <= 0) {
      // Explode in player's hand!
      const spec = THROWABLES[this.cookType];
      const pos = { x: playerPos.x, y: playerPos.y + 1.2, z: playerPos.z };
      this.isAiming = false;
      this.isCooked = false;
      this.cookFuseRemaining = 0;
      this.triggerEffect(this.cookType, pos, playerId, playerName, true, onDetonate);
      return true;
    }
    return false;
  }

  public releaseThrow(
    origin: Vec3,
    dir: Vec3,
    ownerId: string,
    ownerName: string,
    isPlayer: boolean,
    gravMult = 1.0
  ): ThrownProjectile {
    const spec = THROWABLES[this.cookType];
    const speed = this.lowThrow ? spec.throwSpeedLow : spec.throwSpeedHigh;
    const boostY = this.lowThrow ? 1.8 : 4.2;
    const len = Math.hypot(dir.x, dir.y, dir.z) || 1;
    const proj: ThrownProjectile = {
      id: this.seq++,
      type: this.cookType,
      ownerId,
      ownerName,
      isPlayer,
      position: { ...origin },
      velocity: {
        x: (dir.x / len) * speed,
        y: (dir.y / len) * speed + boostY,
        z: (dir.z / len) * speed
      },
      fuseRemaining: this.isCooked ? Math.max(0.05, this.cookFuseRemaining) : spec.fuseTime,
      bounces: 0,
      alive: true
    };
    this.activeProjectiles.push(proj);
    this.isAiming = false;
    this.isCooked = false;
    this.cookFuseRemaining = spec.fuseTime;
    return proj;
  }

  public spawnDirectThrow(
    type: ThrowableId,
    origin: Vec3,
    velocity: Vec3,
    ownerId: string,
    ownerName: string,
    isPlayer: boolean,
    customFuse?: number
  ): ThrownProjectile {
    const spec = THROWABLES[type];
    const proj: ThrownProjectile = {
      id: this.seq++,
      type,
      ownerId,
      ownerName,
      isPlayer,
      position: { ...origin },
      velocity: { ...velocity },
      fuseRemaining: customFuse ?? spec.fuseTime,
      bounces: 0,
      alive: true
    };
    this.activeProjectiles.push(proj);
    return proj;
  }

  public predictArc(origin: Vec3, dir: Vec3, type: ThrowableId, lowThrow: boolean, gravMult = 1.0, steps = 28): Vec3[] {
    const spec = THROWABLES[type];
    const speed = lowThrow ? spec.throwSpeedLow : spec.throwSpeedHigh;
    const boostY = lowThrow ? 1.8 : 4.2;
    const len = Math.hypot(dir.x, dir.y, dir.z) || 1;
    const pos = { ...origin };
    const vel = {
      x: (dir.x / len) * speed,
      y: (dir.y / len) * speed + boostY,
      z: (dir.z / len) * speed
    };
    const dt = 0.06;
    const pts: Vec3[] = [{ ...pos }];
    let bounced = false;
    for (let i = 0; i < steps; i++) {
      const prev = { ...pos };
      vel.y -= GRAVITY * gravMult * dt;
      const next = { x: pos.x + vel.x * dt, y: pos.y + vel.y * dt, z: pos.z + vel.z * dt };
      const segDx = next.x - prev.x;
      const segDy = next.y - prev.y;
      const segDz = next.z - prev.z;
      const segLen = Math.hypot(segDx, segDy, segDz);
      const hit = segLen > 1e-5 ? this.collision.raycast(prev, { x: segDx, y: segDy, z: segDz }, segLen) : null;
      if (hit && hit.hit) {
        pts.push({ ...hit.point });
        if (bounced || type === 'molotov') break;
        bounced = true;
        pos.x = hit.point.x + hit.normal.x * 0.08;
        pos.y = hit.point.y + hit.normal.y * 0.08;
        pos.z = hit.point.z + hit.normal.z * 0.08;
        const dot = vel.x * hit.normal.x + vel.y * hit.normal.y + vel.z * hit.normal.z;
        vel.x = (vel.x - 2 * dot * hit.normal.x) * 0.45;
        vel.y = (vel.y - 2 * dot * hit.normal.y) * 0.42;
        vel.z = (vel.z - 2 * dot * hit.normal.z) * 0.45;
      } else {
        pos.x = next.x; pos.y = next.y; pos.z = next.z;
        pts.push({ ...pos });
      }
    }
    return pts;
  }

  public update(
    dt: number,
    getGravityMult: (x: number, z: number) => number,
    onDetonate: (ev: ThrowableDetonationEvent) => void
  ): void {
    const alive: ThrownProjectile[] = [];
    for (let i = 0; i < this.activeProjectiles.length; i++) {
      const p = this.activeProjectiles[i];
      if (!p.alive) continue;

      const gm = getGravityMult(p.position.x, p.position.z);
      p.velocity.y -= GRAVITY * gm * dt;
      const next: Vec3 = {
        x: p.position.x + p.velocity.x * dt,
        y: p.position.y + p.velocity.y * dt,
        z: p.position.z + p.velocity.z * dt
      };
      const dx = next.x - p.position.x;
      const dy = next.y - p.position.y;
      const dz = next.z - p.position.z;
      const dist = Math.hypot(dx, dy, dz);

      if (dist > 1e-5) {
        const hit = this.collision.raycast(p.position, { x: dx, y: dy, z: dz }, dist);
        if (hit.hit) {
          if (p.type === 'molotov') {
            p.alive = false;
            this.triggerEffect(p.type, hit.point, p.ownerId, p.ownerName, p.isPlayer, onDetonate);
            continue;
          }
          p.position.x = hit.point.x + hit.normal.x * 0.08;
          p.position.y = hit.point.y + hit.normal.y * 0.08;
          p.position.z = hit.point.z + hit.normal.z * 0.08;
          const dot = p.velocity.x * hit.normal.x + p.velocity.y * hit.normal.y + p.velocity.z * hit.normal.z;
          p.velocity.x = (p.velocity.x - 2 * dot * hit.normal.x) * 0.44;
          p.velocity.y = (p.velocity.y - 2 * dot * hit.normal.y) * 0.36;
          p.velocity.z = (p.velocity.z - 2 * dot * hit.normal.z) * 0.44;
          p.velocity.x *= 0.85;
          p.velocity.z *= 0.85;
          p.bounces++;
        } else {
          p.position = next;
        }
      }

      // Ground settle check
      const groundY = this.collision.terrain.getHeight(p.position.x, p.position.z);
      if (p.position.y < groundY + 0.12) {
        p.position.y = groundY + 0.12;
        if (p.type === 'molotov') {
          p.alive = false;
          this.triggerEffect(p.type, p.position, p.ownerId, p.ownerName, p.isPlayer, onDetonate);
          continue;
        }
        p.velocity.y = Math.abs(p.velocity.y) * 0.3;
        p.velocity.x *= 0.7;
        p.velocity.z *= 0.7;
      }

      if (p.type !== 'molotov') {
        p.fuseRemaining -= dt;
        if (p.fuseRemaining <= 0) {
          p.alive = false;
          this.triggerEffect(p.type, p.position, p.ownerId, p.ownerName, p.isPlayer, onDetonate);
          continue;
        }
      }
      alive.push(p);
    }
    this.activeProjectiles = alive;

    // Update smoke clouds
    this.smokeClouds = this.smokeClouds.filter(s => {
      s.age += dt;
      return s.age < s.maxAge;
    });

    // Update fire zones
    this.fireZones = this.fireZones.filter(f => {
      f.age += dt;
      return f.age < f.maxAge;
    });
  }

  private triggerEffect(
    type: ThrowableId,
    pos: Vec3,
    ownerId: string,
    ownerName: string,
    isPlayer: boolean,
    onDetonate: (ev: ThrowableDetonationEvent) => void
  ): void {
    const spec = THROWABLES[type];
    if (type === 'smoke') {
      this.smokeClouds.push({
        id: this.seq++,
        x: pos.x,
        y: pos.y + 1.5,
        z: pos.z,
        radius: spec.radius,
        age: 0,
        maxAge: 18
      });
    } else if (type === 'molotov') {
      this.fireZones.push({
        id: this.seq++,
        x: pos.x,
        y: pos.y,
        z: pos.z,
        radius: spec.radius,
        age: 0,
        maxAge: 8.5,
        dps: spec.maxDamage,
        ownerId,
        ownerName
      });
    }
    onDetonate({
      type,
      position: { ...pos },
      radius: spec.radius,
      maxDamage: spec.maxDamage,
      ownerId,
      ownerName,
      isPlayer
    });
  }

  /** Checks whether a line of sight segment intersects any active smoke cloud */
  public isBlockedBySmoke(a: Vec3, b: Vec3): boolean {
    if (this.smokeClouds.length === 0) return false;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const dz = b.z - a.z;
    const lenSq = dx * dx + dy * dy + dz * dz;
    if (lenSq < 1e-6) return false;
    for (let i = 0; i < this.smokeClouds.length; i++) {
      const s = this.smokeClouds[i];
      const effectiveR = s.radius * Math.min(1, s.age / 1.2 + 0.35);
      const t = Math.max(0, Math.min(1, ((s.x - a.x) * dx + (s.y - a.y) * dy + (s.z - a.z) * dz) / lenSq));
      const px = a.x + dx * t;
      const py = a.y + dy * t;
      const pz = a.z + dz * t;
      const dSq = (px - s.x) ** 2 + (py - s.y) ** 2 + (pz - s.z) ** 2;
      if (dSq < effectiveR * effectiveR) return true;
    }
    return false;
  }

  public clear(): void {
    this.activeProjectiles = [];
    this.smokeClouds = [];
    this.fireZones = [];
    this.isAiming = false;
    this.isCooked = false;
  }
}
