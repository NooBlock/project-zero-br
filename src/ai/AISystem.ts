import { AMMO_DISPLAY, AmmoType, WEAPONS } from '../data/weapons';
import {
  ACTIVE_CHIPS,
  ActiveChipId,
  GRIPS,
  GripId,
  HELMETS,
  MAGS,
  MagId,
  MEDS,
  MedId,
  MUZZLES,
  MuzzleId,
  PASSIVE_CHIPS,
  PassiveChipId,
  SCOPES,
  ScopeId,
  THROWABLES,
  ThrowableId,
  UTILITIES,
  UtilityId,
  VESTS
} from '../data/items';
import { AIDifficulty, CombatantHitboxInfo, LootItem, Vec3, WeaponAttachments } from '../core/types';
import { SpatialCollision } from '../world/SpatialCollision';
import { LootSpatialIndex } from '../world/LootSpatialIndex';
import { VehicleDriveInput, VehicleSystem } from '../world/VehicleSystem';
import { BallisticsSystem } from '../combat/BallisticsSystem';
import { ThrowableSystem } from '../combat/ThrowableSystem';
import { SafeZoneSystem } from '../core/SafeZoneSystem';
import { createWeaponLoot, nextLootId } from '../world/MapGenerator';

export type AIState = 'IN_PLANE' | 'FREEFALL' | 'PARACHUTE' | 'LOOT' | 'ROTATE_ZONE' | 'COMBAT' | 'HEAL';

export interface DifficultyProfile {
  detectRange: number;
  spreadMult: number;
  fireDelayMin: number;
  fireDelayMax: number;
  burstLen: number;
  leadFactor: number;
  reactionTime: number;
  fragChance: number;
}

export const AI_DIFFICULTY_PROFILES: Record<AIDifficulty, DifficultyProfile> = {
  rookie: { detectRange: 65, spreadMult: 2.3, fireDelayMin: 0.28, fireDelayMax: 0.55, burstLen: 2, leadFactor: 0.15, reactionTime: 0.90, fragChance: 0.05 },
  standard: { detectRange: 105, spreadMult: 1.45, fireDelayMin: 0.16, fireDelayMax: 0.34, burstLen: 4, leadFactor: 0.45, reactionTime: 0.58, fragChance: 0.14 },
  veteran: { detectRange: 145, spreadMult: 0.95, fireDelayMin: 0.11, fireDelayMax: 0.22, burstLen: 5, leadFactor: 0.75, reactionTime: 0.35, fragChance: 0.25 },
  nightmare: { detectRange: 185, spreadMult: 0.58, fireDelayMin: 0.08, fireDelayMax: 0.16, burstLen: 6, leadFactor: 0.95, reactionTime: 0.20, fragChance: 0.35 }
};

const SCOPE_RANK: Record<ScopeId, number> = { iron: 0, reddot: 1, scope2x: 2, scope4x: 3, scope6x: 4, scope8x: 5 };
const MAG_RANK: Record<MagId, number> = { none: 0, quick_mag: 1, ext_mag: 2, ext_quick_mag: 3 };
const WEAPON_SCORE: Record<string, number> = {
  s686: 22, s12k: 28, ump45: 38, vector: 42,
  akm: 56, sks: 58, mini14: 60, m416: 62, kar98k: 64, aug: 66, m249: 68,
  groza: 84, mg3: 86, pulse_ar: 88, awm: 92, railx: 95, amr: 98
};

export interface AIAgent extends CombatantHitboxInfo {
  hp: number;
  maxHp: number;
  weaponId: string | null;
  secondaryWeaponId: string | null;
  attachments: WeaponAttachments;
  spareScopes: ScopeId[];
  spareMuzzles: MuzzleId[];
  spareGrips: GripId[];
  spareMags: MagId[];
  backpackTier: 0 | 1 | 2 | 3;
  ammo: Partial<Record<AmmoType, number>>;
  meds: Record<MedId, number>;
  throwables: Record<ThrowableId, number>;
  utilities: Record<UtilityId, number>;
  activeChip: ActiveChipId;
  passiveChip: PassiveChipId;
  ammoInMag: number;
  magSize: number;
  reloadTimer: number;
  fireTimer: number;
  burstRemaining: number;
  state: AIState;
  targetId: string | null;
  lastKnownTargetPos: Vec3 | null;
  waypoint: Vec3;
  strafeDir: number;
  strafeTimer: number;
  perceptionTimer: number;
  alertTimer: number;
  healTimer: number;
  medCount: number;
  fragCount: number;
  fragCooldown: number;
  blindTimer: number;
  reactionTimer: number;
  isFrozenFlash?: boolean;
  hitFlash: number;
  walkPhase: number;
  kills: number;
  jumpProgress: number;
  dropTargetX: number;
  dropTargetZ: number;
  chuteColor: string;
  velY: number;
  inVehicleId: string | null;
  lootTargetId: string | null;
  lootSearchTimer: number;
  lootedCount: number;
  lootedAirdrop: boolean;
}

const CALLSIGNS = [
  'Ghost_07', 'Viper_CN', '影狼', 'ZeroTwo', 'PhantomX', '白夜行', 'Kestrel', '雷神托尼',
  'SniperWolf', '深海猎手', 'ApexHunter', '霜刃', 'Raven_99', '荒漠之鹰', 'EchoSix', '夜莺',
  'IronClad', '风行者', 'NovaStrike', '赤焰', 'Valkyrie', '战术猫', 'Specter', '断刃',
  'Cobalt_11', '雪原狐', 'Mantis', '孤狼', 'Orion_88', '雷鸣', 'Cipher', '暗影刺客',
  'Kilo_04', '极光', 'TitanX', '山鬼', 'Omega_9', '苍穹', 'PulseZero'
];

export function decideNextAIState(params: {
  inPlane?: boolean;
  isFreefalling?: boolean;
  isParachuting: boolean;
  hp: number;
  medCount: number;
  outsideSafe: boolean;
  outsideBlue: boolean;
  hasVisibleTarget: boolean;
  hasWeapon?: boolean;
}): AIState {
  if (params.inPlane) return 'IN_PLANE';
  if (params.isFreefalling) return 'FREEFALL';
  if (params.isParachuting) return 'PARACHUTE';
  if (params.outsideBlue) return 'ROTATE_ZONE';
  if (params.hp < 52 && params.medCount > 0 && !params.hasVisibleTarget) return 'HEAL';
  if (params.hasVisibleTarget && params.hasWeapon !== false) return 'COMBAT';
  if (params.outsideSafe) return 'ROTATE_ZONE';
  return 'LOOT';
}

export class AISystem {
  public agents: AIAgent[] = [];
  public frozen = false;
  public difficulty: AIDifficulty = 'standard';
  public vehicleInputs = new Map<string, VehicleDriveInput>();

  private collision: SpatialCollision;
  private ballistics: BallisticsSystem;
  private throwables: ThrowableSystem;
  private zone: SafeZoneSystem;
  private tickIdx = 0;

  constructor(collision: SpatialCollision, ballistics: BallisticsSystem, throwables: ThrowableSystem, zone: SafeZoneSystem) {
    this.collision = collision;
    this.ballistics = ballistics;
    this.throwables = throwables;
    this.zone = zone;
  }

  private syncMedAndFragCounts(a: AIAgent): void {
    a.medCount = a.meds.bandage + a.meds.first_aid + a.meds.medkit + a.meds.energy_drink + a.meds.painkiller;
    a.fragCount = a.throwables.frag;
  }

  private getEffectiveMagSize(a: AIAgent): number {
    if (!a.weaponId || !WEAPONS[a.weaponId]) return 0;
    const spec = WEAPONS[a.weaponId];
    return Math.max(1, Math.round(spec.magSize * MAGS[a.attachments.mag].magMult));
  }

