import { CombatantHitboxInfo, Vec3 } from '../core/types';
import { SpatialCollision } from './SpatialCollision';
import { VehicleSpawn } from './MapGenerator';

export interface VehicleTyre {
  id: string;
  label: string;
  localX: number;
  localY: number;
  localZ: number;
  radius: number;
  hp: number;
  maxHp: number;
  popped: boolean;
}

export interface Vehicle {
  id: string;
  type: 'jeep' | 'bike';
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  roll: number;
  speed: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  burning: boolean;
  explodeTimer: number; // 3.0s smoking fuse before exploding
  lastAttackerId: string;
  lastAttackerName: string;
  lastAttackerIsPlayer: boolean;
  driverId: string | null;
  tyres: VehicleTyre[];
}

export interface RamHitEvent {
  vehicle: Vehicle;
  target: CombatantHitboxInfo;
  damage: number;
  impactSpeed: number;
  knockDir: Vec3;
}

export interface VehicleDriveInput {
  forward: number;
  steer: number;
  brake: boolean;
}

export class VehicleSystem {
  public vehicles: Vehicle[] = [];
  private collision: SpatialCollision;
  private ramCooldowns = new Map<string, number>();

  constructor(collision: SpatialCollision) {
    this.collision = collision;
  }

  public initFromSpawns(spawns: VehicleSpawn[]): void {
    this.vehicles = [];
    this.ramCooldowns.clear();
    spawns.forEach((s, idx) => {
      const id = `veh_${idx + 1}`;
      const maxHp = s.type === 'jeep' ? 3400 : 1600;
      const tyres: VehicleTyre[] = s.type === 'jeep'
        ? [
            { id: 'FL', label: '左前', localX: -1.12, localY: 0.47, localZ: -1.30, radius: 0.52, hp: 260, maxHp: 260, popped: false },
            { id: 'FR', label: '右前', localX: 1.12, localY: 0.47, localZ: -1.30, radius: 0.52, hp: 260, maxHp: 260, popped: false },
            { id: 'RL', label: '左后', localX: -1.12, localY: 0.47, localZ: 1.30, radius: 0.52, hp: 260, maxHp: 260, popped: false },
            { id: 'RR', label: '右后', localX: 1.12, localY: 0.47, localZ: 1.30, radius: 0.52, hp: 260, maxHp: 260, popped: false }
          ]
        : [
            { id: 'F', label: '前轮', localX: 0, localY: 0.40, localZ: -0.88, radius: 0.46, hp: 240, maxHp: 240, popped: false },
            { id: 'R', label: '后轮', localX: 0, localY: 0.40, localZ: 0.88, radius: 0.46, hp: 240, maxHp: 240, popped: false }
          ];
      const v: Vehicle = {
        id,
        type: s.type,
        x: s.x,
        y: s.y,
        z: s.z,
        yaw: s.yaw,
        pitch: 0,
        roll: 0,
        speed: 0,
        hp: maxHp,
        maxHp,
        alive: true,
        burning: false,
        explodeTimer: 3.0,
        lastAttackerId: 'world',
        lastAttackerName: '载具爆炸',
        lastAttackerIsPlayer: false,
        driverId: null,
        tyres
      };
      this.vehicles.push(v);
      this.syncCollider(v);
    });
  }

  private syncCollider(v: Vehicle): void {
    if (!v.alive) {
      this.collision.removeBox(v.id);
      return;
    }
    const r = v.type === 'jeep' ? 1.85 : 0.95;
    const h = v.type === 'jeep' ? 1.62 : 1.15;
    this.collision.addBox({
      id: v.id,
      minX: v.x - r,
      maxX: v.x + r,
      minY: v.y + 0.12,
      maxY: v.y + h,
      minZ: v.z - r,
      maxZ: v.z + r,
      tag: 'vehicle',
      hp: v.hp,
      maxHp: v.maxHp
    });
  }

  public getTyreWorldPosition(v: Vehicle, tyreIndex: number): Vec3 {
    const t = v.tyres[tyreIndex];
    const cos = Math.cos(v.yaw);
    const sin = Math.sin(v.yaw);
    // Right = (cos, -sin), Forward = (-sin, -cos) => localZ=-1 is forward
    return {
      x: v.x + cos * t.localX + sin * t.localZ,
      y: v.y + t.localY,
      z: v.z - sin * t.localX + cos * t.localZ
    };
  }

