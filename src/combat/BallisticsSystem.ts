import { WeaponSpec } from '../data/weapons';
import { CombatantHitboxInfo, GuardDrone, SteelTarget, Vec3 } from '../core/types';
import { SpatialCollision } from '../world/SpatialCollision';
import { Vehicle } from '../world/VehicleSystem';
import { HitZone } from './DamageModel';

export interface Projectile {
  id: number;
  ownerId: string;
  ownerName: string;
  isPlayer: boolean;
  weapon: WeaponSpec;
  position: Vec3;
  prevPosition: Vec3;
  velocity: Vec3;
  distanceTraveled: number;
  age: number;
  maxAge: number;
  damageScale: number;
  penetratedOnce: boolean;
  color: string;
  alive: boolean;
  ignoreOwnerIds: Set<string>;
}

export interface ProjectileHitEvent {
  kind: 'combatant' | 'vehicle' | 'vehicle_tyre' | 'drone' | 'shield' | 'target' | 'world';
  projectile: Projectile;
  point: Vec3;
  normal: Vec3;
  distance: number;
  targetId?: string;
  tyreIndex?: number;
  hitZone?: HitZone;
  colliderId?: string;
  isPenetration?: boolean;
}

const GRAVITY = 9.81;

function segmentSphereHit(
  p0: Vec3, p1: Vec3,
  cx: number, cy: number, cz: number, r: number
): number | null {
  const dx = p1.x - p0.x;
  const dy = p1.y - p0.y;
  const dz = p1.z - p0.z;
  const fx = p0.x - cx;
  const fy = p0.y - cy;
  const fz = p0.z - cz;
  const a = dx * dx + dy * dy + dz * dz;
  if (a < 1e-8) return null;
  const b = 2 * (fx * dx + fy * dy + fz * dz);
  const c = fx * fx + fy * fy + fz * fz - r * r;
  let disc = b * b - 4 * a * c;
  if (disc < 0) return null;
  disc = Math.sqrt(disc);
  const t1 = (-b - disc) / (2 * a);
  if (t1 >= 0 && t1 <= 1) return t1;
  const t2 = (-b + disc) / (2 * a);
  if (t2 >= 0 && t2 <= 1) return t2;
  return null;
}

function segmentAABBHit(
  p0: Vec3, p1: Vec3,
  minX: number, minY: number, minZ: number,
  maxX: number, maxY: number, maxZ: number
): number | null {
  let tmin = 0;
  let tmax = 1;
  const dx = p1.x - p0.x;
  const dy = p1.y - p0.y;
  const dz = p1.z - p0.z;

  const axes: [number, number, number, number][] = [
    [p0.x, dx, minX, maxX],
    [p0.y, dy, minY, maxY],
    [p0.z, dz, minZ, maxZ]
  ];
  for (const [o, d, lo, hi] of axes) {
    if (Math.abs(d) < 1e-8) {
      if (o < lo || o > hi) return null;
    } else {
      let t1 = (lo - o) / d;
      let t2 = (hi - o) / d;
      if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
      if (t1 > tmin) tmin = t1;
      if (t2 < tmax) tmax = t2;
      if (tmin > tmax) return null;
    }
  }
  return tmin >= 0 && tmin <= 1 ? tmin : null;
}

export function getCombatantCenters(c: CombatantHitboxInfo): {
  head: { x: number; y: number; z: number; r: number };
  torso: { minX: number; minY: number; minZ: number; maxX: number; maxY: number; maxZ: number };
  legs: { minX: number; minY: number; minZ: number; maxX: number; maxY: number; maxZ: number };
} {
  // Right vector from yaw (forward = -sin(yaw), -cos(yaw) => right = cos(yaw), -sin(yaw))
  const rx = Math.cos(c.yaw);
  const rz = -Math.sin(c.yaw);
  const leanOffset = c.lean * 0.44;
  const hx = c.position.x + rx * leanOffset;
  const hz = c.position.z + rz * leanOffset;
  const y = c.position.y;

  if (c.stance === 'prone') {
    return {
      head: { x: hx - Math.sin(c.yaw) * 0.45, y: y + 0.36, z: hz - Math.cos(c.yaw) * 0.45, r: 0.25 },
      torso: { minX: hx - 0.38, minY: y + 0.08, minZ: hz - 0.38, maxX: hx + 0.38, maxY: y + 0.48, maxZ: hz + 0.38 },
      legs: { minX: c.position.x - 0.42, minY: y, minZ: c.position.z - 0.42, maxX: c.position.x + 0.42, maxY: y + 0.25, maxZ: c.position.z + 0.42 }
    };
  }
  if (c.stance === 'crouch') {
    return {
      head: { x: hx, y: y + 1.16, z: hz, r: 0.24 },
      torso: { minX: hx - 0.29, minY: y + 0.56, minZ: hz - 0.29, maxX: hx + 0.29, maxY: y + 1.0, maxZ: hz + 0.29 },
      legs: { minX: c.position.x - 0.28, minY: y, minZ: c.position.z - 0.28, maxX: c.position.x + 0.28, maxY: y + 0.58, maxZ: c.position.z + 0.28 }
    };
  }
  return {
    head: { x: hx, y: y + 1.66, z: hz, r: 0.24 },
    torso: { minX: hx - 0.3, minY: y + 0.85, minZ: hz - 0.3, maxX: hx + 0.3, maxY: y + 1.48, maxZ: hz + 0.3 },
    legs: { minX: c.position.x - 0.28, minY: y, minZ: c.position.z - 0.28, maxX: c.position.x + 0.28, maxY: y + 0.86, maxZ: c.position.z + 0.28 }
  };
}