  private getWeaponScore(weaponId: string | null): number {
    if (!weaponId) return 0;
    return WEAPON_SCORE[weaponId] ?? (WEAPONS[weaponId]?.isAirdropOnly ? 90 : 50);
  }

  public hasLineOfSight(from: Vec3, to: Vec3): boolean {
    const vx = to.x - from.x;
    const vy = to.y - from.y;
    const vz = to.z - from.z;
    const dist3D = Math.hypot(vx, vy, vz);
    if (dist3D <= 0.25) return true;
    if (this.throwables.isBlockedBySmoke(from, to)) return false;
    const hit = this.collision.raycast(from, { x: vx, y: vy, z: vz }, Math.max(0.05, dist3D - 0.08));
    return !hit.hit;
  }

  public alertAgent(agent: AIAgent, sourcePos: Vec3, duration = 5.5): void {
    if (!agent.alive || agent.inPlane || agent.state === 'FREEFALL' || agent.isParachuting) return;
    agent.alertTimer = Math.max(agent.alertTimer, duration);
    agent.lastKnownTargetPos = { ...sourcePos };
    if (!agent.targetId) {
      const dx = sourcePos.x - agent.position.x;
      const dz = sourcePos.z - agent.position.z;
      if (Math.hypot(dx, dz) > 0.5) agent.yaw = Math.atan2(-dx, -dz);
    }
  }

  public notifyGunshot(pos: Vec3, radius: number, shooterId?: string): void {
    for (const a of this.agents) {
      if (!a.alive || a.id === shooterId || a.inPlane || a.state === 'FREEFALL' || a.isParachuting) continue;
      const d = Math.hypot(a.position.x - pos.x, a.position.z - pos.z);
      if (d <= radius) this.alertAgent(a, pos, 4.5);
    }
  }

  public spawnAll(
    count: number,
    difficulty: AIDifficulty,
    halfSize: number,
    planePath?: { startX: number; startZ: number; endX: number; endZ: number; y: number }
  ): void {
    this.difficulty = difficulty;
    this.agents = [];
    const chuteColors = ['#f8fafc', '#fbbf24', '#38bdf8', '#fb7185', '#4ade80', '#c084fc'];
    const pois = this.collision.terrain.config.pois;

    const sx0 = planePath?.startX ?? -halfSize * 0.85;
    const sz0 = planePath?.startZ ?? 0;
    const ex0 = planePath?.endX ?? halfSize * 0.85;
    const ez0 = planePath?.endZ ?? 0;
    const planeY = planePath?.y ?? 155;
    const pathDx = ex0 - sx0;
    const pathDz = ez0 - sz0;
    const pathLenSq = pathDx * pathDx + pathDz * pathDz || 1;
    const pathLen = Math.sqrt(pathLenSq);
    const perpX = -pathDz / pathLen;
    const perpZ = pathDx / pathLen;

    // Shuffle POIs for balanced round-robin coverage across the entire map
    const shuffledPois = [...pois];
    for (let i = shuffledPois.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffledPois[i], shuffledPois[j]] = [shuffledPois[j], shuffledPois[i]];
    }
    const poiSlotCount = new Map<string, number>();

