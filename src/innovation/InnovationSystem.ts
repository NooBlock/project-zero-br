import { ActiveChipId, ACTIVE_CHIPS, AnomalyType } from '../data/items';
import { ActiveAnomaly, GuardDrone, LootItem, Vec3 } from '../core/types';
import { ColliderBox, SpatialCollision } from '../world/SpatialCollision';
import { generateAirdropContents, nextLootId } from '../world/MapGenerator';

export interface DeployedShield {
  id: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  hp: number;
  maxHp: number;
  expiresAt: number;
}

export interface AirdropCrate {
  id: string;
  x: number;
  y: number;
  z: number;
  landY: number;
  state: 'falling' | 'landed';
  lootItem: LootItem;
  smokeTimer: number;
}

export interface CargoPlaneState {
  active: boolean;
  startX: number;
  startZ: number;
  endX: number;
  endZ: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  progress: number;
  duration: number;
  dropProgress: number;
  dropped: boolean;
  isMatchPlane: boolean;
}

export function computeGrappleSlingshotVelocity(params: {
  pullDir: Vec3;
  pullSpeed: number;
  lookDir: Vec3;
  wishX: number;
  wishZ: number;
  nearEdge: boolean;
}): Vec3 {
  const { pullDir, pullSpeed, lookDir, wishX, wishZ, nearEdge } = params;
  const isUpwardIntent = nearEdge || lookDir.y > 0.22 || pullDir.y > 0.35;
  const wishLen = Math.hypot(wishX, wishZ);
  const wnx = wishLen > 0.05 ? wishX / wishLen : pullDir.x;
  const wnz = wishLen > 0.05 ? wishZ / wishLen : pullDir.z;
  const pH = Math.hypot(pullDir.x, pullDir.z) || 1;
  const pnx = pullDir.x / pH;
  const pnz = pullDir.z / pH;

  // Blend pull direction with player's look & movement input (Widowmaker slingshot feel!)
  const dirX = pnx * 0.52 + lookDir.x * 0.28 + wnx * 0.20;
  const dirZ = pnz * 0.52 + lookDir.z * 0.28 + wnz * 0.20;
  const dh = Math.hypot(dirX, dirZ) || 1;

  if (isUpwardIntent) {
    // High-arc ledge launch ("super jump" / sky fling)
    const horizSpeed = Math.max(16, Math.min(24, pullSpeed * 0.58 + 3));
    const vy = Math.max(14.5, Math.min(19.5, 13.5 + Math.max(0, lookDir.y) * 5.0 + (nearEdge ? 2.8 : 0)));
    return { x: (dirX / dh) * horizSpeed, y: vy, z: (dirZ / dh) * horizSpeed };
  }
  // Forward horizontal slingshot vault
  const horizSpeed = Math.max(22, Math.min(28, pullSpeed * 0.72 + 4));
  const vy = Math.max(11.5, Math.min(14.5, 11.5 + Math.max(0, lookDir.y) * 6.0));
  return { x: (dirX / dh) * horizSpeed, y: vy, z: (dirZ / dh) * horizSpeed };
}

export class InnovationSystem {
  public anomaly: ActiveAnomaly = { type: 'NONE', x: 0, z: 0, radius: 130, startedAt: 0, expiresAt: 0 };
  public shields: DeployedShield[] = [];
  public airdrops: AirdropCrate[] = [];
  public drones: GuardDrone[] = [];
  public plane: CargoPlaneState = {
    active: false, startX: 0, startZ: 0, endX: 0, endZ: 0,
    x: 0, y: 120, z: 0, yaw: 0, progress: 0, duration: 24,
    dropProgress: 0.5, dropped: true, isMatchPlane: false
  };

  // Player chip runtime state
  public chipCooldown = 0;
  public radarActiveTimer = 0;
  public radarPulseOrigin: Vec3 = { x: 0, y: 0, z: 0 };
  public camoActiveTimer = 0;
  public camoDecloakFlash = 0;
  public bountyPingTimer = 0;
  public grappleActive = false;
  public grappleTarget: Vec3 = { x: 0, y: 0, z: 0 };
  public grappleTimer = 0;
  public grappleElapsed = 0;
  public grappleGraceTimer = 0;
  public grappleSafeFallTimer = 0;
  public grappleVel: Vec3 = { x: 0, y: 0, z: 0 };

  private airdropTimer = 75;
  private collision: SpatialCollision;
  private seq = 1;

  constructor(collision: SpatialCollision) {
    this.collision = collision;
  }