export class BallisticsSystem {
  public projectiles: Projectile[] = [];
  private seq = 1;
  private collision: SpatialCollision;

  constructor(collision: SpatialCollision) {
    this.collision = collision;
  }

  public spawnProjectile(params: {
    ownerId: string;
    ownerName: string;
    isPlayer: boolean;
    weapon: WeaponSpec;
    origin: Vec3;
    direction: Vec3;
    spreadRad?: number;
    color?: string;
    ignoreOwnerIds?: string[];
  }): Projectile {
    const { weapon, origin, direction, spreadRad = 0 } = params;
    const len = Math.hypot(direction.x, direction.y, direction.z) || 1;
    let dx = direction.x / len;
    let dy = direction.y / len;
    let dz = direction.z / len;

    if (spreadRad > 0) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(Math.random()) * spreadRad;
      // Approximate tangent basis
      const upX = Math.abs(dy) < 0.9 ? 0 : 1;
      const upY = Math.abs(dy) < 0.9 ? 1 : 0;
      const upZ = 0;
      // right = normalize(dir x up)
      let rx = dy * upZ - dz * upY;
      let ry = dz * upX - dx * upZ;
      let rz = dx * upY - dy * upX;
      const rl = Math.hypot(rx, ry, rz) || 1;
      rx /= rl; ry /= rl; rz /= rl;
      // trueUp = right x dir
      const ux = ry * dz - rz * dy;
      const uy = rz * dx - rx * dz;
      const uz = rx * dy - ry * dx;
      dx += rx * Math.cos(a) * r + ux * Math.sin(a) * r;
      dy += ry * Math.cos(a) * r + uy * Math.sin(a) * r;
      dz += rz * Math.cos(a) * r + uz * Math.sin(a) * r;
      const dl = Math.hypot(dx, dy, dz) || 1;
      dx /= dl; dy /= dl; dz /= dl;
    }

    const v = weapon.muzzleVelocity;
    const color = params.color ?? (
      weapon.ammoType === 'ENERGY' ? '#38bdf8' :
      weapon.ammoType === '.50BMG' ? '#fb7185' :
      weapon.ammoType === '.300' ? '#34d399' : '#fde047'
    );

