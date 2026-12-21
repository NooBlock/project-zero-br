import { describe, it, expect } from 'vitest';
import { WEAPONS } from '../src/data/weapons';
import { HELMETS, VESTS } from '../src/data/items';
import { computeHitDamage } from '../src/combat/DamageModel';
import { BallisticsSystem } from '../src/combat/BallisticsSystem';
import { TerrainHeightfield } from '../src/world/TerrainHeightfield';
import { SpatialCollision } from '../src/world/SpatialCollision';
import { MAPS } from '../src/data/maps';

describe('Ballistics & Damage Model', () => {
  it('AMR torso shot deals 102 dmg against Lv2 vest (1-shot kill!) and 76.5 against Lv3 vest', () => {
    const lv2 = { tier: 2 as const, durability: VESTS[2].maxDurability, maxDurability: VESTS[2].maxDurability };
    const lv3 = { tier: 3 as const, durability: VESTS[3].maxDurability, maxDurability: VESTS[3].maxDurability };
    const noHelm = { tier: 0 as const, durability: 0, maxDurability: 0 };

    const hitLv2 = computeHitDamage({
      weapon: WEAPONS.amr,
      hitZone: 'torso',
      distance: 100,
      targetHp: 100,
      helmet: noHelm,
      vest: lv2
    });
    expect(hitLv2.hpDamage).toBeCloseTo(102, 2);
    expect(hitLv2.killed).toBe(true);
    expect(hitLv2.remainingHp).toBe(0);

    const hitLv3 = computeHitDamage({
      weapon: WEAPONS.amr,
      hitZone: 'torso',
      distance: 100,
      targetHp: 100,
      helmet: noHelm,
      vest: lv3
    });
    expect(hitLv3.hpDamage).toBeCloseTo(76.5, 2);
    expect(hitLv3.killed).toBe(false);
    expect(hitLv3.remainingHp).toBeCloseTo(23.5, 2);
  });

  it('AMR and AWM headshot 1-shots Lv3 helmet', () => {
    const h3 = { tier: 3 as const, durability: HELMETS[3].maxDurability, maxDurability: HELMETS[3].maxDurability };
    const v0 = { tier: 0 as const, durability: 0, maxDurability: 0 };
    expect(computeHitDamage({ weapon: WEAPONS.amr, hitZone: 'head', distance: 200, targetHp: 100, helmet: h3, vest: v0 }).killed).toBe(true);
    expect(computeHitDamage({ weapon: WEAPONS.awm, hitZone: 'head', distance: 200, targetHp: 100, helmet: h3, vest: v0 }).killed).toBe(true);
  });

  it('gravity drops projectile vertically and stops fast bullets at thin solid wall', () => {
    const terrain = new TerrainHeightfield(MAPS.training_range);
    const col = new SpatialCollision(terrain);
    col.addBox({ id: 'wall', minX: -5, maxX: 5, minY: 0, maxY: 6, minZ: -10.1, maxZ: -10.0, tag: 'wall' });

    const b = new BallisticsSystem(col);
    const p = b.spawnProjectile({
      ownerId: 'p',
      ownerName: 'p',
      isPlayer: true,
      weapon: WEAPONS.akm,
      origin: { x: 0, y: 2, z: 0 },
      direction: { x: 0, y: 0, z: -1 }
    });

    let worldHit = false;
    for (let i = 0; i < 60; i++) {
      b.update(1 / 60, [], [], [], () => 1.0, (ev) => {
        if (ev.kind === 'world' && ev.colliderId === 'wall') worldHit = true;
      });
    }
    expect(worldHit).toBe(true);
    expect(p.alive).toBe(false);

    // Unobstructed drop test
    const b2 = new BallisticsSystem(new SpatialCollision(terrain));
    const p2 = b2.spawnProjectile({
      ownerId: 'p',
      ownerName: 'p',
      isPlayer: true,
      weapon: WEAPONS.ump45,
      origin: { x: 0, y: 10, z: 0 },
      direction: { x: 0, y: 0, z: -1 }
    });
    for (let i = 0; i < 30; i++) {
      b2.update(1 / 60, [], [], [], () => 1.0, () => {});
    }
    expect(p2.position.y).toBeLessThan(9.2);
    expect(p2.velocity.y).toBeLessThan(-3);
  });

  it('godMode blocks all damage and oneShotKill forces lethal damage', () => {
    const v3 = { tier: 3 as const, durability: 250, maxDurability: 250 };
    const h3 = { tier: 3 as const, durability: 230, maxDurability: 230 };
    expect(computeHitDamage({ weapon: WEAPONS.amr, hitZone: 'head', distance: 5, targetHp: 100, helmet: h3, vest: v3, godMode: true }).hpDamage).toBe(0);
    expect(computeHitDamage({ weapon: WEAPONS.vector, hitZone: 'limb', distance: 50, targetHp: 100, helmet: h3, vest: v3, oneShotKill: true }).killed).toBe(true);
  });
});