  public reset(): void {
    for (const s of this.shields) this.collision.removeBox(s.id);
    this.shields = [];
    this.airdrops = [];
    this.drones = [];
    this.anomaly = { type: 'NONE', x: 0, z: 0, radius: 130, startedAt: 0, expiresAt: 0 };
    this.chipCooldown = 0;
    this.radarActiveTimer = 0;
    this.camoActiveTimer = 0;
    this.bountyPingTimer = 0;
    this.grappleActive = false;
    this.grappleTimer = 0;
    this.grappleElapsed = 0;
    this.grappleGraceTimer = 0;
    this.grappleSafeFallTimer = 0;
    this.grappleVel = { x: 0, y: 0, z: 0 };
    this.airdropTimer = 68;
    this.plane.active = false;
  }

  public startMatchPlane(halfSize: number): { startX: number; startZ: number; endX: number; endZ: number; y: number; yaw: number } {
    const angle = Math.random() * Math.PI * 2;
    const dist = halfSize * 0.96;
    const startX = -Math.cos(angle) * dist;
    const startZ = -Math.sin(angle) * dist;
    const endX = Math.cos(angle) * dist;
    const endZ = Math.sin(angle) * dist;
    const yaw = Math.atan2(-(endX - startX), -(endZ - startZ));
    const y = halfSize >= 1200 ? 185 : 130;
    const duration = halfSize >= 1200 ? 48 : 28;
    this.plane = {
      active: true,
      startX, startZ, endX, endZ,
      x: startX, y, z: startZ,
      yaw, progress: 0, duration,
      dropProgress: 0.5, dropped: true, isMatchPlane: true
    };
    return { startX, startZ, endX, endZ, y, yaw };
  }

  public callAirdrop(targetX: number, targetZ: number, worldLootList: LootItem[], immediateLand = false): AirdropCrate {
    const landY = this.collision.terrain.getHeight(targetX, targetZ);
    const id = nextLootId('airdrop');
    const contents = generateAirdropContents({ x: targetX, y: landY + 0.5, z: targetZ });
    const lootItem: LootItem = {
      id,
      kind: 'airdrop',
      label: '空投补给箱',
      subLabel: '含 AMR/AWM/实验原型武器',
      position: { x: targetX, y: immediateLand ? landY + 0.6 : landY + 88, z: targetZ },
      color: '#ef4444',
      rarity: 'mythic',
      contents,
      lockedByDrones: 2
    };
    const crate: AirdropCrate = {
      id,
      x: targetX,
      y: immediateLand ? landY : landY + 88,
      z: targetZ,
      landY,
      state: immediateLand ? 'landed' : 'falling',
      lootItem,
      smokeTimer: 0
    };
    this.airdrops.push(crate);
    if (immediateLand) {
      this.spawnGuardDrones(crate);
      worldLootList.push(lootItem);
    } else {
      // Launch flyover plane graphic
      const ang = Math.random() * Math.PI * 2;
      const dist = 520;
      this.plane = {
        active: true,
        startX: targetX - Math.cos(ang) * dist,
        startZ: targetZ - Math.sin(ang) * dist,
        endX: targetX + Math.cos(ang) * dist,
        endZ: targetZ + Math.sin(ang) * dist,
        x: targetX - Math.cos(ang) * dist,
        y: landY + 95,
        z: targetZ - Math.sin(ang) * dist,
        yaw: Math.atan2(-Math.cos(ang), -Math.sin(ang)),
        progress: 0,
        duration: 16,
        dropProgress: 0.5,
        dropped: true,
        isMatchPlane: false
      };
    }
    return crate;
  }

  private spawnGuardDrones(crate: AirdropCrate): void {
    for (let i = 0; i < 2; i++) {
      this.drones.push({
        id: `drone_${this.seq++}`,
        airdropId: crate.id,
        x: crate.x + (i === 0 ? 5 : -5),
        y: crate.landY + 5.5,
        z: crate.z,
        orbitAngle: i * Math.PI,
        orbitRadius: 5.8,
        hp: 110,
        maxHp: 110,
        fireTimer: 1.5 + i * 0.7,
        alive: true
      });
    }
  }

  public triggerAnomaly(type: AnomalyType, x: number, z: number, nowSec: number, radius = 135, duration = 120): void {
    this.anomaly = {
      type,
      x,
      z,
      radius,
      startedAt: nowSec,
      expiresAt: nowSec + duration
    };
  }

  public isInsideAnomaly(x: number, z: number, type: AnomalyType): boolean {
    if (this.anomaly.type !== type) return false;
    return Math.hypot(x - this.anomaly.x, z - this.anomaly.z) <= this.anomaly.radius;
  }