    const p: Projectile = {
      id: this.seq++,
      ownerId: params.ownerId,
      ownerName: params.ownerName,
      isPlayer: params.isPlayer,
      weapon,
      position: { ...origin },
      prevPosition: { ...origin },
      velocity: { x: dx * v, y: dy * v, z: dz * v },
      distanceTraveled: 0,
      age: 0,
      maxAge: weapon.category === 'SG' ? 0.55 : 2.6,
      damageScale: 1.0,
      penetratedOnce: false,
      color,
      alive: true,
      ignoreOwnerIds: new Set(params.ignoreOwnerIds ?? [])
    };
    this.projectiles.push(p);
    return p;
  }

  public update(
    dt: number,
    combatants: CombatantHitboxInfo[],
    drones: GuardDrone[],
    steelTargets: SteelTarget[],
    getGravityMult: (x: number, z: number) => number,
    onHit: (ev: ProjectileHitEvent) => void,
    vehicles: Vehicle[] = []
  ): void {
    const aliveList: Projectile[] = [];

    for (let i = 0; i < this.projectiles.length; i++) {
      const p = this.projectiles[i];
      if (!p.alive) continue;

      p.age += dt;
      if (p.age > p.maxAge) {
        p.alive = false;
        continue;
      }

      p.prevPosition.x = p.position.x;
      p.prevPosition.y = p.position.y;
      p.prevPosition.z = p.position.z;

      const gravMult = getGravityMult(p.position.x, p.position.z);
      const speed = Math.hypot(p.velocity.x, p.velocity.y, p.velocity.z);
      const dragFactor = Math.max(0.2, 1 - p.weapon.drag * speed * dt);

      p.velocity.x *= dragFactor;
      p.velocity.y = (p.velocity.y - GRAVITY * p.weapon.gravityScale * gravMult * dt) * dragFactor;
      p.velocity.z *= dragFactor;

      const nextPos: Vec3 = {
        x: p.position.x + p.velocity.x * dt,
        y: p.position.y + p.velocity.y * dt,
        z: p.position.z + p.velocity.z * dt
      };

      const segDx = nextPos.x - p.prevPosition.x;
      const segDy = nextPos.y - p.prevPosition.y;
      const segDz = nextPos.z - p.prevPosition.z;
      const segLen = Math.hypot(segDx, segDy, segDz);
      if (segLen < 1e-6) {
        aliveList.push(p);
        continue;
      }

      // 1. World raycast
      const worldHit = this.collision.raycast(
        p.prevPosition,
        { x: segDx, y: segDy, z: segDz },
        segLen,
        { ignoreIds: p.ignoreOwnerIds }
      );
      let bestT = worldHit.hit ? worldHit.distance / segLen : 2.0;
      let bestEvent: ProjectileHitEvent | null = worldHit.hit
        ? {
            kind: worldHit.collider?.tag === 'shield' ? 'shield' : worldHit.collider?.tag === 'vehicle' ? 'vehicle' : 'world',
            projectile: p,
            point: worldHit.point,
            normal: worldHit.normal,
            distance: p.distanceTraveled + worldHit.distance,
            colliderId: worldHit.collider?.id
          }
        : null;

      // 1b. Vehicle Tyres (shootable spheres that deflate on 5-10 rifle hits!)
      for (let vi = 0; vi < vehicles.length; vi++) {
        const vh = vehicles[vi];
        if (!vh.alive) continue;
        const vDistX = Math.abs(vh.x - p.prevPosition.x);
        const vDistZ = Math.abs(vh.z - p.prevPosition.z);
        if (vDistX > segLen + 4.5 || vDistZ > segLen + 4.5) continue;
        const cos = Math.cos(vh.yaw);
        const sin = Math.sin(vh.yaw);
        for (let ti = 0; ti < vh.tyres.length; ti++) {
          const ty = vh.tyres[ti];
          if (ty.popped) continue;
          const wx = vh.x + cos * ty.localX + sin * ty.localZ;
          const wy = vh.y + ty.localY;
          const wz = vh.z - sin * ty.localX + cos * ty.localZ;
          const tHit = segmentSphereHit(p.prevPosition, nextPos, wx, wy, wz, ty.radius);
          // Give tyres slight priority over the outer vehicle AABB margin so aiming at tyres always hits tyres!
          const tyreWins = tHit !== null && (tHit < bestT || (bestEvent?.kind === 'vehicle' && tHit <= bestT + 0.08));
          if (tyreWins && tHit !== null) {
            bestT = tHit;
            bestEvent = {
              kind: 'vehicle_tyre',
              projectile: p,
              point: { x: p.prevPosition.x + segDx * tHit, y: p.prevPosition.y + segDy * tHit, z: p.prevPosition.z + segDz * tHit },
              normal: { x: 0, y: 1, z: 0 },
              distance: p.distanceTraveled + segLen * tHit,
              targetId: vh.id,
              tyreIndex: ti
            };
          }
        }
      }

      // 2. Combatants
      for (let c = 0; c < combatants.length; c++) {
        const cb = combatants[c];
        if (!cb.alive || cb.inPlane || cb.id === p.ownerId) continue;
        // Skip bullets already inside the same vehicle chassis as driver
        const minX = Math.min(p.prevPosition.x, nextPos.x) - 0.8;
        const maxX = Math.max(p.prevPosition.x, nextPos.x) + 0.8;
        const minZ = Math.min(p.prevPosition.z, nextPos.z) - 0.8;
        const maxZ = Math.max(p.prevPosition.z, nextPos.z) + 0.8;
        if (cb.position.x < minX || cb.position.x > maxX || cb.position.z < minZ || cb.position.z > maxZ) continue;

        const hb = getCombatantCenters(cb);
        // Vehicle body shield: occupants' legs & lower torso are shielded by chassis armor!
        const inVeh = Boolean(cb.inVehicleId);
        const tHead = segmentSphereHit(p.prevPosition, nextPos, hb.head.x, hb.head.y, hb.head.z, hb.head.r);
        if (tHead !== null && tHead < bestT) {
          bestT = tHead;
          bestEvent = {
            kind: 'combatant',
            projectile: p,
            point: { x: p.prevPosition.x + segDx * tHead, y: p.prevPosition.y + segDy * tHead, z: p.prevPosition.z + segDz * tHead },
            normal: { x: -segDx / segLen, y: -segDy / segLen, z: -segDz / segLen },
            distance: p.distanceTraveled + segLen * tHead,
            targetId: cb.id,
            hitZone: 'head'
          };
        }
        if (!inVeh) {
          const tTorso = segmentAABBHit(p.prevPosition, nextPos, hb.torso.minX, hb.torso.minY, hb.torso.minZ, hb.torso.maxX, hb.torso.maxY, hb.torso.maxZ);
          if (tTorso !== null && tTorso < bestT) {
            bestT = tTorso;
            bestEvent = {
              kind: 'combatant',
              projectile: p,
              point: { x: p.prevPosition.x + segDx * tTorso, y: p.prevPosition.y + segDy * tTorso, z: p.prevPosition.z + segDz * tTorso },
              normal: { x: -segDx / segLen, y: -segDy / segLen, z: -segDz / segLen },
              distance: p.distanceTraveled + segLen * tTorso,
              targetId: cb.id,
              hitZone: 'torso'
            };
          }
          const tLegs = segmentAABBHit(p.prevPosition, nextPos, hb.legs.minX, hb.legs.minY, hb.legs.minZ, hb.legs.maxX, hb.legs.maxY, hb.legs.maxZ);
          if (tLegs !== null && tLegs < bestT) {
            bestT = tLegs;
            bestEvent = {
              kind: 'combatant',
              projectile: p,
              point: { x: p.prevPosition.x + segDx * tLegs, y: p.prevPosition.y + segDy * tLegs, z: p.prevPosition.z + segDz * tLegs },
              normal: { x: -segDx / segLen, y: -segDy / segLen, z: -segDz / segLen },
              distance: p.distanceTraveled + segLen * tLegs,
              targetId: cb.id,
              hitZone: 'limb'
            };
          }
        }
      }

      // 3. Guard Drones
      for (let d = 0; d < drones.length; d++) {
        const dr = drones[d];
        if (!dr.alive || p.ownerId === dr.id) continue;
        const td = segmentSphereHit(p.prevPosition, nextPos, dr.x, dr.y, dr.z, 0.85);
        if (td !== null && td < bestT) {
          bestT = td;
          bestEvent = {
            kind: 'drone',
            projectile: p,
            point: { x: p.prevPosition.x + segDx * td, y: p.prevPosition.y + segDy * td, z: p.prevPosition.z + segDz * td },
            normal: { x: 0, y: 1, z: 0 },
            distance: p.distanceTraveled + segLen * td,
            targetId: dr.id
          };
        }
      }

      // 4. Training Steel Targets
      for (let s = 0; s < steelTargets.length; s++) {
        const st = steelTargets[s];
        const ts = segmentAABBHit(
          p.prevPosition, nextPos,
          st.x - st.width / 2, st.y - st.height / 2, st.z - 0.25,
          st.x + st.width / 2, st.y + st.height / 2, st.z + 0.25
        );
        if (ts !== null && ts < bestT) {
          bestT = ts;
          const hitY = p.prevPosition.y + segDy * ts;
          bestEvent = {
            kind: 'target',
            projectile: p,
            point: { x: p.prevPosition.x + segDx * ts, y: hitY, z: p.prevPosition.z + segDz * ts },
            normal: { x: 0, y: 0, z: 1 },
            distance: p.distanceTraveled + segLen * ts,
            targetId: st.id,
            hitZone: hitY > st.y + st.height * 0.25 ? 'head' : 'torso'
          };
        }
      }

      if (bestEvent) {
        onHit(bestEvent);
        // Check Rail-X thin cover penetration
        const col = bestEvent.colliderId ? this.collision.getBox(bestEvent.colliderId) : null;
        if (
          p.weapon.penetratesThinCover &&
          !p.penetratedOnce &&
          col &&
          (col.penetrable || col.tag === 'shield')
        ) {
          p.penetratedOnce = true;
          p.damageScale *= 0.78;
          p.ignoreOwnerIds.add(col.id);
          p.position = { ...nextPos };
          p.distanceTraveled += segLen;
          aliveList.push(p);
          continue;
        }
        p.alive = false;
      } else {
        p.position = nextPos;
        p.distanceTraveled += segLen;
        aliveList.push(p);
      }
    }

    this.projectiles = aliveList;
  }

  public clear(): void {
    this.projectiles = [];
  }
}
