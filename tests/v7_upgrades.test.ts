import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { MAPS } from '../src/data/maps';
import { TerrainHeightfield } from '../src/world/TerrainHeightfield';
import { SpatialCollision } from '../src/world/SpatialCollision';
import { LootSpatialIndex } from '../src/world/LootSpatialIndex';
import { AISystem } from '../src/ai/AISystem';
import { BallisticsSystem } from '../src/combat/BallisticsSystem';
import { ThrowableSystem } from '../src/combat/ThrowableSystem';
import { SafeZoneSystem } from '../src/core/SafeZoneSystem';
import { InventorySystem } from '../src/core/InventorySystem';
import { LootItem } from '../src/core/types';
import { createWeaponLoot, MapGenerator } from '../src/world/MapGenerator';
import { WEAPONS } from '../src/data/weapons';
import { createWeaponMesh } from '../src/render/AssetLibrary';
import { isBoltActionWeapon } from '../src/game/GameEngine';

describe('v7.0 Exact Triangle Terrain & Realistic AI Scavenging', () => {
  it('matches rendered PlaneGeometry hillside triangles within 2mm everywhere (zero sinking)', () => {
    for (const mapId of ['emerald_isle', 'crimson_mesa', 'aurora_tundra'] as const) {
      const cfg = MAPS[mapId];
      const terrain = new TerrainHeightfield(cfg);
      const geo = new THREE.PlaneGeometry(cfg.size, cfg.size, terrain.gridSegs, terrain.gridSegs);
      geo.rotateX(-Math.PI / 2);
      const posAttr = geo.attributes.position;
      for (let i = 0; i < posAttr.count; i++) {
        posAttr.setY(i, terrain.gridHeights[i]);
      }
      geo.computeVertexNormals();
      const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
      mesh.updateMatrixWorld(true);

      const ray = new THREE.Raycaster();
      const down = new THREE.Vector3(0, -1, 0);
      let checked = 0;
      for (let i = 0; i < 40; i++) {
        const x = -1350 + (i * 73) % 2700;
        const z = -1280 + (i * 137) % 2560;
        ray.set(new THREE.Vector3(x, 400, z), down);
        const hits = ray.intersectObject(mesh, false);
        expect(hits.length).toBeGreaterThan(0);
        const meshY = hits[0].point.y;
        const physY = terrain.getHeight(x, z);
        expect(Math.abs(meshY - physY)).toBeLessThan(0.002);
        checked++;
      }
      expect(checked).toBe(40);
      geo.dispose();
    }
  });

  it('AI starts light, scavenges armor/backpacks/attachments/meds/airdrops, and drops all worn items in deathbox', () => {
    const cfg = MAPS.training_range;
    const terrain = new TerrainHeightfield(cfg);
    const col = new SpatialCollision(terrain);
    const zone = new SafeZoneSystem(cfg.halfSize, false, 1);
    const ai = new AISystem(col, new BallisticsSystem(col), new ThrowableSystem(col), zone);
    ai.spawnAll(1, 'standard', cfg.halfSize);
    const a = ai.agents[0];
    a.inPlane = false;
    a.isParachuting = false;
    a.state = 'LOOT';
    a.position = { x: 0, y: 0, z: 0 };

    const lootIndex = new LootSpatialIndex();
    const removedIds: string[] = [];
    const items: LootItem[] = [
      { id: 't_h3', kind: 'helmet', label: '3级特种盔', position: { x: 2, y: 0.1, z: 0 }, color: '#f59e0b', rarity: 'epic', tier: 3 },
      { id: 't_v3', kind: 'vest', label: '3级防弹衣', position: { x: 2, y: 0.1, z: 0 }, color: '#f59e0b', rarity: 'epic', tier: 3 },
      { id: 't_b3', kind: 'backpack', label: '3级背包', position: { x: 2, y: 0.1, z: 0 }, color: '#f59e0b', rarity: 'epic', tier: 3 },
      { id: 't_sc', kind: 'scope', label: '6倍镜', position: { x: 2, y: 0.1, z: 0 }, color: '#38bdf8', rarity: 'epic', scopeId: 'scope6x' },
      { id: 't_mz', kind: 'muzzle', label: '枪口补偿器', position: { x: 2, y: 0.1, z: 0 }, color: '#94a3b8', rarity: 'common', muzzleId: 'compensator' },
      { id: 't_gr', kind: 'grip', label: '垂直握把', position: { x: 2, y: 0.1, z: 0 }, color: '#34d399', rarity: 'rare', gripId: 'tac_grip' },
      { id: 't_mg', kind: 'mag', label: '快速扩容弹匣', position: { x: 2, y: 0.1, z: 0 }, color: '#a3e635', rarity: 'epic', magId: 'ext_quick_mag' },
      { id: 't_md', kind: 'med', label: '急救包', position: { x: 2, y: 0.1, z: 0 }, color: '#4ade80', rarity: 'common', medId: 'first_aid', amount: 2 },
      { id: 't_fr', kind: 'throwable', label: '破片手雷', position: { x: 2, y: 0.1, z: 0 }, color: '#ef4444', rarity: 'common', throwableId: 'frag', amount: 1 },
      {
        id: 't_air', kind: 'airdrop', label: '空投补给箱', position: { x: 2, y: 0.1, z: 0 }, color: '#ef4444', rarity: 'mythic',
        lockedByDrones: 0,
        contents: [createWeaponLoot('awm', { x: 2, y: 0.1, z: 0 })]
      }
    ];
    lootIndex.loadAll(items);

    const player = {
      id: 'player', name: '你', isPlayer: true, alive: true,
      position: { x: 999, y: 0, z: 999 }, yaw: 0, stance: 'stand' as const, lean: 0,
      helmet: { tier: 0 as const, durability: 0, maxDurability: 0 },
      vest: { tier: 0 as const, durability: 0, maxDurability: 0 }
    };

    for (let step = 0; step < 30; step++) {
      ai.update(0.15, player, () => {}, () => {}, undefined, 1.0, undefined, lootIndex, (it) => {
        removedIds.push(it.id);
        lootIndex.remove(it.id);
      });
    }

    expect(removedIds.length).toBeGreaterThanOrEqual(8);
    expect(a.helmet.tier).toBe(3);
    expect(a.vest.tier).toBe(3);
    expect(a.backpackTier).toBe(3);
    expect(a.attachments.scope).toBe('scope6x');
    expect(a.attachments.muzzle).toBe('compensator');
    expect(a.attachments.grip).toBe('tac_grip');
    expect(a.attachments.mag).toBe('ext_quick_mag');
    expect(a.weaponId).toBe('awm');
    expect(a.lootedAirdrop).toBe(true);
    expect(a.meds.first_aid).toBeGreaterThanOrEqual(2);

    // Damage helmet slightly and verify deathbox preserves actual remaining durability
    a.helmet.durability = 180;
    const box = ai.createDeathbox(a);
    const contents = box.contents ?? [];
    expect(box.rarity).toBe('mythic');
    expect(contents.some(c => c.kind === 'weapon' && c.weaponId === 'awm')).toBe(true);
    expect(contents.some(c => c.kind === 'helmet' && c.tier === 3 && c.durability === 180)).toBe(true);
    expect(contents.some(c => c.kind === 'vest' && c.tier === 3)).toBe(true);
    expect(contents.some(c => c.kind === 'backpack' && c.tier === 3)).toBe(true);
    expect(contents.some(c => c.kind === 'scope' && c.scopeId === 'scope6x')).toBe(true);
    expect(contents.some(c => c.kind === 'muzzle' && c.muzzleId === 'compensator')).toBe(true);
    expect(contents.some(c => c.kind === 'grip' && c.gripId === 'tac_grip')).toBe(true);
    expect(contents.some(c => c.kind === 'mag' && c.magId === 'ext_quick_mag')).toBe(true);
    expect(contents.some(c => c.kind === 'med' && c.medId === 'first_aid')).toBe(true);

    // Player can genuinely loot & equip the helmet, vest, backpack and attachments from the deathbox!
    const inv = new InventorySystem();
    inv.reset(false);
    const hLoot = contents.find(c => c.kind === 'helmet')!;
    const vLoot = contents.find(c => c.kind === 'vest')!;
    const bLoot = contents.find(c => c.kind === 'backpack')!;
    expect(inv.pickupLoot(hLoot).success).toBe(true);
    expect(inv.helmet.tier).toBe(3);
    expect(inv.helmet.durability).toBe(180);
    expect(inv.pickupLoot(vLoot).success).toBe(true);
    expect(inv.vest.tier).toBe(3);
    expect(inv.pickupLoot(bLoot).success).toBe(true);
    expect(inv.backpackTier).toBe(3);
  });

  it('lands parachuting players and AI cleanly on building rooftops instead of clipping to 1F', () => {
    const cfg = MAPS.training_range;
    const terrain = new TerrainHeightfield(cfg);
    const col = new SpatialCollision(terrain);
    const gen = new MapGenerator(cfg, terrain, col);
    gen.generate();

    // Training Range 3-story building sits at (-68, 0, -18), rooftop height > 11.5m
    const roofY = col.getLandingSurfaceY(-68, -18, 30);
    expect(roofY).toBeGreaterThan(11.5);
    // Below roof returns ground/1F floor, never snaps upward through ceiling
    expect(col.getLandingSurfaceY(-68, -18, 2.0)).toBeLessThan(1.0);

    const zone = new SafeZoneSystem(cfg.halfSize, false, 1);
    const ai = new AISystem(col, new BallisticsSystem(col), new ThrowableSystem(col), zone);
    ai.spawnAll(1, 'standard', cfg.halfSize);
    const a = ai.agents[0];
    a.inPlane = false;
    a.state = 'PARACHUTE';
    a.isParachuting = true;
    a.position = { x: -68, y: 24, z: -18 };
    a.dropTargetX = -68;
    a.dropTargetZ = -18;

    const farPlayer = {
      id: 'player', name: '你', isPlayer: true, alive: true,
      position: { x: 999, y: 0, z: 999 }, yaw: 0, stance: 'stand' as const, lean: 0,
      helmet: { tier: 0 as const, durability: 0, maxDurability: 0 },
      vest: { tier: 0 as const, durability: 0, maxDurability: 0 }
    };
    for (let i = 0; i < 40 && a.isParachuting; i++) {
      ai.update(0.1, farPlayer, () => {}, () => {});
    }
    expect(a.isParachuting).toBe(false);
    expect(a.position.y).toBeCloseTo(roofY, 1);
    expect(a.position.y).toBeGreaterThan(11.5);
  });

  it('drops replaced Lv1/Lv2 helmet/vest/backpack with durability and auto-drops overflow when dropping/downgrading backpack', () => {
    const inv = new InventorySystem();
    inv.reset(false);
    inv.helmet = { tier: 2, durability: 112, maxDurability: 150 };
    inv.vest = { tier: 1, durability: 140, maxDurability: 200 };
    inv.backpackTier = 2;

    const rH = inv.pickupLoot({ id: 'h3', kind: 'helmet', label: '3级特种盔', position: { x: 0, y: 0, z: 0 }, color: '#f59e0b', rarity: 'epic', tier: 3 });
    expect(rH.success).toBe(true);
    expect(rH.replacedGear).toEqual({ kind: 'helmet', tier: 2, durability: 112 });

    const rV = inv.pickupLoot({ id: 'v3', kind: 'vest', label: '3级防弹衣', position: { x: 0, y: 0, z: 0 }, color: '#f59e0b', rarity: 'epic', tier: 3 });
    expect(rV.success).toBe(true);
    expect(rV.replacedGear).toEqual({ kind: 'vest', tier: 1, durability: 140 });

    const rB = inv.pickupLoot({ id: 'b3', kind: 'backpack', label: '3级背包', position: { x: 0, y: 0, z: 0 }, color: '#f59e0b', rarity: 'epic', tier: 3 });
    expect(rB.success).toBe(true);
    expect(rB.replacedGear).toEqual({ kind: 'backpack', tier: 2 });

    // Fill Lv3 backpack well past Lv0 capacity (120)
    inv.ammo['5.56'] = 240; // 120 weight
    inv.ammo['7.62'] = 120; // 84 weight
    inv.spareScopes.push('scope6x', 'scope8x'); // 38 weight
    inv.meds.medkit = 4; // 72 weight
    expect(inv.getCurrentWeight()).toBeGreaterThan(280);

    // Drag-swap Lv3 bag down to Lv1 (cap 210)
    const downSwap = inv.pickupLoot({ id: 'b1', kind: 'backpack', label: '1级背包', position: { x: 0, y: 0, z: 0 }, color: '#94a3b8', rarity: 'common', tier: 1 }, undefined, true);
    expect(downSwap.success).toBe(true);
    expect(downSwap.replacedGear).toEqual({ kind: 'backpack', tier: 3 });
    expect(downSwap.overflowDrops?.length).toBeGreaterThan(0);
    expect(inv.getCurrentWeight()).toBeLessThanOrEqual(inv.getCapacity() + 0.05);

    // Drop remaining Lv1 bag completely (cap 120) -> overflow items shed automatically!
    const droppedBag = inv.dropGearSlot('backpack');
    expect(droppedBag?.dropped).toEqual({ kind: 'backpack', tier: 1 });
    expect(droppedBag?.overflowDrops.length).toBeGreaterThan(0);
    expect(inv.backpackTier).toBe(0);
    expect(inv.getCurrentWeight()).toBeLessThanOrEqual(inv.getCapacity() + 0.05);

    // Drag-swap Lv3 helmet down to Lv1 preserves Lv3 on ground drop info
    const downH = inv.pickupLoot({ id: 'h1', kind: 'helmet', label: '1级防暴盔', position: { x: 0, y: 0, z: 0 }, color: '#94a3b8', rarity: 'common', tier: 1 }, undefined, true);
    expect(downH.success).toBe(true);
    expect(downH.replacedGear?.kind).toBe('helmet');
    expect(downH.replacedGear?.tier).toBe(3);
  });

  it('adds animated bolt_handle mesh and bolt-action detection for SR rifles and Rail-X', () => {
    expect(isBoltActionWeapon(WEAPONS.kar98k)).toBe(true);
    expect(isBoltActionWeapon(WEAPONS.awm)).toBe(true);
    expect(isBoltActionWeapon(WEAPONS.amr)).toBe(true);
    expect(isBoltActionWeapon(WEAPONS.railx)).toBe(true);
    expect(isBoltActionWeapon(WEAPONS.m416)).toBe(false);
    expect(isBoltActionWeapon(WEAPONS.sks)).toBe(false);
    expect(isBoltActionWeapon(WEAPONS.mini14)).toBe(false);

    for (const id of ['kar98k', 'awm', 'amr']) {
      const mesh = createWeaponMesh(id, { scope: 'scope8x', muzzle: 'suppressor', grip: 'none', mag: 'none' }, true);
      expect(mesh.getObjectByName('bolt_handle')).toBeTruthy();
    }
  });
});