    for (let i = 0; i < count; i++) {
      let tgtX = 0;
      let tgtZ = 0;

      // Disperse ~80% evenly across ALL POIs in staggered angular sectors, ~20% across rural field areas
      if (shuffledPois.length > 0 && i % 5 !== 4) {
        const poi = shuffledPois[i % shuffledPois.length];
        const slotIdx = poiSlotCount.get(poi.name) ?? 0;
        poiSlotCount.set(poi.name, slotIdx + 1);
        const expectedPerPoi = Math.max(1, Math.ceil((count * 0.8) / shuffledPois.length));
        const baseAngle = (slotIdx / expectedPerPoi) * Math.PI * 2 + (poi.x * 0.013 + poi.z * 0.017);
        const aAng = baseAngle + (Math.random() - 0.5) * 0.65;
        const aRad = poi.radius * (0.35 + Math.random() * 0.60);
        tgtX = Math.max(-halfSize + 100, Math.min(halfSize - 100, poi.x + Math.cos(aAng) * aRad));
        tgtZ = Math.max(-halfSize + 100, Math.min(halfSize - 100, poi.z + Math.sin(aAng) * aRad));
      } else {
        let placed = false;
        for (let tries = 0; tries < 18; tries++) {
          const rx = (Math.random() * 2 - 1) * Math.max(120, halfSize - 180);
          const rz = (Math.random() * 2 - 1) * Math.max(120, halfSize - 180);
          if (!this.collision.terrain.isInWater(rx, rz)) {
            tgtX = rx;
            tgtZ = rz;
            placed = true;
            break;
          }
        }
        if (!placed) {
          const fallbackProg = 0.08 + (i / Math.max(1, count)) * 0.80;
          const side = i % 2 === 0 ? 1 : -1;
          const latDist = 180 + Math.random() * Math.min(720, halfSize * 0.5);
          tgtX = Math.max(-halfSize + 100, Math.min(halfSize - 100, sx0 + pathDx * fallbackProg + perpX * side * latDist));
          tgtZ = Math.max(-halfSize + 100, Math.min(halfSize - 100, sz0 + pathDz * fallbackProg + perpZ * side * latDist));
        }
      }

      // Compute optimal jump point on the flight path by projecting landing target onto the route
      const proj = ((tgtX - sx0) * pathDx + (tgtZ - sz0) * pathDz) / pathLenSq;
      const clampedProg = Math.max(0.04, Math.min(0.92, proj + (Math.random() - 0.5) * 0.08));

      const agent: AIAgent = {
        id: `ai_${i + 1}`,
        name: i < CALLSIGNS.length ? CALLSIGNS[i] : `${CALLSIGNS[i % CALLSIGNS.length]}-${Math.floor(i / CALLSIGNS.length) + 1}`,
        isPlayer: false,
        alive: true,
        position: { x: sx0, y: planeY, z: sz0 },
        yaw: 0,
        stance: 'stand',
        lean: 0,
        helmet: { tier: 0, durability: 0, maxDurability: 0 },
        vest: { tier: 0, durability: 0, maxDurability: 0 },
        inPlane: true,
        isParachuting: false,
        hp: 100,
        maxHp: 100,
        weaponId: null,
        secondaryWeaponId: null,
        attachments: { scope: 'iron', muzzle: 'none', grip: 'none', mag: 'none' },
        spareScopes: [],
        spareMuzzles: [],
        spareGrips: [],
        spareMags: [],
        backpackTier: 0,
        ammo: {},
        meds: { bandage: 0, first_aid: 0, medkit: 0, energy_drink: 0, painkiller: 0 },
        throwables: { frag: 0, smoke: 0, flash: 0, molotov: 0 },
        utilities: { armor_repair: 0, portable_plate: 0 },
        activeChip: 'none',
        passiveChip: 'none',
        ammoInMag: 0,
        magSize: 0,
        reloadTimer: 0,
        fireTimer: 0.4 + Math.random() * 0.5,
        burstRemaining: 0,
        state: 'IN_PLANE',
        targetId: null,
        lastKnownTargetPos: null,
        waypoint: { x: tgtX, y: this.collision.terrain.getHeight(tgtX, tgtZ), z: tgtZ },
        strafeDir: Math.random() < 0.5 ? -1 : 1,
        strafeTimer: 1.5,
        perceptionTimer: Math.random() * 0.45,
        alertTimer: 0,
        healTimer: 0,
        medCount: 0,
        fragCount: 0,
        fragCooldown: 10,
        blindTimer: 0,
        reactionTimer: 0,
        hitFlash: 0,
        walkPhase: 0,
        kills: 0,
        jumpProgress: clampedProg,
        dropTargetX: tgtX,
        dropTargetZ: tgtZ,
        chuteColor: chuteColors[i % chuteColors.length],
        velY: 0,
        inVehicleId: null,
        lootTargetId: null,
        lootSearchTimer: Math.random() * 0.3,
        lootedCount: 0,
        lootedAirdrop: false
      };
      this.agents.push(agent);
    }
  }

  public getAliveCount(): number {
    let n = 0;
    for (const a of this.agents) if (a.alive) n++;
    return n;
  }

  /**
   * Scores how strongly an AI wants a ground item or unlocked container.
   * Returns 0 if the item is not useful right now.
   */
  public scoreLootForAI(a: AIAgent, item: LootItem): number {
    if (item.kind === 'airdrop') {
      if ((item.lockedByDrones ?? 0) > 0 || !item.contents || item.contents.length === 0) return 0;
      return 120;
    }
    if (item.kind === 'deathbox') {
      if (!item.contents || item.contents.length === 0) return 0;
      return item.rarity === 'mythic' ? 110 : item.rarity === 'epic' ? 85 : 65;
    }
    switch (item.kind) {
      case 'helmet': {
        const tier = item.tier ?? 1;
        const dur = item.durability ?? HELMETS[tier].maxDurability;
        if (tier > a.helmet.tier) return 75 + tier * 15;
        if (tier === a.helmet.tier && a.helmet.durability < dur - 20) return 45;
        return 0;
      }
      case 'vest': {
        const tier = item.tier ?? 1;
        const dur = item.durability ?? VESTS[tier].maxDurability;
        if (tier > a.vest.tier) return 78 + tier * 15;
        if (tier === a.vest.tier && a.vest.durability < dur - 25) return 48;
        return 0;
      }
      case 'backpack': {
        const tier = item.tier ?? 1;
        return tier > a.backpackTier ? 72 + tier * 14 : 0;
      }
      case 'scope': {
        if (!item.scopeId) return 0;
        if (SCOPE_RANK[item.scopeId] > SCOPE_RANK[a.attachments.scope]) return 66 + SCOPE_RANK[item.scopeId] * 6;
        return a.spareScopes.length < 1 ? 28 : 0;
      }
      case 'muzzle': {
        if (!item.muzzleId) return 0;
        if (a.attachments.muzzle === 'none') return 64;
        return a.spareMuzzles.length < 1 ? 26 : 0;
      }
      case 'grip': {
        if (!item.gripId) return 0;
        if (a.attachments.grip === 'none') return 62;
        return a.spareGrips.length < 1 ? 26 : 0;
      }
      case 'mag': {
        if (!item.magId) return 0;
        if (MAG_RANK[item.magId] > MAG_RANK[a.attachments.mag]) return 65 + MAG_RANK[item.magId] * 6;
        return a.spareMags.length < 1 ? 26 : 0;
      }
      case 'weapon': {
        if (!item.weaponId) return 0;
        const sc = this.getWeaponScore(item.weaponId);
        if (!a.weaponId) return 180 + sc;
        const curSc = this.getWeaponScore(a.weaponId);
        if (WEAPONS[item.weaponId]?.isAirdropOnly) return 115;
        if (sc > curSc + 4) return 70 + (sc - curSc);
        if (!a.secondaryWeaponId && item.weaponId !== a.weaponId) return 42;
        return 0;
      }
      case 'med': {
        if (!item.medId) return 0;
        if (a.medCount >= 6) return 0;
        return item.medId === 'medkit' ? 60 : item.medId === 'first_aid' ? 54 : 38;
      }
      case 'throwable': {
        if (!item.throwableId) return 0;
        const cur = a.throwables[item.throwableId] ?? 0;
        return cur < 2 ? 36 : 0;
      }
      case 'utility': {
        if (!item.utilityId) return 0;
        const cur = a.utilities[item.utilityId] ?? 0;
        return cur < 2 ? 46 : 0;
      }
      case 'ammo': {
        if (!item.ammoType || !a.weaponId) return 0;
        const primaryAmmo = WEAPONS[a.weaponId].ammoType;
        const cur = a.ammo[item.ammoType] ?? 0;
        const cap = 120 + a.backpackTier * 60;
        if (item.ammoType === primaryAmmo && cur < cap) return cur < 60 ? 55 : 30;
        return 0;
      }
      case 'activeChip':
        return a.activeChip === 'none' ? 58 : 0;
      case 'passiveChip':
        return a.passiveChip === 'none' ? 56 : 0;
      default:
        return 0;
    }
  }

  /**
   * AI physically equips/stores a real world item into its own independent loadout & backpack.
   */
  public aiPickupItem(a: AIAgent, item: LootItem): boolean {
    switch (item.kind) {
      case 'helmet': {
        const tier = item.tier ?? 1;
        const maxDur = HELMETS[tier].maxDurability;
        const dur = item.durability !== undefined ? Math.max(1, Math.min(maxDur, item.durability)) : maxDur;
        if (tier > a.helmet.tier || (tier === a.helmet.tier && a.helmet.durability < dur - 5)) {
          a.helmet = { tier, durability: dur, maxDurability: maxDur };
          a.lootedCount++;
          return true;
        }
        return false;
      }
      case 'vest': {
        const tier = item.tier ?? 1;
        const maxDur = VESTS[tier].maxDurability;
        const dur = item.durability !== undefined ? Math.max(1, Math.min(maxDur, item.durability)) : maxDur;
        if (tier > a.vest.tier || (tier === a.vest.tier && a.vest.durability < dur - 5)) {
          a.vest = { tier, durability: dur, maxDurability: maxDur };
          a.lootedCount++;
          return true;
        }
        return false;
      }
      case 'backpack': {
        const tier = item.tier ?? 1;
        if (tier > a.backpackTier) {
          a.backpackTier = tier;
          a.lootedCount++;
          return true;
        }
        return false;
      }
      case 'scope': {
        if (!item.scopeId) return false;
        const sid = item.scopeId;
        if (SCOPE_RANK[sid] > SCOPE_RANK[a.attachments.scope]) {
          if (a.attachments.scope !== 'iron' && a.spareScopes.length < 2) a.spareScopes.push(a.attachments.scope);
          a.attachments.scope = sid;
          a.lootedCount++;
          return true;
        }
        if (a.spareScopes.length < 2) {
          a.spareScopes.push(sid);
          a.lootedCount++;
          return true;
        }
        return false;
      }
      case 'muzzle': {
        if (!item.muzzleId) return false;
        const mid = item.muzzleId;
        const isSniper = a.weaponId ? (WEAPONS[a.weaponId].category === 'SR' || WEAPONS[a.weaponId].category === 'DMR') : false;
        const preferSup = isSniper && mid === 'suppressor' && a.attachments.muzzle !== 'suppressor';
        if (a.attachments.muzzle === 'none' || preferSup) {
          if (a.attachments.muzzle !== 'none' && a.spareMuzzles.length < 2) a.spareMuzzles.push(a.attachments.muzzle);
          a.attachments.muzzle = mid;
          a.lootedCount++;
          return true;
        }
        if (a.spareMuzzles.length < 2) {
          a.spareMuzzles.push(mid);
          a.lootedCount++;
          return true;
        }
        return false;
      }
      case 'grip': {
        if (!item.gripId) return false;
        const gid = item.gripId;
        if (a.attachments.grip === 'none') {
          a.attachments.grip = gid;
          a.lootedCount++;
          return true;
        }
        if (a.spareGrips.length < 2) {
          a.spareGrips.push(gid);
          a.lootedCount++;
          return true;
        }
        return false;
      }
      case 'mag': {
        if (!item.magId) return false;
        const mgid = item.magId;
        if (MAG_RANK[mgid] > MAG_RANK[a.attachments.mag]) {
          if (a.attachments.mag !== 'none' && a.spareMags.length < 2) a.spareMags.push(a.attachments.mag);
          a.attachments.mag = mgid;
          a.magSize = this.getEffectiveMagSize(a);
          a.ammoInMag = Math.max(a.ammoInMag, a.magSize);
          a.lootedCount++;
          return true;
        }
        if (a.spareMags.length < 2) {
          a.spareMags.push(mgid);
          a.lootedCount++;
          return true;
        }
        return false;
      }
      case 'weapon': {
        if (!item.weaponId || !WEAPONS[item.weaponId]) return false;
        const wid = item.weaponId;
        const newScore = this.getWeaponScore(wid);
        const curScore = this.getWeaponScore(a.weaponId);
        if (!a.weaponId || newScore > curScore) {
          const oldId = a.weaponId;
          a.weaponId = wid;
          if (oldId && (!a.secondaryWeaponId || this.getWeaponScore(oldId) > this.getWeaponScore(a.secondaryWeaponId))) {
            a.secondaryWeaponId = oldId;
          }
          a.magSize = this.getEffectiveMagSize(a);
          a.ammoInMag = a.magSize;
          const ammoT = WEAPONS[wid].ammoType;
          const bonusAmmo = WEAPONS[wid].isAirdropOnly ? (WEAPONS[wid].airdropAmmoAmount ?? 30) : (ammoT === '12G' ? 14 : 30);
          a.ammo[ammoT] = (a.ammo[ammoT] ?? 0) + bonusAmmo;
          a.lootedCount++;
          return true;
        }
        if (!a.secondaryWeaponId && wid !== a.weaponId) {
          a.secondaryWeaponId = wid;
          a.lootedCount++;
          return true;
        }
        return false;
      }
      case 'ammo': {
        if (!item.ammoType) return false;
        const cur = a.ammo[item.ammoType] ?? 0;
        const cap = 150 + a.backpackTier * 70;
        if (cur >= cap) return false;
        a.ammo[item.ammoType] = Math.min(cap, cur + (item.amount ?? 30));
        a.lootedCount++;
        return true;
      }
      case 'med': {
        if (!item.medId) return false;
        if (a.medCount >= 8 + a.backpackTier * 2) return false;
        a.meds[item.medId] = (a.meds[item.medId] ?? 0) + (item.amount ?? 1);
        this.syncMedAndFragCounts(a);
        a.lootedCount++;
        return true;
      }
      case 'throwable': {
        if (!item.throwableId) return false;
        if ((a.throwables[item.throwableId] ?? 0) >= 3) return false;
        a.throwables[item.throwableId] = (a.throwables[item.throwableId] ?? 0) + (item.amount ?? 1);
        this.syncMedAndFragCounts(a);
        a.lootedCount++;
        return true;
      }
      case 'utility': {
        if (!item.utilityId) return false;
        if ((a.utilities[item.utilityId] ?? 0) >= 2) return false;
        a.utilities[item.utilityId] = (a.utilities[item.utilityId] ?? 0) + (item.amount ?? 1);
        a.lootedCount++;
        return true;
      }
      case 'activeChip': {
        if (!item.activeChipId || a.activeChip !== 'none') return false;
        a.activeChip = item.activeChipId;
        a.lootedCount++;
        return true;
      }
      case 'passiveChip': {
        if (!item.passiveChipId || a.passiveChip !== 'none') return false;
        a.passiveChip = item.passiveChipId;
        a.lootedCount++;
        return true;
      }
      default:
        return false;
    }
  }

  /**
   * AI raids an unlocked airdrop crate or fallen player/AI deathbox.
   */
  public aiLootContainer(a: AIAgent, container: LootItem): number {
    if (!container.contents || container.contents.length === 0) return 0;
    if (container.kind === 'airdrop' && (container.lockedByDrones ?? 0) > 0) return 0;
    let taken = 0;
    const remaining: LootItem[] = [];
    for (const c of container.contents) {
      if (this.aiPickupItem(a, c)) {
        taken++;
      } else {
        remaining.push(c);
      }
    }
    container.contents = remaining;
    if (container.kind === 'airdrop' && taken > 0) a.lootedAirdrop = true;
    return taken;
  }

  public createDeathbox(agent: AIAgent): LootItem {
    const wSpec = agent.weaponId ? WEAPONS[agent.weaponId] : null;
    // ALWAYS raycast downward so deathboxes NEVER float in midair!
    const downHit = this.collision.raycast(
      { x: agent.position.x, y: agent.position.y + 1.2, z: agent.position.z },
      { x: 0, y: -1, z: 0 },
      420
    );
    const groundY = downHit.hit
      ? downHit.point.y
      : this.collision.terrain.getHeight(agent.position.x, agent.position.z);
    const pos = { x: agent.position.x, y: groundY + 0.05, z: agent.position.z };

    const contents: LootItem[] = [];

    // 1. Equipped Primary & Secondary weapons
    if (agent.weaponId && wSpec) {
      contents.push(createWeaponLoot(agent.weaponId, pos));
    }
    if (agent.secondaryWeaponId && WEAPONS[agent.secondaryWeaponId]) {
      contents.push(createWeaponLoot(agent.secondaryWeaponId, pos));
    }

    // 2. Worn Helmet & Vest (with actual remaining durability!) & Backpack
    if (agent.helmet.tier > 0 && agent.helmet.durability > 0.5) {
      const hSpec = HELMETS[agent.helmet.tier];
      contents.push({
        id: nextLootId('hlm'),
        kind: 'helmet',
        label: hSpec.name,
        subLabel: `耐久 ${Math.round(agent.helmet.durability)}/${agent.helmet.maxDurability}`,
        position: { ...pos },
        color: agent.helmet.tier === 3 ? '#f59e0b' : agent.helmet.tier === 2 ? '#38bdf8' : '#94a3b8',
        rarity: agent.helmet.tier === 3 ? 'epic' : agent.helmet.tier === 2 ? 'rare' : 'common',
        tier: agent.helmet.tier as 1 | 2 | 3,
        durability: Math.round(agent.helmet.durability)
      });
    }
    if (agent.vest.tier > 0 && agent.vest.durability > 0.5) {
      const vSpec = VESTS[agent.vest.tier];
      contents.push({
        id: nextLootId('vst'),
        kind: 'vest',
        label: vSpec.name,
        subLabel: `耐久 ${Math.round(agent.vest.durability)}/${agent.vest.maxDurability}`,
        position: { ...pos },
        color: agent.vest.tier === 3 ? '#f59e0b' : agent.vest.tier === 2 ? '#38bdf8' : '#94a3b8',
        rarity: agent.vest.tier === 3 ? 'epic' : agent.vest.tier === 2 ? 'rare' : 'common',
        tier: agent.vest.tier as 1 | 2 | 3,
        durability: Math.round(agent.vest.durability)
      });
    }
    if (agent.backpackTier > 0) {
      contents.push({
        id: nextLootId('bag'),
        kind: 'backpack',
        label: `${agent.backpackTier}级背包`,
        position: { ...pos },
        color: agent.backpackTier === 3 ? '#f59e0b' : agent.backpackTier === 2 ? '#38bdf8' : '#94a3b8',
        rarity: agent.backpackTier === 3 ? 'epic' : agent.backpackTier === 2 ? 'rare' : 'common',
        tier: agent.backpackTier as 1 | 2 | 3
      });
    }

    // 3. Equipped + Spare weapon attachments (scopes, muzzles, grips, mags)
    const pushScope = (sid: ScopeId) => {
      if (sid === 'iron') return;
      contents.push({ id: nextLootId('scp'), kind: 'scope', label: SCOPES[sid].name, position: { ...pos }, color: '#38bdf8', rarity: sid === 'scope8x' || sid === 'scope6x' ? 'epic' : 'rare', scopeId: sid });
    };
    const pushMuzzle = (mid: MuzzleId) => {
      if (mid === 'none') return;
      contents.push({ id: nextLootId('muz'), kind: 'muzzle', label: MUZZLES[mid].name, position: { ...pos }, color: '#94a3b8', rarity: mid === 'suppressor' ? 'rare' : 'common', muzzleId: mid });
    };
    const pushGrip = (gid: GripId) => {
      if (gid === 'none') return;
      contents.push({ id: nextLootId('grp'), kind: 'grip', label: GRIPS[gid].name, position: { ...pos }, color: GRIPS[gid].color, rarity: 'rare', gripId: gid });
    };
    const pushMag = (mgid: MagId) => {
      if (mgid === 'none') return;
      contents.push({ id: nextLootId('mag'), kind: 'mag', label: MAGS[mgid].name, position: { ...pos }, color: '#a3e635', rarity: mgid === 'ext_quick_mag' ? 'epic' : 'rare', magId: mgid });
    };

    pushScope(agent.attachments.scope);
    pushMuzzle(agent.attachments.muzzle);
    pushGrip(agent.attachments.grip);
    pushMag(agent.attachments.mag);
    for (const s of agent.spareScopes) pushScope(s);
    for (const m of agent.spareMuzzles) pushMuzzle(m);
    for (const g of agent.spareGrips) pushGrip(g);
    for (const mg of agent.spareMags) pushMag(mg);

    // 4. Real Ammo reserves (if armed, include loaded mag + reserve)
    const ammoEntries = { ...agent.ammo };
    if (wSpec) {
      ammoEntries[wSpec.ammoType] = Math.max(wSpec.ammoType === '12G' ? 12 : 30, (ammoEntries[wSpec.ammoType] ?? 0) + Math.max(0, agent.ammoInMag));
    }
    for (const [at, amt] of Object.entries(ammoEntries) as [AmmoType, number][]) {
      if (amt > 0) {
        contents.push({
          id: nextLootId('am'),
          kind: 'ammo',
          label: `${at} 弹药`,
          subLabel: `×${amt}`,
          position: { ...pos },
          color: AMMO_DISPLAY[at].color,
          rarity: 'common',
          ammoType: at,
          amount: amt
        });
      }
    }

    // 5. Real Meds, Throwables & Armor Utilities
    for (const [mid, amt] of Object.entries(agent.meds) as [MedId, number][]) {
      if (amt > 0) {
        const ms = MEDS[mid];
        contents.push({
          id: nextLootId('md'),
          kind: 'med',
          label: ms.name,
          subLabel: `×${amt}`,
          position: { ...pos },
          color: ms.color,
          rarity: mid === 'medkit' ? 'rare' : 'common',
          medId: mid,
          amount: amt
        });
      }
    }
    for (const [tid, amt] of Object.entries(agent.throwables) as [ThrowableId, number][]) {
      if (amt > 0) {
        const ts = THROWABLES[tid];
        contents.push({
          id: nextLootId('th'),
          kind: 'throwable',
          label: ts.name,
          subLabel: `×${amt}`,
          position: { ...pos },
          color: ts.color,
          rarity: 'common',
          throwableId: tid,
          amount: amt
        });
      }
    }
    for (const [uid, amt] of Object.entries(agent.utilities) as [UtilityId, number][]) {
      if (amt > 0) {
        const us = UTILITIES[uid];
        contents.push({
          id: nextLootId('ut'),
          kind: 'utility',
          label: us.name,
          subLabel: `×${amt}`,
          position: { ...pos },
          color: us.color,
          rarity: 'rare',
          utilityId: uid,
          amount: amt
        });
      }
    }

    // 6. Active & Passive Tactical Chips
    if (agent.activeChip !== 'none') {
      const ac = ACTIVE_CHIPS[agent.activeChip];
      contents.push({ id: nextLootId('chp'), kind: 'activeChip', label: ac.name, position: { ...pos }, color: ac.color, rarity: 'epic', activeChipId: agent.activeChip });
    }
    if (agent.passiveChip !== 'none') {
      const pc = PASSIVE_CHIPS[agent.passiveChip];
      contents.push({ id: nextLootId('pchp'), kind: 'passiveChip', label: pc.name, position: { ...pos }, color: pc.color, rarity: 'epic', passiveChipId: agent.passiveChip });
    }

    const hasAirdropWpn = Boolean(wSpec?.isAirdropOnly) || Boolean(agent.secondaryWeaponId && WEAPONS[agent.secondaryWeaponId]?.isAirdropOnly);
    const hasLv3 = agent.helmet.tier === 3 || agent.vest.tier === 3 || agent.backpackTier === 3;
    const rarity: LootItem['rarity'] = hasAirdropWpn ? 'mythic' : hasLv3 ? 'epic' : 'rare';
    const tierSummary = hasLv3 ? ' · 含3级装备' : (agent.helmet.tier === 2 || agent.vest.tier === 2 || agent.backpackTier === 2 ? ' · 含2级装备' : '');
    const mainLabel = wSpec ? wSpec.shortName : '搜刮物资';

    return {
      id: nextLootId('box'),
      kind: 'deathbox',
      label: `${agent.name} 的盒子`,
      subLabel: `含 ${mainLabel}${tierSummary} (${contents.length}件)`,
      position: pos,
      color: rarity === 'mythic' ? '#f43f5e' : rarity === 'epic' ? '#c084fc' : '#eab308',
      rarity,
      contents
    };
  }

  public killAll(): AIAgent[] {
    const killed: AIAgent[] = [];
    for (const a of this.agents) {
      if (a.alive) {
        a.alive = false;
        a.hp = 0;
        killed.push(a);
      }
    }
    return killed;
  }

  public update(
    dt: number,
    playerInfo: CombatantHitboxInfo,
    onShotAudio: (pos: Vec3, weaponId: string) => void,
    onZoneDeath: (agent: AIAgent) => void,
    planeInfo?: { active: boolean; isMatchPlane: boolean; progress: number; x: number; y: number; z: number },
    weatherVisionMult = 1.0,
    vehicles?: VehicleSystem,
    lootIndex?: LootSpatialIndex,
    onRemoveWorldLoot?: (item: LootItem) => void
  ): void {
    const prof = AI_DIFFICULTY_PROFILES[this.difficulty];
    const halfSize = this.collision.terrain.config.halfSize;
    const pois = this.collision.terrain.config.pois;
    this.tickIdx++;
    this.vehicleInputs.clear();
    const effectiveDetectRange = Math.max(45, prof.detectRange * weatherVisionMult);

    for (let i = 0; i < this.agents.length; i++) {
      const a = this.agents[i];
      if (!a.alive) continue;
      if (a.hitFlash > 0) a.hitFlash = Math.max(0, a.hitFlash - dt * 5);
      if (this.frozen) continue;

      if (a.blindTimer > 0) {
        a.blindTimer -= dt;
        continue;
      }

      // 1. Inside transport plane
      if (a.state === 'IN_PLANE') {
        if (planeInfo && planeInfo.active && planeInfo.isMatchPlane) {
          a.position.x = planeInfo.x;
          a.position.y = planeInfo.y - 2;
          a.position.z = planeInfo.z;
          if (planeInfo.progress >= a.jumpProgress) {
            a.inPlane = false;
            a.state = 'FREEFALL';
            a.isParachuting = false;
          }
        } else {
          a.inPlane = false;
          a.state = 'FREEFALL';
          a.isParachuting = false;
        }
        continue;
      }

      // 2. Freefall skydiving (adaptive glide speed so outer-ring POIs are reachable)
      if (a.state === 'FREEFALL') {
        const dx = a.dropTargetX - a.position.x;
        const dz = a.dropTargetZ - a.position.z;
        const dist = Math.hypot(dx, dz) || 1;
        if (dist > 4) {
          const hSpd = Math.min(48, Math.max(26, dist * 0.16));
          a.position.x += (dx / dist) * hSpd * dt;
          a.position.z += (dz / dist) * hSpd * dt;
          a.yaw = Math.atan2(-dx, -dz);
        }
        a.position.y -= 28 * dt;
        const gy = this.collision.getLandingSurfaceY(a.position.x, a.position.z);
        if (a.position.y - gy <= 62) {
          a.state = 'PARACHUTE';
          a.isParachuting = true;
        }
        continue;
      }

      // 3. Parachute descent (lands cleanly on rooftops/balconies/terrain!)
      if (a.state === 'PARACHUTE' || a.isParachuting) {
        const prevY = a.position.y;
        const dx = a.dropTargetX - a.position.x;
        const dz = a.dropTargetZ - a.position.z;
        const dist = Math.hypot(dx, dz) || 1;
        if (dist > 3) {
          const glideSpd = Math.min(24, Math.max(14, dist * 0.14));
          a.position.x += (dx / dist) * glideSpd * dt;
          a.position.z += (dz / dist) * glideSpd * dt;
          a.yaw = Math.atan2(-dx, -dz);
        }
        a.position.y -= 9.5 * dt;
        const surfaceY = this.collision.getLandingSurfaceY(a.position.x, a.position.z, prevY + 0.35, 0.32);
        if (a.position.y <= surfaceY + 0.06) {
          a.position.y = surfaceY;
          a.velY = 0;
          a.isParachuting = false;
          a.state = 'LOOT';
          continue;
        }
        const colRes = this.collision.resolveCapsule(a.position, 0.36, 1.75, 0.35);
        if (colRes.grounded) {
          a.position.y = colRes.groundY;
          a.velY = 0;
          a.isParachuting = false;
          a.state = 'LOOT';
        }
        continue;
      }

      // Blue zone tick
      if (this.zone.isOutsideBlue(a.position.x, a.position.z)) {
        a.hp -= this.zone.getCurrentDps() * dt;
        if (a.hp <= 0) {
          a.alive = false;
          a.hp = 0;
          onZoneDeath(a);
          continue;
        }
      }

      // Timers
      if (a.alertTimer > 0) a.alertTimer = Math.max(0, a.alertTimer - dt);
      if (a.reloadTimer > 0) {
        a.reloadTimer -= dt;
        if (a.reloadTimer <= 0 && a.weaponId && WEAPONS[a.weaponId]) {
          const at = WEAPONS[a.weaponId].ammoType;
          const avail = a.ammo[at] ?? 0;
          const need = Math.max(0, a.magSize - a.ammoInMag);
          const load = Math.min(need, avail);
          a.ammoInMag += load;
          a.ammo[at] = Math.max(0, avail - load);
        }
      }
      // Switch to secondary if primary runs dry
      if (a.weaponId && a.ammoInMag <= 0 && (a.ammo[WEAPONS[a.weaponId].ammoType] ?? 0) <= 0 && a.secondaryWeaponId) {
        const sec = a.secondaryWeaponId;
        const secSpec = WEAPONS[sec];
        if (secSpec && (a.ammo[secSpec.ammoType] ?? 0) > 0) {
          const old = a.weaponId;
          a.weaponId = sec;
          a.secondaryWeaponId = old;
          a.magSize = this.getEffectiveMagSize(a);
          const take = Math.min(a.magSize, a.ammo[secSpec.ammoType] ?? 0);
          a.ammoInMag = take;
          a.ammo[secSpec.ammoType] = (a.ammo[secSpec.ammoType] ?? 0) - take;
        }
      }
      if (a.fireTimer > 0) a.fireTimer -= dt;
      if (a.fragCooldown > 0) a.fragCooldown -= dt;
      if (a.lootSearchTimer > 0) a.lootSearchTimer -= dt;

      // Time-sliced perception with strict 3D LOS validation
      a.perceptionTimer -= dt;
      let target: CombatantHitboxInfo | null = null;
      const distToPlayer = Math.hypot(a.position.x - playerInfo.position.x, a.position.z - playerInfo.position.z);
      const shouldScan = a.perceptionTimer <= 0 && (distToPlayer <= 320 || (i + this.tickIdx) % 3 === 0);
      const eyeA = { x: a.position.x, y: a.position.y + (a.stance === 'crouch' ? 1.05 : 1.50), z: a.position.z };
      if (shouldScan) {
        const prevTargetId = a.targetId;
        a.perceptionTimer = distToPlayer > 320 ? 0.55 + (i % 4) * 0.08 : 0.25 + (i % 5) * 0.04;
        target = this.findBestVisibleTarget(a, playerInfo, effectiveDetectRange);
        a.targetId = target ? target.id : null;
        if (target) {
          if (target.id !== prevTargetId) a.reactionTimer = prof.reactionTime;
          a.lastKnownTargetPos = { ...target.position };
        }
      } else if (a.targetId) {
        let cached: CombatantHitboxInfo | null = null;
        if (a.targetId === playerInfo.id && playerInfo.alive) cached = playerInfo;
        else {
          const other = this.agents.find(o => o.id === a.targetId && o.alive);
          if (other) cached = other;
        }
        if (cached && !cached.isParachuting && !cached.inPlane) {
          const cDist = Math.hypot(cached.position.x - a.position.x, cached.position.z - a.position.z);
          const eyeT = { x: cached.position.x, y: cached.position.y + (cached.stance === 'prone' ? 0.35 : cached.stance === 'crouch' ? 0.95 : 1.38), z: cached.position.z };
          if (cDist <= effectiveDetectRange * 1.15 && this.hasLineOfSight(eyeA, eyeT)) {
            target = cached;
            a.lastKnownTargetPos = { ...cached.position };
          } else {
            // Lost sight behind cover/wall/terrain — stop tracking immediately!
            target = null;
            a.targetId = null;
          }
        } else {
          a.targetId = null;
        }
      }

      const hasUsableWeapon = a.weaponId !== null && (a.ammoInMag > 0 || (a.ammo[WEAPONS[a.weaponId].ammoType] ?? 0) > 0);
      const nextState = decideNextAIState({
        isParachuting: false,
        hp: a.hp,
        medCount: a.medCount,
        outsideSafe: this.zone.isOutsideSafe(a.position.x, a.position.z),
        outsideBlue: this.zone.isOutsideBlue(a.position.x, a.position.z),
        hasVisibleTarget: target !== null,
        hasWeapon: hasUsableWeapon
      });
      a.state = nextState;

      // REAL Med & Armor Repair consumption!
      if (a.state === 'HEAL') {
        a.stance = 'crouch';
        a.healTimer += dt;
        if (a.healTimer >= 3.0) {
          a.healTimer = 0;
          if (a.meds.medkit > 0) {
            a.meds.medkit--;
            a.hp = a.maxHp;
          } else if (a.meds.first_aid > 0) {
            a.meds.first_aid--;
            a.hp = Math.max(a.hp, 75);
          } else if (a.meds.bandage > 0) {
            a.meds.bandage--;
            a.hp = Math.min(a.maxHp, a.hp + 14);
          } else if (a.meds.painkiller > 0) {
            a.meds.painkiller--;
            a.hp = Math.min(a.maxHp, a.hp + 24);
          } else if (a.meds.energy_drink > 0) {
            a.meds.energy_drink--;
            a.hp = Math.min(a.maxHp, a.hp + 18);
          }
          // Also repair damaged armor if AI picked up armor utilities
          const needsArmor = (a.vest.tier > 0 && a.vest.durability < a.vest.maxDurability * 0.7) || (a.helmet.tier > 0 && a.helmet.durability < a.helmet.maxDurability * 0.7);
          if (needsArmor && a.utilities.armor_repair > 0) {
            a.utilities.armor_repair--;
            if (a.helmet.tier > 0) a.helmet.durability = Math.min(a.helmet.maxDurability, a.helmet.durability + a.helmet.maxDurability * 0.5);
            if (a.vest.tier > 0) a.vest.durability = Math.min(a.vest.maxDurability, a.vest.durability + a.vest.maxDurability * 0.5);
          } else if (a.vest.tier > 0 && a.vest.durability < a.vest.maxDurability * 0.7 && a.utilities.portable_plate > 0) {
            a.utilities.portable_plate--;
            a.vest.durability = Math.min(a.vest.maxDurability, a.vest.durability + 45);
          }
          this.syncMedAndFragCounts(a);
          a.stance = 'stand';
        }
        continue;
      } else {
        a.healTimer = 0;
      }

      // AI Vehicle driving logic
      if (vehicles && a.inVehicleId) {
        const vh = vehicles.vehicles.find(v => v.id === a.inVehicleId);
        const distSafe = Math.hypot(this.zone.safeX - a.position.x, this.zone.safeZ - a.position.z);
        const allPopped = vh ? vh.tyres.every(t => t.popped) : true;
        const nearEnemy = a.targetId !== null && a.lastKnownTargetPos && Math.hypot(a.lastKnownTargetPos.x - a.position.x, a.lastKnownTargetPos.z - a.position.z) < 55;
        if (!vh || !vh.alive || vh.burning || allPopped || (distSafe < this.zone.safeRadius * 0.72 && nearEnemy)) {
          if (vh && vh.driverId === a.id) vh.driverId = null;
          a.inVehicleId = null;
          a.position.x += 2.2;
        } else {
          a.position.x = vh.x;
          a.position.y = vh.y + 0.5;
          a.position.z = vh.z;
          a.yaw = vh.yaw;
          const desiredYaw = Math.atan2(-(this.zone.safeX - vh.x), -(this.zone.safeZ - vh.z));
          let diff = desiredYaw - vh.yaw;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          this.vehicleInputs.set(vh.id, {
            forward: distSafe > this.zone.safeRadius * 0.55 ? 1 : 0,
            steer: Math.max(-1, Math.min(1, diff * 1.4)),
            brake: distSafe < this.zone.safeRadius * 0.35
          });
          continue;
        }
      }

      if (a.state === 'ROTATE_ZONE' && vehicles && !a.inVehicleId) {
        const distSafe = Math.hypot(this.zone.safeX - a.position.x, this.zone.safeZ - a.position.z);
        if (distSafe > 160) {
          const idleV = vehicles.findNearest(a.position, 32);
          if (idleV) {
            idleV.driverId = a.id;
            a.inVehicleId = idleV.id;
            continue;
          }
        }
      }

      let moveSpeed = 5.4;
      let moveX = 0;
      let moveZ = 0;

      if (a.state === 'ROTATE_ZONE') {
        a.stance = 'stand';
        a.lean = 0;
        const dx = this.zone.safeX - a.position.x;
        const dz = this.zone.safeZ - a.position.z;
        const dist = Math.hypot(dx, dz) || 1;
        moveX = dx / dist;
        moveZ = dz / dist;
        a.yaw = Math.atan2(-moveX, -moveZ);
        moveSpeed = 6.2;
      } else if (a.state === 'LOOT') {
        a.stance = 'stand';
        a.lean = 0;
        let lootTarget: LootItem | null = null;

        if (lootIndex) {
          if (a.lootTargetId) {
            const existing = lootIndex.get(a.lootTargetId);
            if (existing && this.scoreLootForAI(a, existing) > 0) {
              lootTarget = existing;
            } else {
              a.lootTargetId = null;
            }
          }
          if (!lootTarget && a.lootSearchTimer <= 0) {
            const unarmed = !a.weaponId;
            const searchRadius = unarmed ? 95 : 55;
            a.lootSearchTimer = unarmed ? 0.30 : (0.65 + (i % 5) * 0.1);
            const nearby = lootIndex.queryRadius(a.position.x, a.position.z, searchRadius, true);
            let bestVal = 0;
            for (const cand of nearby) {
              const sc = this.scoreLootForAI(a, cand);
              if (sc <= 0) continue;
              const d = Math.hypot(cand.position.x - a.position.x, cand.position.z - a.position.z);
              const maxRange = cand.kind === 'airdrop' ? 160 : cand.kind === 'deathbox' ? 110 : searchRadius;
              if (d > maxRange) continue;
              const val = sc - d * 0.65;
              if (val > bestVal) {
                bestVal = val;
                lootTarget = cand;
              }
            }
            a.lootTargetId = lootTarget ? lootTarget.id : null;
          }
        }

        if (lootTarget) {
          const dx = lootTarget.position.x - a.position.x;
          const dz = lootTarget.position.z - a.position.z;
          const dist = Math.hypot(dx, dz);
          if (dist <= 3.4) {
            if (lootTarget.kind === 'airdrop' || lootTarget.kind === 'deathbox') {
              this.aiLootContainer(a, lootTarget);
              if (!lootTarget.contents || lootTarget.contents.length === 0) {
                onRemoveWorldLoot?.(lootTarget);
              }
            } else {
              const picked = this.aiPickupItem(a, lootTarget);
              if (picked) onRemoveWorldLoot?.(lootTarget);
            }
            a.lootTargetId = null;
            a.lootSearchTimer = 0.20;
          } else {
            moveX = dx / dist;
            moveZ = dz / dist;
            a.yaw = Math.atan2(-moveX, -moveZ);
            moveSpeed = !a.weaponId ? 6.2 : 5.0;
          }
        } else if (!a.weaponId && target && Math.hypot(target.position.x - a.position.x, target.position.z - a.position.z) < 38) {
          // Unarmed AI flees away from armed threats while searching for a gun
          const awayX = a.position.x - target.position.x;
          const awayZ = a.position.z - target.position.z;
          const awayD = Math.hypot(awayX, awayZ) || 1;
          moveX = awayX / awayD;
          moveZ = awayZ / awayD;
          a.yaw = Math.atan2(-moveX, -moveZ);
          moveSpeed = 6.2;
        } else {
          // Wander toward a POI inside the safe zone to keep scavenging buildings!
          const dx = a.waypoint.x - a.position.x;
          const dz = a.waypoint.z - a.position.z;
          const dist = Math.hypot(dx, dz);
          if (dist < 4.5) {
            const safePois = pois.filter(p => !this.zone.isOutsideSafe(p.x, p.z));
            if (safePois.length > 0) {
              const p = safePois[Math.floor(Math.random() * safePois.length)];
              const ang = Math.random() * Math.PI * 2;
              const rad = Math.random() * p.radius * 0.65;
              const wx = Math.max(-halfSize + 40, Math.min(halfSize - 40, p.x + Math.cos(ang) * rad));
              const wz = Math.max(-halfSize + 40, Math.min(halfSize - 40, p.z + Math.sin(ang) * rad));
              a.waypoint = { x: wx, y: this.collision.terrain.getHeight(wx, wz), z: wz };
            } else {
              const ang = Math.random() * Math.PI * 2;
              const r = 25 + Math.random() * 55;
              const wx = Math.max(-halfSize + 40, Math.min(halfSize - 40, this.zone.safeX + Math.cos(ang) * Math.min(r + 60, Math.max(30, this.zone.safeRadius * 0.8))));
              const wz = Math.max(-halfSize + 40, Math.min(halfSize - 40, this.zone.safeZ + Math.sin(ang) * Math.min(r + 60, Math.max(30, this.zone.safeRadius * 0.8))));
              a.waypoint = { x: wx, y: this.collision.terrain.getHeight(wx, wz), z: wz };
            }
          } else {
            moveX = dx / dist;
            moveZ = dz / dist;
            a.yaw = Math.atan2(-moveX, -moveZ);
            moveSpeed = 4.6;
          }
        }
      } else if (a.state === 'COMBAT' && target && a.weaponId && WEAPONS[a.weaponId]) {
        const dx = target.position.x - a.position.x;
        const dz = target.position.z - a.position.z;
        const dist = Math.hypot(dx, dz) || 1;
        a.yaw = Math.atan2(-dx, -dz);

        a.strafeTimer -= dt;
        if (a.strafeTimer <= 0) {
          a.strafeTimer = 1.0 + Math.random() * 1.6;
          a.strafeDir = Math.random() < 0.5 ? -1 : 1;
          a.stance = Math.random() < 0.28 ? 'crouch' : 'stand';
          a.lean = Math.random() < 0.35 ? a.strafeDir * 0.7 : 0;
        }
        const rx = Math.cos(a.yaw);
        const rz = -Math.sin(a.yaw);
        moveX = rx * a.strafeDir * 0.85;
        moveZ = rz * a.strafeDir * 0.85;
        if (dist > 45) {
          moveX += (dx / dist) * 0.35;
          moveZ += (dz / dist) * 0.35;
        } else if (dist < 14) {
          moveX -= (dx / dist) * 0.4;
          moveZ -= (dz / dist) * 0.4;
        }
        moveSpeed = a.stance === 'crouch' ? 2.6 : 4.1;

        if (a.reactionTimer > 0) {
          a.reactionTimer -= dt;
        } else if (a.reloadTimer <= 0 && a.fireTimer <= 0 && a.ammoInMag > 0) {
          const wSpec = WEAPONS[a.weaponId];
          const scopeSpec = SCOPES[a.attachments.scope];
          const muzzleSpec = MUZZLES[a.attachments.muzzle];
          const gripSpec = GRIPS[a.attachments.grip];
          const magSpec = MAGS[a.attachments.mag];

          const eyePos = { x: a.position.x, y: a.position.y + (a.stance === 'crouch' ? 1.05 : 1.52), z: a.position.z };
          const tgtY = target.position.y + (target.stance === 'prone' ? 0.35 : target.stance === 'crouch' ? 0.9 : 1.32);
          const leadTime = (dist / Math.max(120, wSpec.muzzleVelocity)) * prof.leadFactor;
          const aimX = target.position.x + (target.velocity?.x ?? 0) * leadTime;
          const aimZ = target.position.z + (target.velocity?.z ?? 0) * leadTime;

          // Final real-time 3D LOS check before firing or throwing — NEVER shoot through walls!
          const canSeeNow = this.hasLineOfSight(eyePos, { x: target.position.x, y: tgtY, z: target.position.z })
            && this.hasLineOfSight(eyePos, { x: aimX, y: tgtY, z: aimZ });
          if (!canSeeNow) {
            a.targetId = null;
          } else {
            const aimDir = { x: aimX - eyePos.x, y: tgtY - eyePos.y, z: aimZ - eyePos.z };
            const attSpreadFactor = scopeSpec.spreadMult * gripSpec.spreadMult * (0.7 + 0.3 * muzzleSpec.recoilMult);
            const spread = (wSpec.adsSpread * 6 + 0.018) * prof.spreadMult * Math.max(0.45, attSpreadFactor);
            const pellets = wSpec.pellets;
            for (let p = 0; p < pellets; p++) {
              this.ballistics.spawnProjectile({
                ownerId: a.id,
                ownerName: a.name,
                isPlayer: false,
                weapon: wSpec,
                origin: eyePos,
                direction: aimDir,
                spreadRad: spread + (pellets > 1 ? wSpec.hipSpread : 0)
              });
            }
            a.ammoInMag--;
            if (a.ammoInMag <= 0 && (a.ammo[wSpec.ammoType] ?? 0) > 0) {
              a.reloadTimer = wSpec.reloadTime * magSpec.reloadMult * 1.15;
            }
            a.fireTimer = prof.fireDelayMin + Math.random() * (prof.fireDelayMax - prof.fireDelayMin);
            const hearDist = muzzleSpec.id === 'suppressor' ? 95 : 180;
            if (dist < hearDist) onShotAudio(eyePos, a.weaponId);

            if (a.fragCount > 0 && a.fragCooldown <= 0 && dist > 14 && dist < 38 && Math.random() < prof.fragChance * 0.12) {
              a.throwables.frag = Math.max(0, a.throwables.frag - 1);
              this.syncMedAndFragCounts(a);
              a.fragCooldown = 18;
              this.throwables.spawnDirectThrow(
                'frag',
                { x: eyePos.x, y: eyePos.y + 0.2, z: eyePos.z },
                { x: (dx / dist) * Math.min(20, dist * 0.72), y: 6.2 + dist * 0.1, z: (dz / dist) * Math.min(20, dist * 0.72) },
                a.id,
                a.name,
                false,
                5.0
              );
            }
          }
        }
      }

      // Move & apply REAL GRAVITY + slope snapping
      const mLen = Math.hypot(moveX, moveZ);
      if (mLen > 0.01) {
        a.position.x += (moveX / mLen) * moveSpeed * dt;
        a.position.z += (moveZ / mLen) * moveSpeed * dt;
        a.walkPhase += dt * moveSpeed * 1.8;
      }
      a.velY -= 18.5 * dt;
      a.position.y += a.velY * dt;
      const colRes = this.collision.resolveCapsule(a.position, 0.38, a.stance === 'crouch' ? 1.25 : 1.75);
      if (colRes.grounded || (a.velY <= 0 && a.position.y > colRes.groundY && a.position.y - colRes.groundY < 0.78)) {
        a.position.y = colRes.groundY;
        a.velY = 0;
      }
    }
  }

  private findBestVisibleTarget(a: AIAgent, player: CombatantHitboxInfo, maxRange: number): CombatantHitboxInfo | null {
    const eyeA = { x: a.position.x, y: a.position.y + (a.stance === 'crouch' ? 1.05 : 1.50), z: a.position.z };
    const fx = -Math.sin(a.yaw);
    const fz = -Math.cos(a.yaw);
    let best: CombatantHitboxInfo | null = null;
    let bestDist = maxRange;

    const candidates: CombatantHitboxInfo[] = [];
    if (player.alive && !player.isParachuting) candidates.push(player);
    for (let i = 0; i < this.agents.length; i++) {
      const o = this.agents[i];
      if (!o.alive || o.id === a.id || o.inPlane || o.state === 'FREEFALL' || o.isParachuting) continue;
      candidates.push(o);
    }

    for (let i = 0; i < candidates.length; i++) {
      const c = candidates[i];
      const dx = c.position.x - a.position.x;
      const dz = c.position.z - a.position.z;
      const dist = Math.hypot(dx, dz);

      const stanceMult = c.stance === 'prone' ? 0.58 : c.stance === 'crouch' ? 0.82 : 1.0;
      const camoMult = c.opticCamoActive ? 0.25 : 1.0;
      const effectiveRange = maxRange * stanceMult * camoMult;
      if (dist > effectiveRange || dist > bestDist) continue;

      // Enforce realistic FOV cone (rear detection only at close footstep range)
      if (dist > 0.5) {
        const dot = (dx / dist) * fx + (dz / dist) * fz;
        const isTrackedOrAlert = a.alertTimer > 0 || a.targetId === c.id;
        const minDot = isTrackedOrAlert ? -0.26 : 0.31; // ~210° when alert/tracking, ~144° normally
        if (dot < minDot) {
          const rearDist = c.stance === 'prone' ? 4.5 : c.stance === 'crouch' ? 7.5 : 13.0;
          if (dist > rearDist) continue;
        }
      }

      const eyeC = { x: c.position.x, y: c.position.y + (c.stance === 'prone' ? 0.35 : c.stance === 'crouch' ? 0.95 : 1.38), z: c.position.z };
      if (!this.hasLineOfSight(eyeA, eyeC)) continue;
      bestDist = dist;
      best = c;
    }
    return best;
  }
}