  public damageTyre(
    vehicleId: string,
    tyreIndex: number,
    amount: number
  ): { poppedNow: boolean; tyre?: VehicleTyre; vehicle?: Vehicle } {
    const v = this.vehicles.find(vh => vh.id === vehicleId && vh.alive);
    if (!v) return { poppedNow: false };
    const t = v.tyres[tyreIndex];
    if (!t || t.popped) return { poppedNow: false, tyre: t, vehicle: v };
    t.hp = Math.max(0, t.hp - amount);
    if (t.hp <= 0) {
      t.popped = true;
      return { poppedNow: true, tyre: t, vehicle: v };
    }
    return { poppedNow: false, tyre: t, vehicle: v };
  }

  public getHandlingMultipliers(v: Vehicle): { speedMult: number; steerMult: number; pullBias: number; poppedCount: number } {
    let poppedCount = 0;
    let pullBias = 0;
    for (const t of v.tyres) {
      if (t.popped) {
        poppedCount++;
        if (t.localX < -0.1) pullBias += 0.22;
        else if (t.localX > 0.1) pullBias -= 0.22;
      }
    }
    if (v.type === 'bike') {
      if (poppedCount === 0) return { speedMult: 1.0, steerMult: 1.0, pullBias: 0, poppedCount };
      if (poppedCount === 1) return { speedMult: 0.62, steerMult: 0.45, pullBias: 0.18, poppedCount };
      return { speedMult: 0.26, steerMult: 0.20, pullBias: 0.26, poppedCount };
    }
    if (poppedCount === 0) return { speedMult: 1.0, steerMult: 1.0, pullBias: 0, poppedCount };
    if (poppedCount === 1) return { speedMult: 0.84, steerMult: 0.72, pullBias, poppedCount };
    if (poppedCount === 2) return { speedMult: 0.64, steerMult: 0.48, pullBias, poppedCount };
    if (poppedCount === 3) return { speedMult: 0.44, steerMult: 0.28, pullBias, poppedCount };
    return { speedMult: 0.24, steerMult: 0.16, pullBias: 0, poppedCount };
  }

  public findNearest(pos: Vec3, maxDist = 4.8): Vehicle | null {
    let best: Vehicle | null = null;
    let bestD = maxDist;
    for (const v of this.vehicles) {
      if (!v.alive || v.burning || v.driverId) continue;
      const d = Math.hypot(v.x - pos.x, v.z - pos.z);
      if (d < bestD && Math.abs(v.y - pos.y) < 3.0) {
        bestD = d;
        best = v;
      }
    }
    return best;
  }

  /**
   * When HP reaches 0, enters a 3.0-second smoking/burning state before exploding!
   */
  public damageVehicle(
    id: string,
    amount: number,
    attacker?: { id: string; name: string; isPlayer: boolean }
  ): { startedBurning: boolean; exploded: boolean; vehicle?: Vehicle } {
    const v = this.vehicles.find(vh => vh.id === id && vh.alive);
    if (!v) return { startedBurning: false, exploded: false };
    if (attacker) {
      v.lastAttackerId = attacker.id;
      v.lastAttackerName = attacker.name;
      v.lastAttackerIsPlayer = attacker.isPlayer;
    }
    if (v.burning) {
      // Extra fire shortens the fuse slightly (min 0.4s)
      v.explodeTimer = Math.max(0.4, v.explodeTimer - amount * 0.002);
      return { startedBurning: false, exploded: false, vehicle: v };
    }
    v.hp -= amount;
    if (v.hp <= 0) {
      v.hp = 0;
      v.burning = true;
      v.explodeTimer = 3.0;
      this.syncCollider(v);
      return { startedBurning: true, exploded: false, vehicle: v };
    }
    this.syncCollider(v);
    return { startedBurning: false, exploded: false, vehicle: v };
  }

