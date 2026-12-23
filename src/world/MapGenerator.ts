import { MapConfig, POIConfig } from '../data/maps';
import { AMMO_DISPLAY, WORLD_WEAPON_IDS, WEAPONS, AIRDROP_WEAPON_IDS } from '../data/weapons';
import { ActiveChipId, GripId, HELMETS, MagId, MedId, MuzzleId, PassiveChipId, ScopeId, ThrowableId, UtilityId, VESTS } from '../data/items';
import { LootItem, SteelTarget, TrainingDummy, Vec3 } from '../core/types';
import { ColliderBox, SpatialCollision } from './SpatialCollision';
import { TerrainHeightfield } from './TerrainHeightfield';

export interface RenderBoxBlueprint {
  id: string;
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
  color: string;
  kind: 'wall' | 'floor' | 'roof' | 'ramp' | 'stair' | 'container' | 'cover' | 'pillar' | 'bridge';
  rotationY?: number;
  rampAxis?: 'x+' | 'x-' | 'z+' | 'z-';
  penetrable?: boolean;
}

export interface TreeBlueprint {
  x: number;
  y: number;
  z: number;
  scale: number;
  variant: 'pine' | 'broad' | 'cactus';
}

export interface RockBlueprint {
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
  rotY: number;
}

export interface VehicleSpawn {
  type: 'jeep' | 'bike';
  x: number;
  y: number;
  z: number;
  yaw: number;
}

export interface SignboardBlueprint {
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  title: string;
  subtitle: string;
  color: string;
  rotY?: number;
}

export interface BushBlueprint {
  x: number;
  y: number;
  z: number;
  scale: number;
  color: string;
}

export interface BuildingFootprint {
  x: number;
  z: number;
  w: number;
  d: number;
  color: string;
}

export interface GeneratedWorldData {
  renderBoxes: RenderBoxBlueprint[];
  trees: TreeBlueprint[];
  bushes: BushBlueprint[];
  rocks: RockBlueprint[];
  buildingsFootprints: BuildingFootprint[];
  loot: LootItem[];
  vehicleSpawns: VehicleSpawn[];
  steelTargets: SteelTarget[];
  trainingDummies: TrainingDummy[];
  signboards: SignboardBlueprint[];
  trainingStations: { x: number; z: number; label: string; color: string }[];
}

class SeededRng {
  private s: number;
  constructor(seed: number) { this.s = (seed >>> 0) || 1; }
  next(): number {
    this.s = (Math.imul(this.s, 1664525) + 1013904223) >>> 0;
    return this.s / 4294967296;
  }
  range(min: number, max: number): number {
    return min + this.next() * (max - min);
  }
  pick<T>(arr: readonly T[]): T {
    return arr[Math.floor(this.next() * arr.length)];
  }
}

let lootSeq = 1;
export function nextLootId(prefix = 'loot'): string {
  return `${prefix}_${lootSeq++}`;
}

export function createWeaponLoot(weaponId: string, pos: Vec3, respawnTemplate = false): LootItem {
  const w = WEAPONS[weaponId];
  return {
    id: nextLootId('wpn'),
    kind: 'weapon',
    label: w.shortName,
    subLabel: `${w.ammoType} · ${w.isAirdropOnly ? '空投神装' : w.category}`,
    position: { ...pos },
    color: w.isAirdropOnly ? '#f43f5e' : w.colorAccent,
    rarity: w.isAirdropOnly ? 'mythic' : w.category === 'SR' || w.category === 'LMG' ? 'epic' : w.category === 'DMR' || w.id === 'aug' ? 'rare' : 'common',
    weaponId,
    respawnTemplate
  };
}

export function generateAirdropContents(pos: Vec3, rngSeed = Math.floor(Math.random() * 1e9)): LootItem[] {
  const rng = new SeededRng(rngSeed);
  const wId = rng.pick(AIRDROP_WEAPON_IDS);
  const w = WEAPONS[wId];
  const ammoAmt = w.airdropAmmoAmount ?? (w.ammoType === '.50BMG' ? 10 : 60);
  const activeChips: ActiveChipId[] = ['pulse_radar', 'grapple_hook', 'energy_shield', 'optic_camo'];
  const passiveChips: PassiveChipId[] = ['grav_boots', 'bounty_chip'];
  return [
    createWeaponLoot(wId, pos),
    { id: nextLootId('ammo'), kind: 'ammo', label: `${w.ammoType} 弹药`, subLabel: `×${ammoAmt}`, position: { ...pos }, color: AMMO_DISPLAY[w.ammoType].color, rarity: 'mythic', ammoType: w.ammoType, amount: ammoAmt },
    { id: nextLootId('helm'), kind: 'helmet', label: '3级特种盔', position: { ...pos }, color: '#fbbf24', rarity: 'epic', tier: 3 },
    { id: nextLootId('vest'), kind: 'vest', label: '3级防弹衣', position: { ...pos }, color: '#fbbf24', rarity: 'epic', tier: 3 },
    { id: nextLootId('scope'), kind: 'scope', label: rng.next() < 0.4 ? '8倍镜' : rng.next() < 0.65 ? '6倍镜' : '4倍镜', position: { ...pos }, color: '#38bdf8', rarity: 'epic', scopeId: rng.next() < 0.4 ? 'scope8x' : rng.next() < 0.65 ? 'scope6x' : 'scope4x' },
    { id: nextLootId('muz'), kind: 'muzzle', label: '消音器', position: { ...pos }, color: '#94a3b8', rarity: 'rare', muzzleId: 'suppressor' },
    { id: nextLootId('util'), kind: 'utility', label: '护甲修理装置', position: { ...pos }, color: '#60a5fa', rarity: 'rare', utilityId: 'armor_repair', amount: 2 },
    { id: nextLootId('chip'), kind: 'activeChip', label: rng.pick(['脉冲扫描雷达', '战术钩索', '便携能量掩体', '光学迷彩']), position: { ...pos }, color: '#c084fc', rarity: 'mythic', activeChipId: rng.pick(activeChips) },
    { id: nextLootId('pchip'), kind: 'passiveChip', label: '重力跃升靴 / 赏金芯片', position: { ...pos }, color: '#34d399', rarity: 'epic', passiveChipId: rng.pick(passiveChips) }
  ];
}

export class MapGenerator {
  private collision: SpatialCollision;
  private terrain: TerrainHeightfield;
  private config: MapConfig;
  private rng: SeededRng;
  private boxSeq = 1;

  public data: GeneratedWorldData = {
    renderBoxes: [],
    trees: [],
    bushes: [],
    rocks: [],
    buildingsFootprints: [],
    loot: [],
    vehicleSpawns: [],
    steelTargets: [],
    trainingDummies: [],
    signboards: [],
    trainingStations: []
  };

  constructor(config: MapConfig, terrain: TerrainHeightfield, collision: SpatialCollision) {
    this.config = config;
    this.terrain = terrain;
    this.collision = collision;
    this.rng = new SeededRng(config.seed);
  }

  private addSolidBox(
    cx: number, by: number, cz: number,
    w: number, h: number, d: number,
    color: string,
    tag: ColliderBox['tag'],
    renderKind: RenderBoxBlueprint['kind'],
    opts?: { vaultable?: boolean; penetrable?: boolean }
  ): void {
    const id = `b_${this.boxSeq++}`;
    this.collision.addBox({
      id,
      minX: cx - w / 2,
      maxX: cx + w / 2,
      minY: by,
      maxY: by + h,
      minZ: cz - d / 2,
      maxZ: cz + d / 2,
      tag,
      vaultable: opts?.vaultable,
      penetrable: opts?.penetrable
    });
    this.data.renderBoxes.push({
      id,
      x: cx,
      y: by + h / 2,
      z: cz,
      w,
      h,
      d,
      color,
      kind: renderKind,
      penetrable: opts?.penetrable
    });
  }

  private addRamp(
    cx: number, by: number, cz: number,
    w: number, h: number, d: number,
    axis: 'x+' | 'x-' | 'z+' | 'z-',
    color: string
  ): void {
    const id = `ramp_${this.boxSeq++}`;
    this.collision.addBox({
      id,
      minX: cx - w / 2,
      maxX: cx + w / 2,
      minY: by,
      maxY: by + h,
      minZ: cz - d / 2,
      maxZ: cz + d / 2,
      tag: 'ramp',
      rampAxis: axis
    });
    this.data.renderBoxes.push({ id, x: cx, y: by + h / 2, z: cz, w, h, d, color, kind: 'ramp', rampAxis: axis });
  }

  public generate(): GeneratedWorldData {
    if (this.config.isTrainingRange) {
      this.generateTrainingRange();
      return this.data;
    }

    // 1. Emerald Isle 4 bridges over wide river
    if (this.config.id === 'emerald_isle') {
      for (const bx of [-1050, -360, 380, 1080]) {
        const riverZ = Math.sin(bx * 0.0017) * 220 + 280;
        this.addSolidBox(bx, 2.2, riverZ, 14, 0.8, 175, '#64748b', 'floor', 'bridge');
        this.addSolidBox(bx - 6.7, 3.0, riverZ, 0.6, 1.1, 175, '#475569', 'cover', 'cover', { vaultable: true });
        this.addSolidBox(bx + 6.7, 3.0, riverZ, 0.6, 1.1, 175, '#475569', 'cover', 'cover', { vaultable: true });
      }
    }

    // 2. Generate all 18 POIs with rich building density & generous loot
    for (const poi of this.config.pois) {
      this.generatePOI(poi);
    }

    // 3. Scatter 260+ open-field tactical cover clusters (Jersey barriers, bunkers, containers, hay/crates)
    const fieldClusters = Math.round(this.config.size / 14);
    for (let i = 0; i < fieldClusters; i++) {
      const x = this.rng.range(-this.config.halfSize + 130, this.config.halfSize - 130);
      const z = this.rng.range(-this.config.halfSize + 130, this.config.halfSize - 130);
      if (this.terrain.isInWater(x, z)) continue;
      if (this.isNearAnyPOI(x, z, 0.9)) continue;
      const y = this.terrain.getHeight(x, z);
      const roll = this.rng.next();
      if (roll < 0.32) {
        this.addSolidBox(x, y, z, 5.4, 2.6, 2.6, this.rng.pick(['#b91c1c', '#1d4ed8', '#15803d', '#b45309']), 'container', 'container');
        this.addSolidBox(x + 4.0, y, z + 1.8, 3.2, 1.1, 0.55, '#9ca3af', 'cover', 'cover', { vaultable: true });
        this.spawnLootCluster(x + 2.8, z - 2.6, 'mid', 3);
      } else if (roll < 0.60) {
        // Small roadside outpost bunker
        this.addSolidBox(x, y, z, 6.0, 1.15, 0.65, '#94a3b8', 'cover', 'cover', { vaultable: true });
        this.addSolidBox(x - 2.8, y, z + 2.2, 0.65, 1.15, 4.4, '#94a3b8', 'cover', 'cover', { vaultable: true });
        this.addSolidBox(x + 2.8, y, z + 2.2, 0.65, 1.15, 4.4, '#94a3b8', 'cover', 'cover', { vaultable: true });
        this.spawnLootCluster(x, z + 2.0, 'low', 2);
      } else if (roll < 0.72) {
        this.buildWatchtower(x, y, z);
        this.spawnLootCluster(x, z, 'mid', 2, y + 6.45);
      } else if (roll < 0.85) {
        this.buildBunkerTower(x, y, z);
        this.spawnLootCluster(x, z, 'mid', 3, y + 3.9);
      } else if (roll < 0.94) {
        this.buildGuardShack(x, y, z);
        this.spawnLootCluster(x, z, 'low', 2, y + 0.08);
      } else {
        this.addSolidBox(x, y, z, 4.4, 1.15, 0.6, '#78716c', 'cover', 'cover', { vaultable: true });
      }
    }

    // 4. Trees (1,600–1,800 on BR maps!)
    let placedTrees = 0;
    let attempts = 0;
    while (placedTrees < this.config.treeCount && attempts < this.config.treeCount * 5) {
      attempts++;
      const x = this.rng.range(-this.config.halfSize + 60, this.config.halfSize - 60);
      const z = this.rng.range(-this.config.halfSize + 60, this.config.halfSize - 60);
      if (this.terrain.isInWater(x, z) || this.terrain.isOnIce(x, z)) continue;
      if (this.isNearAnyPOI(x, z, 0.88)) continue;
      const y = this.terrain.getHeight(x, z);
      const scale = this.rng.range(0.9, 1.75);
      const variant: TreeBlueprint['variant'] =
        this.config.id === 'crimson_mesa' ? 'cactus' : this.config.id === 'aurora_tundra' ? 'pine' : this.rng.next() < 0.5 ? 'broad' : 'pine';
      this.data.trees.push({ x, y, z, scale, variant });
      this.collision.addBox({
        id: `tree_${this.boxSeq++}`,
        minX: x - 0.36 * scale, maxX: x + 0.36 * scale,
        minY: y, maxY: y + 4.8 * scale,
        minZ: z - 0.36 * scale, maxZ: z + 0.36 * scale,
        tag: 'tree'
      });
      placedTrees++;
    }

    // 5. Rocks (750–1,080 sculpted boulders!)
    let placedRocks = 0;
    attempts = 0;
    while (placedRocks < this.config.rockCount && attempts < this.config.rockCount * 4) {
      attempts++;
      const x = this.rng.range(-this.config.halfSize + 70, this.config.halfSize - 70);
      const z = this.rng.range(-this.config.halfSize + 70, this.config.halfSize - 70);
      if (this.terrain.isInWater(x, z) || this.terrain.isOnIce(x, z)) continue;
      if (this.isNearAnyPOI(x, z, 0.85)) continue;
      const y = this.terrain.getHeight(x, z);
      const sx = this.rng.range(2.8, 8.0);
      const sy = this.rng.range(1.8, 5.2);
      const sz = this.rng.range(2.6, 7.2);
      const rotY = this.rng.range(0, Math.PI * 2);
      this.data.rocks.push({ x, y, z, sx, sy, sz, rotY });
      this.collision.addBox({
        id: `rock_${this.boxSeq++}`,
        minX: x - sx * 0.44, maxX: x + sx * 0.44,
        minY: y - 0.6, maxY: y + sy * 0.82,
        minZ: z - sz * 0.44, maxZ: z + sz * 0.44,
        tag: 'rock',
        vaultable: sy < 2.2
      });
      placedRocks++;
    }

    // 5b. Tactical Grass / Bush clusters (2,400 instanced bushes!)
    const bushTarget = this.config.id === 'crimson_mesa' ? 900 : 2400;
    const bushPalette =
      this.config.id === 'crimson_mesa'
        ? ['#78716c', '#854d0e', '#5f6f3e']
        : this.config.id === 'aurora_tundra'
          ? ['#334155', '#475569', '#2b4a42']
          : ['#365314', '#3f6212', '#4d7c0f', '#15803d'];
    let placedBushes = 0;
    attempts = 0;
    while (placedBushes < bushTarget && attempts < bushTarget * 3) {
      attempts++;
      const x = this.rng.range(-this.config.halfSize + 60, this.config.halfSize - 60);
      const z = this.rng.range(-this.config.halfSize + 60, this.config.halfSize - 60);
      if (this.terrain.isInWater(x, z) || this.terrain.isOnIce(x, z)) continue;
      if (this.terrain.getRoadFactor(x, z) > 0.25) continue;
      if (this.isNearAnyPOI(x, z, 0.72)) continue;
      const y = this.terrain.getHeight(x, z);
      this.data.bushes.push({ x, y, z, scale: this.rng.range(0.85, 1.85), color: this.rng.pick(bushPalette) });
      placedBushes++;
    }

    // 6. Generous Vehicle spawns across POIs & along highways (90-96 vehicles!)
    for (let i = 0; i < this.config.vehicleCount; i++) {
      let vx = 0;
      let vz = 0;
      let yaw = this.rng.range(0, Math.PI * 2);
      if (i % 3 === 0) {
        // Place along main roads/bridges for authentic roadside vehicle discovery!
        const nsRoads = this.config.id === 'emerald_isle' ? [-1050, -360, 380, 1080] : [-720, 40, 740];
        const rx = this.rng.pick(nsRoads);
        vx = rx + this.rng.range(-9, 9);
        vz = this.rng.range(-this.config.halfSize + 180, this.config.halfSize - 180);
        yaw = this.rng.next() < 0.5 ? 0 : Math.PI;
      } else {
        const poi = this.config.pois[i % this.config.pois.length];
        const ang = this.rng.range(0, Math.PI * 2);
        const dist = poi.radius * this.rng.range(0.82, 1.38);
        vx = Math.max(-this.config.halfSize + 90, Math.min(this.config.halfSize - 90, poi.x + Math.cos(ang) * dist));
        vz = Math.max(-this.config.halfSize + 90, Math.min(this.config.halfSize - 90, poi.z + Math.sin(ang) * dist));
      }
      if (this.terrain.isInWater(vx, vz)) continue;
      this.data.vehicleSpawns.push({
        type: i % 3 === 0 ? 'bike' : 'jeep',
        x: vx,
        y: this.terrain.getHeight(vx, vz) + 0.1,
        z: vz,
        yaw
      });
    }

    return this.data;
  }