  public getGravityMult(x: number, z: number): number {
    return this.isInsideAnomaly(x, z, 'LOW_GRAVITY') ? 0.42 : 1.0;
  }

  public isEmpBlocked(x: number, z: number): boolean {
    return this.isInsideAnomaly(x, z, 'EMP_SILENCE');
  }

  public activateChip(
    chipId: ActiveChipId,
    playerPos: Vec3,
    eyePos: Vec3,
    lookDir: Vec3,
    yaw: number,
    nowSec: number,
    ignoreCooldownAndEmp: boolean
  ): { ok: boolean; message: string } {
    if (chipId === 'none') return { ok: false, message: '未装备主动战术芯片' };
    if (!ignoreCooldownAndEmp && this.isEmpBlocked(playerPos.x, playerPos.z)) {
      return { ok: false, message: 'EMP 电磁静默区内无法启用主动芯片！' };
    }
    if (!ignoreCooldownAndEmp && this.chipCooldown > 0) {
      return { ok: false, message: `芯片冷却中 (${this.chipCooldown.toFixed(1)}s)` };
    }
    const spec = ACTIVE_CHIPS[chipId];

    if (chipId === 'pulse_radar') {
      this.radarActiveTimer = spec.duration;
      this.radarPulseOrigin = { ...playerPos };
      this.chipCooldown = ignoreCooldownAndEmp ? 0 : spec.cooldown;
      return { ok: true, message: '脉冲雷达已释放！扫描周围 95m 敌人' };
    }

    if (chipId === 'optic_camo') {
      this.camoActiveTimer = spec.duration;
      this.chipCooldown = ignoreCooldownAndEmp ? 0 : spec.cooldown;
      return { ok: true, message: '光学迷彩已激活！开火将解除隐身' };
    }

    if (chipId === 'energy_shield') {
      const fx = -Math.sin(yaw);
      const fz = -Math.cos(yaw);
      const sx = playerPos.x + fx * 2.6;
      const sz = playerPos.z + fz * 2.6;
      const sy = Math.max(playerPos.y, this.collision.terrain.getHeight(sx, sz));
      const id = `shield_${this.seq++}`;
      const isWideX = Math.abs(fz) >= Math.abs(fx);
      const w = isWideX ? 3.8 : 0.35;
      const d = isWideX ? 0.35 : 3.8;
      const box: ColliderBox = {
        id,
        minX: sx - w / 2,
        maxX: sx + w / 2,
        minY: sy,
        maxY: sy + 2.1,
        minZ: sz - d / 2,
        maxZ: sz + d / 2,
        tag: 'shield',
        hp: 450,
        maxHp: 450,
        ownerId: 'player'
      };
      this.collision.addBox(box);
      this.shields.push({ id, x: sx, y: sy, z: sz, yaw, hp: 450, maxHp: 450, expiresAt: nowSec + spec.duration });
      this.chipCooldown = ignoreCooldownAndEmp ? 0 : spec.cooldown;
      return { ok: true, message: '六边形能量光盾已展开 (450 耐久)' };
    }

    if (chipId === 'grapple_hook') {
      const hit = this.collision.raycast(eyePos, lookDir, 55);
      if (!hit.hit) {
        return { ok: false, message: '前方 55m 内无钩索锚点！' };
      }
      const ledgeBoost = Math.abs(hit.normal.y) < 0.35 ? 0.55 : 0.25;
      this.grappleActive = true;
      this.grappleTarget = {
        x: hit.point.x + hit.normal.x * 0.45,
        y: hit.point.y + ledgeBoost,
        z: hit.point.z + hit.normal.z * 0.45
      };
      this.grappleTimer = Math.max(0.55, Math.min(1.45, hit.distance / 32));
      this.grappleElapsed = 0;
      this.grappleGraceTimer = 0;
      this.grappleSafeFallTimer = 3.2;
      this.chipCooldown = ignoreCooldownAndEmp ? 0 : spec.cooldown;
      return { ok: true, message: `钩锁牵引 (${hit.distance.toFixed(0)}m) · 按 [Space] 弹射飞跃!` };
    }

    return { ok: false, message: '' };
  }

  public damageShield(shieldId: string, amount: number): boolean {
    const s = this.shields.find(sh => sh.id === shieldId);
    if (!s) return false;
    s.hp -= amount;
    const box = this.collision.getBox(shieldId);
    if (box) box.hp = s.hp;
    if (s.hp <= 0) {
      this.collision.removeBox(shieldId);
      this.shields = this.shields.filter(sh => sh.id !== shieldId);
      return true;
    }
    return false;
  }

