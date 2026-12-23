import * as THREE from 'three';
import { MAP_LIST, MapConfig, MapId, MAPS } from '../data/maps';
import { AMMO_DISPLAY, computeStanceRecoilModifiers, WEAPONS, WeaponSpec } from '../data/weapons';
import { pbrMaterials } from '../render/PBRMaterialLibrary';
import { computeCompassMarkerOffset } from '../core/MapCompassUtils';

export function isBoltActionWeapon(spec: Pick<WeaponSpec, 'id' | 'category'>): boolean {
  return spec.category === 'SR' || spec.id === 'railx';
}
import {
  ACTIVE_CHIPS,
  ActiveChipId,
  ANOMALY_META,
  AnomalyType,
  AttachmentKind,
  GripId,
  GRIPS,
  HELMETS,
  MagId,
  MAGS,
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
import {
  AIDifficulty,
  CameraMode,
  CombatantHitboxInfo,
  FloatingDamageNumber,
  GamePhase,
  KillFeedEntry,
  LootItem,
  Stance,
  Vec3
} from '../core/types';
import { TerrainHeightfield } from '../world/TerrainHeightfield';
import { SpatialCollision } from '../world/SpatialCollision';
import { MapGenerator, GeneratedWorldData, nextLootId, createWeaponLoot } from '../world/MapGenerator';
import { LootSpatialIndex } from '../world/LootSpatialIndex';
import { BallisticsSystem, ProjectileHitEvent } from '../combat/BallisticsSystem';
import { computeHitDamage } from '../combat/DamageModel';
import { computeFragDamage, ThrowableDetonationEvent, ThrowableSystem } from '../combat/ThrowableSystem';
import { SafeZoneSystem } from '../core/SafeZoneSystem';
import { DroppedGearInfo, GearSlot, InventorySystem, OverflowDropEntry } from '../core/InventorySystem';
import { computeGrappleSlingshotVelocity, InnovationSystem } from '../innovation/InnovationSystem';
import { VehicleSystem } from '../world/VehicleSystem';
import { WEATHER_SPECS, WeatherSystem, WeatherType } from '../world/WeatherSystem';
import { AISystem } from '../ai/AISystem';
import { CheatSystem } from '../cheat/CheatSystem';
import { KeybindManager } from '../input/KeybindManager';
import { ProceduralAudio } from '../audio/ProceduralAudio';
import { WorldRenderer } from '../render/WorldRenderer';
import { animateSoldierRig, ViewmodelAndCharacterRenderer } from '../render/CharacterAndWeaponRenderer';
import { ESPRenderer } from '../render/ESPRenderer';

export interface ActiveChannel {
  kind: 'med' | 'utility' | 'reload';
  label: string;
  elapsed: number;
  duration: number;
  medId?: MedId;
  utilityId?: UtilityId;
}

export interface PlayerStats {
  kills: number;
  damage: number;
  headshots: number;
  distanceTraveled: number;
  survivalTime: number;
  rank: number;
  won: boolean;
}

export class GameEngine {
  public readonly canvas: HTMLCanvasElement;
  public readonly espCanvas: HTMLCanvasElement;
  public readonly renderer: THREE.WebGLRenderer;
  public readonly scene: THREE.Scene;
  public readonly camera: THREE.PerspectiveCamera;
  public readonly worldRenderer: WorldRenderer;
  public readonly charRenderer: ViewmodelAndCharacterRenderer;
  public readonly espRenderer: ESPRenderer;

  public readonly audio = new ProceduralAudio();
  public readonly keybinds = new KeybindManager();
  public readonly cheat = new CheatSystem();
  public readonly inventory = new InventorySystem();
  public readonly lootIndex = new LootSpatialIndex();

  public mapConfig: MapConfig = MAPS.emerald_isle;
  public terrain!: TerrainHeightfield;
  public collision!: SpatialCollision;
  public worldData!: GeneratedWorldData;
  public ballistics!: BallisticsSystem;
  public throwables!: ThrowableSystem;
  public zone!: SafeZoneSystem;
  public innovation!: InnovationSystem;
  public vehicles!: VehicleSystem;
  public weather = new WeatherSystem();
  public ai!: AISystem;

  public phase: GamePhase = 'lobby';
  public difficulty: AIDifficulty = 'standard';
  public selectedMapId: MapId = 'emerald_isle';

  // Player state
  public playerPos: Vec3 = { x: 0, y: 5, z: 0 };
  public playerVel: Vec3 = { x: 0, y: 0, z: 0 };
  public yaw = 0;
  public pitch = 0;
  public hp = 100;
  public maxHp = 100;
  public boost = 0;
  public stance: Stance = 'stand';
  public cameraMode: CameraMode = 'fpp';
  public lean = 0;
  public targetLean = 0;
  public leanToggleState: -1 | 0 | 1 = 0;
  public sprintToggled = false;
  public grounded = true;
  public isFreefalling = false;
  public isParachuting = false;
  public inVehicleId: string | null = null;
  public vehicleLookYawOffset = 0;
  public isFreeLooking = false;
  public freeLookYawOffset = 0;
  public freeLookPitchOffset = 0;
  public mapMarker: { x: number; z: number } | null = null;
  public playerAlive = true;

  // Vaulting
  public vaulting = false;
  private vaultTimer = 0;
  private vaultDuration = 0.44;
  private vaultStart: Vec3 = { x: 0, y: 0, z: 0 };
  private vaultApex: Vec3 = { x: 0, y: 0, z: 0 };
  private vaultEnd: Vec3 = { x: 0, y: 0, z: 0 };

  // Combat feel
  public isAds = false;
  public isShoulder = false;
  public fireCooldown = 0;
  public boltCycleDuration = 0;
  public boltCycleRemaining = 0;
  public boltCycleWeaponId: string | null = null;
  public boltCycleLabel = '拉栓上膛';
  private boltOpenSfxPlayed = false;
  private boltCloseSfxPlayed = false;
  public recoilKick = 0;
  private grappleFovBoost = 0;
  private recoilRecoveryPitch = 0;
  private sinceLastShot = 99;
  public screenShake = 0;
  public hitmarkerTimer = 0;
  public hitmarkerColor = '#fff';
  public damageFlash = 0;
  public inFireZone = false;
  public flashBlindTimer = 0;
  public channel: ActiveChannel | null = null;
  public bobPhase = 0;
  private stepTimer = 0;
  private lastCookSecTick = 6;
  private matchTime = 0;
  private prevPlayerPos: Vec3 = { x: 0, y: 0, z: 0 };

  // Training Range restock queue
  private respawnQueue: { template: LootItem; respawnAt: number }[] = [];

  // UI overlays
  public inventoryOpen = false;
  public mapOpen = false;
  public pauseOpen = false;
  public wheelMode: 'none' | 'throwable' | 'med' | 'utility' = 'none';
  public wheelHoverId: string | null = null;
  public pointerLocked = false;
  public toastMessage = '';
  private toastTimer = 0;
  public interactPrompt = '';
  public nearbyLoot: LootItem | null = null;

  public killFeed: KillFeedEntry[] = [];
  public floatingNumbers: FloatingDamageNumber[] = [];
  public recentGunshots: { x: number; z: number; time: number }[] = [];
  public stats: PlayerStats = { kills: 0, damage: 0, headshots: 0, distanceTraveled: 0, survivalTime: 0, rank: 1, won: false };

  private keys = new Set<string>();
  private mouse0 = false;
  private mouse2 = false;
  private lastRaf = 0;
  private rafId = 0;
  private simAccum = 0;
  private seq = 1;
  private anomalyTriggeredPhases = new Set<number>();
  public onUIUpdate?: () => void;
  public isRebindingKey = false;

  constructor(canvas: HTMLCanvasElement, espCanvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.espCanvas = espCanvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.02;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(76, window.innerWidth / window.innerHeight, 0.08, 4200);
    this.scene.add(this.camera);

    // Rich outdoor sky-dome PMREM environment for accurate PBR reflections on metal guns, scopes & vehicles
    try {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      const envScene = new THREE.Scene();
      const skySphere = new THREE.Mesh(
        new THREE.SphereGeometry(24, 16, 12),
        new THREE.MeshBasicMaterial({ color: '#8abfe8', side: THREE.BackSide })
      );
      const horizonBand = new THREE.Mesh(
        new THREE.CylinderGeometry(23, 23, 8, 16, 1, true),
        new THREE.MeshBasicMaterial({ color: '#dbeafe', side: THREE.BackSide })
      );
      const groundGlow = new THREE.Mesh(
        new THREE.PlaneGeometry(48, 48),
        new THREE.MeshBasicMaterial({ color: '#5b665c', side: THREE.DoubleSide })
      );
      groundGlow.rotation.x = -Math.PI / 2;
      groundGlow.position.y = -4;
      const sunOrb = new THREE.Mesh(
        new THREE.SphereGeometry(2.8, 12, 12),
        new THREE.MeshBasicMaterial({ color: '#fff7e0' })
      );
      sunOrb.position.set(12, 14, 10);
      envScene.add(skySphere, horizonBand, groundGlow, sunOrb);
      this.scene.environment = pmrem.fromScene(envScene).texture;
      pmrem.dispose();
    } catch {
      // gracefully ignore in software WebGL if unsupported
    }

    this.worldRenderer = new WorldRenderer(this.scene);
    this.charRenderer = new ViewmodelAndCharacterRenderer(this.scene, this.camera);
    this.espRenderer = new ESPRenderer(espCanvas);
    this.espRenderer.resize(window.innerWidth, window.innerHeight);

    // Async preload local CC0 PBR material library & rigged Soldier.glb without blocking first frame
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy?.() ?? 8;
    void pbrMaterials.preloadAll(maxAniso).then(() => this.onUIUpdate?.());
    void this.charRenderer.preloadSoldierModel().then(() => this.onUIUpdate?.());

    this.wireCheatCallbacks();
    this.bindEvents();

    this.loadWorld(MAPS.emerald_isle, false);
    this.startLoop();
  }

  private wireCheatCallbacks(): void {
    this.cheat.onTeleportCrosshair = () => {
      const dir = this.getLookDirection();
      const hit = this.collision.raycast(this.getEyePosition(), dir, 400);
      if (hit.hit) {
        this.teleportTo(hit.point.x, hit.point.z, hit.point.y + 0.6);
        this.showToast(`已瞬移至准星位置 (${Math.round(hit.distance)}m)`);
      } else {
        this.teleportTo(this.playerPos.x + dir.x * 120, this.playerPos.z + dir.z * 120);
        this.showToast('已向前方瞬移 120m');
      }
    };
    this.cheat.onSpawnWeapon = (weaponId: string) => {
      const w = WEAPONS[weaponId];
      if (!w) return;
      const sw = this.inventory.giveWeaponWithSwap(weaponId, true);
      if (sw.replacedWeaponId) this.spawnDroppedWeaponAtPlayer(sw.replacedWeaponId, sw.overflowAttachments);
      this.inventory.ammo[w.ammoType] += w.ammoType === '.50BMG' ? 30 : w.ammoType === '.300' ? 40 : 180;
      this.showToast(`已刷出满配 ${w.shortName} + 弹药`);
    };
    this.cheat.onGiveFullLv3 = () => {
      this.inventory.equipFullLv3AndRepair();
      this.hp = this.maxHp;
      this.boost = 100;
      this.showToast('已获得满配三级套 + 护甲修理装置 + 满状态');
    };
    this.cheat.onEquipActiveChip = (id: string) => {
      this.inventory.activeChip = id as ActiveChipId;
      this.innovation.chipCooldown = 0;
      this.showToast(`已装备主动芯片: ${ACTIVE_CHIPS[this.inventory.activeChip].name}`);
    };
    this.cheat.onEquipPassiveChip = (id: string) => {
      this.inventory.passiveChip = id as PassiveChipId;
      this.showToast(`已装备被动芯片: ${PASSIVE_CHIPS[this.inventory.passiveChip].name}`);
    };
    this.cheat.onCallAirdrop = () => {
      const fx = -Math.sin(this.yaw);
      const fz = -Math.cos(this.yaw);
      const crate = this.innovation.callAirdrop(this.playerPos.x + fx * 18, this.playerPos.z + fz * 18, this.worldData.loot, false);
      if (crate.state === 'landed') this.lootIndex.add(crate.lootItem);
      this.showToast('超级护卫空投正在前方空降！');
    };
    this.cheat.onForceShrinkZone = () => {
      this.zone.forceNextPhase();
      this.showToast(`已快进缩圈阶段 (Phase ${this.zone.phaseIndex + 1})`);
    };
    this.cheat.onToggleZonePause = (p: boolean) => {
      this.zone.paused = p;
      this.showToast(p ? '毒圈已暂停' : '毒圈恢复计时');
    };
    this.cheat.onToggleFreezeAI = (f: boolean) => {
      this.ai.frozen = f;
      this.showToast(f ? '所有 AI 已冻结' : 'AI 恢复行动');
    };
    this.cheat.onKillAllAI = () => {
      const killed = this.ai.killAll();
      for (const a of killed) {
        const box = this.ai.createDeathbox(a);
        this.worldData.loot.push(box);
        this.lootIndex.add(box);
      }
      this.stats.kills += killed.length;
      this.showToast(`已一键消灭 ${killed.length} 名 AI`);
      if (!this.mapConfig.isTrainingRange) this.checkVictory();
    };
    this.cheat.onTriggerAnomaly = (type: AnomalyType) => {
      if (type === 'NONE') {
        this.innovation.anomaly.type = 'NONE';
        this.showToast('已清除当前异象');
      } else {
        this.innovation.triggerAnomaly(type, this.playerPos.x, this.playerPos.z, this.matchTime, 150, 150);
        if (type === 'LOOT_RIFT') {
          const c = this.innovation.callAirdrop(this.playerPos.x + 8, this.playerPos.z - 8, this.worldData.loot, true);
          this.lootIndex.add(c.lootItem);
        }
        this.showToast(`已触发异象: ${ANOMALY_META[type].name}`);
      }
    };
    this.cheat.onHealFull = () => {
      this.hp = this.maxHp;
      this.boost = 100;
      this.showToast('已恢复满血满能量');
    };
    this.cheat.onSetWeather = (type: WeatherType) => {
      this.weather.setWeather(type, false);
      const spec = WEATHER_SPECS[type];
      this.showToast(`天气已切换为：${spec.icon} ${spec.name}（${spec.description}）`, 2.6);
      this.onUIUpdate?.();
    };
  }

  private loadWorld(config: MapConfig, spawnMatch: boolean): void {
    this.mapConfig = config;
    this.terrain = new TerrainHeightfield(config);
    this.collision = new SpatialCollision(this.terrain);
    const gen = new MapGenerator(config, this.terrain, this.collision);
    this.worldData = gen.generate();
    this.lootIndex.loadAll(this.worldData.loot);
    this.respawnQueue = [];

    this.ballistics = new BallisticsSystem(this.collision);
    this.throwables = new ThrowableSystem(this.collision);
    this.zone = new SafeZoneSystem(config.halfSize, !config.isTrainingRange, config.seed + 77);
    this.innovation = new InnovationSystem(this.collision);
    this.vehicles = new VehicleSystem(this.collision);
    this.vehicles.initFromSpawns(this.worldData.vehicleSpawns);
    this.weather.initForMap(config.id);
    this.ai = new AISystem(this.collision, this.ballistics, this.throwables, this.zone);
    this.ai.frozen = this.cheat.state.freezeAI;
    this.zone.paused = this.cheat.state.zonePaused;

    this.anomalyTriggeredPhases.clear();
    this.zone.onPhaseEnter = (p) => {
      if (p >= 2 && !this.anomalyTriggeredPhases.has(p) && !this.mapConfig.isTrainingRange) {
        this.anomalyTriggeredPhases.add(p);
        const types: AnomalyType[] = ['LOW_GRAVITY', 'EMP_SILENCE', 'LOOT_RIFT'];
        const chosen = types[p % types.length];
        const ang = Math.random() * Math.PI * 2;
        const dist = Math.random() * this.zone.safeRadius * 0.45;
        this.innovation.triggerAnomaly(chosen, this.zone.safeX + Math.cos(ang) * dist, this.zone.safeZ + Math.sin(ang) * dist, this.matchTime, 165, 130);
        this.showToast(`异象降临：${ANOMALY_META[chosen].name}！`);
      }
    };

    this.worldRenderer.buildWorld(config, this.terrain, this.worldData);

    if (spawnMatch) {
      this.hp = 100;
      this.boost = config.isTrainingRange ? 60 : 0;
      this.stance = 'stand';
      this.lean = 0;
      this.targetLean = 0;
      this.leanToggleState = 0;
      this.sprintToggled = false;
      this.playerAlive = true;
      this.inVehicleId = null;
      this.vehicleLookYawOffset = 0;
      this.isFreeLooking = false;
      this.freeLookYawOffset = 0;
      this.freeLookPitchOffset = 0;
      this.mapMarker = null;
      this.vaulting = false;
      this.channel = null;
      this.fireCooldown = 0;
      this.boltCycleRemaining = 0;
      this.boltCycleDuration = 0;
      this.boltCycleWeaponId = null;
      this.matchTime = 0;
      this.killFeed = [];
      this.floatingNumbers = [];
      this.recentGunshots = [];
      this.stats = { kills: 0, damage: 0, headshots: 0, distanceTraveled: 0, survivalTime: 0, rank: 1, won: false };
      this.inventoryOpen = false;
      this.mapOpen = false;
      this.pauseOpen = false;
      this.cheat.isOpen = false;
      this.wheelMode = 'none';
      this.nearbyLoot = null;
      this.interactPrompt = config.isTrainingRange ? '' : '[F] 跳伞';

      this.inventory.reset(config.isTrainingRange);

      if (config.isTrainingRange) {
        this.phase = 'playing';
        this.isFreefalling = false;
        this.isParachuting = false;
        this.playerPos = { x: 0, y: 0.2, z: 1.5 };
        this.yaw = 0; // Face North (-Z) toward Lv1/2/3 dummies & targets
        this.pitch = 0;
        this.showToast('靶场就绪：身后有全武器/全配件/芯片展示台（自动补货），前方有 Lv1-3 假人靶');
      } else {
        this.phase = 'plane';
        this.isFreefalling = false;
        this.isParachuting = false;
        const planePath = this.innovation.startMatchPlane(config.halfSize);
        this.playerPos = { x: this.innovation.plane.x, y: this.innovation.plane.y, z: this.innovation.plane.z };
        this.yaw = this.innovation.plane.yaw;
        this.pitch = -0.35;
        // ALL AI spawn INSIDE the transport plane & jump out staggered along the flight path!
        this.ai.spawnAll(config.aiCount, this.difficulty, config.halfSize, {
          startX: planePath.startX,
          startZ: planePath.startZ,
          endX: planePath.endX,
          endZ: planePath.endZ,
          y: planePath.y
        });
        this.showToast(`运输机已起飞 (${config.aiCount + 1}人同机)！按 [F] 随时跳伞`);
      }
      this.prevPlayerPos = { ...this.playerPos };
    } else {
      this.playerPos = { x: 0, y: 78, z: 260 };
      this.yaw = 0.2;
      this.pitch = -0.25;
    }
  }

  public startMatch(mapId: MapId = this.selectedMapId, diff: AIDifficulty = this.difficulty): void {
    this.audio.unlock();
    this.audio.volume = this.keybinds.settings.volume;
    this.selectedMapId = mapId;
    this.difficulty = diff;
    this.loadWorld(MAPS[mapId], true);
    this.requestPointerLock();
    this.onUIUpdate?.();
  }

  public backToLobby(): void {
    this.phase = 'lobby';
    this.inventoryOpen = false;
    this.mapOpen = false;
    this.pauseOpen = false;
    this.cheat.isOpen = false;
    this.wheelMode = 'none';
    this.isFreeLooking = false;
    this.freeLookYawOffset = 0;
    this.freeLookPitchOffset = 0;
    this.mapMarker = null;
    this.exitPointerLock();
    this.onUIUpdate?.();
  }

  public setMapMarker(x: number, z: number): void {
    const b = this.mapConfig.halfSize - 8;
    const mx = Math.max(-b, Math.min(b, x));
    const mz = Math.max(-b, Math.min(b, z));
    this.mapMarker = { x: mx, z: mz };
    const info = computeCompassMarkerOffset(this.playerPos, this.getCameraYaw(), this.mapMarker);
    this.audio.playBeep(880, 0.06, 0.16);
    this.showToast(`已标记战术点：${Math.round(info.markerBearingDeg)}° · ${Math.round(info.distance)}m`, 1.8);
    this.onUIUpdate?.();
  }

  public clearMapMarker(): void {
    if (!this.mapMarker) return;
    this.mapMarker = null;
    this.showToast('已清除战术标点', 1.2);
    this.onUIUpdate?.();
  }

  public teleportTo(x: number, z: number, overrideY?: number): void {
    const bound = this.mapConfig.halfSize - 12;
    const cx = Math.max(-bound, Math.min(bound, x));
    const cz = Math.max(-bound, Math.min(bound, z));
    const ty = overrideY !== undefined ? overrideY : this.terrain.getHeight(cx, cz) + 1.0;
    if (this.phase === 'plane') {
      this.phase = 'playing';
      this.isFreefalling = false;
      this.isParachuting = false;
    }
    this.inVehicleId = null;
    this.playerPos = { x: cx, y: ty, z: cz };
    this.playerVel = { x: 0, y: 0, z: 0 };
    this.collision.resolveCapsule(this.playerPos, 0.36, 1.75);
  }

  public showToast(msg: string, dur = 2.6): void {
    this.toastMessage = msg;
    this.toastTimer = dur;
  }

  public requestPointerLock(): void {
    if (this.phase === 'lobby' || this.phase === 'ended') return;
    if (this.inventoryOpen || this.mapOpen || this.pauseOpen || this.cheat.isOpen || this.wheelMode !== 'none') return;
    try {
      const res = this.canvas.requestPointerLock?.() as unknown as Promise<void> | undefined;
      if (res && typeof res.catch === 'function') {
        res.catch(() => {});
      }
    } catch {
      // ignore
    }
  }

  public exitPointerLock(): void {
    try {
      if (document.pointerLockElement) document.exitPointerLock?.();
    } catch {
      // ignore
    }
  }

  public toggleOverlay(which: 'inventory' | 'map' | 'pause' | 'cheat'): void {
    if (this.phase === 'lobby' || this.phase === 'ended') return;
    const wasOpen =
      (which === 'inventory' && this.inventoryOpen) ||
      (which === 'map' && this.mapOpen) ||
      (which === 'pause' && this.pauseOpen) ||
      (which === 'cheat' && this.cheat.isOpen);

    this.inventoryOpen = false;
    this.mapOpen = false;
    this.pauseOpen = false;
    this.cheat.isOpen = false;
    this.wheelMode = 'none';
    this.isFreeLooking = false;
    this.freeLookYawOffset = 0;
    this.freeLookPitchOffset = 0;

    if (!wasOpen) {
      if (which === 'inventory') this.inventoryOpen = true;
      if (which === 'map') this.mapOpen = true;
      if (which === 'pause') this.pauseOpen = true;
      if (which === 'cheat') this.cheat.isOpen = true;
      this.exitPointerLock();
    } else {
      this.requestPointerLock();
    }
    this.onUIUpdate?.();
  }

  // --- PUBG-Style Inventory & Ground Vicinity Helpers ---
  public getVicinityLoot(radius = 5.5): LootItem[] {
    return this.lootIndex.queryRadius(this.playerPos.x, this.playerPos.z, radius, false)
      .filter(l => l.kind !== 'deathbox' && l.kind !== 'airdrop' && Math.abs(l.position.y - this.playerPos.y) < 3.0);
  }

  public getNearbyContainers(): LootItem[] {
    return this.lootIndex.queryRadius(this.playerPos.x, this.playerPos.z, 5.8, false)
      .filter(l => (l.kind === 'deathbox' || l.kind === 'airdrop') && (l.lockedByDrones ?? 0) === 0);
  }

  private removeLootItemFromWorld(item: LootItem): void {
    this.lootIndex.remove(item.id);
    this.worldData.loot = this.worldData.loot.filter(l => l.id !== item.id);
    if (item.respawnTemplate) {
      this.respawnQueue.push({
        template: { ...item, position: { ...item.position } },
        respawnAt: this.matchTime + 2.5
      });
    }
  }

  public spawnDroppedWeaponAtPlayer(
    weaponId: string,
    overflowAttachments?: { kind: AttachmentKind; id: string }[]
  ): void {
    const down = this.collision.raycast(
      { x: this.playerPos.x, y: this.playerPos.y + 1.0, z: this.playerPos.z },
      { x: 0, y: -1, z: 0 },
      80
    );
    const groundY = down.hit ? down.point.y : this.terrain.getHeight(this.playerPos.x, this.playerPos.z);
    const pos = {
      x: this.playerPos.x + (Math.random() - 0.5) * 1.4,
      y: groundY + 0.06,
      z: this.playerPos.z + (Math.random() - 0.5) * 1.4
    };
    const dropped = createWeaponLoot(weaponId, pos, false);
    this.worldData.loot.push(dropped);
    this.lootIndex.add(dropped);
    if (overflowAttachments) {
      for (const att of overflowAttachments) {
        this.dropAttachmentToGround(att.kind, att.id as ScopeId | MuzzleId | GripId | MagId);
      }
    }
  }

  public dropWeaponSlotToGround(slot: 'primary' | 'secondary'): void {
    const res = this.inventory.dropWeaponSlot(slot);
    if (!res) return;
    this.spawnDroppedWeaponAtPlayer(res.weaponId, res.overflowAttachments);
    this.showToast(`已丢弃 ${WEAPONS[res.weaponId].shortName} 至地面（配件已入包）`, 1.5);
    this.onUIUpdate?.();
  }

  public dropStackFromBackpack(kind: 'ammo' | 'med' | 'throwable' | 'utility', key: string, amount?: number): void {
    const taken = this.inventory.dropStackItem(kind, key, amount);
    if (taken <= 0) return;
    const down = this.collision.raycast(
      { x: this.playerPos.x, y: this.playerPos.y + 1.0, z: this.playerPos.z },
      { x: 0, y: -1, z: 0 },
      80
    );
    const groundY = down.hit ? down.point.y : this.terrain.getHeight(this.playerPos.x, this.playerPos.z);
    const pos = {
      x: this.playerPos.x + (Math.random() - 0.5) * 1.5,
      y: groundY + 0.06,
      z: this.playerPos.z + (Math.random() - 0.5) * 1.5
    };
    let item: LootItem;
    if (kind === 'ammo') {
      item = { id: nextLootId('drop'), kind: 'ammo', label: `${key} 弹药`, subLabel: `×${taken}`, position: pos, color: AMMO_DISPLAY[key as keyof typeof AMMO_DISPLAY]?.color ?? '#22c55e', rarity: 'common', ammoType: key as any, amount: taken };
    } else if (kind === 'med') {
      const m = MEDS[key as MedId];
      item = { id: nextLootId('drop'), kind: 'med', label: m.name, subLabel: `×${taken}`, position: pos, color: m.color, rarity: 'common', medId: key as MedId, amount: taken };
    } else if (kind === 'throwable') {
      const t = THROWABLES[key as ThrowableId];
      item = { id: nextLootId('drop'), kind: 'throwable', label: t.name, subLabel: `×${taken}`, position: pos, color: t.color, rarity: 'common', throwableId: key as ThrowableId, amount: taken };
    } else {
      const u = UTILITIES[key as UtilityId];
      item = { id: nextLootId('drop'), kind: 'utility', label: u.name, subLabel: `×${taken}`, position: pos, color: u.color, rarity: 'rare', utilityId: key as UtilityId, amount: taken };
    }
    this.worldData.loot.push(item);
    this.lootIndex.add(item);
    this.showToast(`已丢弃 ${item.label} ×${taken}`, 1.2);
    this.onUIUpdate?.();
  }

  private getPlayerDropPosition(spread = 1.5): Vec3 {
    const down = this.collision.raycast(
      { x: this.playerPos.x, y: this.playerPos.y + 1.0, z: this.playerPos.z },
      { x: 0, y: -1, z: 0 },
      80
    );
    const groundY = down.hit ? down.point.y : this.terrain.getHeight(this.playerPos.x, this.playerPos.z);
    return {
      x: this.playerPos.x + (Math.random() - 0.5) * spread,
      y: groundY + 0.06,
      z: this.playerPos.z + (Math.random() - 0.5) * spread
    };
  }

  public spawnDroppedGearAtPlayer(gear: DroppedGearInfo): LootItem {
    const pos = this.getPlayerDropPosition(1.6);
    const rarity: LootItem['rarity'] = gear.tier === 3 ? 'epic' : gear.tier === 2 ? 'rare' : 'common';
    const color = gear.tier === 3 ? '#f59e0b' : gear.tier === 2 ? '#38bdf8' : '#94a3b8';
    let item: LootItem;
    if (gear.kind === 'helmet') {
      const spec = HELMETS[gear.tier];
      const dur = Math.max(1, Math.min(spec.maxDurability, gear.durability ?? spec.maxDurability));
      item = {
        id: nextLootId('hlm_drop'), kind: 'helmet', label: spec.name,
        subLabel: `耐久 ${Math.round(dur)}/${spec.maxDurability}`,
        position: pos, color, rarity, tier: gear.tier, durability: Math.round(dur)
      };
    } else if (gear.kind === 'vest') {
      const spec = VESTS[gear.tier];
      const dur = Math.max(1, Math.min(spec.maxDurability, gear.durability ?? spec.maxDurability));
      item = {
        id: nextLootId('vst_drop'), kind: 'vest', label: spec.name,
        subLabel: `耐久 ${Math.round(dur)}/${spec.maxDurability}`,
        position: pos, color, rarity, tier: gear.tier, durability: Math.round(dur)
      };
    } else {
      item = {
        id: nextLootId('bag_drop'), kind: 'backpack', label: `${gear.tier}级背包`,
        position: pos, color, rarity, tier: gear.tier
      };
    }
    this.worldData.loot.push(item);
    this.lootIndex.add(item);
    return item;
  }

  public spawnOverflowDropsAtPlayer(drops: OverflowDropEntry[]): void {
    for (const d of drops) {
      if (d.kind === 'scope' || d.kind === 'muzzle' || d.kind === 'grip' || d.kind === 'mag') {
        this.dropAttachmentToGround(d.kind, d.id as ScopeId | MuzzleId | GripId | MagId, true);
      } else {
        const amt = d.amount ?? 1;
        const pos = this.getPlayerDropPosition(2.0);
        let item: LootItem;
        if (d.kind === 'ammo') {
          item = { id: nextLootId('ovf'), kind: 'ammo', label: `${d.id} 弹药`, subLabel: `×${amt}`, position: pos, color: AMMO_DISPLAY[d.id as keyof typeof AMMO_DISPLAY]?.color ?? '#22c55e', rarity: 'common', ammoType: d.id as any, amount: amt };
        } else if (d.kind === 'med') {
          const m = MEDS[d.id as MedId];
          item = { id: nextLootId('ovf'), kind: 'med', label: m.name, subLabel: `×${amt}`, position: pos, color: m.color, rarity: 'common', medId: d.id as MedId, amount: amt };
        } else if (d.kind === 'throwable') {
          const t = THROWABLES[d.id as ThrowableId];
          item = { id: nextLootId('ovf'), kind: 'throwable', label: t.name, subLabel: `×${amt}`, position: pos, color: t.color, rarity: 'common', throwableId: d.id as ThrowableId, amount: amt };
        } else {
          const u = UTILITIES[d.id as UtilityId];
          item = { id: nextLootId('ovf'), kind: 'utility', label: u.name, subLabel: `×${amt}`, position: pos, color: u.color, rarity: 'rare', utilityId: d.id as UtilityId, amount: amt };
        }
        this.worldData.loot.push(item);
        this.lootIndex.add(item);
      }
    }
  }

  public dropGearSlotToGround(slot: GearSlot): void {
    const res = this.inventory.dropGearSlot(slot);
    if (!res) return;
    const droppedItem = this.spawnDroppedGearAtPlayer(res.dropped);
    if (res.overflowDrops.length > 0) this.spawnOverflowDropsAtPlayer(res.overflowDrops);
    const extraMsg = res.overflowDrops.length > 0 ? `（超重已自动掉落 ${res.overflowDrops.length} 项物资）` : '';
    this.showToast(`已丢弃 ${droppedItem.label} 至地面${extraMsg}`, 1.8);
    this.onUIUpdate?.();
  }

  public pickupGroundLootById(itemId: string, targetSlot?: 'primary' | 'secondary', halfStack = false, forceSwap = false): boolean {
    const item = this.lootIndex.get(itemId);
    if (!item) return false;
    if (targetSlot && (item.kind === 'scope' || item.kind === 'muzzle' || item.kind === 'grip' || item.kind === 'mag')) {
      const w = targetSlot === 'primary' ? this.inventory.primary : this.inventory.secondary;
      if (w) {
        if (item.kind === 'scope' && item.scopeId) {
          if (w.attachments.scope !== 'iron') this.inventory.spareScopes.push(w.attachments.scope);
          w.attachments.scope = item.scopeId;
          w.scopeZoom = SCOPES[item.scopeId].defaultZoom;
        } else if (item.kind === 'muzzle' && item.muzzleId) {
          if (w.attachments.muzzle !== 'none') this.inventory.spareMuzzles.push(w.attachments.muzzle);
          w.attachments.muzzle = item.muzzleId;
        } else if (item.kind === 'grip' && item.gripId) {
          if (w.attachments.grip !== 'none') this.inventory.spareGrips.push(w.attachments.grip);
          w.attachments.grip = item.gripId;
        } else if (item.kind === 'mag' && item.magId) {
          if (w.attachments.mag !== 'none') this.inventory.spareMags.push(w.attachments.mag);
          w.attachments.mag = item.magId;
        }
        this.removeLootItemFromWorld(item);
        this.audio.playBeep(780, 0.05, 0.14);
        this.showToast(`已装至 ${targetSlot === 'primary' ? '主枪' : '副枪'}: ${item.label}`, 1.4);
        this.onUIUpdate?.();
        return true;
      }
    }
    if (targetSlot && item.kind === 'weapon' && item.weaponId) {
      const sw = this.inventory.giveWeaponWithSwap(item.weaponId, false, targetSlot);
      this.removeLootItemFromWorld(item);
      if (sw.replacedWeaponId) this.spawnDroppedWeaponAtPlayer(sw.replacedWeaponId, sw.overflowAttachments);
      this.audio.playBeep(780, 0.05, 0.14);
      this.showToast(`已装备至${targetSlot === 'primary' ? '主枪' : '副枪'}: ${item.label}`, 1.4);
      this.onUIUpdate?.();
      return true;
    }

    const isStackable = item.kind === 'ammo' || item.kind === 'med' || item.kind === 'throwable' || item.kind === 'utility';
    const maxAmt = halfStack && isStackable && (item.amount ?? 1) > 1
      ? Math.max(1, Math.floor((item.amount ?? 1) / 2))
      : undefined;
    const res = this.inventory.pickupLoot(item, maxAmt, forceSwap);
    if (res.success) {
      if (res.replacedWeaponId) this.spawnDroppedWeaponAtPlayer(res.replacedWeaponId, res.overflowAttachments);
      if (res.replacedGear) this.spawnDroppedGearAtPlayer(res.replacedGear);
      if (res.overflowDrops && res.overflowDrops.length > 0) this.spawnOverflowDropsAtPlayer(res.overflowDrops);
      if (res.partialAmount !== undefined && item.amount !== undefined && res.partialAmount < item.amount) {
        item.amount -= res.partialAmount;
        item.subLabel = `×${item.amount}`;
      } else {
        this.removeLootItemFromWorld(item);
      }
      this.audio.playBeep(780, 0.05, 0.14);
      this.showToast(res.message, 1.5);
      this.onUIUpdate?.();
      return true;
    }
    if (res.message) this.showToast(res.message, 1.3);
    return false;
  }

  public dropAttachmentToGround(kind: AttachmentKind, id: ScopeId | MuzzleId | GripId | MagId, silent = false): void {
    const pos = this.getPlayerDropPosition(1.5);
    const item: LootItem = kind === 'scope'
      ? { id: nextLootId('drop'), kind: 'scope', label: SCOPES[id as ScopeId].name, position: pos, color: '#38bdf8', rarity: id === 'scope8x' ? 'epic' : 'rare', scopeId: id as ScopeId }
      : kind === 'muzzle'
      ? { id: nextLootId('drop'), kind: 'muzzle', label: MUZZLES[id as MuzzleId].name, position: pos, color: '#94a3b8', rarity: 'rare', muzzleId: id as MuzzleId }
      : kind === 'grip'
      ? { id: nextLootId('drop'), kind: 'grip', label: GRIPS[id as GripId].name, position: pos, color: '#34d399', rarity: 'rare', gripId: id as GripId }
      : { id: nextLootId('drop'), kind: 'mag', label: MAGS[id as MagId].name, position: pos, color: '#a3e635', rarity: id === 'ext_quick_mag' ? 'epic' : 'rare', magId: id as MagId };
    this.worldData.loot.push(item);
    this.lootIndex.add(item);
    if (!silent) {
      this.showToast(`已丢弃 ${item.label}`, 1.2);
      this.onUIUpdate?.();
    }
  }

  public dropSpareAttachment(kind: AttachmentKind, id: string): void {
    if (kind === 'scope') {
      const idx = this.inventory.spareScopes.indexOf(id as ScopeId);
      if (idx !== -1) { this.inventory.spareScopes.splice(idx, 1); this.dropAttachmentToGround('scope', id as ScopeId); }
    } else if (kind === 'muzzle') {
      const idx = this.inventory.spareMuzzles.indexOf(id as MuzzleId);
      if (idx !== -1) { this.inventory.spareMuzzles.splice(idx, 1); this.dropAttachmentToGround('muzzle', id as MuzzleId); }
    } else if (kind === 'grip') {
      const idx = this.inventory.spareGrips.indexOf(id as GripId);
      if (idx !== -1) { this.inventory.spareGrips.splice(idx, 1); this.dropAttachmentToGround('grip', id as GripId); }
    } else {
      const idx = this.inventory.spareMags.indexOf(id as MagId);
      if (idx !== -1) { this.inventory.spareMags.splice(idx, 1); this.dropAttachmentToGround('mag', id as MagId); }
    }
  }

  public lootFromContainer(containerId: string, itemId: string, targetSlot?: 'primary' | 'secondary', halfStack = false, forceSwap = false): void {
    const container = this.lootIndex.get(containerId) ?? this.worldData.loot.find(l => l.id === containerId);
    if (!container || !container.contents) return;
    const item = container.contents.find(c => c.id === itemId);
    if (!item) return;

    // Support direct drag from deathbox/airdrop into Weapon [1] or [2] slot!
    if (targetSlot && item.kind === 'weapon' && item.weaponId) {
      const sw = this.inventory.giveWeaponWithSwap(item.weaponId, false, targetSlot);
      if (sw.replacedWeaponId) this.spawnDroppedWeaponAtPlayer(sw.replacedWeaponId, sw.overflowAttachments);
      container.contents = container.contents.filter(c => c.id !== itemId);
      this.audio.playBeep(780, 0.05, 0.14);
      this.showToast(`已从箱内换装至${targetSlot === 'primary' ? '主枪' : '副枪'}: ${item.label}`, 1.4);
      if (container.contents.length === 0) {
        this.lootIndex.remove(container.id);
        this.worldData.loot = this.worldData.loot.filter(l => l.id !== containerId);
      }
      this.onUIUpdate?.();
      return;
    }
    if (targetSlot && (item.kind === 'scope' || item.kind === 'muzzle' || item.kind === 'grip' || item.kind === 'mag')) {
      const w = targetSlot === 'primary' ? this.inventory.primary : this.inventory.secondary;
      if (w) {
        if (item.kind === 'scope' && item.scopeId) {
          if (w.attachments.scope !== 'iron') this.inventory.spareScopes.push(w.attachments.scope);
          w.attachments.scope = item.scopeId;
          w.scopeZoom = SCOPES[item.scopeId].defaultZoom;
        } else if (item.kind === 'muzzle' && item.muzzleId) {
          if (w.attachments.muzzle !== 'none') this.inventory.spareMuzzles.push(w.attachments.muzzle);
          w.attachments.muzzle = item.muzzleId;
        } else if (item.kind === 'grip' && item.gripId) {
          if (w.attachments.grip !== 'none') this.inventory.spareGrips.push(w.attachments.grip);
          w.attachments.grip = item.gripId;
        } else if (item.kind === 'mag' && item.magId) {
          if (w.attachments.mag !== 'none') this.inventory.spareMags.push(w.attachments.mag);
          w.attachments.mag = item.magId;
        }
        container.contents = container.contents.filter(c => c.id !== itemId);
        this.audio.playBeep(780, 0.05, 0.14);
        this.showToast(`已装至${targetSlot === 'primary' ? '主枪' : '副枪'}: ${item.label}`, 1.4);
        if (container.contents.length === 0) {
          this.lootIndex.remove(container.id);
          this.worldData.loot = this.worldData.loot.filter(l => l.id !== containerId);
        }
        this.onUIUpdate?.();
        return;
      }
    }

    const isStackable = item.kind === 'ammo' || item.kind === 'med' || item.kind === 'throwable' || item.kind === 'utility';
    const maxAmt = halfStack && isStackable && (item.amount ?? 1) > 1
      ? Math.max(1, Math.floor((item.amount ?? 1) / 2))
      : undefined;
    const res = this.inventory.pickupLoot(item, maxAmt, forceSwap);
    if (res.success) {
      if (res.replacedWeaponId) this.spawnDroppedWeaponAtPlayer(res.replacedWeaponId, res.overflowAttachments);
      if (res.replacedGear) this.spawnDroppedGearAtPlayer(res.replacedGear);
      if (res.overflowDrops && res.overflowDrops.length > 0) this.spawnOverflowDropsAtPlayer(res.overflowDrops);
      if (res.partialAmount !== undefined && item.amount !== undefined && res.partialAmount < item.amount) {
        item.amount -= res.partialAmount;
        item.subLabel = `×${item.amount}`;
      } else {
        container.contents = container.contents.filter(c => c.id !== itemId);
      }
      this.showToast(res.message, 1.4);
      this.audio.playBeep(780, 0.05, 0.14);
      if (container.contents.length === 0) {
        this.lootIndex.remove(container.id);
        this.worldData.loot = this.worldData.loot.filter(l => l.id !== containerId);
      }
      this.onUIUpdate?.();
    } else if (res.message) {
      this.showToast(res.message, 1.4);
    }
  }

  private getEyeHeight(): number {
    return this.stance === 'prone' ? 0.45 : this.stance === 'crouch' ? 1.12 : 1.66;
  }

  public getEyePosition(): Vec3 {
    const rx = Math.cos(this.yaw);
    const rz = -Math.sin(this.yaw);
    return {
      x: this.playerPos.x + rx * this.lean * 0.46,
      y: this.playerPos.y + this.getEyeHeight(),
      z: this.playerPos.z + rz * this.lean * 0.46
    };
  }

  public getLookDirection(): Vec3 {
    const cp = Math.cos(this.pitch);
    return {
      x: -Math.sin(this.yaw) * cp,
      y: Math.sin(this.pitch),
      z: -Math.cos(this.yaw) * cp
    };
  }

  public getCameraYaw(): number {
    if (this.inVehicleId) {
      const vh = this.vehicles.vehicles.find(v => v.id === this.inVehicleId && v.alive);
      if (vh) return vh.yaw + this.vehicleLookYawOffset;
    }
    return this.yaw + this.freeLookYawOffset;
  }

  public getCameraPitch(): number {
    return Math.max(-1.46, Math.min(1.46, this.pitch + this.freeLookPitchOffset));
  }

  private bindEvents(): void {
    window.addEventListener('blur', () => {
      this.keys.clear();
      this.mouse0 = false;
      this.mouse2 = false;
      this.isFreeLooking = false;
    });

    window.addEventListener('resize', () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
      this.espRenderer.resize(w, h);
    });

    document.addEventListener('pointerlockchange', () => {
      this.pointerLocked = document.pointerLockElement === this.canvas;
      this.onUIUpdate?.();
    });

    window.addEventListener('mousemove', (e) => {
      if (!this.pointerLocked || this.phase === 'lobby' || this.phase === 'ended') return;
      if (this.inventoryOpen || this.mapOpen || this.pauseOpen || this.cheat.isOpen || this.wheelMode !== 'none') return;
      const sens = (this.isAds ? this.keybinds.settings.mouseSensitivity * this.keybinds.settings.adsSensitivity : this.keybinds.settings.mouseSensitivity) * 0.0022;
      if (this.inVehicleId !== null) {
        if (this.cameraMode === 'fpp') {
          this.vehicleLookYawOffset = Math.max(-1.45, Math.min(1.45, this.vehicleLookYawOffset - e.movementX * sens));
          this.pitch = Math.max(-0.38, Math.min(0.55, this.pitch - e.movementY * sens));
        } else {
          this.vehicleLookYawOffset -= e.movementX * sens;
          this.pitch = Math.max(-0.9, Math.min(0.55, this.pitch - e.movementY * sens));
        }
      } else if (this.isFreeLooking) {
        const allowFullOrbit = this.cameraMode === 'tpp' || this.phase === 'plane' || this.isFreefalling || this.isParachuting;
        this.freeLookYawOffset -= e.movementX * sens;
        if (!allowFullOrbit) {
          this.freeLookYawOffset = Math.max(-2.18, Math.min(2.18, this.freeLookYawOffset));
        }
        const nextPitch = Math.max(-1.38, Math.min(1.38, this.pitch + this.freeLookPitchOffset - e.movementY * sens));
        this.freeLookPitchOffset = nextPitch - this.pitch;
      } else {
        this.yaw -= e.movementX * sens;
        this.pitch = Math.max(-1.46, Math.min(1.46, this.pitch - e.movementY * sens));
      }
    });

    window.addEventListener('contextmenu', (e) => {
      if (this.phase !== 'lobby') e.preventDefault();
    });

    // Smooth linear wheel zoom for 4x (1-4x), 6x (3-6x), 8x (4-8x) while ADS!
    window.addEventListener('wheel', (e) => {
      if (this.phase !== 'playing' || !this.isAds) return;
      if (this.inventoryOpen || this.mapOpen || this.pauseOpen || this.cheat.isOpen || this.wheelMode !== 'none') return;
      const inst = this.inventory.getActiveWeapon();
      if (!inst) return;
      const sc = SCOPES[inst.attachments.scope];
      if (sc.minZoom === undefined || sc.maxZoom === undefined) return;
      e.preventDefault();
      const cur = inst.scopeZoom ?? sc.defaultZoom;
      const step = sc.zoomStep ?? 0.25;
      const next = Math.max(sc.minZoom, Math.min(sc.maxZoom, cur + (e.deltaY < 0 ? step : -step)));
      inst.scopeZoom = Math.round(next * 100) / 100;
    }, { passive: false });

    window.addEventListener('mousedown', (e) => {
      if (this.phase === 'lobby' || this.phase === 'ended') return;
      const target = e.target as HTMLElement;
      if (target && target.closest('#ui-root') && !target.classList.contains('click-catch')) return;
      if (this.inventoryOpen || this.mapOpen || this.pauseOpen || this.cheat.isOpen || this.wheelMode !== 'none') return;

      this.audio.unlock();
      if (!this.pointerLocked) this.requestPointerLock();

      if (e.button === 0) {
        this.mouse0 = true;
        if (this.inventory.handSlot === 'throwable' && this.phase === 'playing') {
          const tId = this.inventory.selectedThrowable;
          if (this.inventory.throwables[tId] > 0 && !this.throwables.isAiming) {
            this.throwables.startAim(tId);
            this.lastCookSecTick = 6;
          }
        }
      } else if (e.button === 1) {
        if (this.keybinds.matches('freeLook', 'Mouse1')) e.preventDefault();
        this.keys.add('Mouse1');
      } else if (e.button === 2) {
        this.mouse2 = true;
        if (this.throwables.isAiming) {
          const low = this.throwables.toggleThrowMode();
          this.showToast(low ? '已切换：低抛 (滚雷)' : '已切换：高抛 (远投)', 1.2);
        }
      }
    });

    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) {
        this.mouse0 = false;
        if (this.throwables.isAiming && this.phase === 'playing') this.executeThrowRelease();
      } else if (e.button === 1) {
        this.keys.delete('Mouse1');
      } else if (e.button === 2) {
        this.mouse2 = false;
      }
    });

    window.addEventListener('keydown', (e) => {
      if (this.isRebindingKey || this.phase === 'lobby' || this.phase === 'ended') return;
      const code = e.code;

      if (
        code === 'Tab' || code === 'ControlLeft' || code === 'Space' ||
        code === 'AltLeft' || code === 'AltRight' || this.keybinds.matches('freeLook', code)
      ) {
        if (this.phase === 'playing' || this.phase === 'plane') e.preventDefault();
      }

      const isRepeat = e.repeat;
      this.keys.add(code);

      if (this.keybinds.matches('cheatMenu', code) && !isRepeat) {
        e.preventDefault();
        this.toggleOverlay('cheat');
        return;
      }
      if (this.keybinds.matches('inventory', code) && !isRepeat) {
        e.preventDefault();
        this.toggleOverlay('inventory');
        return;
      }
      if (this.keybinds.matches('map', code) && !isRepeat) {
        this.toggleOverlay('map');
        return;
      }
      if (this.keybinds.matches('pause', code) && !isRepeat) {
        this.toggleOverlay('pause');
        return;
      }

      if (this.inventoryOpen || this.mapOpen || this.pauseOpen || this.cheat.isOpen || isRepeat) return;

      // Sprint Toggle Mode!
      if (this.keybinds.matches('sprint', code) && this.keybinds.settings.sprintToggle) {
        this.sprintToggled = !this.sprintToggled;
        return;
      }

      if (this.keybinds.matches('toggleCamera', code)) {
        this.cameraMode = this.cameraMode === 'fpp' ? 'tpp' : 'fpp';
        this.showToast(this.cameraMode === 'fpp' ? '第一人称视角 (FPP)' : '第三人称视角 (TPP)', 1.2);
      } else if (this.keybinds.matches('crouch', code) && this.phase === 'playing' && !this.inVehicleId) {
        this.sprintToggled = false;
        if (this.stance === 'crouch') {
          if (this.collision.hasHeadClearance(this.playerPos, 1.78)) this.stance = 'stand';
        } else if (this.stance === 'prone') {
          if (this.collision.hasHeadClearance(this.playerPos, 1.25)) this.stance = 'crouch';
        } else {
          this.stance = 'crouch';
        }
      } else if (this.keybinds.matches('prone', code) && this.phase === 'playing' && !this.inVehicleId) {
        this.sprintToggled = false;
        if (this.stance === 'prone') {
          if (this.collision.hasHeadClearance(this.playerPos, 1.78)) this.stance = 'stand';
        } else {
          this.stance = 'prone';
        }
      } else if (this.keybinds.matches('leanLeft', code) && this.keybinds.settings.leanToggle) {
        this.leanToggleState = this.leanToggleState === -1 ? 0 : -1;
      } else if (this.keybinds.matches('leanRight', code) && this.keybinds.settings.leanToggle) {
        this.leanToggleState = this.leanToggleState === 1 ? 0 : 1;
      } else if (this.keybinds.matches('jumpVault', code) && this.phase === 'playing' && !this.inVehicleId) {
        this.tryJumpOrVault();
      } else if (this.keybinds.matches('slotPrimary', code)) {
        if (this.inventory.primary) { this.inventory.handSlot = 'primary'; this.inventory.previousWeaponSlot = 'primary'; this.channel = null; }
      } else if (this.keybinds.matches('slotSecondary', code)) {
        if (this.inventory.secondary) { this.inventory.handSlot = 'secondary'; this.inventory.previousWeaponSlot = 'secondary'; this.channel = null; }
      } else if (this.keybinds.matches('slotUnarmed', code)) {
        this.inventory.handSlot = 'unarmed'; this.channel = null;
      } else if (this.keybinds.matches('slotMed', code)) {
        this.wheelHoverId = null; this.wheelMode = 'med'; this.exitPointerLock(); this.onUIUpdate?.();
      } else if (this.keybinds.matches('throwableWheel', code)) {
        this.wheelHoverId = null; this.wheelMode = 'throwable'; this.exitPointerLock(); this.onUIUpdate?.();
      } else if (this.keybinds.matches('slotUtility', code)) {
        this.wheelHoverId = null; this.wheelMode = 'utility'; this.exitPointerLock(); this.onUIUpdate?.();
      } else if (this.keybinds.matches('reloadOrPin', code) && this.phase === 'playing') {
        if (this.throwables.isAiming) {
          if (this.throwables.pullPin()) {
            this.audio.playPinPull();
            this.lastCookSecTick = 5;
            this.showToast('已拉环！5 秒后爆炸！', 1.6);
          }
        } else {
          this.startReload();
        }
      } else if (this.keybinds.matches('fireMode', code)) {
        this.cycleFireMode();
      } else if (this.keybinds.matches('activeChip', code) && this.phase === 'playing') {
        const res = this.innovation.activateChip(
          this.inventory.activeChip,
          this.playerPos,
          this.getEyePosition(),
          this.getLookDirection(),
          this.yaw,
          this.matchTime,
          this.cheat.state.unlimitedBoostAndCooldown
        );
        if (res.ok) this.audio.playChipActivate();
        this.showToast(res.message, 1.8);
      } else if (this.keybinds.matches('interact', code)) {
        this.handleInteract();
      }
    });

    window.addEventListener('keyup', (e) => {
      const code = e.code;
      if (
        (this.phase === 'playing' || this.phase === 'plane') &&
        (code === 'AltLeft' || code === 'AltRight' || this.keybinds.matches('freeLook', code))
      ) {
        e.preventDefault();
      }
      this.keys.delete(code);

      if (this.wheelMode !== 'none') {
        if (this.keybinds.matches('slotMed', code) && this.wheelMode === 'med') {
          if (this.wheelHoverId) this.inventory.selectedMed = this.wheelHoverId as MedId;
          this.wheelHoverId = null; this.wheelMode = 'none'; this.useSelectedMed(); this.requestPointerLock(); this.onUIUpdate?.();
        } else if (this.keybinds.matches('throwableWheel', code) && this.wheelMode === 'throwable') {
          if (this.wheelHoverId) this.inventory.selectedThrowable = this.wheelHoverId as ThrowableId;
          this.wheelHoverId = null; this.wheelMode = 'none'; this.equipSelectedThrowable(); this.requestPointerLock(); this.onUIUpdate?.();
        } else if (this.keybinds.matches('slotUtility', code) && this.wheelMode === 'utility') {
          if (this.wheelHoverId) this.inventory.selectedUtility = this.wheelHoverId as UtilityId;
          this.wheelHoverId = null; this.wheelMode = 'none'; this.useSelectedUtility(); this.requestPointerLock(); this.onUIUpdate?.();
        }
      }
    });
  }

  public selectMedAndUse(medId: MedId): void {
    this.inventory.selectedMed = medId; this.wheelMode = 'none'; this.useSelectedMed(); this.requestPointerLock(); this.onUIUpdate?.();
  }
  public selectThrowableAndEquip(tid: ThrowableId): void {
    this.inventory.selectedThrowable = tid; this.wheelMode = 'none'; this.equipSelectedThrowable(); this.requestPointerLock(); this.onUIUpdate?.();
  }
  public selectUtilityAndUse(uid: UtilityId): void {
    this.inventory.selectedUtility = uid; this.wheelMode = 'none'; this.useSelectedUtility(); this.requestPointerLock(); this.onUIUpdate?.();
  }

  private equipSelectedThrowable(): void {
    const tid = this.inventory.selectedThrowable;
    if (this.inventory.throwables[tid] > 0) {
      this.inventory.handSlot = 'throwable';
      this.showToast(`手持 ${THROWABLES[tid].name} (左键瞄准 · 按 R 拉环5秒)`, 2.0);
    } else this.showToast(`没有 ${THROWABLES[tid].name}`, 1.2);
  }
  private useSelectedMed(): void {
    // Non-interruptible by pressing 4 again! Switch weapons to cancel.
    if (this.channel?.kind === 'med') return;
    const medId = this.inventory.selectedMed;
    if (this.inventory.meds[medId] <= 0) { this.showToast(`没有 ${MEDS[medId].name}`, 1.2); return; }
    const spec = MEDS[medId];
    this.channel = { kind: 'med', label: `正在使用 ${spec.name}...`, elapsed: 0, duration: spec.useTime, medId };
  }
  private useSelectedUtility(): void {
    if (this.channel?.kind === 'utility') return;
    const uid = this.inventory.selectedUtility;
    if (this.inventory.utilities[uid] <= 0) { this.showToast(`没有 ${UTILITIES[uid].name}`, 1.2); return; }
    const check = this.inventory.canUseArmorRepair(uid);
    if (!check.ok) {
      this.showToast(check.reason ?? '当前护甲耐久已满，无需修理！', 1.8);
      return;
    }
    const spec = UTILITIES[uid];
    this.channel = { kind: 'utility', label: `正在使用 ${spec.name}...`, elapsed: 0, duration: spec.useTime, utilityId: uid };
  }
  private startReload(): void {
    // Non-interruptible by pressing R again! Switch weapons to cancel.
    if (this.channel?.kind === 'reload') return;
    const inst = this.inventory.getActiveWeapon();
    if (!inst) return;
    const spec = WEAPONS[inst.weaponId];
    const maxMag = this.inventory.getMaxMagSize(inst);
    if (inst.ammoInMag >= maxMag) return;
    if (!this.cheat.state.infiniteAmmo && this.inventory.ammo[spec.ammoType] <= 0) {
      this.showToast(`缺少 ${spec.ammoType} 弹药`, 1.2);
      return;
    }
    const reloadDur = spec.reloadTime * this.inventory.getReloadMult(inst);
    this.channel = { kind: 'reload', label: `换弹 ${spec.shortName}...`, elapsed: 0, duration: reloadDur };
    this.audio.playReload(spec.category);
  }
  private cycleFireMode(): void {
    const inst = this.inventory.getActiveWeapon();
    if (!inst) return;
    const spec = WEAPONS[inst.weaponId];
    if (spec.altRpm) {
      inst.altRpmActive = !inst.altRpmActive;
      this.showToast(`${spec.shortName} 射速切换: ${inst.altRpmActive ? spec.altRpm : spec.rpm} RPM`, 1.4);
      return;
    }
    if (spec.fireModes.length <= 1) return;
    const i = spec.fireModes.indexOf(inst.fireMode);
    inst.fireMode = spec.fireModes[(i + 1) % spec.fireModes.length];
    this.showToast(`开火模式: ${inst.fireMode}`, 1.2);
  }

  private handleInteract(): void {
    if (this.phase === 'plane') {
      this.phase = 'playing';
      this.isFreefalling = true;
      this.isParachuting = false;
      this.playerPos = { x: this.innovation.plane.x, y: this.innovation.plane.y - 4, z: this.innovation.plane.z };
      this.showToast('已跳出机舱！自由落体中 (低空自动开伞或按 F 提前开伞)', 2.4);
      return;
    }
    if (this.isFreefalling) {
      this.isFreefalling = false;
      this.isParachuting = true;
      this.audio.playChipActivate();
      this.showToast('已提前打开降落伞！W/S 控速滑翔', 1.6);
      return;
    }

    if (this.inVehicleId) {
      const v = this.vehicles.vehicles.find(vh => vh.id === this.inVehicleId);
      if (v) {
        v.driverId = null;
        this.playerPos = { x: v.x + Math.cos(v.yaw) * 2.4, y: v.y + 0.3, z: v.z - Math.sin(v.yaw) * 2.4 };
        this.collision.resolveCapsule(this.playerPos, 0.36, 1.75);
      }
      this.inVehicleId = null;
      this.vehicleLookYawOffset = 0;
      this.showToast('已下车', 1.0);
      return;
    }

    const nv = this.vehicles.findNearest(this.playerPos, 4.8);
    if (nv) {
      nv.driverId = 'player';
      this.inVehicleId = nv.id;
      this.vehicleLookYawOffset = 0;
      this.pitch = -0.05;
      this.stance = 'stand';
      this.sprintToggled = false;
      this.showToast(`驾驶 ${nv.type === 'jeep' ? '越野吉普' : '高速摩托'} · V 切第一/第三视角 · F 下车`, 2.4);
      return;
    }

    if (this.nearbyLoot) {
      const item = this.nearbyLoot;
      if (item.kind === 'airdrop') {
        if ((item.lockedByDrones ?? 0) > 0) {
          this.showToast(`空投被 ${item.lockedByDrones} 架守卫无人机锁定！请先击落`, 1.8);
          return;
        }
        this.toggleOverlay('inventory');
        return;
      }
      if (item.kind === 'deathbox') {
        this.toggleOverlay('inventory');
        return;
      }
      const halfPickup = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
      this.pickupGroundLootById(item.id, undefined, halfPickup);
    }
  }

  private tryJumpOrVault(): void {
    // Widowmaker-style Grapple Slingshot Jump! Press Space while reeling in OR within 0.30s grace window!
    if ((this.innovation.grappleActive && this.innovation.grappleElapsed >= 0.08) || this.innovation.grappleGraceTimer > 0) {
      const look = this.getLookDirection();
      const fwd = (this.keys.has(this.keybinds.binds.moveForward) ? 1 : 0) - (this.keys.has(this.keybinds.binds.moveBack) ? 1 : 0);
      const strafe = (this.keys.has(this.keybinds.binds.moveRight) ? 1 : 0) - (this.keys.has(this.keybinds.binds.moveLeft) ? 1 : 0);
      const fx = -Math.sin(this.yaw);
      const fz = -Math.cos(this.yaw);
      const rx = Math.cos(this.yaw);
      const rz = -Math.sin(this.yaw);
      const wishX = fx * fwd + rx * strafe;
      const wishZ = fz * fwd + rz * strafe;

      const gv = this.innovation.grappleVel;
      const pullSpd = Math.hypot(gv.x, gv.y, gv.z) || 32;
      const pullDir = { x: gv.x / pullSpd, y: gv.y / pullSpd, z: gv.z / pullSpd };
      const distToAnchor = Math.hypot(
        this.innovation.grappleTarget.x - this.playerPos.x,
        this.innovation.grappleTarget.y - this.playerPos.y,
        this.innovation.grappleTarget.z - this.playerPos.z
      );
      const nearEdge = distToAnchor < 6.5 || this.innovation.grappleGraceTimer > 0;
      const launch = computeGrappleSlingshotVelocity({ pullDir, pullSpeed: pullSpd, lookDir: look, wishX, wishZ, nearEdge });

      this.innovation.grappleActive = false;
      this.innovation.grappleGraceTimer = 0;
      this.innovation.grappleSafeFallTimer = 3.6;
      this.playerVel = { ...launch };
      this.grounded = false;
      this.stance = 'stand';
      this.grappleFovBoost = 10;
      this.audio.playChipActivate();
      this.showToast(nearEdge ? '⚡ 钩锁边缘飞天弹射!' : '⚡ 钩锁前冲弹射!', 1.4);
      return;
    }

    if (this.vaulting) return;
    const fastVault = this.inventory.passiveChip === 'grav_boots';
    const vr = this.collision.checkVault(this.playerPos, this.yaw, fastVault);
    if (vr.canVault) {
      this.vaulting = true;
      this.vaultTimer = 0;
      this.vaultDuration = vr.duration;
      this.vaultStart = { ...this.playerPos };
      this.vaultApex = vr.apex;
      this.vaultEnd = vr.endPos;
      this.stance = 'stand';
      this.audio.playBeep(320, 0.08, 0.12);
      return;
    }

    if (this.grounded) {
      const gravMult = this.innovation.getGravityMult(this.playerPos.x, this.playerPos.z);
      const chipMult = this.inventory.passiveChip === 'grav_boots' ? 1.32 : 1.0;
      this.playerVel.y = 6.2 * chipMult * this.cheat.state.jumpMult * (gravMult < 0.7 ? 1.2 : 1.0);
      this.grounded = false;
      if (this.stance !== 'stand') this.stance = 'stand';
    }
  }

  private executeThrowRelease(): void {
    const tid = this.throwables.cookType;
    if (this.inventory.throwables[tid] > 0) this.inventory.throwables[tid]--;
    const gravMult = this.innovation.getGravityMult(this.playerPos.x, this.playerPos.z);
    this.throwables.releaseThrow(this.getEyePosition(), this.getLookDirection(), 'player', '你', true, gravMult);
    this.audio.playThrow();
    if (this.inventory.throwables[tid] <= 0) {
      this.inventory.handSlot = this.inventory.primary ? 'primary' : this.inventory.secondary ? 'secondary' : 'unarmed';
    }
  }

  private startLoop(): void {
    this.lastRaf = performance.now();
    const tick = (now: number) => {
      this.rafId = requestAnimationFrame(tick);
      const dt = Math.min(0.05, (now - this.lastRaf) / 1000);
      this.lastRaf = now;

      const fixedStep = 1 / 60;
      this.simAccum += dt;
      while (this.simAccum >= fixedStep) {
        this.stepSimulation(fixedStep);
        this.simAccum -= fixedStep;
      }

      this.renderFrame(dt);
      this.onUIUpdate?.();
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private stepSimulation(dt: number): void {
    if (this.toastTimer > 0) this.toastTimer = Math.max(0, this.toastTimer - dt);
    if (this.hitmarkerTimer > 0) this.hitmarkerTimer = Math.max(0, this.hitmarkerTimer - dt);
    if (this.damageFlash > 0) this.damageFlash = Math.max(0, this.damageFlash - dt * 2.5);
    if (this.flashBlindTimer > 0) this.flashBlindTimer = Math.max(0, this.flashBlindTimer - dt);
    if (this.screenShake > 0) this.screenShake = Math.max(0, this.screenShake - dt * 4);
    if (this.recoilKick > 0) this.recoilKick = Math.max(0, this.recoilKick - dt * 6);

    if (this.phase === 'lobby') {
      const ang = performance.now() * 0.0001;
      this.playerPos = { x: Math.cos(ang) * 320, y: 95, z: Math.sin(ang) * 320 };
      this.yaw = ang + Math.PI / 2;
      this.pitch = -0.26;
      return;
    }

    if (this.phase === 'ended' || this.pauseOpen) return;

    this.matchTime += dt;
    this.stats.survivalTime = this.matchTime;

    // Training Range auto-restock table items
    for (let i = this.respawnQueue.length - 1; i >= 0; i--) {
      if (this.matchTime >= this.respawnQueue[i].respawnAt) {
        const clone: LootItem = { ...this.respawnQueue[i].template, id: nextLootId('tr_re'), position: { ...this.respawnQueue[i].template.position } };
        this.worldData.loot.push(clone);
        this.lootIndex.add(clone);
        this.respawnQueue.splice(i, 1);
      }
    }

    // Training Range targets & armored dummies respawn
    for (const st of this.worldData.steelTargets) {
      if (st.hitFlash > 0) st.hitFlash = Math.max(0, st.hitFlash - dt * 4);
      if (st.moving) st.x = st.baseX + Math.sin(this.matchTime * st.moveSpeed + st.phase) * st.moveRange;
    }
    for (const d of this.worldData.trainingDummies) {
      if (!d.alive) {
        d.respawnTimer -= dt;
        if (d.respawnTimer <= 0) {
          d.alive = true;
          d.hp = d.maxHp;
          d.helmet = { tier: d.helmetTier, durability: HELMETS[d.helmetTier].maxDurability, maxDurability: HELMETS[d.helmetTier].maxDurability };
          d.vest = { tier: d.vestTier, durability: VESTS[d.vestTier].maxDurability, maxDurability: VESTS[d.vestTier].maxDurability };
        }
      }
    }

    for (let i = this.floatingNumbers.length - 1; i >= 0; i--) {
      const f = this.floatingNumbers[i];
      f.age += dt;
      f.position.y += dt * 1.4;
      if (f.age >= f.maxAge) this.floatingNumbers.splice(i, 1);
    }
    this.recentGunshots = this.recentGunshots.filter(g => this.matchTime - g.time < 4.5);

    const weatherChanged = this.weather.update(dt);
    if (weatherChanged && this.phase === 'playing') {
      const ws = WEATHER_SPECS[weatherChanged];
      this.showToast(`天气变化：${ws.icon} ${ws.name} — ${ws.description}`, 3.0);
    }

    this.zone.update(dt);
    const prevLootCount = this.worldData.loot.length;
    this.innovation.update(
      dt,
      this.matchTime,
      !this.mapConfig.isTrainingRange,
      this.zone.safeX,
      this.zone.safeZ,
      this.zone.safeRadius,
      this.worldData.loot,
      (drone) => {
        const dPlayer = Math.hypot(this.playerPos.x - drone.x, this.playerPos.z - drone.z);
        if (dPlayer < 38 && this.playerAlive) {
          this.ballistics.spawnProjectile({
            ownerId: drone.id, ownerName: '护卫无人机', isPlayer: false, weapon: WEAPONS.ump45,
            origin: { x: drone.x, y: drone.y, z: drone.z },
            direction: { x: this.playerPos.x - drone.x, y: this.playerPos.y + 1.2 - drone.y, z: this.playerPos.z - drone.z },
            spreadRad: 0.045, color: '#fb7185'
          });
        }
      }
    );
    // Sync any newly landed airdrop crates into LootSpatialIndex!
    if (this.worldData.loot.length > prevLootCount) {
      for (let i = prevLootCount; i < this.worldData.loot.length; i++) {
        this.lootIndex.add(this.worldData.loot[i]);
      }
    }

    const planeInfo = {
      active: this.innovation.plane.active,
      isMatchPlane: this.innovation.plane.isMatchPlane,
      progress: this.innovation.plane.progress,
      x: this.innovation.plane.x,
      y: this.innovation.plane.y,
      z: this.innovation.plane.z
    };

    const canLookAround = !this.inventoryOpen && !this.mapOpen && !this.pauseOpen && !this.cheat.isOpen && this.wheelMode === 'none';
    const wantFreeLook = canLookAround && !this.isAds && !this.inVehicleId && this.keys.has(this.keybinds.binds.freeLook);
    if (this.isFreeLooking && !wantFreeLook) {
      let norm = this.freeLookYawOffset % (Math.PI * 2);
      if (norm > Math.PI) norm -= Math.PI * 2;
      if (norm < -Math.PI) norm += Math.PI * 2;
      this.freeLookYawOffset = norm;
    }
    this.isFreeLooking = wantFreeLook;
    if (!this.isFreeLooking) {
      const k = Math.min(1, dt * 18);
      this.freeLookYawOffset += (0 - this.freeLookYawOffset) * k;
      this.freeLookPitchOffset += (0 - this.freeLookPitchOffset) * k;
      if (Math.abs(this.freeLookYawOffset) < 0.002) this.freeLookYawOffset = 0;
      if (Math.abs(this.freeLookPitchOffset) < 0.002) this.freeLookPitchOffset = 0;
    }

    if (this.phase === 'plane') {
      if (this.innovation.plane.active) {
        this.playerPos = { x: this.innovation.plane.x, y: this.innovation.plane.y, z: this.innovation.plane.z };
      } else {
        this.phase = 'playing';
        this.isFreefalling = true;
        this.showToast('航线终点已自动跳伞！');
      }
      this.ai.update(dt, this.getPlayerHitboxInfo(), (p, w) => this.onAIShotAudio(p, w), (a) => this.onAIZoneDeath(a), planeInfo);
      return;
    }

    this.updatePlayer(dt);

    const canAct = !this.inventoryOpen && !this.mapOpen && !this.cheat.isOpen && this.wheelMode === 'none';
    const hasGun = this.inventory.handSlot === 'primary' || this.inventory.handSlot === 'secondary';
    this.isAds = canAct && hasGun && this.mouse2 && !this.inVehicleId && !this.isParachuting && !this.isFreefalling;
    this.isShoulder = canAct && hasGun && !this.isAds && this.keys.has(this.keybinds.binds.shoulderAim) && !this.inVehicleId && !this.isFreefalling;

    if (this.isAds) this.sprintToggled = false;

    if (this.cheat.state.aimbot && (this.mouse0 || this.isAds) && hasGun) {
      this.applyAimbot();
    }

    if (this.fireCooldown > 0) this.fireCooldown -= dt;
    if (this.boltCycleRemaining > 0) {
      this.boltCycleRemaining = Math.max(0, this.boltCycleRemaining - dt);
      if (this.channel?.kind === 'reload') {
        this.boltCycleRemaining = 0;
      } else {
        const activeBoltW = this.inventory.getActiveWeapon();
        if (activeBoltW?.weaponId === this.boltCycleWeaponId && this.boltCycleDuration > 0) {
          const prog = 1 - this.boltCycleRemaining / this.boltCycleDuration;
          if (prog >= 0.22 && !this.boltOpenSfxPlayed) {
            this.boltOpenSfxPlayed = true;
            this.audio.playBoltCycle('open');
          }
          if (prog >= 0.72 && !this.boltCloseSfxPlayed) {
            this.boltCloseSfxPlayed = true;
            this.audio.playBoltCycle('close');
          }
        }
      }
    }
    if (canAct && hasGun && this.mouse0 && this.fireCooldown <= 0 && !this.channel && !this.isParachuting && !this.isFreefalling && !this.inVehicleId) {
      const inst = this.inventory.getActiveWeapon()!;
      if (inst.fireMode === 'AUTO' || !this.keys.has('__semiLocked')) {
        this.firePlayerWeapon();
        if (inst.fireMode !== 'AUTO') this.keys.add('__semiLocked');
      }
    }
    if (!this.mouse0) this.keys.delete('__semiLocked');

    // Throwable 5.00s pin timer
    const explodedInHand = this.throwables.updatePlayerCook(dt, this.playerPos, 'player', '你', (ev) => this.handleExplosion(ev));
    if (this.throwables.isAiming && this.throwables.isCooked && !explodedInHand) {
      const secCeil = Math.ceil(this.throwables.cookFuseRemaining);
      if (secCeil < this.lastCookSecTick && secCeil >= 1) {
        this.lastCookSecTick = secCeil;
        this.audio.playBeep(secCeil === 1 ? 1200 : 780, 0.05, 0.22);
      }
    }

    this.throwables.update(dt, (x, z) => this.innovation.getGravityMult(x, z), (ev) => this.handleExplosion(ev));
    this.inFireZone = false;
    for (const fz of this.throwables.fireZones) {
      if (Math.hypot(this.playerPos.x - fz.x, this.playerPos.z - fz.z) < fz.radius && !this.cheat.state.godMode) {
        this.inFireZone = true;
        this.applyPlayerDamage(fz.dps * dt, fz.ownerName, '燃烧瓶', false, true);
      }
      for (const a of this.ai.agents) {
        if (a.alive && Math.hypot(a.position.x - fz.x, a.position.z - fz.z) < fz.radius) {
          a.hp -= fz.dps * dt;
          if (a.hp <= 0) this.handleAgentDeath(a, fz.ownerId, fz.ownerName, '燃烧瓶', false);
        }
      }
    }

    const playerInfo = this.getPlayerHitboxInfo();
    this.ai.update(
      dt,
      playerInfo,
      (p, w) => this.onAIShotAudio(p, w),
      (a) => this.onAIZoneDeath(a),
      planeInfo,
      this.weather.getVisionMult(),
      this.vehicles,
      this.lootIndex,
      (item) => this.removeLootItemFromWorld(item)
    );

    // Include Training Dummies as real armored hitbox combatants!
    const dummyInfos: CombatantHitboxInfo[] = this.worldData.trainingDummies.map(d => ({
      id: d.id, name: d.label, isPlayer: false, alive: d.alive,
      position: { x: d.x, y: d.y, z: d.z }, yaw: Math.PI, stance: 'stand', lean: 0,
      helmet: d.helmet, vest: d.vest
    }));

    const combatants: CombatantHitboxInfo[] = [playerInfo, ...this.ai.agents, ...dummyInfos];

    // Check high-speed PUBG-style vehicle ramming collisions (instant kill at >= 12 m/s!)
    this.vehicles.checkRammingCollisions(combatants, (ev) => {
      const driverName = ev.vehicle.driverId === 'player' ? '你' : (this.ai.agents.find(a => a.id === ev.vehicle.driverId)?.name ?? '飞车');
      const driverIsPlayer = ev.vehicle.driverId === 'player';
      if (ev.target.id === 'player') {
        if (!this.cheat.state.godMode) {
          this.playerVel.x += ev.knockDir.x * ev.impactSpeed * 0.65;
          this.playerVel.y += 4.5;
          this.playerVel.z += ev.knockDir.z * ev.impactSpeed * 0.65;
          this.applyPlayerDamage(ev.damage, driverName, '载具撞击');
          this.audio.playExplosion(0.35);
          this.showToast(`💥 被载具猛烈撞击! (-${Math.round(ev.damage)})`, 1.8);
        }
      } else {
        const agent = this.ai.agents.find(a => a.id === ev.target.id);
        if (agent && agent.alive) {
          agent.hp -= ev.damage;
          agent.hitFlash = 1.0;
          this.worldRenderer.spawnImpactParticles({ x: agent.position.x, y: agent.position.y + 1.0, z: agent.position.z }, '#ef4444', 12);
          if (driverIsPlayer) {
            this.stats.damage += ev.damage;
            this.setHitmarker(agent.hp <= 0 ? '#ef4444' : '#ffffff', false, agent.hp <= 0);
            this.spawnFloatingNumber({ x: agent.position.x, y: agent.position.y + 1.8, z: agent.position.z }, `${Math.round(ev.damage)}`, '#ffffff');
            this.audio.playExplosion(0.3);
          }
          if (agent.hp <= 0) this.handleAgentDeath(agent, ev.vehicle.driverId ?? 'vehicle', driverName, '载具撞击', false);
        }
      }
    });

    this.ballistics.update(
      dt,
      combatants,
      this.innovation.drones,
      this.worldData.steelTargets,
      (x, z) => this.innovation.getGravityMult(x, z),
      (ev) => this.handleProjectileHit(ev),
      this.vehicles.vehicles
    );

    if (this.playerAlive && !this.isFreefalling && !this.isParachuting && this.zone.isOutsideBlue(this.playerPos.x, this.playerPos.z) && !this.cheat.state.godMode) {
      this.applyPlayerDamage(this.zone.getCurrentDps() * dt, '电网毒圈', '蓝色电圈', false, true);
    }

    if (this.cheat.state.unlimitedBoostAndCooldown) {
      this.boost = 100;
      this.innovation.chipCooldown = 0;
    }
    if (this.boost > 0 && this.playerAlive) {
      this.hp = Math.min(this.maxHp, this.hp + (this.boost > 60 ? 2.8 : 1.4) * dt);
      if (!this.cheat.state.unlimitedBoostAndCooldown) this.boost = Math.max(0, this.boost - 1.15 * dt);
    }

    this.updateInteractPrompt();
  }

  private updatePlayer(dt: number): void {
    if (this.keybinds.settings.leanToggle) {
      this.targetLean = this.leanToggleState;
    } else {
      const l = this.keys.has(this.keybinds.binds.leanLeft) ? -1 : 0;
      const r = this.keys.has(this.keybinds.binds.leanRight) ? 1 : 0;
      this.targetLean = l + r;
    }
    this.lean += (this.targetLean - this.lean) * Math.min(1, dt * 14);

    this.sinceLastShot += dt;
    if (this.sinceLastShot > 0.08 && this.recoilRecoveryPitch > 0.0005 && !this.mouse0) {
      const act = this.inventory.getActiveWeapon();
      const tapMult = act ? GRIPS[act.attachments.grip].tapRecoveryMult : 1.0;
      const stanceRecMult = act ? computeStanceRecoilModifiers(this.stance, WEAPONS[act.weaponId]).recoveryMult : 1.0;
      const step = Math.min(this.recoilRecoveryPitch, 0.24 * tapMult * stanceRecMult * dt);
      this.pitch -= step;
      this.recoilRecoveryPitch -= step;
    }

    if (this.channel) {
      this.channel.elapsed += dt;
      if (this.channel.elapsed >= this.channel.duration) {
        const ch = this.channel;
        this.channel = null;
        if (ch.kind === 'med' && ch.medId && this.inventory.meds[ch.medId] > 0) {
          this.inventory.meds[ch.medId]--;
          const m = MEDS[ch.medId];
          if (m.healTo) this.hp = Math.max(this.hp, m.healTo);
          if (m.healAdd) this.hp = Math.min(this.maxHp, this.hp + m.healAdd);
          if (m.boostAdd) this.boost = Math.min(100, this.boost + m.boostAdd);
          this.showToast(`使用完毕：${m.name}`, 1.4);
          this.audio.playBeep(660, 0.09, 0.16);
        } else if (ch.kind === 'utility' && ch.utilityId && this.inventory.utilities[ch.utilityId] > 0) {
          this.inventory.utilities[ch.utilityId]--;
          const r = this.inventory.applyArmorRepair(ch.utilityId);
          this.showToast(`护甲已修复 (+${Math.round(r.helmetRestored)}头 / +${Math.round(r.vestRestored)}甲)`, 1.8);
          this.audio.playChipActivate();
        } else if (ch.kind === 'reload') {
          const inst = this.inventory.getActiveWeapon();
          if (inst) {
            const spec = WEAPONS[inst.weaponId];
            const maxMag = this.inventory.getMaxMagSize(inst);
            const need = maxMag - inst.ammoInMag;
            if (this.cheat.state.infiniteAmmo) inst.ammoInMag = maxMag;
            else {
              const take = Math.min(need, this.inventory.ammo[spec.ammoType]);
              inst.ammoInMag += take;
              this.inventory.ammo[spec.ammoType] -= take;
            }
          }
        }
      }
    }

    if (this.innovation.grappleActive) {
      this.innovation.grappleTimer -= dt;
      this.innovation.grappleElapsed += dt;
      const dx = this.innovation.grappleTarget.x - this.playerPos.x;
      const dy = this.innovation.grappleTarget.y - this.playerPos.y;
      const dz = this.innovation.grappleTarget.z - this.playerPos.z;
      const dist = Math.hypot(dx, dy, dz) || 1;
      const pullSpd = Math.min(42, 24 + this.innovation.grappleElapsed * 48);
      const vx = (dx / dist) * pullSpd;
      const vy = (dy / dist) * pullSpd;
      const vz = (dz / dist) * pullSpd;
      this.innovation.grappleVel = { x: vx, y: vy, z: vz };

      if (dist < 2.2 || this.innovation.grappleTimer <= 0) {
        this.innovation.grappleActive = false;
        this.innovation.grappleGraceTimer = 0.30;
        this.innovation.grappleSafeFallTimer = 3.2;
        // Preserve natural ledge-mantle momentum instead of dead-stopping!
        this.playerVel = {
          x: vx * 0.68,
          y: Math.max(vy * 0.55, 7.2),
          z: vz * 0.68
        };
        this.grounded = false;
      } else {
        this.playerPos.x += vx * dt;
        this.playerPos.y += vy * dt;
        this.playerPos.z += vz * dt;
        this.playerVel = { x: vx, y: vy, z: vz };
        this.grounded = false;
      }
      return;
    }

    if (this.vaulting) {
      this.vaultTimer += dt;
      const t = Math.min(1, this.vaultTimer / this.vaultDuration);
      if (t < 0.5) {
        const u = t * 2;
        this.playerPos.x = this.vaultStart.x + (this.vaultApex.x - this.vaultStart.x) * u;
        this.playerPos.y = this.vaultStart.y + (this.vaultApex.y - this.vaultStart.y) * Math.sin(u * Math.PI * 0.5);
        this.playerPos.z = this.vaultStart.z + (this.vaultApex.z - this.vaultStart.z) * u;
      } else {
        const u = (t - 0.5) * 2;
        this.playerPos.x = this.vaultApex.x + (this.vaultEnd.x - this.vaultApex.x) * u;
        this.playerPos.y = this.vaultApex.y + (this.vaultEnd.y - this.vaultApex.y) * u;
        this.playerPos.z = this.vaultApex.z + (this.vaultEnd.z - this.vaultApex.z) * u;
      }
      if (t >= 1) { this.vaulting = false; this.playerVel.y = 0; this.grounded = false; }
      return;
    }

    const canMove = !this.inventoryOpen && !this.mapOpen && !this.cheat.isOpen && this.wheelMode === 'none';
    const fwd = canMove ? ((this.keys.has(this.keybinds.binds.moveForward) ? 1 : 0) - (this.keys.has(this.keybinds.binds.moveBack) ? 1 : 0)) : 0;
    const strafe = canMove ? ((this.keys.has(this.keybinds.binds.moveRight) ? 1 : 0) - (this.keys.has(this.keybinds.binds.moveLeft) ? 1 : 0)) : 0;

    const onVehExplode = (v: import('../world/VehicleSystem').Vehicle) => {
      if (this.inVehicleId === v.id) {
        this.inVehicleId = null;
        this.vehicleLookYawOffset = 0;
        this.playerPos = { x: v.x + 2.2, y: v.y + 0.6, z: v.z };
      }
      this.audio.playExplosion(1.0);
      this.handleExplosion({
        type: 'frag',
        position: { x: v.x, y: v.y + 1.0, z: v.z },
        radius: 12.5,
        maxDamage: 175,
        ownerId: v.lastAttackerId,
        ownerName: v.lastAttackerName,
        isPlayer: v.lastAttackerIsPlayer
      });
      this.showToast('💥 载具已爆炸！', 2.0);
    };

    if (this.inVehicleId) {
      this.vehicles.update(dt, this.inVehicleId, {
        forward: fwd, steer: -strafe, brake: this.keys.has(this.keybinds.binds.jumpVault)
      }, this.ai.vehicleInputs, onVehExplode);
      const v = this.vehicles.vehicles.find(vh => vh.id === this.inVehicleId);
      if (v && v.alive) {
        this.playerPos = { x: v.x, y: v.y + 0.6, z: v.z };
        this.yaw = v.yaw;
      } else this.inVehicleId = null;
      return;
    } else {
      this.vehicles.update(dt, null, { forward: 0, steer: 0, brake: false }, this.ai.vehicleInputs, onVehExplode);
    }

    if (this.cheat.state.noclipFly) {
      const look = this.getLookDirection();
      const rx = Math.cos(this.yaw);
      const rz = -Math.sin(this.yaw);
      const flySpd = 34 * this.cheat.state.speedMult;
      this.playerPos.x += (look.x * fwd + rx * strafe) * flySpd * dt;
      this.playerPos.y += look.y * fwd * flySpd * dt;
      this.playerPos.z += (look.z * fwd + rz * strafe) * flySpd * dt;
      if (this.keys.has(this.keybinds.binds.jumpVault)) this.playerPos.y += flySpd * dt;
      if (this.keys.has(this.keybinds.binds.crouch)) this.playerPos.y -= flySpd * dt;
      return;
    }

    // Freefall skydiving
    if (this.isFreefalling) {
      const bound = this.mapConfig.halfSize - 8;
      const fx = -Math.sin(this.yaw);
      const fz = -Math.cos(this.yaw);
      const rx = Math.cos(this.yaw);
      const rz = -Math.sin(this.yaw);
      const hSpd = fwd > 0 ? 32 : 14;
      this.playerPos.x = Math.max(-bound, Math.min(bound, this.playerPos.x + (fx * Math.max(0.15, fwd) + rx * strafe * 0.7) * hSpd * dt));
      this.playerPos.z = Math.max(-bound, Math.min(bound, this.playerPos.z + (fz * Math.max(0.15, fwd) + rz * strafe * 0.7) * hSpd * dt));
      this.playerPos.y -= (fwd > 0 ? 34 : 24) * dt;
      const gy = this.collision.getLandingSurfaceY(this.playerPos.x, this.playerPos.z);
      if (this.playerPos.y - gy <= 58) {
        this.isFreefalling = false;
        this.isParachuting = true;
        this.audio.playChipActivate();
        this.showToast('高度 58m，降落伞已自动展开！', 1.8);
      }
      return;
    }

    // Parachute descent (stops cleanly on rooftops, balconies, containers & terrain!)
    if (this.isParachuting) {
      const bound = this.mapConfig.halfSize - 8;
      const prevY = this.playerPos.y;
      const fx = -Math.sin(this.yaw);
      const fz = -Math.cos(this.yaw);
      const rx = Math.cos(this.yaw);
      const rz = -Math.sin(this.yaw);
      const glideSpd = fwd > 0 ? 22 : 12;
      this.playerPos.x = Math.max(-bound, Math.min(bound, this.playerPos.x + (fx * Math.max(0.2, fwd) + rx * strafe * 0.6) * glideSpd * dt));
      this.playerPos.z = Math.max(-bound, Math.min(bound, this.playerPos.z + (fz * Math.max(0.2, fwd) + rz * strafe * 0.6) * glideSpd * dt));
      this.playerPos.y -= (fwd > 0 ? 15 : 8.5) * dt;

      const surfaceY = this.collision.getLandingSurfaceY(this.playerPos.x, this.playerPos.z, prevY + 0.35, 0.32);
      if (this.playerPos.y <= surfaceY + 0.06) {
        this.playerPos.y = surfaceY;
        this.playerVel.y = 0;
        this.isParachuting = false;
        this.grounded = true;
        const onRoof = surfaceY > this.terrain.getHeight(this.playerPos.x, this.playerPos.z) + 1.5;
        this.showToast(onRoof ? '已精准降落至屋顶/高台！' : '着陆成功！搜刮房区并注意安全区', 2.2);
        return;
      }

      // Push horizontally off building walls when gliding alongside structures
      const colRes = this.collision.resolveCapsule(this.playerPos, 0.36, 1.75, 0.35);
      if (colRes.grounded) {
        this.playerPos.y = colRes.groundY;
        this.playerVel.y = 0;
        this.isParachuting = false;
        this.grounded = true;
        const onRoof = colRes.groundY > this.terrain.getHeight(this.playerPos.x, this.playerPos.z) + 1.5;
        this.showToast(onRoof ? '已精准降落至屋顶/高台！' : '着陆成功！搜刮房区并注意安全区', 2.2);
      }
      return;
    }

    // Sprint toggle auto-cancels when releasing W
    if (this.keybinds.settings.sprintToggle && fwd <= 0) {
      this.sprintToggled = false;
    }
    const sprintActive = this.keybinds.settings.sprintToggle
      ? (this.sprintToggled && fwd > 0 && !this.isAds && this.stance === 'stand')
      : (canMove && this.keys.has(this.keybinds.binds.sprint) && fwd > 0 && !this.isAds && this.stance === 'stand');

    const actW = this.inventory.getActiveWeapon();
    const wMult = actW ? WEAPONS[actW.weaponId].moveSpeedMult : 1.12;
    const boostMult = this.boost > 60 ? 1.07 : 1.0;
    const baseSpd = this.stance === 'prone' ? 2.2 : this.stance === 'crouch' ? 3.9 : this.isAds ? 3.3 : sprintActive ? 8.8 : 5.9;
    const weatherSpdMult = this.weather.getSpeedMult(sprintActive);
    const speed = baseSpd * wMult * boostMult * weatherSpdMult * this.cheat.state.speedMult * (this.channel?.kind === 'med' || this.channel?.kind === 'utility' ? 0.45 : 1.0);

    const fx = -Math.sin(this.yaw);
    const fz = -Math.cos(this.yaw);
    const rx = Math.cos(this.yaw);
    const rz = -Math.sin(this.yaw);
    let wishX = fx * fwd + rx * strafe;
    let wishZ = fz * fwd + rz * strafe;
    const wl = Math.hypot(wishX, wishZ);
    if (wl > 0.01) { wishX /= wl; wishZ /= wl; }

    const onIce = this.terrain.isOnIce(this.playerPos.x, this.playerPos.z);
    // Low air control preserves Widowmaker grapple-slingshot arcs cleanly in mid-air!
    const accel = !this.grounded ? 2.4 : onIce ? 3.8 : 22.0;
    this.playerVel.x += (wishX * speed - this.playerVel.x) * Math.min(1, accel * dt);
    this.playerVel.z += (wishZ * speed - this.playerVel.z) * Math.min(1, accel * dt);

    const gravMult = this.innovation.getGravityMult(this.playerPos.x, this.playerPos.z);
    this.playerVel.y -= 17.5 * gravMult * dt;

    const prevFallVel = this.playerVel.y;
    this.playerPos.x += this.playerVel.x * dt;
    this.playerPos.y += this.playerVel.y * dt;
    this.playerPos.z += this.playerVel.z * dt;

    const capH = this.stance === 'prone' ? 0.55 : this.stance === 'crouch' ? 1.2 : 1.75;
    const res = this.collision.resolveCapsule(this.playerPos, 0.36, capH);
    if (res.grounded) {
      const safeThreshold = this.innovation.grappleSafeFallTimer > 0 ? -20.5 : -13.5;
      if (!this.grounded && prevFallVel < safeThreshold && !this.cheat.state.godMode) {
        let fallDmg = (Math.abs(prevFallVel) - Math.abs(safeThreshold)) * (this.innovation.grappleSafeFallTimer > 0 ? 1.35 : 4.5);
        if (this.inventory.passiveChip === 'grav_boots') fallDmg *= 0.3;
        this.applyPlayerDamage(fallDmg, '坠落', '高空摔落');
      }
      this.playerVel.y = 0;
      this.grounded = true;
    } else {
      this.grounded = false;
    }

    const moved = Math.hypot(this.playerPos.x - this.prevPlayerPos.x, this.playerPos.z - this.prevPlayerPos.z);
    this.stats.distanceTraveled += moved;
    this.prevPlayerPos = { ...this.playerPos };
    if (wl > 0.1 && this.grounded) {
      this.bobPhase += dt * (sprintActive ? 12.5 : 8);
      this.stepTimer -= dt;
      if (this.stepTimer <= 0) {
        this.stepTimer = sprintActive ? 0.27 : 0.42;
        this.audio.playFootstep(onIce);
      }
    }
  }

  private firePlayerWeapon(): void {
    const inst = this.inventory.getActiveWeapon();
    if (!inst) return;
    const spec = WEAPONS[inst.weaponId];
    if (inst.ammoInMag <= 0) { this.startReload(); return; }

    // Firing visibly breaks Optical Camo with flash + audio!
    if (this.innovation.camoActiveTimer > 0) {
      this.innovation.camoActiveTimer = 0;
      this.innovation.camoDecloakFlash = 1.0;
      this.audio.playBeep(420, 0.12, 0.22);
      this.showToast('⚡ 开火已解除光学迷彩！', 1.6);
    }

    const rpm = inst.altRpmActive && spec.altRpm ? spec.altRpm : spec.rpm;
    this.fireCooldown = 60 / rpm;
    if (!this.cheat.state.infiniteAmmo) inst.ammoInMag--;

    const eye = this.getEyePosition();
    const dir = this.getLookDirection();
    const scope = SCOPES[inst.attachments.scope];
    const muzzle = MUZZLES[inst.attachments.muzzle];
    const grip = GRIPS[inst.attachments.grip];

    const moveFactor = Math.hypot(this.playerVel.x, this.playerVel.z) > 1.2 ? 1.45 : 1.0;
    const stanceMod = computeStanceRecoilModifiers(this.stance, spec);
    const baseSpread = this.isAds ? spec.adsSpread * scope.spreadMult * grip.spreadMult
      : (this.isShoulder ? spec.shoulderSpread : spec.hipSpread) * grip.hipSpreadMult;
    const spread = this.cheat.state.noRecoil ? 0 : baseSpread * moveFactor * stanceMod.spreadMult;

    for (let i = 0; i < spec.pellets; i++) {
      this.ballistics.spawnProjectile({
        ownerId: 'player', ownerName: '你', isPlayer: true, weapon: spec,
        origin: { x: eye.x + dir.x * 0.45, y: eye.y + dir.y * 0.45, z: eye.z + dir.z * 0.45 },
        direction: dir, spreadRad: spread
      });
    }

    if (!this.cheat.state.noRecoil) {
      const stanceRec = stanceMod.recoilMult * (this.isAds ? 0.85 : 1.0);
      const vKick = spec.recoilVertical * muzzle.recoilMult * grip.vRecoilMult * stanceRec;
      const hKick = (Math.random() - 0.5) * 2 * spec.recoilHorizontal * muzzle.recoilMult * grip.hRecoilMult * stanceRec;
      this.pitch = Math.min(1.46, this.pitch + vKick);
      this.yaw += hKick;
      this.recoilRecoveryPitch = Math.min(0.18, this.recoilRecoveryPitch + vKick * 0.55);
      this.sinceLastShot = 0;
      this.recoilKick = Math.min(0.18, this.recoilKick + (spec.category === 'SR' ? 0.14 : 0.048) * grip.camShakeMult * stanceMod.camShakeMult);
      this.screenShake = Math.min(0.22, this.screenShake + (spec.id === 'amr' ? 0.16 : spec.category === 'SR' ? 0.08 : 0.028) * grip.camShakeMult * stanceMod.camShakeMult);
    }

    if (!muzzle.hideFlash) {
      this.charRenderer.triggerMuzzleFlash(spec.ammoType === 'ENERGY' ? '#38bdf8' : spec.ammoType === '.50BMG' ? '#fb7185' : '#fef08a');
    }
    this.audio.playGunshot(spec.id, muzzle.id === 'suppressor', 1.0);
    this.ai.notifyGunshot(this.playerPos, muzzle.id === 'suppressor' ? 20 : 65, 'player');

    if (inst.ammoInMag <= 0 && !this.cheat.state.infiniteAmmo) {
      this.boltCycleRemaining = 0;
      this.startReload();
    } else if (isBoltActionWeapon(spec)) {
      this.boltCycleDuration = 60 / rpm;
      this.boltCycleRemaining = this.boltCycleDuration;
      this.boltCycleWeaponId = spec.id;
      this.boltCycleLabel = spec.id === 'railx' ? '电磁充能' : '拉栓上膛';
      this.boltOpenSfxPlayed = false;
      this.boltCloseSfxPlayed = false;
    }
  }

  public getBoltCycleState(): { progress: number; remaining: number; duration: number; label: string; isRail: boolean } | null {
    const activeW = this.inventory.getActiveWeapon();
    if (!activeW || this.boltCycleRemaining <= 0.01 || this.boltCycleDuration <= 0) return null;
    if (activeW.weaponId !== this.boltCycleWeaponId || this.channel) return null;
    return {
      progress: Math.max(0, Math.min(1, 1 - this.boltCycleRemaining / this.boltCycleDuration)),
      remaining: this.boltCycleRemaining,
      duration: this.boltCycleDuration,
      label: this.boltCycleLabel,
      isRail: activeW.weaponId === 'railx'
    };
  }

  private applyAimbot(): void {
    const eye = this.getEyePosition();
    const look = this.getLookDirection();
    let bestDot = 0.88;
    let bestVec: Vec3 | null = null;
    for (const a of this.ai.agents) {
      if (!a.alive || a.inPlane) continue;
      const ty = a.position.y + (a.stance === 'crouch' ? 1.1 : 1.56);
      const dx = a.position.x - eye.x;
      const dy = ty - eye.y;
      const dz = a.position.z - eye.z;
      const d = Math.hypot(dx, dy, dz) || 1;
      const dot = (dx * look.x + dy * look.y + dz * look.z) / d;
      if (dot > bestDot) { bestDot = dot; bestVec = { x: dx / d, y: dy / d, z: dz / d }; }
    }
    if (bestVec) {
      this.yaw = Math.atan2(-bestVec.x, -bestVec.z);
      this.pitch = Math.asin(Math.max(-1, Math.min(1, bestVec.y)));
    }
  }

  private handleProjectileHit(ev: ProjectileHitEvent): void {
    const p = ev.projectile;
    if (ev.kind === 'world') {
      this.worldRenderer.spawnImpactParticles(ev.point, '#d6d3d1', 3);
      return;
    }
    if (ev.kind === 'shield' && ev.colliderId) {
      const dmg = p.weapon.damage * p.weapon.shieldDamageMult * p.damageScale;
      const destroyed = this.innovation.damageShield(ev.colliderId, dmg);
      this.worldRenderer.spawnImpactParticles(ev.point, '#22d3ee', destroyed ? 14 : 4);
      if (p.isPlayer) this.setHitmarker('#22d3ee', false, false);
      return;
    }
    if (ev.kind === 'vehicle_tyre' && ev.targetId && ev.tyreIndex !== undefined) {
      const dmg = p.weapon.damage * p.damageScale;
      const r = this.vehicles.damageTyre(ev.targetId, ev.tyreIndex, dmg);
      this.worldRenderer.spawnImpactParticles(ev.point, r.poppedNow ? '#18181b' : '#94a3b8', r.poppedNow ? 12 : 4);
      if (p.isPlayer) {
        this.setHitmarker('#fbbf24', false, r.poppedNow);
        this.spawnFloatingNumber(ev.point, `${Math.round(dmg)}`, '#ffffff');
      }
      if (r.poppedNow) {
        this.audio.playPinPull();
        if (this.inVehicleId === ev.targetId) this.showToast(`⚠ ${r.tyre?.label ?? ''}轮胎被打爆！操控性下降`, 2.2);
        else if (p.isPlayer) this.showToast(`已打爆 ${r.tyre?.label ?? ''}轮胎！`, 1.4);
      }
      return;
    }
    if (ev.kind === 'vehicle' && ev.colliderId) {
      const dmg = p.weapon.damage * p.weapon.vehicleDamageMult * p.damageScale;
      const r = this.vehicles.damageVehicle(ev.colliderId, dmg, { id: p.ownerId, name: p.ownerName, isPlayer: p.isPlayer });
      this.worldRenderer.spawnImpactParticles(ev.point, r.startedBurning ? '#f97316' : '#fbbf24', r.startedBurning ? 16 : 5);
      if (p.isPlayer) {
        this.setHitmarker('#fbbf24', false, r.startedBurning);
        this.spawnFloatingNumber(ev.point, `${Math.round(dmg)}`, '#ffffff');
      }
      if (r.startedBurning && r.vehicle) {
        this.audio.playBeep(360, 0.18, 0.25);
        if (this.inVehicleId === r.vehicle.id) this.showToast('🔥 载具起火冒烟！3 秒后爆炸，快按 F 跳车！', 2.8);
        else if (p.isPlayer) this.showToast('🔥 载具已冒烟！3 秒后爆炸', 2.0);
      }
      return;
    }
    if (ev.kind === 'drone' && ev.targetId) {
      const dmg = p.weapon.damage * p.weapon.shieldDamageMult * p.damageScale;
      const r = this.innovation.damageDrone(ev.targetId, dmg);
      this.worldRenderer.spawnImpactParticles(ev.point, '#fb7185', r.killed ? 16 : 5);
      if (p.isPlayer) {
        this.setHitmarker('#fb7185', false, r.killed);
        this.spawnFloatingNumber(ev.point, r.killed ? '无人机击落!' : `-${Math.round(dmg)}`, '#fb7185');
        if (r.killed) this.showToast('守卫无人机已击落！空投解锁中', 1.8);
      }
      return;
    }
    if (ev.kind === 'target' && ev.targetId) {
      const st = this.worldData.steelTargets.find(t => t.id === ev.targetId);
      if (st) st.hitFlash = 1.0;
      const isHead = ev.hitZone === 'head';
      const dmg = Math.round(p.weapon.damage * (isHead ? p.weapon.headshotMult : 1));
      this.worldRenderer.spawnImpactParticles(ev.point, isHead ? '#ef4444' : '#fde047', 6);
      this.setHitmarker(isHead ? '#ef4444' : '#ffffff', isHead, false);
      this.spawnFloatingNumber(ev.point, `${dmg}`, isHead ? '#ef4444' : '#ffffff');
      return;
    }
    if (ev.kind === 'combatant' && ev.targetId) {
      // Check Training Dummy first!
      const dummy = this.worldData.trainingDummies.find(d => d.id === ev.targetId);
      if (dummy) {
        const res = computeHitDamage({
          weapon: p.weapon, hitZone: ev.hitZone ?? 'torso', distance: ev.distance,
          targetHp: dummy.hp, helmet: dummy.helmet, vest: dummy.vest,
          damageScale: p.damageScale, oneShotKill: p.isPlayer && this.cheat.state.oneShotKill
        });
        if (ev.hitZone === 'head' && dummy.helmet.tier > 0) dummy.helmet.durability = Math.max(0, dummy.helmet.durability - res.armorDamage);
        if (ev.hitZone === 'torso' && dummy.vest.tier > 0) dummy.vest.durability = Math.max(0, dummy.vest.durability - res.armorDamage);
        dummy.hp = res.remainingHp;
        this.worldRenderer.spawnImpactParticles(ev.point, res.killed ? '#ef4444' : '#38bdf8', res.killed ? 14 : 6);
        this.setHitmarker(res.killed ? '#ef4444' : res.isHeadshot ? '#ef4444' : '#ffffff', res.isHeadshot, res.killed);
        this.spawnFloatingNumber(ev.point, `${Math.round(res.hpDamage)}`, res.isHeadshot ? '#ef4444' : '#ffffff');
        if (res.killed) {
          dummy.alive = false;
          dummy.respawnTimer = 2.5;
          this.showToast(`${dummy.label} 被击倒！(伤害 ${res.hpDamage.toFixed(1)}，2.5秒后重置)`, 2.2);
        }
        return;
      }

      if (ev.targetId === 'player') {
        const res = computeHitDamage({
          weapon: p.weapon, hitZone: ev.hitZone ?? 'torso', distance: ev.distance,
          targetHp: this.hp, helmet: this.inventory.helmet, vest: this.inventory.vest,
          damageScale: p.damageScale, godMode: this.cheat.state.godMode
        });
        if (ev.hitZone === 'head' && this.inventory.helmet.tier > 0) {
          this.inventory.helmet.durability = Math.max(0, this.inventory.helmet.durability - res.armorDamage);
          if (res.armorBroken) this.inventory.helmet.tier = 0;
        } else if (ev.hitZone === 'torso' && this.inventory.vest.tier > 0) {
          this.inventory.vest.durability = Math.max(0, this.inventory.vest.durability - res.armorDamage);
          if (res.armorBroken) this.inventory.vest.tier = 0;
        }
        this.applyPlayerDamage(res.hpDamage, p.ownerName, p.weapon.shortName, res.isHeadshot);
        return;
      }

      const agent = this.ai.agents.find(a => a.id === ev.targetId);
      if (!agent || !agent.alive) return;
      const res = computeHitDamage({
        weapon: p.weapon, hitZone: ev.hitZone ?? 'torso', distance: ev.distance,
        targetHp: agent.hp, helmet: agent.helmet, vest: agent.vest,
        damageScale: p.damageScale, oneShotKill: p.isPlayer && this.cheat.state.oneShotKill
      });
      if (ev.hitZone === 'head' && agent.helmet.tier > 0) {
        agent.helmet.durability = Math.max(0, agent.helmet.durability - res.armorDamage);
        if (res.armorBroken) agent.helmet.tier = 0;
      } else if (ev.hitZone === 'torso' && agent.vest.tier > 0) {
        agent.vest.durability = Math.max(0, agent.vest.durability - res.armorDamage);
        if (res.armorBroken) agent.vest.tier = 0;
      }
      agent.hp = res.remainingHp;
      agent.hitFlash = 1.0;
      const incomingSrc = p.isPlayer
        ? this.playerPos
        : { x: p.position.x - p.velocity.x * 0.2, y: p.position.y, z: p.position.z - p.velocity.z * 0.2 };
      this.ai.alertAgent(agent, incomingSrc);
      this.worldRenderer.spawnImpactParticles(ev.point, res.isHeadshot ? '#ef4444' : '#f87171', 6);

      if (p.isPlayer) {
        this.stats.damage += res.hpDamage;
        this.setHitmarker(res.killed ? '#ef4444' : res.isHeadshot ? '#ef4444' : '#ffffff', res.isHeadshot, res.killed);
        this.spawnFloatingNumber(ev.point, `${Math.round(res.hpDamage)}`, res.isHeadshot ? '#ef4444' : '#ffffff');
      }
      if (res.killed) this.handleAgentDeath(agent, p.ownerId, p.ownerName, p.weapon.shortName, res.isHeadshot);
    }
  }

  private handleExplosion(ev: ThrowableDetonationEvent): void {
    const distToPlayer = Math.hypot(ev.position.x - this.playerPos.x, ev.position.y - (this.playerPos.y + 0.9), ev.position.z - this.playerPos.z);
    const distFac = Math.max(0.12, 1 - distToPlayer / 280);
    if (ev.type === 'smoke') {
      this.audio.playSmokeHiss(distFac);
      return;
    }
    if (ev.type === 'molotov') {
      this.audio.playExplosion(distFac * 0.45);
      this.worldRenderer.vfx.spawnMolotovBurst(ev.position);
      return;
    }
    if (ev.type === 'flash') {
      this.audio.playFlashbang(distFac);
      this.worldRenderer.vfx.spawnFlashbang(ev.position);
      this.screenShake = Math.max(this.screenShake, Math.max(0, 1 - distToPlayer / 26) * 0.35);
      if (distToPlayer < ev.radius) this.flashBlindTimer = Math.max(this.flashBlindTimer, 2.8 * (1 - distToPlayer / ev.radius));
      for (const a of this.ai.agents) {
        if (!a.alive) continue;
        if (Math.hypot(a.position.x - ev.position.x, a.position.z - ev.position.z) < ev.radius) a.blindTimer = 3.2;
      }
      return;
    }

    this.audio.playExplosion(distFac);
    this.screenShake = Math.max(this.screenShake, Math.max(0, 1 - distToPlayer / 38) * 0.58);
    this.worldRenderer.vfx.spawnExplosion(ev.position, ev.maxDamage >= 170 && ev.radius >= 12 ? 1.3 : 1.0);

    if (distToPlayer < ev.radius && !this.cheat.state.godMode) {
      const pDmg = computeFragDamage(distToPlayer, ev.radius, ev.maxDamage);
      if (pDmg > 0) this.applyPlayerDamage(pDmg, ev.ownerName, '破片手雷');
    }
    for (const a of this.ai.agents) {
      if (!a.alive) continue;
      const d = Math.hypot(a.position.x - ev.position.x, a.position.y + 0.9 - ev.position.y, a.position.z - ev.position.z);
      if (d < ev.radius) {
        const dmg = computeFragDamage(d, ev.radius, ev.maxDamage);
        a.hp -= dmg;
        if (ev.isPlayer) this.stats.damage += dmg;
        if (a.hp <= 0) this.handleAgentDeath(a, ev.ownerId, ev.ownerName, '破片手雷', false);
      }
    }
    for (const s of [...this.innovation.shields]) {
      if (Math.hypot(s.x - ev.position.x, s.z - ev.position.z) < ev.radius) this.innovation.damageShield(s.id, ev.maxDamage * 2.5);
    }
    for (const v of [...this.vehicles.vehicles]) {
      if (v.alive && Math.hypot(v.x - ev.position.x, v.z - ev.position.z) < ev.radius) this.vehicles.damageVehicle(v.id, ev.maxDamage * 4.5);
    }
  }

  private handleAgentDeath(agent: { alive: boolean; hp: number; id: string; name: string; position: Vec3; inVehicleId?: string | null }, killerId: string, killerName: string, weaponName: string, headshot: boolean): void {
    if (!agent.alive) return;
    agent.alive = false;
    agent.hp = 0;
    if (agent.inVehicleId) {
      const vh = this.vehicles.vehicles.find(v => v.id === agent.inVehicleId);
      if (vh && vh.driverId === agent.id) vh.driverId = null;
      agent.inVehicleId = null;
    }
    const box = this.ai.createDeathbox(agent as any);
    this.worldData.loot.push(box);
    this.lootIndex.add(box);

    if (killerId === 'player') {
      this.stats.kills++;
      if (headshot) this.stats.headshots++;
      if (this.inventory.passiveChip === 'bounty_chip') {
        this.inventory.applyArmorRepair('portable_plate');
        this.boost = Math.min(100, this.boost + 35);
        this.innovation.bountyPingTimer = 4.0;
        this.showToast('赏金芯片触发：已回甲回能量！', 1.8);
      }
    }
    this.pushKillFeed(killerName, agent.name, weaponName, headshot, killerId === 'player');
    if (!this.mapConfig.isTrainingRange) this.checkVictory();
  }

  private applyPlayerDamage(amount: number, attackerName: string, weaponName: string, headshot = false, isDot = false): void {
    if (!this.playerAlive || this.cheat.state.godMode || amount <= 0) return;
    this.hp = Math.max(0, this.hp - amount);
    this.damageFlash = isDot ? Math.max(this.damageFlash, 0.22) : Math.min(1, this.damageFlash + 0.55);
    if (this.hp <= 0) {
      this.playerAlive = false;
      this.stats.rank = this.ai.getAliveCount() + 1;
      this.stats.won = false;
      this.pushKillFeed(attackerName, '你', weaponName, headshot, true);
      this.phase = 'ended';
      this.exitPointerLock();
      this.onUIUpdate?.();
    }
  }

  private checkVictory(): void {
    if (this.phase === 'playing' && this.playerAlive && this.ai.getAliveCount() === 0) {
      this.stats.rank = 1;
      this.stats.won = true;
      this.phase = 'ended';
      this.exitPointerLock();
      this.onUIUpdate?.();
    }
  }

  private onAIShotAudio(pos: Vec3, weaponId: string): void {
    const dist = Math.hypot(pos.x - this.playerPos.x, pos.z - this.playerPos.z);
    if (dist < 240) {
      this.audio.playGunshot(weaponId, false, Math.max(0.05, 1 - dist / 240) * 0.45);
      this.recentGunshots.push({ x: pos.x, z: pos.z, time: this.matchTime });
    }
  }
  private onAIZoneDeath(agent: { alive: boolean; hp: number; name: string; id: string; position: Vec3; inVehicleId?: string | null }): void {
    if (agent.inVehicleId) {
      const vh = this.vehicles.vehicles.find(v => v.id === agent.inVehicleId);
      if (vh && vh.driverId === agent.id) vh.driverId = null;
      agent.inVehicleId = null;
    }
    const box = this.ai.createDeathbox(agent as any);
    this.worldData.loot.push(box);
    this.lootIndex.add(box);
    this.pushKillFeed('电网毒圈', agent.name, '蓝圈淘汰', false, false);
    if (!this.mapConfig.isTrainingRange) this.checkVictory();
  }
  private pushKillFeed(killer: string, victim: string, weapon: string, headshot: boolean, isPlayerInvolved: boolean): void {
    this.killFeed.unshift({ id: this.seq++, killerName: killer, victimName: victim, weaponName: weapon, headshot, isPlayerInvolved, timestamp: this.matchTime });
    if (this.killFeed.length > 6) this.killFeed.pop();
  }
  private setHitmarker(color: string, headshot: boolean, killed: boolean): void {
    this.hitmarkerColor = color;
    this.hitmarkerTimer = killed ? 0.28 : 0.14;
    this.audio.playHitmarker(headshot, killed);
  }
  private spawnFloatingNumber(pos: Vec3, text: string, color: string): void {
    this.floatingNumbers.push({ id: this.seq++, position: { ...pos }, text, color, age: 0, maxAge: 0.65 });
  }

  private updateInteractPrompt(): void {
    this.nearbyLoot = null;
    if (this.phase === 'plane') { this.interactPrompt = '[F] 跳伞'; return; }
    if (this.isFreefalling) { this.interactPrompt = '[F] 提前开伞'; return; }
    if (this.inVehicleId) { this.interactPrompt = '[F] 下车'; return; }
    const nv = this.vehicles.findNearest(this.playerPos, 4.8);
    if (nv) { this.interactPrompt = `[F] 驾驶 ${nv.type === 'jeep' ? '越野吉普' : '高速摩托'}`; return; }

    const nearby = this.lootIndex.queryRadius(this.playerPos.x, this.playerPos.z, 3.8, false);
    let best: LootItem | null = null;
    let bestD = 3.8;
    for (const item of nearby) {
      if (Math.abs(item.position.y - this.playerPos.y) > 2.6) continue;
      const d = Math.hypot(item.position.x - this.playerPos.x, item.position.z - this.playerPos.z);
      if (d < bestD) { bestD = d; best = item; }
    }
    if (best) {
      this.nearbyLoot = best;
      if (best.kind === 'airdrop') {
        this.interactPrompt = (best.lockedByDrones ?? 0) > 0
          ? `击落 ${best.lockedByDrones} 架守卫无人机以解锁空投！`
          : '[F] 开启超级空投补给箱';
      } else if (best.kind === 'deathbox') {
        this.interactPrompt = `[F] 搜刮 ${best.label}`;
      } else {
        this.interactPrompt = `[F] 拾取 ${best.label} (或 Tab 拖拽)`;
      }
      return;
    }
    this.interactPrompt = '';
  }

  public getPlayerHitboxInfo(): CombatantHitboxInfo {
    return {
      id: 'player', name: '你', isPlayer: true, alive: this.playerAlive,
      position: this.playerPos, yaw: this.yaw, stance: this.stance, lean: this.lean,
      helmet: this.inventory.helmet, vest: this.inventory.vest,
      opticCamoActive: this.innovation.camoActiveTimer > 0,
      velocity: this.playerVel, isParachuting: this.isParachuting,
      inPlane: this.phase === 'plane', inVehicleId: this.inVehicleId
    };
  }

  public getActiveScopeOverlay(): { scopeId: string; empFlicker: boolean; currentZoom: number; minZoom?: number; maxZoom?: number } | null {
    if (!this.isAds) return null;
    const w = this.inventory.getActiveWeapon();
    if (!w) return null;
    const sid = w.attachments.scope;
    if (sid !== 'scope2x' && sid !== 'scope4x' && sid !== 'scope6x' && sid !== 'scope8x') return null;
    const spec = SCOPES[sid];
    const emp = this.innovation.isEmpBlocked(this.playerPos.x, this.playerPos.z) && spec.electronic;
    return {
      scopeId: sid,
      empFlicker: emp,
      currentZoom: w.scopeZoom ?? spec.defaultZoom,
      minZoom: spec.minZoom,
      maxZoom: spec.maxZoom
    };
  }

  public getToastRemaining(): number { return this.toastTimer; }

  public projectToScreen(pos: Vec3): { x: number; y: number; visible: boolean } {
    const v = new THREE.Vector3(pos.x, pos.y, pos.z).project(this.camera);
    if (v.z < -1 || v.z > 1) return { x: 0, y: 0, visible: false };
    return { x: (v.x * 0.5 + 0.5) * window.innerWidth, y: (-v.y * 0.5 + 0.5) * window.innerHeight, visible: true };
  }

  private renderFrame(dt: number): void {
    const activeW = this.inventory.getActiveWeapon();
    const scope = activeW ? SCOPES[activeW.attachments.scope] : SCOPES.iron;
    if (this.grappleFovBoost > 0) this.grappleFovBoost = Math.max(0, this.grappleFovBoost - dt * 16);
    let targetFov = this.keybinds.settings.fov + this.grappleFovBoost;
    if (this.isAds && activeW) {
      if (scope.minZoom !== undefined && scope.maxZoom !== undefined) {
        const mag = Math.max(scope.minZoom, Math.min(scope.maxZoom, activeW.scopeZoom ?? scope.defaultZoom));
        const baseRad = (this.keybinds.settings.fov * Math.PI) / 180;
        targetFov = (2 * Math.atan(Math.tan(baseRad / 2) / mag) * 180) / Math.PI;
      } else {
        targetFov = scope.zoomFov;
      }
    } else if (this.isShoulder) {
      targetFov = this.keybinds.settings.fov - 12;
    }
    const adsLerp = activeW ? 16 * GRIPS[activeW.attachments.grip].adsSpeedMult : 16;
    this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, dt * adsLerp);
    this.camera.updateProjectionMatrix();

    const eye = this.getEyePosition();
    const look = this.getLookDirection();
    const shakeX = this.screenShake > 0 ? (Math.random() - 0.5) * this.screenShake * 0.08 : 0;
    const shakeY = this.screenShake > 0 ? (Math.random() - 0.5) * this.screenShake * 0.08 : 0;

    const showTpp = (this.cameraMode === 'tpp' || this.phase === 'plane' || this.isFreefalling || this.isParachuting) && !this.isAds && this.phase !== 'lobby';
    const drivingVeh = this.inVehicleId ? this.vehicles.vehicles.find(vh => vh.id === this.inVehicleId && vh.alive) ?? null : null;
    const camYaw = this.getCameraYaw();
    const camPitch = this.getCameraPitch();
    const camCp = Math.cos(camPitch);
    const camLook = { x: -Math.sin(camYaw) * camCp, y: Math.sin(camPitch), z: -Math.cos(camYaw) * camCp };

    if (this.phase === 'plane') {
      const dist = 34;
      const elev = Math.max(4, 12 - Math.sin(camPitch) * 18);
      this.camera.position.set(this.playerPos.x - camLook.x * dist, this.playerPos.y + elev, this.playerPos.z - camLook.z * dist);
      this.camera.lookAt(this.playerPos.x, this.playerPos.y, this.playerPos.z);
      this.charRenderer.playerRig.root.visible = false;
    } else if (drivingVeh && !showTpp) {
      // TRUE FIRST-PERSON VEHICLE COCKPIT / HANDLEBAR VIEW!
      const fx = -Math.sin(drivingVeh.yaw);
      const fz = -Math.cos(drivingVeh.yaw);
      const rx = Math.cos(drivingVeh.yaw);
      const rz = -Math.sin(drivingVeh.yaw);
      const localRight = drivingVeh.type === 'jeep' ? -0.45 : 0;
      const localFwd = drivingVeh.type === 'jeep' ? 0.02 : 0.06;
      const localUp = drivingVeh.type === 'jeep' ? 1.62 : 1.54;
      this.camera.position.set(
        drivingVeh.x + rx * localRight + fx * localFwd,
        drivingVeh.y + localUp,
        drivingVeh.z + rz * localRight + fz * localFwd
      );
      this.camera.rotation.order = 'YXZ';
      this.camera.rotation.set(
        this.pitch + drivingVeh.pitch * 0.65 + shakeY,
        drivingVeh.yaw + this.vehicleLookYawOffset + shakeX,
        drivingVeh.roll * 0.45
      );
      this.charRenderer.playerRig.root.visible = false;
    } else if (showTpp) {
      const camDist = drivingVeh ? 7.6 : this.isFreefalling || this.isParachuting ? 7.0 : 3.9;
      const shoulderOffset = drivingVeh ? 0 : 0.65;
      const viewYaw = camYaw;
      const lookVec = camLook;
      const rx = Math.cos(viewYaw);
      const rz = -Math.sin(viewYaw);
      const desired = {
        x: eye.x - lookVec.x * camDist + rx * shoulderOffset,
        y: eye.y - lookVec.y * camDist + (drivingVeh ? 1.8 : 0.55),
        z: eye.z - lookVec.z * camDist + rz * shoulderOffset
      };
      const rayDir = { x: desired.x - eye.x, y: desired.y - eye.y, z: desired.z - eye.z };
      const rayLen = Math.hypot(rayDir.x, rayDir.y, rayDir.z) || 1;
      const hit = this.collision.raycast(eye, rayDir, rayLen);
      const safeDist = hit.hit ? Math.max(0.55, hit.distance - 0.25) : rayLen;
      this.camera.position.set(
        eye.x + (rayDir.x / rayLen) * safeDist,
        eye.y + (rayDir.y / rayLen) * safeDist,
        eye.z + (rayDir.z / rayLen) * safeDist
      );
      this.camera.rotation.order = 'YXZ';
      this.camera.rotation.set(camPitch + shakeY, viewYaw + shakeX, -this.lean * 0.08);
      this.charRenderer.playerRig.root.visible = !drivingVeh;
    } else {
      this.camera.position.set(eye.x, eye.y, eye.z);
      this.camera.rotation.order = 'YXZ';
      this.camera.rotation.set(camPitch + shakeY, camYaw + shakeX, -this.lean * 0.16);
      this.charRenderer.playerRig.root.visible = false;
    }

    const camoActive = this.innovation.camoActiveTimer > 0;

    const moveSpeed = Math.hypot(this.playerVel.x, this.playerVel.z);
    this.charRenderer.playerRig.root.position.set(this.playerPos.x, this.playerPos.y, this.playerPos.z);
    this.charRenderer.playerRig.root.rotation.y = this.yaw;
    animateSoldierRig(
      this.charRenderer.playerRig,
      this.stance,
      this.lean,
      this.bobPhase,
      this.isParachuting,
      this.isFreefalling,
      camoActive,
      dt,
      moveSpeed,
      activeW?.weaponId ?? null,
      this.inventory.helmet.tier,
      true,
      activeW?.attachments
    );

    const isMoving = moveSpeed > 0.8 && this.grounded;
    const boltState = this.getBoltCycleState();
    this.charRenderer.updateViewmodel({
      dt, time: this.matchTime,
      showFpp: !showTpp && !drivingVeh && this.phase === 'playing' && !this.getActiveScopeOverlay(),
      weaponId: activeW?.weaponId ?? null,
      attachments: activeW?.attachments,
      isThrowableHand: this.inventory.handSlot === 'throwable',
      isCooked: this.throwables.isCooked,
      isAds: this.isAds, isShoulder: this.isShoulder,
      recoilKick: this.recoilKick,
      reloadProgress: this.channel?.kind === 'reload' ? this.channel.elapsed / this.channel.duration : 0,
      boltProgress: boltState ? boltState.progress : 0,
      bobPhase: this.bobPhase, isMoving, camoActive,
      freeLookYaw: this.freeLookYawOffset,
      freeLookPitch: this.freeLookPitchOffset
    });

    this.charRenderer.syncAIAgents(this.ai.agents, this.playerPos, dt);

    const arcPts = this.throwables.isAiming
      ? this.throwables.predictArc(eye, look, this.throwables.cookType, this.throwables.lowThrow, this.innovation.getGravityMult(this.playerPos.x, this.playerPos.z))
      : null;

    // Fast O(1) spatial query for visible ground loot within 65m (+ all deathboxes)
    const visibleLoot = this.lootIndex.queryRadius(this.playerPos.x, this.playerPos.z, 65, true);
    const weatherVisual = this.weather.getVisualParams();
    this.audio.setWeatherAmbient(this.phase === 'lobby' ? 'none' : weatherVisual.particleType, weatherVisual.ambientGain);

    this.worldRenderer.syncDynamic({
      dt, time: this.matchTime,
      blueX: this.zone.blueX, blueZ: this.zone.blueZ, blueRadius: this.zone.blueRadius,
      zoneEnabled: this.zone.stage !== 'disabled',
      anomaly: this.innovation.anomaly,
      pulseWaveOrigin: this.innovation.radarPulseOrigin,
      pulseWaveRemaining: this.innovation.radarActiveTimer,
      projectiles: this.ballistics.projectiles,
      thrown: this.throwables.activeProjectiles,
      visibleLoot,
      vehicles: this.vehicles.vehicles,
      shields: this.innovation.shields,
      airdrops: this.innovation.airdrops,
      drones: this.innovation.drones,
      smokeClouds: this.throwables.smokeClouds,
      fireZones: this.throwables.fireZones,
      steelTargets: this.worldData.steelTargets,
      trainingDummies: this.worldData.trainingDummies,
      plane: this.innovation.plane,
      playerPos: this.playerPos,
      arcPoints: arcPts,
      grappleActive: this.innovation.grappleActive,
      grappleTarget: this.innovation.grappleTarget,
      weather: weatherVisual
    });

    this.renderer.render(this.scene, this.camera);

    this.espRenderer.render({
      camera: this.camera,
      playerPos: this.playerPos,
      agents: this.ai.agents.filter(a => !a.inPlane),
      loot: visibleLoot,
      vehicles: this.vehicles.vehicles,
      airdrops: this.innovation.airdrops,
      espEnemies: this.cheat.state.espEnemies && this.phase === 'playing',
      espLootAndVehicles: this.cheat.state.espLootAndVehicles && this.phase === 'playing',
      radarActive: this.innovation.radarActiveTimer > 0 && this.phase === 'playing'
    });
  }
}

export { MAP_LIST };
