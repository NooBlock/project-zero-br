import { describe, it, expect } from 'vitest';
import { MAPS } from '../src/data/maps';
import { TerrainHeightfield } from '../src/world/TerrainHeightfield';
import { SpatialCollision } from '../src/world/SpatialCollision';
import { BallisticsSystem } from '../src/combat/BallisticsSystem';
import { ThrowableSystem } from '../src/combat/ThrowableSystem';
import { SafeZoneSystem } from '../src/core/SafeZoneSystem';
import { LootSpatialIndex } from '../src/world/LootSpatialIndex';
import { AISystem, decideNextAIState } from '../src/ai/AISystem';
import { createWeaponLoot } from '../src/world/MapGenerator';
import { ACTION_LABELS, DEFAULT_KEYBINDS, formatCodeLabel, KeybindManager } from '../src/input/KeybindManager';

describe('v7.4 AI Line-of-Sight, Dispersed Unarmed Drops & Free Look', () => {
  it('blocks AI detection and firing through thin walls and upper floors (zero wallhack)', () => {
    const cfg = MAPS.training_range;
    const terrain = new TerrainHeightfield(cfg);
    const col = new SpatialCollision(terrain);
    // Add a thin 0.3m wall at z = -10 and a floor slab at y = 3.2
    col.addBox({ id: 'thin_wall', minX: -12, maxX: 12, minY: 0, maxY: 4, minZ: -10.15, maxZ: -9.85, tag: 'wall' });
    col.addBox({ id: 'floor_slab', minX: -12, maxX: 12, minY: 3.1, maxY: 3.4, minZ: -35, maxZ: -15, tag: 'floor' });

    const bal = new BallisticsSystem(col);
    const thr = new ThrowableSystem(col);
    const zone = new SafeZoneSystem(cfg.halfSize, false, 1);
    const ai = new AISystem(col, bal, thr, zone);
    ai.spawnAll(1, 'nightmare', cfg.halfSize);
    const a = ai.agents[0];
    a.inPlane = false;
    a.isParachuting = false;
    a.state = 'LOOT';
    a.position = { x: 0, y: 0, z: 0 };
    a.yaw = 0; // facing -Z toward wall
    a.weaponId = 'm416';
    a.ammo = { '5.56': 90 };
    a.ammoInMag = 30;
    a.magSize = 30;

    // Player hugs the opposite side of the thin wall (0.38m behind wall)
    const wallPlayer = {
      id: 'player', name: '你', isPlayer: true, alive: true,
      position: { x: 0, y: 0, z: -10.53 }, yaw: Math.PI, stance: 'stand' as const, lean: 0,
      helmet: { tier: 0 as const, durability: 0, maxDurability: 0 },
      vest: { tier: 0 as const, durability: 0, maxDurability: 0 }
    };

    expect(ai.hasLineOfSight({ x: 0, y: 1.5, z: 0 }, { x: 0, y: 1.38, z: -10.53 })).toBe(false);
    for (let i = 0; i < 40; i++) {
      ai.update(0.05, wallPlayer, () => {}, () => {});
    }
    expect(a.targetId).toBeNull();
    expect(a.state).not.toBe('COMBAT');
    expect(bal.projectiles.length).toBe(0);

    // Player directly upstairs separated by floor slab
    a.position = { x: 0, y: 0, z: -25 };
    const upstairsPlayer = {
      ...wallPlayer,
      position: { x: 0, y: 3.5, z: -25 }
    };
    expect(ai.hasLineOfSight({ x: 0, y: 1.5, z: -25 }, { x: 0, y: 4.88, z: -25 })).toBe(false);
    for (let i = 0; i < 20; i++) {
      ai.update(0.05, upstairsPlayer, () => {}, () => {});
    }
    expect(a.targetId).toBeNull();
    expect(bal.projectiles.length).toBe(0);
  });

  it('enforces AI forward FOV cone (sees front, ignores distant unalerted rear)', () => {
    const cfg = MAPS.training_range;
    const terrain = new TerrainHeightfield(cfg);
    const col = new SpatialCollision(terrain);
    const ai = new AISystem(col, new BallisticsSystem(col), new ThrowableSystem(col), new SafeZoneSystem(cfg.halfSize, false, 1));
    ai.spawnAll(1, 'standard', cfg.halfSize);
    const a = ai.agents[0];
    a.inPlane = false;
    a.isParachuting = false;
    a.state = 'LOOT';
    a.position = { x: 0, y: 0, z: 0 };
    a.waypoint = { x: 0, y: 0, z: -120 };
    a.yaw = 0; // facing -Z
    a.alertTimer = 0;
    a.weaponId = 'm416';
    a.ammo = { '5.56': 60 };
    a.ammoInMag = 30;
    a.magSize = 30;

    // 45m directly behind (+Z) -> NOT detected when unalerted
    const rearPlayer = {
      id: 'player', name: '你', isPlayer: true, alive: true,
      position: { x: 0, y: 0, z: 45 }, yaw: 0, stance: 'stand' as const, lean: 0,
      helmet: { tier: 0 as const, durability: 0, maxDurability: 0 },
      vest: { tier: 0 as const, durability: 0, maxDurability: 0 }
    };
    for (let i = 0; i < 15; i++) {
      a.perceptionTimer = 0;
      ai.update(0.05, rearPlayer, () => {}, () => {});
    }
    expect(a.targetId).toBeNull();

    // 45m directly ahead (-Z) -> detected cleanly
    const frontPlayer = { ...rearPlayer, position: { x: 0, y: 0, z: -45 } };
    a.perceptionTimer = 0;
    ai.update(0.05, frontPlayer, () => {}, () => {});
    expect(a.targetId).toBe('player');
    expect(a.state).toBe('COMBAT');
  });

  it('spawns all AI completely unarmed, dispersed across POIs, and prioritizes looting weapons before combat', () => {
    const cfg = MAPS.emerald_isle;
    const terrain = new TerrainHeightfield(cfg);
    const col = new SpatialCollision(terrain);
    const ai = new AISystem(col, new BallisticsSystem(col), new ThrowableSystem(col), new SafeZoneSystem(cfg.halfSize, true, 7));
    ai.spawnAll(79, 'standard', cfg.halfSize, { startX: -1400, startZ: 0, endX: 1400, endZ: 0, y: 185 });

    // Zero initial weapons, armor, bags, ammo, or meds
    expect(ai.agents.every(a => a.weaponId === null && a.secondaryWeaponId === null)).toBe(true);
    expect(ai.agents.every(a => a.ammoInMag === 0 && a.magSize === 0 && a.helmet.tier === 0 && a.vest.tier === 0 && a.backpackTier === 0)).toBe(true);
    expect(ai.agents.every(a => a.medCount === 0 && a.fragCount === 0)).toBe(true);

    // Wide map-wide dispersion across >= 14 POIs with spatial std dev > 450m
    const coveredPois = new Set<string>();
    let sumX = 0, sumZ = 0;
    for (const a of ai.agents) {
      sumX += a.dropTargetX;
      sumZ += a.dropTargetZ;
      for (const poi of cfg.pois) {
        if (Math.hypot(a.dropTargetX - poi.x, a.dropTargetZ - poi.z) <= poi.radius * 1.15) {
          coveredPois.add(poi.name);
        }
      }
    }
    const meanX = sumX / ai.agents.length;
    const meanZ = sumZ / ai.agents.length;
    let varSum = 0;
    for (const a of ai.agents) {
      varSum += (a.dropTargetX - meanX) ** 2 + (a.dropTargetZ - meanZ) ** 2;
    }
    const stdDev = Math.sqrt(varSum / ai.agents.length);
    expect(coveredPois.size).toBeGreaterThanOrEqual(14);
    expect(stdDev).toBeGreaterThan(450);

    // Unarmed AI never enters COMBAT even with a visible target
    expect(decideNextAIState({
      isParachuting: false, hp: 100, medCount: 0,
      outsideSafe: false, outsideBlue: false, hasVisibleTarget: true, hasWeapon: false
    })).toBe('LOOT');

    // Empty deathbox doesn't throw when an unarmed AI dies
    const emptyBox = ai.createDeathbox(ai.agents[0]);
    expect(emptyBox.kind).toBe('deathbox');

    // AI picks up a ground gun and can fight + drop it in deathbox
    const a = ai.agents[0];
    a.inPlane = false;
    a.isParachuting = false;
    a.state = 'LOOT';
    a.position = { x: 0, y: terrain.getHeight(0, 0), z: 0 };
    const lootIndex = new LootSpatialIndex();
    const gun = createWeaponLoot('m416', { x: 1.5, y: terrain.getHeight(1.5, 0), z: 0 });
    lootIndex.loadAll([gun]);
    expect(ai.scoreLootForAI(a, gun)).toBeGreaterThan(200);
    const farPlayer = {
      id: 'player', name: '你', isPlayer: true, alive: true,
      position: { x: 999, y: 0, z: 999 }, yaw: 0, stance: 'stand' as const, lean: 0,
      helmet: { tier: 0 as const, durability: 0, maxDurability: 0 },
      vest: { tier: 0 as const, durability: 0, maxDurability: 0 }
    };
    for (let i = 0; i < 10; i++) {
      ai.update(0.1, farPlayer, () => {}, () => {}, undefined, 1.0, undefined, lootIndex, (it) => lootIndex.remove(it.id));
    }
    expect(a.weaponId).toBe('m416');
    expect(a.ammoInMag).toBeGreaterThan(0);
    const armedBox = ai.createDeathbox(a);
    expect((armedBox.contents ?? []).some(c => c.kind === 'weapon' && c.weaponId === 'm416')).toBe(true);
  });

  it('registers AltLeft as default Free Look keybind and supports custom rebinding', () => {
    expect(DEFAULT_KEYBINDS.freeLook).toBe('AltLeft');
    expect(ACTION_LABELS.freeLook).toContain('自由视角');
    expect(formatCodeLabel('AltLeft')).toBe('Left Alt');
    const km = new KeybindManager();
    expect(km.matches('freeLook', 'AltLeft')).toBe(true);
    km.setBind('freeLook', 'Mouse1');
    expect(km.matches('freeLook', 'Mouse1')).toBe(true);
    expect(km.matches('freeLook', 'AltLeft')).toBe(false);
  });
});
