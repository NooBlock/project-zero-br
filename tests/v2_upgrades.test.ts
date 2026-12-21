import { describe, it, expect } from 'vitest';
import { MAPS } from '../src/data/maps';
import { TerrainHeightfield } from '../src/world/TerrainHeightfield';
import { SpatialCollision } from '../src/world/SpatialCollision';
import { MapGenerator } from '../src/world/MapGenerator';
import { LootSpatialIndex } from '../src/world/LootSpatialIndex';
import { AISystem } from '../src/ai/AISystem';
import { BallisticsSystem } from '../src/combat/BallisticsSystem';
import { ThrowableSystem } from '../src/combat/ThrowableSystem';
import { SafeZoneSystem, LARGE_BR_ZONE_PHASES } from '../src/core/SafeZoneSystem';
import { InventorySystem } from '../src/core/InventorySystem';
import { DEFAULT_SETTINGS } from '../src/input/KeybindManager';

describe('v2.0 Major Upgrades', () => {
  it('3600m Emerald Isle generates 9x area, 18 POIs, dense cover/trees & abundant loot indexed in O(1)', () => {
    const cfg = MAPS.emerald_isle;
    expect(cfg.size).toBe(3600);
    expect(cfg.pois.length).toBe(18);
    expect(cfg.aiCount).toBe(79);

    const terrain = new TerrainHeightfield(cfg);
    const col = new SpatialCollision(terrain);
    const gen = new MapGenerator(cfg, terrain, col);
    const world = gen.generate();

    expect(world.trees.length).toBeGreaterThanOrEqual(1500);
    expect(world.rocks.length).toBeGreaterThanOrEqual(700);
    expect(world.loot.length).toBeGreaterThanOrEqual(1000);

    const idx = new LootSpatialIndex();
    idx.loadAll(world.loot);
    expect(idx.size()).toBe(world.loot.length);

    const zone = new SafeZoneSystem(cfg.halfSize, true, 123);
    expect(zone.phases).toBe(LARGE_BR_ZONE_PHASES);
    expect(zone.phases.length).toBe(7);
  });

  it('Training Range includes dedicated attachments table, chips, signboards & Lv1/2/3 armored dummies', () => {
    const cfg = MAPS.training_range;
    const terrain = new TerrainHeightfield(cfg);
    const col = new SpatialCollision(terrain);
    const gen = new MapGenerator(cfg, terrain, col);
    const world = gen.generate();

    expect(world.trainingDummies.length).toBe(3);
    expect(world.trainingDummies.map(d => d.vestTier)).toEqual([1, 2, 3]);
    expect(world.signboards.length).toBeGreaterThanOrEqual(5);

    const scopes = world.loot.filter(l => l.kind === 'scope');
    const muzzles = world.loot.filter(l => l.kind === 'muzzle');
    const grips = world.loot.filter(l => l.kind === 'grip');
    const mags = world.loot.filter(l => l.kind === 'mag');
    expect(scopes.length).toBeGreaterThanOrEqual(6);
    expect(muzzles.length).toBeGreaterThanOrEqual(4);
    expect(grips.length).toBeGreaterThanOrEqual(2);
    expect(mags.length).toBeGreaterThanOrEqual(3);
    const tableScopes = scopes.filter(s => Math.abs(s.position.z - 5.5) < 0.2);
    expect(tableScopes.every(s => s.respawnTemplate)).toBe(true);
  });

  it('ALL AI start inside the transport plane, then jump -> freefall -> parachute -> loot', () => {
    const cfg = MAPS.emerald_isle;
    const terrain = new TerrainHeightfield(cfg);
    const col = new SpatialCollision(terrain);
    const bal = new BallisticsSystem(col);
    const thr = new ThrowableSystem(col);
    const zone = new SafeZoneSystem(cfg.halfSize, true, 42);
    const ai = new AISystem(col, bal, thr, zone);

    ai.spawnAll(20, 'standard', cfg.halfSize, { startX: -1200, startZ: 0, endX: 1200, endZ: 0, y: 185 });
    expect(ai.agents.every(a => a.inPlane && a.state === 'IN_PLANE')).toBe(true);

    const dummyPlayer = {
      id: 'player', name: '你', isPlayer: true, alive: true, inPlane: true,
      position: { x: -1200, y: 185, z: 0 }, yaw: 0, stance: 'stand' as const, lean: 0,
      helmet: { tier: 0 as const, durability: 0, maxDurability: 0 },
      vest: { tier: 0 as const, durability: 0, maxDurability: 0 }
    };

    // At progress 0.01, NO AI should have jumped yet!
    ai.update(1 / 60, dummyPlayer, () => {}, () => {}, { active: true, isMatchPlane: true, progress: 0.01, x: -1180, y: 185, z: 0 });
    expect(ai.agents.every(a => a.inPlane)).toBe(true);

    // At progress 0.95, ALL AI should have jumped out (FREEFALL/PARACHUTE)!
    ai.update(1 / 60, dummyPlayer, () => {}, () => {}, { active: true, isMatchPlane: true, progress: 0.95, x: 1100, y: 185, z: 0 });
    expect(ai.agents.every(a => !a.inPlane && (a.state === 'FREEFALL' || a.state === 'PARACHUTE'))).toBe(true);
  });

  it('Inventory supports attachment swap between weapons, unequip to backpack, and slot swap', () => {
    const inv = new InventorySystem();
    inv.reset(false);
    inv.giveWeapon('m416', true, 'primary');
    inv.giveWeapon('kar98k', false, 'secondary');
    expect(inv.primary?.attachments.scope).toBe('reddot');
    expect(inv.secondary?.attachments.scope).toBe('iron');

    inv.swapAttachmentBetweenWeapons('scope', 'primary', 'secondary');
    expect(inv.primary?.attachments.scope).toBe('iron');
    expect(inv.secondary?.attachments.scope).toBe('reddot');

    expect(inv.unequipAttachment('scope', 'secondary')).toBe(true);
    expect(inv.spareScopes).toContain('reddot');
    expect(inv.secondary?.attachments.scope).toBe('iron');

    inv.swapWeaponSlots();
    expect(inv.primary?.weaponId).toBe('kar98k');
    expect(inv.secondary?.weaponId).toBe('m416');
  });

  it('Sprint toggle defaults to true', () => {
    expect(DEFAULT_SETTINGS.sprintToggle).toBe(true);
  });
});
