import { AmmoType, FireMode } from '../data/weapons';
import {
  ActiveChipId,
  AnomalyType,
  GripId,
  MagId,
  MedId,
  MuzzleId,
  PassiveChipId,
  ScopeId,
  ThrowableId,
  UtilityId
} from '../data/items';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export type Stance = 'stand' | 'crouch' | 'prone';
export type CameraMode = 'fpp' | 'tpp';
export type AIDifficulty = 'rookie' | 'standard' | 'veteran' | 'nightmare';

export interface WeaponAttachments {
  scope: ScopeId;
  muzzle: MuzzleId;
  grip: GripId;
  mag: MagId;
}

export interface WeaponInstance {
  weaponId: string;
  ammoInMag: number;
  fireMode: FireMode;
  altRpmActive?: boolean; // for MG3 660/990 toggle
  scopeZoom?: number; // current variable zoom for 4x (1-4), 6x (3-6), 8x (4-8)
  attachments: WeaponAttachments;
}

export interface ArmorState {
  tier: 0 | 1 | 2 | 3;
  durability: number;
  maxDurability: number;
}

export type LootKind =
  | 'weapon'
  | 'ammo'
  | 'scope'
  | 'muzzle'
  | 'grip'
  | 'mag'
  | 'helmet'
  | 'vest'
  | 'backpack'
  | 'med'
  | 'throwable'
  | 'utility'
  | 'activeChip'
  | 'passiveChip'
  | 'deathbox'
  | 'airdrop';

export interface LootItem {
  id: string;
  kind: LootKind;
  label: string;
  subLabel?: string;
  position: Vec3;
  color: string;
  rarity: 'common' | 'rare' | 'epic' | 'mythic';
  // Payload fields
  weaponId?: string;
  ammoType?: AmmoType;
  amount?: number;
  scopeId?: ScopeId;
  muzzleId?: MuzzleId;
  gripId?: GripId;
  magId?: MagId;
  tier?: 1 | 2 | 3;
  durability?: number;
  medId?: MedId;
  throwableId?: ThrowableId;
  utilityId?: UtilityId;
  activeChipId?: ActiveChipId;
  passiveChipId?: PassiveChipId;
  contents?: LootItem[]; // for deathbox / airdrop
  opened?: boolean;
  lockedByDrones?: number; // airdrop drone count
  respawnTemplate?: boolean; // auto-restock on Training Range tables
}

export interface TrainingDummy {
  id: string;
  label: string;
  x: number;
  y: number;
  z: number;
  hp: number;
  maxHp: number;
  helmetTier: 0 | 1 | 2 | 3;
  vestTier: 0 | 1 | 2 | 3;
  helmet: ArmorState;
  vest: ArmorState;
  alive: boolean;
  respawnTimer: number;
  hitFlash: number;
}

export interface KillFeedEntry {
  id: number;
  killerName: string;
  victimName: string;
  weaponName: string;
  headshot: boolean;
  isPlayerInvolved: boolean;
  timestamp: number;
}

export interface FloatingDamageNumber {
  id: number;
  position: Vec3;
  text: string;
  color: string;
  age: number;
  maxAge: number;
}

export interface SmokeCloud {
  id: number;
  x: number;
  y: number;
  z: number;
  radius: number;
  age: number;
  maxAge: number;
}

export interface FireZone {
  id: number;
  x: number;
  y: number;
  z: number;
  radius: number;
  age: number;
  maxAge: number;
  dps: number;
  ownerId: string;
  ownerName: string;
}

export interface ActiveAnomaly {
  type: AnomalyType;
  x: number;
  z: number;
  radius: number;
  startedAt: number;
  expiresAt: number;
}

export interface GuardDrone {
  id: string;
  airdropId: string;
  x: number;
  y: number;
  z: number;
  orbitAngle: number;
  orbitRadius: number;
  hp: number;
  maxHp: number;
  fireTimer: number;
  alive: boolean;
}

export interface SteelTarget {
  id: string;
  distanceLabel: string;
  baseX: number;
  x: number;
  y: number;
  z: number;
  width: number;
  height: number;
  moving: boolean;
  moveRange: number;
  moveSpeed: number;
  phase: number;
  hitFlash: number;
}

export interface CombatantHitboxInfo {
  id: string;
  name: string;
  isPlayer: boolean;
  alive: boolean;
  position: Vec3; // feet position
  yaw: number;
  stance: Stance;
  lean: number; // -1..1
  helmet: ArmorState;
  vest: ArmorState;
  opticCamoActive?: boolean;
  velocity?: Vec3;
  isParachuting?: boolean;
  inPlane?: boolean;
  inVehicleId?: string | null;
}

export interface SoundPing {
  id: number;
  x: number;
  z: number;
  radius: number;
  sourceId: string;
  timestamp: number;
  type: 'gunshot' | 'explosion' | 'airdrop';
}

export type GamePhase = 'lobby' | 'plane' | 'playing' | 'ended';
