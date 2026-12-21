import { describe, it, expect } from 'vitest';
import { InventorySystem } from '../src/core/InventorySystem';
import { decideNextAIState } from '../src/ai/AISystem';
import { HELMETS, VESTS } from '../src/data/items';

describe('Inventory & AI State Machine', () => {
  it('auto-equips attachments to active weapon and Armor Repair restores 50% durability', () => {
    const inv = new InventorySystem();
    inv.reset(false);
    inv.giveWeapon('m416', false);

    const scopeRes = inv.pickupLoot({
      id: 's1', kind: 'scope', label: '4倍镜', position: { x: 0, y: 0, z: 0 }, color: '#fff', rarity: 'rare', scopeId: 'scope4x'
    });
    expect(scopeRes.success).toBe(true);
    expect(inv.primary?.attachments.scope).toBe('scope4x');

    inv.helmet = { tier: 3, durability: 0, maxDurability: HELMETS[3].maxDurability };
    inv.vest = { tier: 2, durability: 40, maxDurability: VESTS[2].maxDurability };
    inv.applyArmorRepair('armor_repair');
    expect(inv.helmet.durability).toBeCloseTo(HELMETS[3].maxDurability * 0.5, 1);
    expect(inv.vest.durability).toBeCloseTo(40 + VESTS[2].maxDurability * 0.5, 1);
  });

  it('AI transitions validly between PARACHUTE, ROTATE_ZONE, HEAL, COMBAT, and LOOT', () => {
    expect(decideNextAIState({ isParachuting: true, hp: 100, medCount: 1, outsideSafe: false, outsideBlue: false, hasVisibleTarget: true })).toBe('PARACHUTE');
    expect(decideNextAIState({ isParachuting: false, hp: 100, medCount: 1, outsideSafe: true, outsideBlue: true, hasVisibleTarget: true })).toBe('ROTATE_ZONE');
    expect(decideNextAIState({ isParachuting: false, hp: 30, medCount: 1, outsideSafe: false, outsideBlue: false, hasVisibleTarget: false })).toBe('HEAL');
    expect(decideNextAIState({ isParachuting: false, hp: 80, medCount: 1, outsideSafe: false, outsideBlue: false, hasVisibleTarget: true })).toBe('COMBAT');
    expect(decideNextAIState({ isParachuting: false, hp: 90, medCount: 1, outsideSafe: false, outsideBlue: false, hasVisibleTarget: false })).toBe('LOOT');
  });
});