  public update(
    dt: number,
    playerVehicleId: string | null,
    playerInput: VehicleDriveInput,
    aiInputs?: Map<string, VehicleDriveInput>,
    onExplode?: (v: Vehicle) => void
  ): void {
    const bound = this.collision.terrain.config.halfSize - 10;
    for (const [k, cd] of this.ramCooldowns.entries()) {
      if (cd - dt <= 0) this.ramCooldowns.delete(k);
      else this.ramCooldowns.set(k, cd - dt);
    }

    for (const v of this.vehicles) {
      if (!v.alive) continue;

      if (v.burning) {
        v.explodeTimer -= dt;
        if (v.explodeTimer <= 0) {
          v.explodeTimer = 0;
          v.alive = false;
          v.burning = false;
          v.driverId = null;
          this.collision.removeBox(v.id);
          onExplode?.(v);
          continue;
        }
      }

      const handling = this.getHandlingMultipliers(v);
      const input: VehicleDriveInput | null =
        v.id === playerVehicleId ? playerInput : (aiInputs?.get(v.id) ?? null);

      const burnMult = v.burning ? 0.55 : 1.0;
      const maxSpeed = (v.type === 'jeep' ? 38 : 48) * handling.speedMult * burnMult;
      const accel = (v.type === 'jeep' ? 23 : 32) * (0.45 + 0.55 * handling.speedMult);
      const turnRate = (v.type === 'jeep' ? 1.95 : 2.65) * handling.steerMult;

      if (input) {
        if (input.forward !== 0) {
          v.speed += input.forward * accel * dt;
        } else {
          v.speed *= Math.pow(0.28, dt);
        }
        if (input.brake) {
          v.speed *= Math.pow(0.05, dt);
        }
        v.speed = Math.max(-12 * handling.speedMult, Math.min(maxSpeed, v.speed));
        if (Math.abs(v.speed) > 0.4) {
          const dirSign = v.speed >= 0 ? 1 : -1;
          const drift = handling.pullBias * Math.min(1, Math.abs(v.speed) / 14);
          v.yaw += (input.steer * turnRate + drift) * dirSign * Math.min(1, Math.abs(v.speed) / 8) * dt;
        }
      } else {
        v.speed *= Math.pow(0.08, dt);
        if (Math.abs(v.speed) < 0.08) v.speed = 0;
      }

      if (Math.abs(v.speed) > 0.05) {
        const fx = -Math.sin(v.yaw);
        const fz = -Math.cos(v.yaw);
        const nextX = Math.max(-bound, Math.min(bound, v.x + fx * v.speed * dt));
        const nextZ = Math.max(-bound, Math.min(bound, v.z + fz * v.speed * dt));
        const hit = this.collision.raycast(
          { x: v.x, y: v.y + 0.9, z: v.z },
          { x: fx * Math.sign(v.speed), y: 0, z: fz * Math.sign(v.speed) },
          Math.abs(v.speed * dt) + (v.type === 'jeep' ? 2.1 : 1.3),
          { ignoreTerrain: true, ignoreIds: new Set([v.id]), ignoreTag: 'floor' }
        );
        if (hit.hit) {
          v.speed *= -0.22;
        } else {
          v.x = nextX;
          v.z = nextZ;
        }
      }

      v.y = this.collision.terrain.getHeight(v.x, v.z) + 0.05;
      const n = this.collision.terrain.getNormal(v.x, v.z);
      v.pitch = Math.asin(Math.max(-0.4, Math.min(0.4, -(n.x * -Math.sin(v.yaw) + n.z * -Math.cos(v.yaw)))));
      v.roll = Math.asin(Math.max(-0.35, Math.min(0.35, n.x * Math.cos(v.yaw) - n.z * Math.sin(v.yaw))));
      this.syncCollider(v);
    }
  }

  /**
   * PUBG-style vehicle ramming:
   * - >= 12 m/s (43 km/h) -> lethal 145 damage (instant kill!)
   * - 7..12 m/s -> heavy 65..125 damage
   * - 4.5..7 m/s -> knock damage 28..63
   */
  public checkRammingCollisions(
    combatants: CombatantHitboxInfo[],
    onRamHit: (ev: RamHitEvent) => void
  ): void {
    for (const v of this.vehicles) {
      if (!v.alive) continue;
      const absSpd = Math.abs(v.speed);
      if (absSpd < 4.5) continue;

      const hitR = v.type === 'jeep' ? 2.45 : 1.55;
      const fx = -Math.sin(v.yaw) * Math.sign(v.speed);
      const fz = -Math.cos(v.yaw) * Math.sign(v.speed);

      for (const c of combatants) {
        if (!c.alive || c.inPlane || c.inVehicleId || c.id === v.driverId) continue;
        const cdKey = `${v.id}|${c.id}`;
        if (this.ramCooldowns.has(cdKey)) continue;

        const dx = c.position.x - v.x;
        const dz = c.position.z - v.z;
        const dist = Math.hypot(dx, dz);
        if (dist > hitR || Math.abs(c.position.y - v.y) > 2.3) continue;

        const dmg =
          absSpd >= 12 ? 145 :
          absSpd >= 7 ? 65 + (absSpd - 7) * 12 :
          28 + (absSpd - 4.5) * 14;

        this.ramCooldowns.set(cdKey, 0.65);
        onRamHit({
          vehicle: v,
          target: c,
          damage: dmg,
          impactSpeed: absSpd,
          knockDir: { x: fx, y: 0.45, z: fz }
        });
      }
    }
  }
}