  public damageDrone(droneId: string, amount: number): { killed: boolean; drone?: GuardDrone } {
    const d = this.drones.find(dr => dr.id === droneId && dr.alive);
    if (!d) return { killed: false };
    d.hp -= amount;
    if (d.hp <= 0) {
      d.alive = false;
      const crate = this.airdrops.find(a => a.id === d.airdropId);
      if (crate && crate.lootItem.lockedByDrones && crate.lootItem.lockedByDrones > 0) {
        crate.lootItem.lockedByDrones--;
      }
      return { killed: true, drone: d };
    }
    return { killed: false, drone: d };
  }

  public update(
    dt: number,
    nowSec: number,
    isBattleRoyale: boolean,
    safeX: number,
    safeZ: number,
    safeRadius: number,
    worldLootList: LootItem[],
    onDroneShoot?: (drone: GuardDrone) => void
  ): void {
    if (this.chipCooldown > 0) this.chipCooldown = Math.max(0, this.chipCooldown - dt);
    if (this.radarActiveTimer > 0) this.radarActiveTimer = Math.max(0, this.radarActiveTimer - dt);
    if (this.camoActiveTimer > 0) this.camoActiveTimer = Math.max(0, this.camoActiveTimer - dt);
    if (this.camoDecloakFlash > 0) this.camoDecloakFlash = Math.max(0, this.camoDecloakFlash - dt * 2.5);
    if (this.bountyPingTimer > 0) this.bountyPingTimer = Math.max(0, this.bountyPingTimer - dt);
    if (this.grappleGraceTimer > 0) this.grappleGraceTimer = Math.max(0, this.grappleGraceTimer - dt);
    if (this.grappleSafeFallTimer > 0) this.grappleSafeFallTimer = Math.max(0, this.grappleSafeFallTimer - dt);

    // Anomaly expiration
    if (this.anomaly.type !== 'NONE' && nowSec > this.anomaly.expiresAt) {
      this.anomaly.type = 'NONE';
    }

    // Expire energy shields
    for (let i = this.shields.length - 1; i >= 0; i--) {
      if (nowSec >= this.shields[i].expiresAt) {
        this.collision.removeBox(this.shields[i].id);
        this.shields.splice(i, 1);
      }
    }

    // Cargo plane motion
    if (this.plane.active) {
      this.plane.progress += dt / this.plane.duration;
      const p = Math.min(1, this.plane.progress);
      this.plane.x = this.plane.startX + (this.plane.endX - this.plane.startX) * p;
      this.plane.z = this.plane.startZ + (this.plane.endZ - this.plane.startZ) * p;
      if (this.plane.progress >= 1) {
        this.plane.active = false;
      }
    }

    // Automatic periodic BR airdrops
    if (isBattleRoyale) {
      this.airdropTimer -= dt;
      if (this.airdropTimer <= 0 && safeRadius > 45) {
        this.airdropTimer = 95;
        const ang = Math.random() * Math.PI * 2;
        const dist = Math.random() * safeRadius * 0.65;
        this.callAirdrop(safeX + Math.cos(ang) * dist, safeZ + Math.sin(ang) * dist, worldLootList, false);
      }
    }

    // Airdrop falling
    for (const crate of this.airdrops) {
      if (crate.state === 'falling') {
        crate.y -= 11.5 * dt;
        crate.lootItem.position.y = crate.y + 0.6;
        if (crate.y <= crate.landY) {
          crate.y = crate.landY;
          crate.state = 'landed';
          crate.lootItem.position.y = crate.landY + 0.6;
          this.spawnGuardDrones(crate);
          worldLootList.push(crate.lootItem);
        }
      } else {
        crate.smokeTimer += dt;
      }
    }

    // Guard Drones orbiting & firing warning bursts
    for (const dr of this.drones) {
      if (!dr.alive) continue;
      const crate = this.airdrops.find(a => a.id === dr.airdropId);
      if (!crate) continue;
      dr.orbitAngle += dt * 1.15;
      dr.x = crate.x + Math.cos(dr.orbitAngle) * dr.orbitRadius;
      dr.z = crate.z + Math.sin(dr.orbitAngle) * dr.orbitRadius;
      dr.y = crate.landY + 4.8 + Math.sin(dr.orbitAngle * 2) * 0.55;
      dr.fireTimer -= dt;
      if (dr.fireTimer <= 0) {
        dr.fireTimer = 1.65;
        onDroneShoot?.(dr);
      }
    }
  }
}
