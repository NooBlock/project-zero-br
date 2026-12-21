import { describe, it, expect } from 'vitest';
import { SCOPES, VESTS, HELMETS } from '../src/data/items';
import { WEAPONS } from '../src/data/weapons';
import { InventorySystem } from '../src/core/InventorySystem';
import { TerrainHeightfield } from '../src/world/TerrainHeightfield';
import { SpatialCollision } from '../src/world/SpatialCollision';
import { BallisticsSystem } from '../src/combat/BallisticsSystem';
import { ThrowableSystem } from '../src/combat/ThrowableSystem';
import { SafeZoneSystem } from '../src/core/SafeZoneSystem';
import { AISystem } from '../src/ai/AISystem';
import { MAPS } from '../src/data/maps';

describe('v3.0 Physics, Weight, Swaps, Scopes & Fixes', () => {
  it('deathboxes created from airborne AI raycast firmly onto the ground (never float)', () => {
    const terrain = new TerrainHeightfield(MAPS.emerald_isle);
    const col = new SpatialCollision(terrain);
    const ai = new AISystem(col, new BallisticsSystem(col), new ThrowableSystem(col), new SafeZoneSystem(1800, true, 1));
    ai.spawnAll(1, 'standard', 1800);
    const agent = ai.agents[0];
    agent.position = { x: 0, y: 120, z: -80 }; // mid-air!
    const box = ai.createDeathbox(agent);
    const groundY = terrain.getHeight(0, -80);
    expect(box.position.y).toBeCloseTo(groundY + 0.05, 1);
    expect(box.position.y).toBeLessThan(groundY + 0.3);
  });

  it('AI applies gravity and stays grounded instead of floating on slopes', () => {
    const terrain = new TerrainHeightfield(MAPS.emerald_isle);
    const col = new SpatialCollision(terrain);
    const ai = new AISystem(col, new BallisticsSystem(col), new ThrowableSystem(col), new SafeZoneSystem(1800, true, 1));
    ai.spawnAll(1, 'standard', 1800);
    const a = ai.agents[0];
    a.inPlane = false;
    a.state = 'LOOT';
    a.isParachuting = false;
    const gy = terrain.getHeight(100, 100);
    a.position = { x: 100, y: gy + 6, z: 100 }; // start 6m above ground!
    a.velY = 0;

    const dummyPlayer = {
      id: 'player', name: '你', isPlayer: true, alive: true, inPlane: true,
      position: { x: 0, y: 180, z: 0 }, yaw: 0, stance: 'stand' as const, lean: 0,
      helmet: { tier: 0 as const, durability: 0, maxDurability: 0 },
      vest: { tier: 0 as const, durability: 0, maxDurability: 0 }
    };
    for (let i = 0; i < 90; i++) {
      ai.update(1 / 60, dummyPlayer, () => {}, () => {});
    }
    expect(a.position.y).toBeCloseTo(terrain.getHeight(a.position.x, a.position.z), 1);
  });

  it('replacing a weapon directly transfers attachments onto the new weapon, refunds mag ammo, and returns replacedWeaponId', () => {
    const inv = new InventorySystem();
    inv.reset(false);
    inv.backpackTier = 3; // plenty of space
    inv.giveWeaponWithSwap('m416', true, 'primary'); // has reddot, compensator, tac_grip, ext_quick_mag
    const oldMag = inv.primary!.ammoInMag;
    const before556 = inv.ammo['5.56'];

    const swap = inv.giveWeaponWithSwap('akm', false, 'primary');
    expect(swap.replacedWeaponId).toBe('m416');
    expect(swap.transferredCount).toBe(4);
    expect(inv.ammo['5.56']).toBe(before556 + oldMag);
    expect(inv.primary!.attachments.scope).toBe('reddot');
    expect(inv.primary!.attachments.muzzle).toBe('compensator');
    expect(inv.primary!.attachments.grip).toBe('tac_grip');
    expect(inv.primary!.attachments.mag).toBe('ext_quick_mag');
  });

  it('backpack weight excludes Weapon 1/2, mounted attachments, worn armor, and 1 unit of default quick-slot throwable', () => {
    const inv = new InventorySystem();
    inv.reset(false);
    inv.backpackTier = 0; // cap = 120
    inv.meds = { bandage: 0, first_aid: 0, medkit: 0, energy_drink: 0, painkiller: 0 };
    inv.throwables = { frag: 1, smoke: 0, flash: 0, molotov: 0 };
    inv.selectedThrowable = 'frag';
    inv.utilities = { armor_repair: 0, portable_plate: 0 };

    // Wearing 2 full-kitted weapons + Lv3 armor + 1 default frag = ZERO backpack weight!
    inv.helmet = { tier: 3, durability: HELMETS[3].maxDurability, maxDurability: HELMETS[3].maxDurability };
    inv.vest = { tier: 3, durability: VESTS[3].maxDurability, maxDurability: VESTS[3].maxDurability };
    inv.giveWeaponWithSwap('amr', true, 'primary');
    inv.giveWeaponWithSwap('m416', true, 'secondary');
    expect(inv.getCurrentWeight()).toBe(0);

    // Adding a 2nd frag counts weight (16)
    inv.throwables.frag = 2;
    expect(inv.getCurrentWeight()).toBe(16);

    // Adding 100 rounds of 5.56 (0.5 each) adds 50 weight -> total 66
    inv.ammo['5.56'] = 100;
    expect(inv.getCurrentWeight()).toBe(66);

    // Attempting to grab 100 rounds of .50BMG (200 weight) clamps to remaining free capacity (54 -> 27 rounds)
    const r = inv.pickupLoot({
      id: 'big_ammo', kind: 'ammo', label: '.50BMG', position: { x: 0, y: 0, z: 0 }, color: '#fff', rarity: 'mythic', ammoType: '.50BMG', amount: 100
    });
    expect(r.success).toBe(true);
    expect(r.partialAmount).toBe(27);
    expect(inv.getCurrentWeight()).toBeLessThanOrEqual(inv.getCapacity());
  });

  it('4x (1-4x), 6x (3-6x), and 8x (4-8x) variable scopes expose accurate zoom bounds', () => {
    expect(SCOPES.scope4x.minZoom).toBe(1.0);
    expect(SCOPES.scope4x.maxZoom).toBe(4.0);
    expect(SCOPES.scope6x.minZoom).toBe(3.0);
    expect(SCOPES.scope6x.maxZoom).toBe(6.0);
    expect(SCOPES.scope8x.minZoom).toBe(4.0);
    expect(SCOPES.scope8x.maxZoom).toBe(8.0);
    expect(WEAPONS.amr.damage).toBe(170);
  });
});