  private isNearAnyPOI(x: number, z: number, factor: number): boolean {
    for (const p of this.config.pois) {
      if (Math.hypot(x - p.x, z - p.z) < p.radius * factor) return true;
    }
    return false;
  }

  private generatePOI(poi: POIConfig): void {
    const baseY = poi.elevation;
    const count = poi.buildings;
    const name = poi.name;

    // Smart iconic landmark placement per POI name & tier!
    const landmarkPlaced = new Set<string>();
    const pickLandmark = (idx: number, bx: number, bz: number): boolean => {
      if (idx === 0) {
        if (name.includes('学校') || name.includes('体育')) { this.buildSchool(bx, baseY, bz); landmarkPlaced.add('school'); return true; }
        if (name.includes('军事') || name.includes('机场') || name.includes('兵站')) { this.buildMilitaryCBuilding(bx, baseY, bz); landmarkPlaced.add('c_bldg'); return true; }
        if (name.includes('雷达') || name.includes('科研') || name.includes('航天') || name.includes('观察')) { this.buildRadarDomeBuilding(bx, baseY, bz); landmarkPlaced.add('radar'); return true; }
        if (name.includes('大城') || name.includes('狮城') || name.includes('主控')) { this.buildHospital(bx, baseY, bz); landmarkPlaced.add('hospital'); return true; }
        if (name.includes('庄园') || name.includes('城堡') || name.includes('绿洲') || name.includes('滑雪')) { this.buildVillaMansion(bx, baseY, bz); landmarkPlaced.add('villa'); return true; }
        if (name.includes('P城') || name.includes('小镇') || name.includes('北谷') || name.includes('神庙')) { this.buildChurch(bx, baseY, bz); landmarkPlaced.add('church'); return true; }
        if (name.includes('加油站') || name.includes('高速') || name.includes('驿站') || name.includes('检查站')) { this.buildGasStation(bx, baseY, bz); landmarkPlaced.add('gas'); return true; }
        if (name.includes('农场') || name.includes('牧场') || name.includes('林场') || name.includes('白桦') || name.includes('村')) { this.buildBarn(bx, baseY, bz); landmarkPlaced.add('barn'); return true; }
        if (name.includes('港口') || name.includes('集装箱') || name.includes('炼厂') || name.includes('工业') || name.includes('重工') || name.includes('矿场') || name.includes('油田') || name.includes('油库')) { this.buildMegaWarehouse(bx, baseY, bz, 0); landmarkPlaced.add('mega'); return true; }
      }
      if (idx === 1 && poi.tier === 'high') {
        if (!landmarkPlaced.has('office')) { this.buildOfficeTower(bx, baseY, bz, (poi.x + poi.z) % 2 === 0 ? 0 : 1); landmarkPlaced.add('office'); return true; }
      }
      if (idx === 2 && poi.tier === 'high') {
        if (!landmarkPlaced.has('market')) { this.buildMarket(bx, baseY, bz); landmarkPlaced.add('market'); return true; }
      }
      if (idx === 3 && (poi.tier === 'high' || poi.tier === 'mid')) {
        if (!landmarkPlaced.has('mega')) { this.buildMegaWarehouse(bx, baseY, bz, poi.name.includes('军事') || poi.name.includes('兵站') ? 1 : 0); landmarkPlaced.add('mega'); return true; }
      }
      if (idx === 4 && poi.tier === 'high' && !landmarkPlaced.has('villa')) {
        this.buildVillaMansion(bx, baseY, bz); landmarkPlaced.add('villa'); return true;
      }
      return false;
    };

    for (let i = 0; i < count; i++) {
      const ang = (i / Math.max(1, count)) * Math.PI * 2 + this.rng.range(-0.14, 0.14);
      const dist = i === 0 ? 0 : this.rng.range(36, poi.radius * 0.72);
      const bx = poi.x + Math.cos(ang) * dist;
      const bz = poi.z + Math.sin(ang) * dist;
      if (!pickLandmark(i, bx, bz)) {
        const style = (i + Math.abs(Math.round(poi.x * 0.01))) % 10;
        if (style === 0) {
          this.buildThreeStoryBuilding(bx, baseY, bz, (i % 2) as 0 | 1);
        } else if (style === 1) {
          this.buildTwoStoryHouse(bx, baseY, bz, (i % 3) as 0 | 1 | 2);
        } else if (style === 2) {
          this.buildGarageHouse(bx, baseY, bz, (i % 2) as 0 | 1);
        } else if (style === 3) {
          this.buildWarehouse(bx, baseY, bz);
        } else if (style === 4) {
          this.buildContainerYard(bx, baseY, bz);
        } else if (style === 5) {
          this.buildBunkerTower(bx, baseY, bz);
        } else if (style === 6) {
          this.buildGasStation(bx, baseY, bz);
        } else if (style === 7) {
          this.buildBarn(bx, baseY, bz);
        } else if (style === 8) {
          this.buildGuardShack(bx, baseY, bz);
        } else {
          this.buildWatchtower(bx, baseY, bz);
        }
      }
      // Generous loot per building (+50% boost!)
      this.spawnLootCluster(bx, bz, poi.tier, poi.tier === 'high' ? 12 : poi.tier === 'mid' ? 9 : 7);
    }

    // Perimeter low vaultable tactical barriers
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2 + 0.25;
      const wx = poi.x + Math.cos(ang) * (poi.radius * 0.78);
      const wz = poi.z + Math.sin(ang) * (poi.radius * 0.78);
      this.addSolidBox(wx, baseY, wz, 5.5, 1.15, 0.55, '#9ca3af', 'cover', 'cover', { vaultable: true });
    }
  }

  private buildWatchtower(cx: number, by: number, cz: number): void {
    const h = 6.2;
    const col = '#475569';
    this.addSolidBox(cx - 2.1, by, cz - 2.1, 0.45, h, 0.45, col, 'wall', 'pillar');
    this.addSolidBox(cx + 2.1, by, cz - 2.1, 0.45, h, 0.45, col, 'wall', 'pillar');
    this.addSolidBox(cx - 2.1, by, cz + 2.1, 0.45, h, 0.45, col, 'wall', 'pillar');
    this.addSolidBox(cx + 2.1, by, cz + 2.1, 0.45, h, 0.45, col, 'wall', 'pillar');
    this.addSolidBox(cx, by + h, cz, 5.4, 0.35, 5.4, '#64748b', 'floor', 'floor');
    // Railings
    this.addSolidBox(cx, by + h + 0.35, cz - 2.5, 5.0, 1.0, 0.3, '#334155', 'cover', 'cover', { vaultable: true });
    this.addSolidBox(cx, by + h + 0.35, cz + 2.5, 5.0, 1.0, 0.3, '#334155', 'cover', 'cover', { vaultable: true });
    this.addSolidBox(cx - 2.5, by + h + 0.35, cz, 0.3, 1.0, 5.0, '#334155', 'cover', 'cover', { vaultable: true });
    // Exterior ramp
    this.addRamp(cx + 3.4, by, cz, 2.2, h + 0.35, 11.5, 'z-', '#78716c');
  }

  /** Helper: build a wall segment along X with a centered vaultable window opening */
  private addWindowWallX(cx: number, by: number, z: number, totalW: number, h: number, wallT: number, winW: number, color: string): void {
    const sideW = (totalW - winW) / 2;
    if (sideW > 0.2) {
      this.addSolidBox(cx - (winW / 2 + sideW / 2), by, z, sideW, h, wallT, color, 'wall', 'wall');
      this.addSolidBox(cx + (winW / 2 + sideW / 2), by, z, sideW, h, wallT, color, 'wall', 'wall');
    }
    this.addSolidBox(cx, by, z, winW, 0.95, wallT, color, 'cover', 'cover', { vaultable: true });
    this.addSolidBox(cx, by + 2.85, z, winW, Math.max(0.45, h - 2.85), wallT, color, 'wall', 'wall');
  }

  /** Helper: build a wall segment along Z with a centered vaultable window opening */
  private addWindowWallZ(x: number, by: number, cz: number, totalD: number, h: number, wallT: number, winD: number, color: string): void {
    const sideD = (totalD - winD) / 2;
    if (sideD > 0.2) {
      this.addSolidBox(x, by, cz - (winD / 2 + sideD / 2), wallT, h, sideD, color, 'wall', 'wall');
      this.addSolidBox(x, by, cz + (winD / 2 + sideD / 2), wallT, h, sideD, color, 'wall', 'wall');
    }
    this.addSolidBox(x, by, cz, wallT, 0.95, winD, color, 'cover', 'cover', { vaultable: true });
    this.addSolidBox(x, by + 2.85, cz, wallT, Math.max(0.45, h - 2.85), winD, color, 'wall', 'wall');
  }

  /** Helper: build a wall segment along X with a centered walk-through doorway */
  private addDoorWallX(cx: number, by: number, z: number, totalW: number, h: number, wallT: number, doorW: number, color: string): void {
    const sideW = (totalW - doorW) / 2;
    if (sideW > 0.2) {
      this.addSolidBox(cx - (doorW / 2 + sideW / 2), by, z, sideW, h, wallT, color, 'wall', 'wall');
      this.addSolidBox(cx + (doorW / 2 + sideW / 2), by, z, sideW, h, wallT, color, 'wall', 'wall');
    }
    this.addSolidBox(cx, by + 2.45, z, doorW, Math.max(0.4, h - 2.45), wallT, color, 'wall', 'wall');
  }

  /**
   * Reliable non-blocking exterior staircase helper:
   * - Smooth ramp collider from bottomY -> topY
   * - 12 flat horizontal visual steps ('stair' kind, NEVER rotated like 'ramp'!)
   *   with step height strictly matching SpatialCollision.getRampSurfaceY:
   *     axis 'z-' => HIGH at minZ, LOW at maxZ
   *     axis 'z+' => LOW at minZ, HIGH at maxZ
   * - Dual slim angled side stringers for clean architectural silhouette
   * - Wide flat landing slab at the top seamlessly bridged to floor slab!
   */
  private addStaircase(
    cx: number,
    bottomY: number,
    topY: number,
    cz: number,
    runLen: number,
    width: number,
    axis: 'z-' | 'z+',
    landingConnectOffsetX: number,
    color: string
  ): void {
    const h = topY - bottomY;
    const rampId = `ramp_${this.boxSeq++}`;
    this.collision.addBox({
      id: rampId,
      minX: cx - width / 2,
      maxX: cx + width / 2,
      minY: bottomY,
      maxY: topY,
      minZ: cz - runLen / 2,
      maxZ: cz + runLen / 2,
      tag: 'ramp',
      rampAxis: axis
    });
    // 12 crisp horizontal stepped treads (kind: 'stair' so WorldRenderer keeps them flat!)
    const steps = 12;
    const stepD = runLen / steps;
    const stepRise = h / steps;
    const treadH = Math.max(0.28, stepRise * 1.65);
    for (let s = 0; s < steps; s++) {
      const sz = cz - runLen / 2 + (s + 0.5) * stepD;
      // Match SpatialCollision.getRampSurfaceY: z- is high at minZ (s=0), z+ is high at maxZ (s=steps-1)
      const stepIndex = axis === 'z-' ? (steps - 1 - s) : s;
      const stepTop = bottomY + h * ((stepIndex + 1) / steps);
      const stepBottom = Math.max(bottomY, stepTop - treadH);
      const boxH = Math.max(0.22, stepTop - stepBottom);
      this.data.renderBoxes.push({
        id: `step_${this.boxSeq++}`,
        x: cx,
        y: stepBottom + boxH / 2,
        z: sz,
        w: width,
        h: boxH,
        d: stepD + 0.04,
        color,
        kind: 'stair'
      });
    }
    // Dual slim angled side stringers for solid architectural support look
    const stringerW = 0.16;
    for (const side of [-1, 1]) {
      this.data.renderBoxes.push({
        id: `str_${this.boxSeq++}`,
        x: cx + side * (width / 2 - stringerW / 2),
        y: bottomY + h / 2,
        z: cz,
        w: stringerW,
        h,
        d: runLen,
        color: '#334155',
        kind: 'ramp',
        rampAxis: axis
      });
    }
    // Wide flat landing slab at top end bridged seamlessly into building floor!
    const topZ = axis === 'z-' ? cz - runLen / 2 - 1.45 : cz + runLen / 2 + 1.45;
    const bridgeW = Math.abs(landingConnectOffsetX) + width + 1.6;
    const bridgeX = cx + landingConnectOffsetX * 0.5;
    this.addSolidBox(bridgeX, topY - 0.32, topZ, bridgeW, 0.32, 3.0, '#64748b', 'floor', 'floor');
  }

  private recordFootprint(x: number, z: number, w: number, d: number, color: string): void {
    this.data.buildingsFootprints.push({ x, z, w, d, color });
  }

  private buildTwoStoryHouse(cx: number, by: number, cz: number, variant: 0 | 1 | 2 = 0): void {
    const w = 13.0;
    const d = 10.5;
    const hF = 3.6;
    const slabT = 0.32;
    const wallT = 0.42;
    // Style variants: 0=classic beige, 1=coastal blue-white villa, 2=red-brick rural farmhouse
    const wallColor = variant === 1 ? '#f1f5f9' : variant === 2 ? '#b45309'
      : (this.config.id === 'crimson_mesa' ? '#d4a373' : this.config.id === 'aurora_tundra' ? '#d8e2ec' : '#ded9cf');
    const trimColor = variant === 1 ? '#0284c7' : variant === 2 ? '#78350f'
      : (this.config.id === 'crimson_mesa' ? '#7c2d12' : this.config.id === 'aurora_tundra' ? '#1e3a8a' : '#475569');
    this.recordFootprint(cx, cz, w, d, variant === 1 ? '#7dd3fc' : wallColor);

    this.addSolidBox(cx, by - 0.3, cz, w + 0.6, 0.35, d + 0.6, '#6b7280', 'floor', 'floor');
    // 1F Walls (open doorway south/north + west window; east north corner left open for stair start)
    this.addDoorWallX(cx, by, cz + d / 2, w, hF, wallT, 3.2, wallColor);
    this.addWindowWallX(cx, by, cz - d / 2, w, hF, wallT, 2.8, wallColor);
    this.addWindowWallZ(cx - w / 2, by, cz, d, hF, wallT, 2.6, wallColor);
    this.addWindowWallZ(cx + w / 2, by, cz, d, hF, wallT, 2.6, wallColor);
    this.addSolidBox(cx - 2.4, by, cz - 1.5, 1.9, 1.0, 1.4, '#a16207', 'cover', 'cover', { vaultable: true });

    const f2Y = by + hF;
    const f2Top = f2Y + slabT;
    this.addSolidBox(cx, f2Y, cz, w + 0.4, slabT, d + 0.4, '#94a3b8', 'floor', 'floor');
    // Clear unobstructed East staircase 1F -> 2F (ascends toward -Z, lands directly into 2F doorway!)
    this.addStaircase(cx + w / 2 + 1.65, by, f2Top, cz + 0.2, 8.8, 2.8, 'z-', -2.2, trimColor);

    // 2F walls: leave wide north-east doorway for 1F->2F stair arrival & north-west doorway for 2F->roof arrival!
    this.addWindowWallX(cx, f2Top, cz + d / 2, w, hF, wallT, 3.2, wallColor);
    this.addWindowWallX(cx, f2Top, cz - d / 2, w, hF, wallT, 3.2, wallColor);
    this.addWindowWallZ(cx - w / 2, f2Top, cz + 1.5, d - 3.6, hF, wallT, 2.6, wallColor);
    this.addWindowWallZ(cx + w / 2, f2Top, cz + 1.8, d - 3.6, hF, wallT, 2.6, wallColor);

    // South balcony ledge
    this.addSolidBox(cx, f2Y, cz + d / 2 + 1.2, 6.2, slabT, 2.2, '#64748b', 'floor', 'floor');
    this.addSolidBox(cx, f2Top, cz + d / 2 + 2.2, 6.2, 1.0, 0.3, trimColor, 'cover', 'cover', { vaultable: true });

    // Roof Deck + unobstructed West staircase 2F -> Roof
    const roofY = f2Top + hF;
    const roofTop = roofY + slabT;
    this.addSolidBox(cx, roofY, cz, w + 0.8, slabT, d + 0.8, trimColor, 'floor', 'roof');
    this.addStaircase(cx - w / 2 - 1.65, f2Top, roofTop, cz + 0.2, 8.8, 2.8, 'z-', 2.2, trimColor);
    this.addSolidBox(cx, roofTop, cz - d / 2, w, 0.95, 0.35, trimColor, 'cover', 'cover', { vaultable: true });
    this.addSolidBox(cx, roofTop, cz + d / 2, w, 0.95, 0.35, trimColor, 'cover', 'cover', { vaultable: true });
    if (variant === 1) {
      // Extra north coastal overhang balcony for seaview villa variant
      this.addSolidBox(cx, f2Y, cz - d / 2 - 1.15, 5.4, slabT, 2.1, '#64748b', 'floor', 'floor');
      this.addSolidBox(cx, f2Top, cz - d / 2 - 2.05, 5.4, 0.95, 0.3, trimColor, 'cover', 'cover', { vaultable: true });
    } else if (variant === 2) {
      // Farmhouse interior supply crate
      this.addSolidBox(cx + 2.8, by, cz + 1.2, 2.0, 1.05, 1.6, '#a16207', 'cover', 'cover', { vaultable: true });
    }

    this.spawnLootCluster(cx - 1.5, cz, 'high', 4, f2Top + 0.08);
    this.spawnLootCluster(cx, cz, 'mid', 3, roofTop + 0.08);
  }

  private buildThreeStoryBuilding(cx: number, by: number, cz: number, variant: 0 | 1 = 0): void {
    const w = 14.5;
    const d = 11.5;
    const hF = 3.6;
    const slabT = 0.34;
    const wallT = 0.42;
    const wallColor = variant === 1 ? '#d9b98c'
      : (this.config.id === 'crimson_mesa' ? '#c88d65' : this.config.id === 'aurora_tundra' ? '#cfdbe8' : '#d6d3cb');
    const trimColor = variant === 1 ? '#9a3412'
      : (this.config.id === 'crimson_mesa' ? '#7c2d12' : this.config.id === 'aurora_tundra' ? '#1e3a8a' : '#334155');
    this.recordFootprint(cx, cz, w, d, wallColor);

    this.addSolidBox(cx, by - 0.3, cz, w + 0.8, 0.35, d + 0.8, '#52525b', 'floor', 'floor');

    // === 1F ===
    this.addDoorWallX(cx, by, cz + d / 2, w, hF, wallT, 3.2, wallColor);
    this.addDoorWallX(cx, by, cz - d / 2, w, hF, wallT, 2.8, wallColor);
    this.addWindowWallZ(cx - w / 2, by, cz, d, hF, wallT, 3.0, wallColor);
    this.addWindowWallZ(cx + w / 2, by, cz, d, hF, wallT, 3.0, wallColor);
    this.addSolidBox(cx - 2.6, by, cz, 0.4, 2.6, 4.0, '#94a3b8', 'wall', 'wall');
    this.addSolidBox(cx + 2.8, by, cz + 1.2, 1.8, 1.0, 1.4, '#a16207', 'cover', 'cover', { vaultable: true });

    // === 2F ===
    const f2Y = by + hF;
    const f2Top = f2Y + slabT;
    this.addSolidBox(cx, f2Y, cz, w + 0.6, slabT, d + 0.6, '#94a3b8', 'floor', 'floor');
    // Unobstructed East stair 1F -> 2F (ascends toward -Z, lands into north-east open bay)
    this.addStaircase(cx + w / 2 + 1.75, by, f2Top, cz + 0.4, 9.0, 2.8, 'z-', -2.2, trimColor);

    this.addWindowWallX(cx, f2Top, cz + d / 2, w, hF, wallT, 3.2, wallColor);
    this.addWindowWallX(cx, f2Top, cz - d / 2, w, hF, wallT, 3.4, wallColor);
    // Leave wide landing clearance at north-east (stair arrival) and south-west (stair departure)
    this.addWindowWallZ(cx - w / 2, f2Top, cz - 1.8, d - 4.0, hF, wallT, 2.6, wallColor);
    this.addWindowWallZ(cx + w / 2, f2Top, cz + 2.0, d - 4.0, hF, wallT, 2.6, wallColor);

    // === 3F ===
    const f3Y = f2Top + hF;
    const f3Top = f3Y + slabT;
    this.addSolidBox(cx, f3Y, cz, w + 0.6, slabT, d + 0.6, '#94a3b8', 'floor', 'floor');
    // Unobstructed West stair 2F -> 3F (ascends toward +Z, lands into south-west open bay)
    this.addStaircase(cx - w / 2 - 1.75, f2Top, f3Top, cz - 0.4, 9.0, 2.8, 'z+', 2.2, trimColor);

    this.addWindowWallX(cx, f3Top, cz + d / 2, w, hF, wallT, 3.4, wallColor);
    this.addWindowWallX(cx, f3Top, cz - d / 2, w, hF, wallT, 3.4, wallColor);
    this.addWindowWallZ(cx + w / 2, f3Top, cz + 2.0, d - 4.0, hF, wallT, 2.6, wallColor);
    this.addWindowWallZ(cx - w / 2, f3Top, cz - 1.8, d - 4.0, hF, wallT, 2.6, wallColor);

    // === Rooftop Deck ===
    const roofY = f3Top + hF;
    const roofTop = roofY + slabT;
    this.addSolidBox(cx, roofY, cz, w + 0.9, slabT, d + 0.9, trimColor, 'floor', 'roof');
    // Unobstructed East stair 3F -> Rooftop
    this.addStaircase(cx + w / 2 + 1.75, f3Top, roofTop, cz + 0.4, 9.0, 2.8, 'z-', -2.2, trimColor);

    this.addSolidBox(cx, roofTop, cz - d / 2, w, 1.0, 0.38, trimColor, 'cover', 'cover', { vaultable: true });
    this.addSolidBox(cx, roofTop, cz + d / 2, w, 1.0, 0.38, trimColor, 'cover', 'cover', { vaultable: true });
    this.addSolidBox(cx - w / 2, roofTop, cz, 0.38, 1.0, d - 0.5, trimColor, 'cover', 'cover', { vaultable: true });
    this.addSolidBox(cx + 1.5, roofTop, cz - 1.0, 2.2, 1.05, 1.6, '#64748b', 'cover', 'cover', { vaultable: true });

    this.spawnLootCluster(cx, cz, 'mid', 4, f2Top + 0.08);
    this.spawnLootCluster(cx, cz, 'high', 4, f3Top + 0.08);
    this.spawnLootCluster(cx - 1.2, cz, 'high', 4, roofTop + 0.08);
  }

  /** LARGE 2-Story Industrial Warehouse (26m × 16m) with rooftop stair; variant 1 = military olive hangar */
  private buildMegaWarehouse(cx: number, by: number, cz: number, variant: 0 | 1 = 0): void {
    const w = 26;
    const d = 16;
    const h = 5.4;
    const slabT = 0.36;
    const wallColor = variant === 1 ? '#3f5236' : (this.config.id === 'crimson_mesa' ? '#9a3412' : '#475569');
    this.recordFootprint(cx, cz, w, d, variant === 1 ? '#4d7c0f' : '#334155');
    this.addSolidBox(cx, by - 0.3, cz, w + 0.8, 0.35, d + 0.8, '#52525b', 'floor', 'floor');
    // Big truck-door openings on East & West ends
    this.addDoorWallX(cx, by, cz - d / 2, w, h, 0.45, 5.2, wallColor);
    this.addDoorWallX(cx, by, cz + d / 2, w, h, 0.45, 5.2, wallColor);
    this.addWindowWallZ(cx - w / 2, by, cz, d, h, 0.45, 4.0, wallColor);
    this.addWindowWallZ(cx + w / 2, by, cz, d, h, 0.45, 4.0, wallColor);
    // Interior crates & containers
    this.addSolidBox(cx - 6.0, by, cz - 2.5, 5.2, 2.5, 2.5, '#b91c1c', 'container', 'container');
    this.addSolidBox(cx + 5.6, by, cz + 2.4, 5.2, 2.5, 2.5, '#1d4ed8', 'container', 'container');
    this.addSolidBox(cx, by, cz, 3.0, 1.15, 2.0, '#a16207', 'cover', 'cover', { vaultable: true });
    // Roof slab + wide staircase to rooftop
    const roofTop = by + h + slabT;
    this.addSolidBox(cx, by + h, cz, w + 1.0, slabT, d + 1.0, '#334155', 'floor', 'roof');
    this.addStaircase(cx + w / 2 + 1.9, by, roofTop, cz, 12.2, 3.0, 'z-', -2.4, '#64748b');
    this.addSolidBox(cx, roofTop, cz - d / 2, w, 1.0, 0.4, '#475569', 'cover', 'cover', { vaultable: true });
    this.addSolidBox(cx, roofTop, cz + d / 2, w, 1.0, 0.4, '#475569', 'cover', 'cover', { vaultable: true });
    this.spawnLootCluster(cx - 3, cz, 'high', 5, by + 0.08);
    this.spawnLootCluster(cx + 3, cz, 'high', 5, roofTop + 0.08);
  }

  /** LARGE 3-Story School Complex (28m × 20m) with dual stairs to rooftop */
  private buildSchool(cx: number, by: number, cz: number): void {
    const w = 28;
    const d = 18;
    const hF = 3.7;
    const slabT = 0.36;
    const wallColor = '#e2d7c3';
    const trimColor = '#b45309';
    this.recordFootprint(cx, cz, w, d, '#d6b98d');
    this.addSolidBox(cx, by - 0.3, cz, w + 1.0, 0.35, d + 1.0, '#64748b', 'floor', 'floor');

    // 1F Grand entrance & hallway classrooms
    this.addDoorWallX(cx, by, cz + d / 2, w, hF, 0.45, 5.2, wallColor);
    this.addDoorWallX(cx, by, cz - d / 2, w, hF, 0.45, 4.4, wallColor);
    this.addWindowWallZ(cx - w / 2, by, cz, d, hF, 0.45, 4.2, wallColor);
    this.addWindowWallZ(cx + w / 2, by, cz, d, hF, 0.45, 4.2, wallColor);
    this.addSolidBox(cx - 6, by, cz, 0.4, 2.8, 7.5, '#cbd5e1', 'wall', 'wall');
    this.addSolidBox(cx + 6, by, cz, 0.4, 2.8, 7.5, '#cbd5e1', 'wall', 'wall');

    const f2Top = by + hF + slabT;
    this.addSolidBox(cx, by + hF, cz, w + 0.6, slabT, d + 0.6, '#94a3b8', 'floor', 'floor');
    this.addStaircase(cx + w / 2 + 1.85, by, f2Top, cz + 0.5, 9.6, 3.0, 'z-', -2.4, trimColor);
    this.addWindowWallX(cx, f2Top, cz + d / 2, w, hF, 0.45, 4.6, wallColor);
    this.addWindowWallX(cx, f2Top, cz - d / 2, w, hF, 0.45, 4.6, wallColor);
    this.addWindowWallZ(cx - w / 2, f2Top, cz - 2.0, d - 4.4, hF, 0.45, 3.6, wallColor);
    this.addWindowWallZ(cx + w / 2, f2Top, cz + 2.2, d - 4.4, hF, 0.45, 3.6, wallColor);

    const f3Top = f2Top + hF + slabT;
    this.addSolidBox(cx, f2Top + hF, cz, w + 0.6, slabT, d + 0.6, '#94a3b8', 'floor', 'floor');
    this.addStaircase(cx - w / 2 - 1.85, f2Top, f3Top, cz - 0.5, 9.6, 3.0, 'z+', 2.4, trimColor);
    this.addWindowWallX(cx, f3Top, cz + d / 2, w, hF, 0.45, 4.6, wallColor);
    this.addWindowWallX(cx, f3Top, cz - d / 2, w, hF, 0.45, 4.6, wallColor);
    this.addWindowWallZ(cx - w / 2, f3Top, cz - 2.0, d - 4.4, hF, 0.45, 3.6, wallColor);
    this.addWindowWallZ(cx + w / 2, f3Top, cz + 2.2, d - 4.4, hF, 0.45, 3.6, wallColor);

    const roofTop = f3Top + hF + slabT;
    this.addSolidBox(cx, f3Top + hF, cz, w + 1.0, slabT, d + 1.0, '#78350f', 'floor', 'roof');
    this.addStaircase(cx + w / 2 + 1.85, f3Top, roofTop, cz + 0.5, 9.6, 3.0, 'z-', -2.4, trimColor);
    this.addSolidBox(cx, roofTop, cz - d / 2, w, 1.05, 0.4, trimColor, 'cover', 'cover', { vaultable: true });
    this.addSolidBox(cx, roofTop, cz + d / 2, w, 1.05, 0.4, trimColor, 'cover', 'cover', { vaultable: true });

    this.spawnLootCluster(cx - 5, cz, 'high', 5, by + 0.08);
    this.spawnLootCluster(cx + 5, cz, 'high', 5, f2Top + 0.08);
    this.spawnLootCluster(cx, cz, 'high', 5, f3Top + 0.08);
    this.spawnLootCluster(cx, cz, 'high', 5, roofTop + 0.08);
  }

  /** LARGE 3-Story Hospital (24m × 18m) with helipad rooftop & extra meds/armor */
  private buildHospital(cx: number, by: number, cz: number): void {
    const w = 24;
    const d = 17;
    const hF = 3.7;
    const slabT = 0.36;
    const wallColor = '#f1f5f9';
    const trimColor = '#0284c7';
    this.recordFootprint(cx, cz, w, d, '#bae6fd');
    this.addSolidBox(cx, by - 0.3, cz, w + 1.0, 0.35, d + 1.0, '#cbd5e1', 'floor', 'floor');
    // Ambulance canopy
    this.addSolidBox(cx, by + 3.6, cz + d / 2 + 2.4, 8.2, 0.35, 4.4, trimColor, 'floor', 'roof');

    this.addDoorWallX(cx, by, cz + d / 2, w, hF, 0.45, 4.8, wallColor);
    this.addDoorWallX(cx, by, cz - d / 2, w, hF, 0.45, 3.6, wallColor);
    this.addWindowWallZ(cx - w / 2, by, cz, d, hF, 0.45, 3.8, wallColor);
    this.addWindowWallZ(cx + w / 2, by, cz, d, hF, 0.45, 3.8, wallColor);

    const f2Top = by + hF + slabT;
    this.addSolidBox(cx, by + hF, cz, w + 0.6, slabT, d + 0.6, '#cbd5e1', 'floor', 'floor');
    this.addStaircase(cx + w / 2 + 1.85, by, f2Top, cz + 0.4, 9.5, 3.0, 'z-', -2.4, trimColor);
    this.addWindowWallX(cx, f2Top, cz + d / 2, w, hF, 0.45, 4.2, wallColor);
    this.addWindowWallX(cx, f2Top, cz - d / 2, w, hF, 0.45, 4.2, wallColor);
    this.addWindowWallZ(cx - w / 2, f2Top, cz - 2.0, d - 4.2, hF, 0.45, 3.2, wallColor);
    this.addWindowWallZ(cx + w / 2, f2Top, cz + 2.2, d - 4.2, hF, 0.45, 3.2, wallColor);

    const f3Top = f2Top + hF + slabT;
    this.addSolidBox(cx, f2Top + hF, cz, w + 0.6, slabT, d + 0.6, '#cbd5e1', 'floor', 'floor');
    this.addStaircase(cx - w / 2 - 1.85, f2Top, f3Top, cz - 0.4, 9.5, 3.0, 'z+', 2.4, trimColor);
    this.addWindowWallX(cx, f3Top, cz + d / 2, w, hF, 0.45, 4.2, wallColor);
    this.addWindowWallX(cx, f3Top, cz - d / 2, w, hF, 0.45, 4.2, wallColor);
    this.addWindowWallZ(cx - w / 2, f3Top, cz - 2.0, d - 4.2, hF, 0.45, 3.2, wallColor);
    this.addWindowWallZ(cx + w / 2, f3Top, cz + 2.2, d - 4.2, hF, 0.45, 3.2, wallColor);

    const roofTop = f3Top + hF + slabT;
    this.addSolidBox(cx, f3Top + hF, cz, w + 1.0, slabT, d + 1.0, '#475569', 'floor', 'roof');
    this.addStaircase(cx + w / 2 + 1.85, f3Top, roofTop, cz + 0.4, 9.5, 3.0, 'z-', -2.4, trimColor);
    // Helipad cross accent & parapet
    this.addSolidBox(cx, roofTop, cz, 5.5, 0.08, 1.4, '#ef4444', 'floor', 'roof');
    this.addSolidBox(cx, roofTop, cz, 1.4, 0.08, 5.5, '#ef4444', 'floor', 'roof');
    this.addSolidBox(cx, roofTop, cz - d / 2, w, 1.05, 0.4, trimColor, 'cover', 'cover', { vaultable: true });
    this.addSolidBox(cx, roofTop, cz + d / 2, w, 1.05, 0.4, trimColor, 'cover', 'cover', { vaultable: true });

    this.spawnLootCluster(cx, cz, 'high', 5, f2Top + 0.08);
    this.spawnLootCluster(cx, cz, 'high', 5, f3Top + 0.08);
    this.spawnLootCluster(cx, cz, 'high', 5, roofTop + 0.08);
  }

  /** 4-Story High-Rise Office Tower (16m × 13m) with unobstructed alternating staircases; variant 1 = ochre puzzle apt */
  private buildOfficeTower(cx: number, by: number, cz: number, variant: 0 | 1 = 0): void {
    const w = 16;
    const d = 13;
    const hF = 3.5;
    const slabT = 0.34;
    const wallColor = variant === 1 ? '#e6ccb2' : '#cbd5e1';
    const trimColor = variant === 1 ? '#9a3412' : '#1e3a8a';
    this.recordFootprint(cx, cz, w, d, variant === 1 ? '#d97706' : '#60a5fa');
    this.addSolidBox(cx, by - 0.3, cz, w + 0.8, 0.35, d + 0.8, '#475569', 'floor', 'floor');

    let floorTop = by;
    for (let fl = 1; fl <= 4; fl++) {
      const nextTop = floorTop + hF + slabT;
      if (fl === 1) {
        this.addDoorWallX(cx, floorTop, cz + d / 2, w, hF, 0.42, 3.6, wallColor);
        this.addDoorWallX(cx, floorTop, cz - d / 2, w, hF, 0.42, 3.4, wallColor);
      } else {
        this.addWindowWallX(cx, floorTop, cz + d / 2, w, hF, 0.42, 3.8, wallColor);
        this.addWindowWallX(cx, floorTop, cz - d / 2, w, hF, 0.42, 3.8, wallColor);
      }
      this.addWindowWallZ(cx - w / 2, floorTop, cz - 1.8, d - 3.8, hF, 0.42, 2.8, wallColor);
      this.addWindowWallZ(cx + w / 2, floorTop, cz + 1.8, d - 3.8, hF, 0.42, 2.8, wallColor);

      this.addSolidBox(cx, floorTop + hF, cz, w + 0.6, slabT, d + 0.6, fl === 4 ? trimColor : '#94a3b8', 'floor', fl === 4 ? 'roof' : 'floor');
      // Alternating East (z-) / West (z+) wide external staircase straight to rooftop!
      if (fl % 2 === 1) {
        this.addStaircase(cx + w / 2 + 1.75, floorTop, nextTop, cz + 0.4, 9.2, 2.8, 'z-', -2.2, trimColor);
      } else {
        this.addStaircase(cx - w / 2 - 1.75, floorTop, nextTop, cz - 0.4, 9.2, 2.8, 'z+', 2.2, trimColor);
      }
      if (fl >= 2) this.spawnLootCluster(cx, cz, 'high', 3, floorTop + 0.08);
      floorTop = nextTop;
    }
    this.addSolidBox(cx, floorTop, cz - d / 2, w, 1.0, 0.38, trimColor, 'cover', 'cover', { vaultable: true });
    this.addSolidBox(cx, floorTop, cz + d / 2, w, 1.0, 0.38, trimColor, 'cover', 'cover', { vaultable: true });
    this.spawnLootCluster(cx, cz, 'high', 4, floorTop + 0.08);
  }

  /** LARGE Open-Air Covered Bazaar / Market (24m × 18m) with stalls & accessible roof */
  private buildMarket(cx: number, by: number, cz: number): void {
    const w = 24;
    const d = 18;
    const h = 4.4;
    const slabT = 0.34;
    this.recordFootprint(cx, cz, w, d, '#f59e0b');
    this.addSolidBox(cx, by - 0.3, cz, w + 0.8, 0.35, d + 0.8, '#78716c', 'floor', 'floor');
    // Support pillars around perimeter
    for (const px of [-w / 2, -w / 6, w / 6, w / 2]) {
      this.addSolidBox(cx + px, by, cz - d / 2, 0.55, h, 0.55, '#475569', 'wall', 'pillar');
      this.addSolidBox(cx + px, by, cz + d / 2, 0.55, h, 0.55, '#475569', 'wall', 'pillar');
    }
    // Rows of vaultable market stalls inside!
    const stallColors = ['#dc2626', '#2563eb', '#16a34a', '#d97706'];
    for (let row = -1; row <= 1; row++) {
      for (let col = -1; col <= 1; col++) {
        if (col === 0 && row === 0) continue;
        this.addSolidBox(cx + col * 6.5, by, cz + row * 4.8, 3.8, 1.05, 1.6, stallColors[(row + col + 4) % 4], 'cover', 'cover', { vaultable: true });
      }
    }
    const roofTop = by + h + slabT;
    this.addSolidBox(cx, by + h, cz, w + 1.0, slabT, d + 1.0, '#b45309', 'floor', 'roof');
    this.addStaircase(cx + w / 2 + 1.8, by, roofTop, cz, 10.6, 2.8, 'z-', -2.2, '#78350f');
    this.addSolidBox(cx, roofTop, cz - d / 2, w, 0.95, 0.38, '#78350f', 'cover', 'cover', { vaultable: true });
    this.addSolidBox(cx, roofTop, cz + d / 2, w, 0.95, 0.38, '#78350f', 'cover', 'cover', { vaultable: true });
    this.spawnLootCluster(cx, cz, 'mid', 5, by + 0.08);
    this.spawnLootCluster(cx, cz, 'high', 3, roofTop + 0.08);
  }

  /** LARGE Iconic PUBG Military C-Building (30m × 22m, 2F + connected C-shaped rooftop) */
  private buildMilitaryCBuilding(cx: number, by: number, cz: number): void {
    const hF = 3.8;
    const slabT = 0.36;
    const wallColor = '#94a3b8';
    const trimColor = '#3f5236';
    this.recordFootprint(cx, cz, 30, 22, '#4d7c0f');
    const f2Top = by + hF + slabT;
    const roofTop = f2Top + hF + slabT;

    // North central main wing (30 × 9m)
    const nz = cz - 6.5;
    this.addSolidBox(cx, by - 0.3, nz, 30.8, 0.35, 9.8, '#52525b', 'floor', 'floor');
    this.addDoorWallX(cx, by, nz + 4.5, 30, hF, 0.45, 5.0, wallColor);
    this.addDoorWallX(cx, by, nz - 4.5, 30, hF, 0.45, 4.4, wallColor);
    this.addWindowWallZ(cx - 15, by, nz, 9, hF, 0.45, 3.4, wallColor);
    this.addWindowWallZ(cx + 15, by, nz, 9, hF, 0.45, 3.4, wallColor);
    this.addSolidBox(cx, by + hF, nz, 30.6, slabT, 9.6, '#64748b', 'floor', 'floor');
    this.addWindowWallX(cx, f2Top, nz + 4.5, 30, hF, 0.45, 5.2, wallColor);
    this.addWindowWallX(cx, f2Top, nz - 4.5, 30, hF, 0.45, 5.2, wallColor);
    this.addWindowWallZ(cx - 15, f2Top, nz, 9, hF, 0.45, 3.2, wallColor);
    this.addWindowWallZ(cx + 15, f2Top, nz, 9, hF, 0.45, 3.2, wallColor);
    this.addSolidBox(cx, f2Top + hF, nz, 31.0, slabT, 10.0, trimColor, 'floor', 'roof');
    this.addSolidBox(cx, roofTop, nz - 4.5, 30, 1.0, 0.4, trimColor, 'cover', 'cover', { vaultable: true });
    this.addSolidBox(cx, roofTop, nz + 4.5, 30, 1.0, 0.4, trimColor, 'cover', 'cover', { vaultable: true });

    // West & East forward wings (8 × 12m each, framing courtyard)
    for (const side of [-1, 1]) {
      const wx = cx + side * 11;
      const wz = cz + 4.5;
      this.addSolidBox(wx, by - 0.3, wz, 8.6, 0.35, 12.6, '#52525b', 'floor', 'floor');
      this.addDoorWallX(wx, by, wz + 6.0, 8.0, hF, 0.42, 3.6, wallColor);
      this.addWindowWallZ(wx + side * 4.0, by, wz, 12.0, hF, 0.42, 3.6, wallColor);
      this.addSolidBox(wx, by + hF, wz, 8.6, slabT, 12.6, '#64748b', 'floor', 'floor');
      this.addWindowWallX(wx, f2Top, wz + 6.0, 8.0, hF, 0.42, 3.6, wallColor);
      this.addWindowWallZ(wx + side * 4.0, f2Top, wz, 12.0, hF, 0.42, 3.6, wallColor);
      this.addSolidBox(wx, f2Top + hF, wz, 8.8, slabT, 12.8, trimColor, 'floor', 'roof');
      this.addSolidBox(wx + side * 4.0, roofTop, wz, 0.4, 1.0, 12.0, trimColor, 'cover', 'cover', { vaultable: true });
    }
    // Dual exterior staircases ascending cleanly to 2F and Rooftop
    this.addStaircase(cx + 16.9, by, f2Top, nz + 0.5, 9.6, 2.9, 'z-', -2.4, trimColor);
    this.addStaircase(cx - 16.9, f2Top, roofTop, nz - 0.5, 9.6, 2.9, 'z+', 2.4, trimColor);
    // Courtyard tactical sandbag cover
    this.addSolidBox(cx, by, cz + 4.5, 5.2, 1.15, 0.7, '#a16207', 'cover', 'cover', { vaultable: true });
    this.spawnLootCluster(cx, nz, 'high', 5, by + 0.08);
    this.spawnLootCluster(cx - 8, nz, 'high', 5, f2Top + 0.08);
    this.spawnLootCluster(cx + 8, nz, 'high', 5, roofTop + 0.08);
  }

  /** LARGE PUBG Radar / Satellite Dome Station (18m × 18m, 2F ops + rooftop dish monument) */
  private buildRadarDomeBuilding(cx: number, by: number, cz: number): void {
    const w = 18;
    const d = 18;
    const hF = 3.8;
    const slabT = 0.36;
    const wallColor = '#e2e8f0';
    const trimColor = '#0369a1';
    this.recordFootprint(cx, cz, w, d, '#38bdf8');
    this.addSolidBox(cx, by - 0.3, cz, w + 0.8, 0.35, d + 0.8, '#475569', 'floor', 'floor');
    this.addDoorWallX(cx, by, cz + d / 2, w, hF, 0.45, 4.4, wallColor);
    this.addDoorWallX(cx, by, cz - d / 2, w, hF, 0.45, 4.0, wallColor);
    this.addWindowWallZ(cx - w / 2, by, cz, d, hF, 0.45, 3.8, wallColor);
    this.addWindowWallZ(cx + w / 2, by, cz, d, hF, 0.45, 3.8, wallColor);

    const f2Top = by + hF + slabT;
    this.addSolidBox(cx, by + hF, cz, w + 0.6, slabT, d + 0.6, '#94a3b8', 'floor', 'floor');
    this.addStaircase(cx + w / 2 + 1.85, by, f2Top, cz + 0.4, 9.6, 3.0, 'z-', -2.4, trimColor);
    this.addWindowWallX(cx, f2Top, cz + d / 2, w, hF, 0.45, 4.2, wallColor);
    this.addWindowWallX(cx, f2Top, cz - d / 2, w, hF, 0.45, 4.2, wallColor);
    this.addWindowWallZ(cx - w / 2, f2Top, cz - 2.0, d - 4.2, hF, 0.45, 3.4, wallColor);
    this.addWindowWallZ(cx + w / 2, f2Top, cz + 2.0, d - 4.2, hF, 0.45, 3.4, wallColor);

    const roofTop = f2Top + hF + slabT;
    this.addSolidBox(cx, f2Top + hF, cz, w + 1.0, slabT, d + 1.0, '#334155', 'floor', 'roof');
    this.addStaircase(cx - w / 2 - 1.85, f2Top, roofTop, cz - 0.4, 9.6, 3.0, 'z+', 2.4, trimColor);
    // Stepped radar pedestal & satellite dish centerpiece
    this.addSolidBox(cx, roofTop, cz, 5.2, 2.2, 5.2, '#64748b', 'cover', 'pillar');
    this.addSolidBox(cx, roofTop + 2.2, cz, 3.6, 2.8, 3.6, '#f8fafc', 'cover', 'wall');
    this.addSolidBox(cx, roofTop + 5.0, cz, 2.0, 1.4, 2.0, '#38bdf8', 'cover', 'wall');
    this.addSolidBox(cx, roofTop, cz - d / 2, w, 1.0, 0.38, trimColor, 'cover', 'cover', { vaultable: true });
    this.addSolidBox(cx, roofTop, cz + d / 2, w, 1.0, 0.38, trimColor, 'cover', 'cover', { vaultable: true });
    this.spawnLootCluster(cx, cz, 'high', 5, f2Top + 0.08);
    this.spawnLootCluster(cx + 4.5, cz, 'high', 4, roofTop + 0.08);
  }

  /** LARGE Classic PUBG Town Church (24m × 14m, tall nave, wooden pews & bell tower roof) */
  private buildChurch(cx: number, by: number, cz: number): void {
    const w = 24;
    const d = 14;
    const h = 5.4;
    const slabT = 0.36;
    const wallColor = '#e5dcc5';
    const trimColor = '#7c2d12';
    this.recordFootprint(cx, cz, w, d, '#d97706');
    this.addSolidBox(cx, by - 0.3, cz, w + 0.8, 0.35, d + 0.8, '#78716c', 'floor', 'floor');
    this.addDoorWallX(cx, by, cz + d / 2, w, h, 0.45, 4.2, wallColor);
    this.addWindowWallX(cx, by, cz - d / 2, w, h, 0.45, 3.8, wallColor);
    this.addWindowWallZ(cx - w / 2, by, cz, d, h, 0.45, 3.8, wallColor);
    this.addWindowWallZ(cx + w / 2, by, cz, d, h, 0.45, 3.8, wallColor);
    // Two rows of vaultable wooden pews inside
    for (const px of [-6.0, -1.5, 3.0]) {
      this.addSolidBox(cx + px, by, cz - 2.8, 2.2, 1.0, 0.9, '#78350f', 'cover', 'cover', { vaultable: true });
      this.addSolidBox(cx + px, by, cz + 2.8, 2.2, 1.0, 0.9, '#78350f', 'cover', 'cover', { vaultable: true });
    }
    const roofTop = by + h + slabT;
    this.addSolidBox(cx, by + h, cz, w + 1.0, slabT, d + 1.0, trimColor, 'floor', 'roof');
    // Bell-tower monument at west end
    this.addSolidBox(cx - w / 2 + 2.6, roofTop, cz, 4.6, 5.2, 4.6, wallColor, 'wall', 'pillar');
    this.addSolidBox(cx - w / 2 + 2.6, roofTop + 5.2, cz, 5.2, 0.7, 5.2, trimColor, 'floor', 'roof');
    this.addStaircase(cx + w / 2 + 1.85, by, roofTop, cz, 11.4, 2.8, 'z-', -2.4, trimColor);
    this.addSolidBox(cx, roofTop, cz - d / 2, w, 0.95, 0.38, trimColor, 'cover', 'cover', { vaultable: true });
    this.addSolidBox(cx, roofTop, cz + d / 2, w, 0.95, 0.38, trimColor, 'cover', 'cover', { vaultable: true });
    this.spawnLootCluster(cx + 2, cz, 'high', 5, by + 0.08);
    this.spawnLootCluster(cx + 3, cz, 'high', 4, roofTop + 0.08);
  }

  /** LARGE Luxury Courtyard Villa / Hacienda (22m × 18m, 2F wraparound balconies + terrace roof) */
  private buildVillaMansion(cx: number, by: number, cz: number): void {
    const w = 22;
    const d = 18;
    const hF = 3.7;
    const slabT = 0.36;
    const wallColor = '#f5ebe0';
    const trimColor = '#b45309';
    this.recordFootprint(cx, cz, w, d, '#fbbf24');
    this.addSolidBox(cx, by - 0.3, cz, w + 1.0, 0.35, d + 1.0, '#d6ccc2', 'floor', 'floor');
    this.addDoorWallX(cx, by, cz + d / 2, w, hF, 0.45, 5.0, wallColor);
    this.addDoorWallX(cx, by, cz - d / 2, w, hF, 0.45, 4.4, wallColor);
    this.addWindowWallZ(cx - w / 2, by, cz, d, hF, 0.45, 4.2, wallColor);
    this.addWindowWallZ(cx + w / 2, by, cz, d, hF, 0.45, 4.2, wallColor);
    // Central courtyard planter / fountain cover
    this.addSolidBox(cx, by, cz, 4.0, 1.05, 4.0, '#78716c', 'cover', 'cover', { vaultable: true });

    const f2Top = by + hF + slabT;
    this.addSolidBox(cx, by + hF, cz, w + 1.6, slabT, d + 1.6, '#e7e5e4', 'floor', 'floor');
    this.addStaircase(cx + w / 2 + 2.0, by, f2Top, cz + 0.4, 9.6, 3.0, 'z-', -2.5, trimColor);
    this.addWindowWallX(cx, f2Top, cz + d / 2, w, hF, 0.42, 4.8, wallColor);
    this.addWindowWallX(cx, f2Top, cz - d / 2, w, hF, 0.42, 4.8, wallColor);
    this.addWindowWallZ(cx - w / 2, f2Top, cz - 2.0, d - 4.2, hF, 0.42, 3.6, wallColor);
    this.addWindowWallZ(cx + w / 2, f2Top, cz + 2.0, d - 4.2, hF, 0.42, 3.6, wallColor);

    const roofTop = f2Top + hF + slabT;
    this.addSolidBox(cx, f2Top + hF, cz, w + 1.4, slabT, d + 1.4, trimColor, 'floor', 'roof');
    this.addStaircase(cx - w / 2 - 2.0, f2Top, roofTop, cz - 0.4, 9.6, 3.0, 'z+', 2.5, trimColor);
    this.addSolidBox(cx, roofTop, cz - d / 2, w, 1.0, 0.38, trimColor, 'cover', 'cover', { vaultable: true });
    this.addSolidBox(cx, roofTop, cz + d / 2, w, 1.0, 0.38, trimColor, 'cover', 'cover', { vaultable: true });
    this.spawnLootCluster(cx - 4, cz, 'high', 5, by + 0.08);
    this.spawnLootCluster(cx + 4, cz, 'high', 5, f2Top + 0.08);
    this.spawnLootCluster(cx, cz, 'high', 5, roofTop + 0.08);
  }

  /** CLASSIC PUBG Garage House ("假车库", 12m × 10m, wide vehicle bay + 2F + rooftop) */
  private buildGarageHouse(cx: number, by: number, cz: number, variant: 0 | 1 = 0): void {
    const w = 12;
    const d = 10;
    const hF = 3.6;
    const slabT = 0.32;
    const wallColor = variant === 1 ? '#b45309' : '#f0e5c9';
    const trimColor = variant === 1 ? '#451a03' : '#475569';
    this.recordFootprint(cx, cz, w, d, variant === 1 ? '#b45309' : '#fde68a');
    this.addSolidBox(cx, by - 0.3, cz, w + 0.6, 0.35, d + 0.6, '#64748b', 'floor', 'floor');
    // Wide vehicle-bay front & rear openings
    this.addDoorWallX(cx, by, cz + d / 2, w, hF, 0.42, 5.4, wallColor);
    this.addDoorWallX(cx, by, cz - d / 2, w, hF, 0.42, 4.6, wallColor);
    this.addWindowWallZ(cx - w / 2, by, cz, d, hF, 0.42, 2.8, wallColor);
    this.addWindowWallZ(cx + w / 2, by, cz, d, hF, 0.42, 2.8, wallColor);

    const f2Top = by + hF + slabT;
    this.addSolidBox(cx, by + hF, cz, w + 0.4, slabT, d + 0.4, '#94a3b8', 'floor', 'floor');
    this.addStaircase(cx + w / 2 + 1.6, by, f2Top, cz + 0.2, 8.6, 2.6, 'z-', -2.1, trimColor);
    this.addWindowWallX(cx, f2Top, cz + d / 2, w, hF, 0.42, 3.2, wallColor);
    this.addWindowWallX(cx, f2Top, cz - d / 2, w, hF, 0.42, 3.2, wallColor);
    this.addWindowWallZ(cx - w / 2, f2Top, cz + 1.6, d - 3.6, hF, 0.42, 2.6, wallColor);
    this.addWindowWallZ(cx + w / 2, f2Top, cz + 1.6, d - 3.6, hF, 0.42, 2.6, wallColor);

    const roofTop = f2Top + hF + slabT;
    this.addSolidBox(cx, f2Top + hF, cz, w + 0.6, slabT, d + 0.6, trimColor, 'floor', 'roof');
    this.addStaircase(cx - w / 2 - 1.6, f2Top, roofTop, cz + 0.2, 8.6, 2.6, 'z-', 2.1, trimColor);
    this.addSolidBox(cx, roofTop, cz - d / 2, w, 0.95, 0.34, trimColor, 'cover', 'cover', { vaultable: true });
    this.addSolidBox(cx, roofTop, cz + d / 2, w, 0.95, 0.34, trimColor, 'cover', 'cover', { vaultable: true });
    this.spawnLootCluster(cx, cz, 'high', 3, f2Top + 0.08);
    this.spawnLootCluster(cx, cz, 'mid', 3, roofTop + 0.08);
  }

  /** CLASSIC PUBG Roadside Gas Station (canopy + fuel pumps + convenience shop + roof) */
  private buildGasStation(cx: number, by: number, cz: number): void {
    const canopyW = 14;
    const canopyD = 8;
    const h = 4.4;
    const slabT = 0.34;
    this.recordFootprint(cx, cz, 16, 14, '#ef4444');
    this.addSolidBox(cx, by - 0.3, cz, 16.6, 0.35, 14.6, '#52525b', 'floor', 'floor');
    // Canopy pillars & red/white overhang roof
    for (const px of [-5.8, 5.8]) {
      for (const pz of [0.2, 5.6]) {
        this.addSolidBox(cx + px, by, cz + pz, 0.55, h, 0.55, '#e2e8f0', 'wall', 'pillar');
      }
    }
    this.addSolidBox(cx, by + h, cz + 2.9, canopyW, slabT, canopyD, '#dc2626', 'floor', 'roof');
    // 4 Fuel pump islands (vaultable cover)
    for (const px of [-3.2, 3.2]) {
      this.addSolidBox(cx + px, by, cz + 2.9, 1.3, 1.15, 2.4, '#e2e8f0', 'cover', 'cover', { vaultable: true });
    }
    // Convenience shop behind canopy (north side)
    const sz = cz - 4.0;
    this.addDoorWallX(cx, by, sz + 2.8, 12, 3.6, 0.4, 3.2, '#f1f5f9');
    this.addWindowWallX(cx, by, sz - 2.8, 12, 3.6, 0.4, 3.2, '#f1f5f9');
    this.addWindowWallZ(cx - 6, by, sz, 5.6, 3.6, 0.4, 2.2, '#f1f5f9');
    this.addWindowWallZ(cx + 6, by, sz, 5.6, 3.6, 0.4, 2.2, '#f1f5f9');
    const roofTop = by + 3.6 + 0.32;
    this.addSolidBox(cx, by + 3.6, sz, 12.6, 0.32, 6.2, '#0284c7', 'floor', 'roof');
    this.addStaircase(cx + 7.5, by, roofTop, sz + 0.2, 7.6, 2.2, 'z-', -1.8, '#0284c7');
    this.spawnLootCluster(cx, sz, 'mid', 4, by + 0.08);
    this.spawnLootCluster(cx, sz, 'mid', 2, roofTop + 0.08);
  }

  /** CLASSIC PUBG Two-Story Fortified Bunker / Gun Tower ("炮楼", 7.5m × 7.5m, 2F + roof) */
  private buildBunkerTower(cx: number, by: number, cz: number): void {
    const w = 7.5;
    const d = 7.5;
    const hF = 3.5;
    const slabT = 0.32;
    const wallColor = '#9ca3af';
    const trimColor = '#374151';
    this.recordFootprint(cx, cz, w, d, '#6b7280');
    this.addSolidBox(cx, by - 0.3, cz, w + 0.6, 0.35, d + 0.6, '#52525b', 'floor', 'floor');
    this.addDoorWallX(cx, by, cz + d / 2, w, hF, 0.4, 2.6, wallColor);
    this.addWindowWallX(cx, by, cz - d / 2, w, hF, 0.4, 2.2, wallColor);
    this.addWindowWallZ(cx - w / 2, by, cz, d, hF, 0.4, 2.2, wallColor);
    this.addWindowWallZ(cx + w / 2, by, cz, d, hF, 0.4, 2.2, wallColor);

    const f2Top = by + hF + slabT;
    this.addSolidBox(cx, by + hF, cz, w + 0.5, slabT, d + 0.5, '#64748b', 'floor', 'floor');
    this.addStaircase(cx + w / 2 + 1.45, by, f2Top, cz + 0.2, 7.2, 2.2, 'z-', -1.8, trimColor);
    this.addWindowWallX(cx, f2Top, cz + d / 2, w, hF, 0.38, 2.8, wallColor);
    this.addWindowWallX(cx, f2Top, cz - d / 2, w, hF, 0.38, 2.8, wallColor);
    this.addWindowWallZ(cx - w / 2, f2Top, cz, d, hF, 0.38, 2.8, wallColor);
    this.addWindowWallZ(cx + w / 2, f2Top, cz, d, hF, 0.38, 2.8, wallColor);

    const roofTop = f2Top + hF + slabT;
    this.addSolidBox(cx, f2Top + hF, cz, w + 0.6, slabT, d + 0.6, trimColor, 'floor', 'roof');
    this.addSolidBox(cx, roofTop, cz - d / 2, w, 0.95, 0.34, trimColor, 'cover', 'cover', { vaultable: true });
    this.addSolidBox(cx, roofTop, cz + d / 2, w, 0.95, 0.34, trimColor, 'cover', 'cover', { vaultable: true });
    this.spawnLootCluster(cx, cz, 'mid', 3, f2Top + 0.08);
  }

  /** CLASSIC PUBG Rural Barn ("谷仓", 15m × 11m, red timber barn + interior loft + roof stair) */
  private buildBarn(cx: number, by: number, cz: number): void {
    const w = 15;
    const d = 11;
    const h = 4.9;
    const slabT = 0.34;
    const wallColor = '#991b1b';
    const trimColor = '#451a03';
    this.recordFootprint(cx, cz, w, d, '#dc2626');
    this.addSolidBox(cx, by - 0.3, cz, w + 0.6, 0.35, d + 0.6, '#78716c', 'floor', 'floor');
    this.addDoorWallX(cx, by, cz + d / 2, w, h, 0.42, 4.4, wallColor);
    this.addDoorWallX(cx, by, cz - d / 2, w, h, 0.42, 4.0, wallColor);
    this.addWindowWallZ(cx - w / 2, by, cz, d, h, 0.42, 3.0, wallColor);
    this.addWindowWallZ(cx + w / 2, by, cz, d, h, 0.42, 3.0, wallColor);
    // Hay bale & crate covers inside
    this.addSolidBox(cx - 3.6, by, cz - 1.5, 2.2, 1.25, 1.8, '#d97706', 'cover', 'cover', { vaultable: true });
    this.addSolidBox(cx + 3.4, by, cz + 1.6, 2.2, 1.25, 1.8, '#ca8a04', 'cover', 'cover', { vaultable: true });
    const roofTop = by + h + slabT;
    this.addSolidBox(cx, by + h, cz, w + 0.8, slabT, d + 0.8, trimColor, 'floor', 'roof');
    this.addStaircase(cx + w / 2 + 1.6, by, roofTop, cz, 9.8, 2.5, 'z-', -2.0, trimColor);
    this.spawnLootCluster(cx, cz, 'mid', 4, by + 0.08);
    this.spawnLootCluster(cx, cz, 'mid', 2, roofTop + 0.08);
  }

  /** CLASSIC PUBG Solo Guard Shack ("厕所"/单人哨亭, 4.6m × 4.6m) */
  private buildGuardShack(cx: number, by: number, cz: number): void {
    const w = 4.6;
    const d = 4.6;
    const h = 3.0;
    const wallColor = this.config.id === 'crimson_mesa' ? '#d4a373' : '#e2e8f0';
    const trimColor = '#475569';
    this.recordFootprint(cx, cz, w, d, wallColor);
    this.addSolidBox(cx, by - 0.25, cz, w + 0.4, 0.3, d + 0.4, '#64748b', 'floor', 'floor');
    this.addDoorWallX(cx, by, cz + d / 2, w, h, 0.34, 1.9, wallColor);
    this.addWindowWallX(cx, by, cz - d / 2, w, h, 0.34, 1.6, wallColor);
    this.addWindowWallZ(cx - w / 2, by, cz, d, h, 0.34, 1.5, wallColor);
    this.addWindowWallZ(cx + w / 2, by, cz, d, h, 0.34, 1.5, wallColor);
    this.addSolidBox(cx, by + h, cz, w + 0.5, 0.28, d + 0.5, trimColor, 'floor', 'roof');
  }

  private buildWarehouse(cx: number, by: number, cz: number): void {
    const w = 16;
    const d = 11;
    const h = 5.2;
    const wallColor = this.config.id === 'crimson_mesa' ? '#9a3412' : '#475569';
    this.addSolidBox(cx, by - 0.25, cz, w, 0.3, d, '#52525b', 'floor', 'floor');
    this.addSolidBox(cx, by, cz - d / 2, w, h, 0.45, wallColor, 'wall', 'wall', { penetrable: true });
    this.addSolidBox(cx, by, cz + d / 2, w, h, 0.45, wallColor, 'wall', 'wall', { penetrable: true });
    this.addSolidBox(cx, by + h, cz, w + 0.8, 0.4, d + 0.8, '#334155', 'floor', 'roof');
    this.addSolidBox(cx - 3.0, by, cz - 1.6, 2.2, 1.35, 1.8, '#a16207', 'cover', 'cover', { vaultable: true, penetrable: true });
    this.addSolidBox(cx + 2.8, by, cz + 1.6, 2.4, 1.35, 1.8, '#a16207', 'cover', 'cover', { vaultable: true, penetrable: true });
  }

  private buildContainerYard(cx: number, by: number, cz: number): void {
    const colors = ['#b91c1c', '#1d4ed8', '#15803d', '#c2410c'];
    this.addSolidBox(cx - 3.0, by, cz, 2.6, 2.6, 6.2, this.rng.pick(colors), 'container', 'container');
    this.addSolidBox(cx + 3.0, by, cz + 1.2, 2.6, 2.6, 6.2, this.rng.pick(colors), 'container', 'container');
    this.addSolidBox(cx, by, cz - 3.8, 4.4, 1.15, 0.7, '#78716c', 'cover', 'cover', { vaultable: true });
  }

  private spawnLootCluster(cx: number, cz: number, tier: 'low' | 'mid' | 'high', count: number, overrideY?: number): void {
    const scopes: ScopeId[] = tier === 'high' ? ['reddot', 'scope2x', 'scope4x', 'scope6x', 'scope8x'] : ['reddot', 'scope2x', 'scope4x', 'scope6x'];
    const muzzles: MuzzleId[] = ['compensator', 'suppressor'];
    const grips: GripId[] = ['tac_grip', 'angled_grip', 'half_grip', 'thumb_grip', 'light_grip', 'laser_sight'];
    const mags: MagId[] = tier === 'high' ? ['ext_mag', 'quick_mag', 'ext_quick_mag'] : ['ext_mag', 'quick_mag'];
    const meds: MedId[] = ['bandage', 'first_aid', 'medkit', 'energy_drink', 'painkiller'];
    const throwables: ThrowableId[] = ['frag', 'smoke', 'flash', 'molotov'];
    const utils: UtilityId[] = ['armor_repair', 'portable_plate'];
    const activeChips: ActiveChipId[] = ['pulse_radar', 'grapple_hook', 'energy_shield', 'optic_camo'];
    const passiveChips: PassiveChipId[] = ['grav_boots', 'bounty_chip'];

    for (let i = 0; i < count; i++) {
      const lx = cx + this.rng.range(-5.8, 5.8);
      const lz = cz + this.rng.range(-5.8, 5.8);
      const ly = overrideY !== undefined ? overrideY : this.terrain.getHeight(lx, lz) + 0.06;
      const roll = this.rng.next();

      if (roll < 0.30) {
        const wid = this.rng.pick(WORLD_WEAPON_IDS);
        const w = WEAPONS[wid];
        this.data.loot.push(createWeaponLoot(wid, { x: lx, y: ly, z: lz }));
        this.data.loot.push({
          id: nextLootId('ammo'),
          kind: 'ammo',
          label: `${w.ammoType} 弹药`,
          subLabel: `×${w.ammoType === '12G' ? 24 : 90}`,
          position: { x: lx + 1.0, y: ly, z: lz + 0.5 },
          color: AMMO_DISPLAY[w.ammoType].color,
          rarity: 'common',
          ammoType: w.ammoType,
          amount: w.ammoType === '12G' ? 24 : 90
        });
      } else if (roll < 0.54) {
        const sub = this.rng.next();
        const rKind = this.rng.next();
        // Elevated backpack drop rate (45% of gear rolls) and generous Lv2/Lv3 bags!
        const k: 'helmet' | 'vest' | 'backpack' = rKind < 0.45 ? 'backpack' : rKind < 0.72 ? 'vest' : 'helmet';
        const lv: 1 | 2 | 3 = k === 'backpack'
          ? (tier === 'high' ? (sub < 0.42 ? 3 : sub < 0.90 ? 2 : 1) : (sub < 0.24 ? 3 : sub < 0.78 ? 2 : 1))
          : (tier === 'high' ? (sub < 0.36 ? 3 : sub < 0.85 ? 2 : 1) : (sub < 0.16 ? 3 : sub < 0.64 ? 2 : 1));
        const label = k === 'helmet' ? `${lv}级头盔` : k === 'vest' ? `${lv}级防弹衣` : `${lv}级背包`;
        this.data.loot.push({
          id: nextLootId(k),
          kind: k,
          label,
          position: { x: lx, y: ly, z: lz },
          color: lv === 3 ? '#f59e0b' : lv === 2 ? '#38bdf8' : '#94a3b8',
          rarity: lv === 3 ? 'epic' : lv === 2 ? 'rare' : 'common',
          tier: lv
        });
      } else if (roll < 0.74) {
        const att = this.rng.next();
        if (att < 0.46) {
          const sid = this.rng.pick(scopes);
          this.data.loot.push({
            id: nextLootId('scp'),
            kind: 'scope',
            label: sid === 'reddot' ? '红点瞄具' : sid === 'scope2x' ? '2倍镜' : sid === 'scope4x' ? '4倍镜' : sid === 'scope6x' ? '6倍镜' : '8倍镜',
            position: { x: lx, y: ly, z: lz },
            color: '#38bdf8',
            rarity: sid === 'scope8x' || sid === 'scope6x' ? 'epic' : sid === 'scope4x' ? 'rare' : 'common',
            scopeId: sid
          });
        } else if (att < 0.70) {
          const mid = this.rng.pick(muzzles);
          this.data.loot.push({
            id: nextLootId('muz'),
            kind: 'muzzle',
            label: mid === 'suppressor' ? '消音器' : '枪口补偿器',
            position: { x: lx, y: ly, z: lz },
            color: '#94a3b8',
            rarity: mid === 'suppressor' ? 'rare' : 'common',
            muzzleId: mid
          });
        } else if (att < 0.86) {
          const gid = this.rng.pick(grips);
          const gLabel = gid === 'tac_grip' ? '垂直握把' : gid === 'angled_grip' ? '直角前握把' : gid === 'half_grip' ? '半截式握把' : gid === 'thumb_grip' ? '拇指握把' : gid === 'light_grip' ? '轻型握把' : '激光瞄准器';
          const gCol = gid === 'angled_grip' ? '#38bdf8' : gid === 'half_grip' ? '#fb923c' : gid === 'thumb_grip' ? '#a78bfa' : gid === 'light_grip' ? '#fde047' : gid === 'laser_sight' ? '#fb7185' : '#34d399';
          this.data.loot.push({
            id: nextLootId('grp'),
            kind: 'grip',
            label: gLabel,
            position: { x: lx, y: ly, z: lz },
            color: gCol,
            rarity: 'rare',
            gripId: gid
          });
        } else {
          const mgid = this.rng.pick(mags);
          this.data.loot.push({
            id: nextLootId('mag'),
            kind: 'mag',
            label: mgid === 'ext_quick_mag' ? '快速扩容弹匣' : mgid === 'quick_mag' ? '快速弹匣' : '扩容弹匣',
            position: { x: lx, y: ly, z: lz },
            color: '#a3e635',
            rarity: mgid === 'ext_quick_mag' ? 'epic' : 'rare',
            magId: mgid
          });
        }
      } else if (roll < 0.82) {
        const m = this.rng.pick(meds);
        this.data.loot.push({
          id: nextLootId('med'),
          kind: 'med',
          label: m === 'bandage' ? '绷带' : m === 'first_aid' ? '急救包' : m === 'medkit' ? '医疗箱' : m === 'energy_drink' ? '能量饮料' : '止痛药',
          position: { x: lx, y: ly, z: lz },
          color: m === 'energy_drink' ? '#38bdf8' : m === 'painkiller' ? '#fb923c' : '#4ade80',
          rarity: m === 'medkit' ? 'rare' : 'common',
          medId: m,
          amount: m === 'bandage' ? 5 : 2
        });
      } else if (roll < 0.90) {
        const th = this.rng.pick(throwables);
        this.data.loot.push({
          id: nextLootId('thr'),
          kind: 'throwable',
          label: th === 'frag' ? '破片手雷' : th === 'smoke' ? '烟雾弹' : th === 'flash' ? '震爆闪光弹' : '燃烧瓶',
          position: { x: lx, y: ly, z: lz },
          color: th === 'frag' ? '#ef4444' : th === 'smoke' ? '#94a3b8' : th === 'flash' ? '#fde047' : '#f97316',
          rarity: 'common',
          throwableId: th,
          amount: 2
        });
      } else if (roll < 0.955) {
        const u = this.rng.pick(utils);
        this.data.loot.push({
          id: nextLootId('utl'),
          kind: 'utility',
          label: u === 'armor_repair' ? '护甲修理装置' : '应急插板',
          position: { x: lx, y: ly, z: lz },
          color: '#60a5fa',
          rarity: 'rare',
          utilityId: u,
          amount: 1
        });
      } else {
        if (this.rng.next() < 0.68) {
          const cid = this.rng.pick(activeChips);
          this.data.loot.push({
            id: nextLootId('chp'),
            kind: 'activeChip',
            label: cid === 'pulse_radar' ? '脉冲扫描雷达' : cid === 'grapple_hook' ? '战术钩索' : cid === 'energy_shield' ? '便携能量掩体' : '光学迷彩',
            position: { x: lx, y: ly, z: lz },
            color: '#c084fc',
            rarity: 'epic',
            activeChipId: cid
          });
        } else {
          const pid = this.rng.pick(passiveChips);
          this.data.loot.push({
            id: nextLootId('pchp'),
            kind: 'passiveChip',
            label: pid === 'grav_boots' ? '重力跃升靴' : '猎杀赏金芯片',
            position: { x: lx, y: ly, z: lz },
            color: '#34d399',
            rarity: 'epic',
            passiveChipId: pid
          });
        }
      }
    }
  }

  private generateTrainingRange(): void {
    // Covered shooting range tarmac & firing stall roof
    this.addSolidBox(0, -0.25, 4, 80, 0.3, 30, '#525e6a', 'floor', 'floor');
    // Overhead shelter roof behind firing line
    this.addSolidBox(0, 5.4, 10, 74, 0.45, 16, '#1e293b', 'floor', 'roof');
    for (const px of [-34, -17, 0, 17, 34]) {
      this.addSolidBox(px, 0, 17, 0.55, 5.4, 0.55, '#475569', 'wall', 'pillar');
    }
    // Firing line low vaultable concrete bench
    this.addSolidBox(0, 0, -9, 70, 0.9, 1.0, '#334155', 'cover', 'cover', { vaultable: true });

    // Overhead 3D Signboards for instant visual navigation!
    this.data.signboards.push(
      { x: -16, y: 3.9, z: 5.5, w: 11, h: 2.3, title: '突击 / 冲锋 / 狙击武器台', subtitle: 'AR · SMG · DMR · SR · AMR(.50BMG)', color: '#fbbf24' },
      { x: 16, y: 3.9, z: 5.5, w: 11, h: 2.3, title: '全套配件展示台', subtitle: '红点 · 2x · 4x · 6x · 8x · 消音 · 补偿 · 扩容 · 握把', color: '#38bdf8' },
      { x: 0, y: 3.9, z: 14.5, w: 12, h: 2.3, title: '护甲 / 医疗 / 投掷 / 战术芯片台', subtitle: '三级套 · 修甲仪 · 手雷 · 光学迷彩 · 钩索 · 光盾', color: '#c084fc' },
      { x: 0, y: 3.4, z: -38, w: 10, h: 2.0, title: 'Lv1 / Lv2 / Lv3 护甲假人测试区', subtitle: '测试各口径武器对不同等级护甲的伤害与穿透表现', color: '#fb7185' },
      { x: -56, y: 4.5, z: 8, w: 9, h: 2.0, title: 'CQB 攻楼 / 翻窗 / 钩索区', subtitle: '2-3层多窗楼 · Space 翻越跳窗 · T 钩索上塔', color: '#f97316' },
      { x: 64, y: 4.2, z: 0, w: 9, h: 2.0, title: '载具试驾与耐久测试区', subtitle: '越野吉普 · 高速摩托 · 支持 V 键第一人称驾驶', color: '#34d399' }
    );

    // Steel display tables for weapons (North row, z=5.5)
    this.addSolidBox(-16, 0, 5.5, 28, 0.82, 2.2, '#334155', 'cover', 'floor');
    const allIds = Object.keys(WEAPONS);
    for (let i = 0; i < allIds.length; i++) {
      const wid = allIds[i];
      const w = WEAPONS[wid];
      const x = -28.5 + i * 1.75;
      const y = 0.88;
      this.data.loot.push(createWeaponLoot(wid, { x, y, z: 5.5 }, true));
      if (i % 2 === 0) {
        this.data.loot.push({
          id: nextLootId('tr_ammo'),
          kind: 'ammo',
          label: `${w.ammoType} 弹药`,
          subLabel: '×120',
          position: { x, y, z: 4.5 },
          color: AMMO_DISPLAY[w.ammoType].color,
          rarity: 'rare',
          ammoType: w.ammoType,
          amount: w.ammoType === '.50BMG' ? 40 : w.ammoType === '.300' ? 40 : 120,
          respawnTemplate: true
        });
      }
    }

    // Dedicated ATTACHMENTS Table (right side, z=5.5, x=4..36) — includes all 6 grips!
    this.addSolidBox(20.0, 0, 5.5, 34, 0.82, 2.2, '#1e3a5f', 'cover', 'floor');
    const attScopes: { id: ScopeId; label: string; rarity: LootItem['rarity'] }[] = [
      { id: 'reddot', label: '红点瞄具', rarity: 'common' },
      { id: 'reddot', label: '红点瞄具', rarity: 'common' },
      { id: 'scope2x', label: '2倍镜', rarity: 'rare' },
      { id: 'scope2x', label: '2倍镜', rarity: 'rare' },
      { id: 'scope4x', label: '4倍镜', rarity: 'rare' },
      { id: 'scope4x', label: '4倍镜', rarity: 'rare' },
      { id: 'scope6x', label: '6倍镜', rarity: 'epic' },
      { id: 'scope6x', label: '6倍镜', rarity: 'epic' },
      { id: 'scope8x', label: '8倍镜', rarity: 'epic' },
      { id: 'scope8x', label: '8倍镜', rarity: 'epic' }
    ];
    attScopes.forEach((sc, i) => {
      this.data.loot.push({
        id: nextLootId('tr_scp'), kind: 'scope', label: sc.label,
        position: { x: 4.5 + i * 1.35, y: 0.88, z: 5.5 },
        color: '#38bdf8', rarity: sc.rarity, scopeId: sc.id, respawnTemplate: true
      });
    });
    const attMuz: { id: MuzzleId; label: string }[] = [
      { id: 'compensator', label: '枪口补偿器' },
      { id: 'compensator', label: '枪口补偿器' },
      { id: 'suppressor', label: '消音器' },
      { id: 'suppressor', label: '消音器' }
    ];
    attMuz.forEach((mz, i) => {
      this.data.loot.push({
        id: nextLootId('tr_muz'), kind: 'muzzle', label: mz.label,
        position: { x: 18.8 + i * 1.45, y: 0.88, z: 5.5 },
        color: '#94a3b8', rarity: mz.id === 'suppressor' ? 'rare' : 'common', muzzleId: mz.id, respawnTemplate: true
      });
    });
    const attGrips: { id: GripId; label: string; color: string }[] = [
      { id: 'tac_grip', label: '垂直握把', color: '#34d399' },
      { id: 'angled_grip', label: '直角前握把', color: '#38bdf8' },
      { id: 'half_grip', label: '半截式握把', color: '#fb923c' },
      { id: 'thumb_grip', label: '拇指握把', color: '#a78bfa' },
      { id: 'light_grip', label: '轻型握把', color: '#fde047' },
      { id: 'laser_sight', label: '激光瞄准器', color: '#fb7185' }
    ];
    attGrips.forEach((gr, i) => {
      this.data.loot.push({
        id: nextLootId('tr_grp'), kind: 'grip', label: gr.label,
        position: { x: 24.4 + i * 1.32, y: 0.88, z: 5.5 },
        color: gr.color, rarity: 'rare', gripId: gr.id, respawnTemplate: true
      });
    });
    const attMags: { id: MagId; label: string; rarity: LootItem['rarity'] }[] = [
      { id: 'ext_mag', label: '扩容弹匣', rarity: 'rare' },
      { id: 'quick_mag', label: '快速弹匣', rarity: 'rare' },
      { id: 'ext_quick_mag', label: '快速扩容弹匣', rarity: 'epic' }
    ];
    attMags.forEach((mg, i) => {
      this.data.loot.push({
        id: nextLootId('tr_mag'), kind: 'mag', label: mg.label,
        position: { x: 32.8 + i * 1.35, y: 0.88, z: 5.5 },
        color: '#a3e635', rarity: mg.rarity, magId: mg.id, respawnTemplate: true
      });
    });

    // Dedicated ARMOR / MEDS / THROWABLES / CHIPS Table (z=13.5)
    this.addSolidBox(0, 0, 13.5, 48, 0.82, 2.4, '#312e81', 'cover', 'floor');
    const gearItems: Omit<LootItem, 'id'>[] = [
      { kind: 'helmet', label: '1级防暴盔', position: { x: -22, y: 0.88, z: 13.5 }, color: '#94a3b8', rarity: 'common', tier: 1, respawnTemplate: true },
      { kind: 'helmet', label: '2级战术盔', position: { x: -19.8, y: 0.88, z: 13.5 }, color: '#38bdf8', rarity: 'rare', tier: 2, respawnTemplate: true },
      { kind: 'helmet', label: '3级特种盔', position: { x: -17.6, y: 0.88, z: 13.5 }, color: '#f59e0b', rarity: 'epic', tier: 3, respawnTemplate: true },
      { kind: 'vest', label: '1级防弹衣', position: { x: -15.4, y: 0.88, z: 13.5 }, color: '#94a3b8', rarity: 'common', tier: 1, respawnTemplate: true },
      { kind: 'vest', label: '2级防弹衣', position: { x: -13.2, y: 0.88, z: 13.5 }, color: '#38bdf8', rarity: 'rare', tier: 2, respawnTemplate: true },
      { kind: 'vest', label: '3级防弹衣', position: { x: -11.0, y: 0.88, z: 13.5 }, color: '#f59e0b', rarity: 'epic', tier: 3, respawnTemplate: true },
      { kind: 'backpack', label: '3级背包', position: { x: -8.8, y: 0.88, z: 13.5 }, color: '#f59e0b', rarity: 'epic', tier: 3, respawnTemplate: true },
      { kind: 'med', label: '绷带', position: { x: -6.6, y: 0.88, z: 13.5 }, color: '#e2e8f0', rarity: 'common', medId: 'bandage', amount: 5, respawnTemplate: true },
      { kind: 'med', label: '急救包', position: { x: -4.4, y: 0.88, z: 13.5 }, color: '#4ade80', rarity: 'common', medId: 'first_aid', amount: 2, respawnTemplate: true },
      { kind: 'med', label: '全效医疗箱', position: { x: -2.2, y: 0.88, z: 13.5 }, color: '#22c55e', rarity: 'rare', medId: 'medkit', amount: 1, respawnTemplate: true },
      { kind: 'med', label: '能量饮料', position: { x: 0, y: 0.88, z: 13.5 }, color: '#38bdf8', rarity: 'common', medId: 'energy_drink', amount: 2, respawnTemplate: true },
      { kind: 'med', label: '止痛药', position: { x: 2.2, y: 0.88, z: 13.5 }, color: '#fb923c', rarity: 'common', medId: 'painkiller', amount: 2, respawnTemplate: true },
      { kind: 'throwable', label: '破片手雷', position: { x: 4.4, y: 0.88, z: 13.5 }, color: '#ef4444', rarity: 'common', throwableId: 'frag', amount: 3, respawnTemplate: true },
      { kind: 'throwable', label: '烟雾弹', position: { x: 6.4, y: 0.88, z: 13.5 }, color: '#94a3b8', rarity: 'common', throwableId: 'smoke', amount: 3, respawnTemplate: true },
      { kind: 'throwable', label: '闪光弹', position: { x: 8.4, y: 0.88, z: 13.5 }, color: '#fde047', rarity: 'common', throwableId: 'flash', amount: 2, respawnTemplate: true },
      { kind: 'throwable', label: '燃烧瓶', position: { x: 10.4, y: 0.88, z: 13.5 }, color: '#f97316', rarity: 'common', throwableId: 'molotov', amount: 2, respawnTemplate: true },
      { kind: 'utility', label: '护甲修理装置', position: { x: 12.6, y: 0.88, z: 13.5 }, color: '#60a5fa', rarity: 'rare', utilityId: 'armor_repair', amount: 3, respawnTemplate: true },
      { kind: 'utility', label: '应急插板', position: { x: 14.8, y: 0.88, z: 13.5 }, color: '#a78bfa', rarity: 'rare', utilityId: 'portable_plate', amount: 3, respawnTemplate: true },
      { kind: 'activeChip', label: '光学迷彩', position: { x: 17.0, y: 0.88, z: 13.5 }, color: '#c084fc', rarity: 'mythic', activeChipId: 'optic_camo', respawnTemplate: true },
      { kind: 'activeChip', label: '脉冲扫描雷达', position: { x: 19.0, y: 0.88, z: 13.5 }, color: '#38bdf8', rarity: 'epic', activeChipId: 'pulse_radar', respawnTemplate: true },
      { kind: 'activeChip', label: '战术钩索', position: { x: 21.0, y: 0.88, z: 13.5 }, color: '#fbbf24', rarity: 'epic', activeChipId: 'grapple_hook', respawnTemplate: true },
      { kind: 'activeChip', label: '便携能量掩体', position: { x: 22.8, y: 0.88, z: 13.5 }, color: '#22d3ee', rarity: 'epic', activeChipId: 'energy_shield', respawnTemplate: true },
      { kind: 'passiveChip', label: '重力跃升靴', position: { x: -2.0, y: 0.88, z: 12.5 }, color: '#34d399', rarity: 'epic', passiveChipId: 'grav_boots', respawnTemplate: true },
      { kind: 'passiveChip', label: '猎杀赏金芯片', position: { x: 2.0, y: 0.88, z: 12.5 }, color: '#f43f5e', rarity: 'epic', passiveChipId: 'bounty_chip', respawnTemplate: true }
    ];
    for (const g of gearItems) {
      this.data.loot.push({ ...g, id: nextLootId('tr_gear') });
    }

    // 3 Armored Interactive Test Dummies at z = -35 (Lv1 / Lv2 / Lv3)!
    const dummySpecs: { x: number; tier: 1 | 2 | 3; label: string }[] = [
      { x: -6, tier: 1, label: '1级甲假人 (100HP)' },
      { x: 0, tier: 2, label: '2级甲假人 (100HP)' },
      { x: 6, tier: 3, label: '3级甲假人 (100HP)' }
    ];
    for (const ds of dummySpecs) {
      this.data.trainingDummies.push({
        id: `dummy_lv${ds.tier}`,
        label: ds.label,
        x: ds.x, y: 0, z: -35,
        hp: 100, maxHp: 100,
        helmetTier: ds.tier, vestTier: ds.tier,
        helmet: { tier: ds.tier, durability: HELMETS[ds.tier].maxDurability, maxDurability: HELMETS[ds.tier].maxDurability },
        vest: { tier: ds.tier, durability: VESTS[ds.tier].maxDurability, maxDurability: VESTS[ds.tier].maxDurability },
        alive: true,
        respawnTimer: 0,
        hitFlash: 0
      });
    }

    // Silhouette targets from 25m to 300m
    const rows = [
      { dist: 25, count: 4, moving: false },
      { dist: 50, count: 4, moving: true },
      { dist: 100, count: 4, moving: true },
      { dist: 200, count: 4, moving: false },
      { dist: 300, count: 3, moving: false }
    ];
    let tSeq = 1;
    for (const r of rows) {
      for (let i = 0; i < r.count; i++) {
        const tx = -22 + i * 14 + (r.count === 3 ? 7 : 0);
        this.data.steelTargets.push({
          id: `target_${tSeq++}`,
          distanceLabel: `${r.dist}m`,
          baseX: tx, x: tx, y: 1.05, z: -r.dist,
          width: 1.15, height: 1.95,
          moving: r.moving, moveRange: r.moving ? 5.5 : 0,
          moveSpeed: 1.2 + i * 0.25, phase: i * 1.4, hitFlash: 0
        });
      }
      this.data.signboards.push({
        x: -34, y: 2.0, z: -r.dist, w: 5.5, h: 1.5, title: `${r.dist}m`, subtitle: r.moving ? '移动靶' : '固定靶', color: '#fbbf24'
      });
    }

    // West: CQB Shoot-House, Vaulting Course, Grapple Tower
    this.addSolidBox(-48, 0, 12, 8, 1.1, 0.6, '#f97316', 'cover', 'cover', { vaultable: true });
    this.addSolidBox(-48, 0, 20, 8, 1.65, 0.6, '#fb923c', 'cover', 'cover', { vaultable: true });
    this.addSolidBox(-48, 0, 28, 8, 2.0, 2.6, '#ea580c', 'container', 'container');
    this.buildTwoStoryHouse(-64, 0, 20, 1);
    this.buildThreeStoryBuilding(-68, 0, -18, 0);
    this.buildMegaWarehouse(-102, 0, 8, 1);
    this.buildGarageHouse(-82, 0, 28, 0);
    this.buildBunkerTower(-52, 0, -24);
    this.buildWatchtower(-45, 0, -35);

    // Thin penetrable Rail-X test wall
    this.addSolidBox(22, 0, -35, 6, 3.0, 0.25, '#0284c7', 'wall', 'wall', { penetrable: true });

    // Vehicles
    this.data.vehicleSpawns.push(
      { type: 'jeep', x: 56, y: 0.2, z: -12, yaw: 0 },
      { type: 'jeep', x: 56, y: 0.2, z: 12, yaw: Math.PI / 2 },
      { type: 'jeep', x: 70, y: 0.2, z: -12, yaw: 0 },
      { type: 'bike', x: 46, y: 0.2, z: -8, yaw: 0 },
      { type: 'bike', x: 46, y: 0.2, z: 8, yaw: 0 },
      { type: 'bike', x: 46, y: 0.2, z: 22, yaw: 0 }
    );

    // Perimeter trees for polished horizon
    for (let i = 0; i < 65; i++) {
      const ang = (i / 65) * Math.PI * 2;
      const dist = 160 + this.rng.range(0, 110);
      this.data.trees.push({ x: Math.cos(ang) * dist, y: 0, z: Math.sin(ang) * dist, scale: this.rng.range(1.1, 1.7), variant: i % 2 === 0 ? 'pine' : 'broad' });
    }
  }
}
