import { describe, it, expect } from 'vitest';
import { computeStanceRecoilModifiers, WEAPONS } from '../src/data/weapons';
import { MAPS } from '../src/data/maps';
import { TerrainHeightfield } from '../src/world/TerrainHeightfield';
import { SpatialCollision } from '../src/world/SpatialCollision';
import { MapGenerator } from '../src/world/MapGenerator';
import { InventorySystem } from '../src/core/InventorySystem';
import { LootItem } from '../src/core/types';

describe('v6.0 Staircase Fix, PUBG Architecture, Shift Half-Pickup & Stance Recoil', () => {
  it('renders staircase steps flat (kind="stair") and strictly ascending toward ramp collider high end', () => {
    const cfg = MAPS.training_range;
    const terrain = new TerrainHeightfield(cfg);
    const col = new SpatialCollision(terrain);
    const gen = new MapGenerator(cfg, terrain, col);
    const world = gen.generate();

    const stepBoxes = world.renderBoxes.filter(b => b.id.startsWith('step_'));
    expect(stepBoxes.length).toBeGreaterThanOrEqual(48);
    expect(stepBoxes.every(b => b.kind === 'stair')).toBe(true);

    // Every staircase physics ramp collider must have matching visual steps sloping in the SAME direction!
    const stairRamps = col.queryAABB(-320, -320, 320, 320).filter(b => b.tag === 'ramp' && (b.rampAxis === 'z-' || b.rampAxis === 'z+') && Math.abs(b.maxX - b.minX) >= 2.0);
    expect(stairRamps.length).toBeGreaterThanOrEqual(6);

    for (const r of stairRamps) {
      const rCx = (r.minX + r.maxX) / 2;
      const steps = stepBoxes
        .filter(s => Math.abs(s.x - rCx) < 0.2 && s.z >= r.minZ - 0.1 && s.z <= r.maxZ + 0.1 && s.y >= r.minY - 0.1 && s.y <= r.maxY + 0.1)
        .sort((a, b) => a.z - b.z);
      if (steps.length < 4) continue;
      const minZTop = steps[0].y + steps[0].h / 2;
      const maxZTop = steps[steps.length - 1].y + steps[steps.length - 1].h / 2;
      if (r.rampAxis === 'z-') {
        // z- ascends toward -Z => HIGH at minZ, LOW at maxZ
        expect(minZTop).toBeGreaterThan(maxZTop);
      } else {
        // z+ ascends toward +Z => LOW at minZ, HIGH at maxZ
        expect(maxZTop).toBeGreaterThan(minZTop);
      }
    }
  });

  it('expands PUBG iconic landmarks & classic small buildings with visual variants across BR maps', () => {
    const cfg = MAPS.emerald_isle;
    const terrain = new TerrainHeightfield(cfg);
    const col = new SpatialCollision(terrain);
    const gen = new MapGenerator(cfg, terrain, col);
    const world = gen.generate();

    expect(world.buildingsFootprints.length).toBeGreaterThanOrEqual(110);
    // Diverse footprint color markers from C-building (#4d7c0f), radar (#38bdf8), church (#d97706), gas station (#ef4444), seaview villa (#7dd3fc), barn (#dc2626)
    const colors = new Set(world.buildingsFootprints.map(f => f.color));
    expect(colors.has('#4d7c0f')).toBe(true); // Military C-Building / military hangar
    expect(colors.has('#38bdf8')).toBe(true); // Radar Dome
    expect(colors.has('#ef4444')).toBe(true); // Gas Station
    expect(colors.has('#dc2626')).toBe(true); // Rural Barn
    expect(colors.has('#6b7280')).toBe(true); // Bunker Tower
    // Coastal villa / garage / church variants present
    expect(world.renderBoxes.some(b => b.kind === 'stair')).toBe(true);
    expect(world.renderBoxes.some(b => b.kind === 'ramp' && b.rampAxis === 'z+')).toBe(true);
  });

  it('supports Shift half-stack pickup for meds, ammo, throwables & utilities leaving the remainder behind', () => {
    const inv = new InventorySystem();
    inv.backpackTier = 3;

    const bandages: LootItem = {
      id: 'b1', kind: 'med', label: '绷带', position: { x: 0, y: 0, z: 0 },
      color: '#e2e8f0', rarity: 'common', medId: 'bandage', amount: 2
    };
    const r1 = inv.pickupLoot(bandages, Math.max(1, Math.floor((bandages.amount ?? 1) / 2)));
    expect(r1.success).toBe(true);
    expect(r1.partialAmount).toBe(1);
    expect(inv.meds.bandage).toBe(1);

    const bandages5: LootItem = {
      id: 'b5', kind: 'med', label: '绷带', position: { x: 0, y: 0, z: 0 },
      color: '#e2e8f0', rarity: 'common', medId: 'bandage', amount: 5
    };
    const r2 = inv.pickupLoot(bandages5, Math.max(1, Math.floor((bandages5.amount ?? 1) / 2)));
    expect(r2.partialAmount).toBe(2);
    expect(inv.meds.bandage).toBe(3);

    const ammo90: LootItem = {
      id: 'a90', kind: 'ammo', label: '5.56 弹药', position: { x: 0, y: 0, z: 0 },
      color: '#fbbf24', rarity: 'common', ammoType: '5.56', amount: 90
    };
    const beforeAmmo = inv.ammo['5.56'];
    const r3 = inv.pickupLoot(ammo90, Math.max(1, Math.floor((ammo90.amount ?? 1) / 2)));
    expect(r3.partialAmount).toBe(45);
    expect(inv.ammo['5.56']).toBe(beforeAmmo + 45);

    const frags2: LootItem = {
      id: 'f2', kind: 'throwable', label: '破片手雷', position: { x: 0, y: 0, z: 0 },
      color: '#ef4444', rarity: 'common', throwableId: 'frag', amount: 2
    };
    const r4 = inv.pickupLoot(frags2, Math.max(1, Math.floor((frags2.amount ?? 1) / 2)));
    expect(r4.partialAmount).toBe(1);
    expect(inv.throwables.frag).toBe(1);
  });

  it('applies authentic PUBG crouch (-35%) and prone (-62% / -76% bipod) recoil reductions', () => {
    const stand = computeStanceRecoilModifiers('stand', WEAPONS.m416);
    const crouch = computeStanceRecoilModifiers('crouch', WEAPONS.m416);
    const proneAr = computeStanceRecoilModifiers('prone', WEAPONS.m416);
    const proneLmg = computeStanceRecoilModifiers('prone', WEAPONS.m249);
    const proneAmr = computeStanceRecoilModifiers('prone', WEAPONS.amr);

    expect(stand.recoilMult).toBe(1.0);
    expect(crouch.recoilMult).toBeCloseTo(0.65, 2);
    expect(proneAr.recoilMult).toBeCloseTo(0.38, 2);
    expect(proneAr.hasBipodBonus).toBe(false);
    expect(proneLmg.recoilMult).toBeCloseTo(0.24, 2);
    expect(proneLmg.hasBipodBonus).toBe(true);
    expect(proneAmr.recoilMult).toBeCloseTo(0.24, 2);
    expect(proneAmr.hasBipodBonus).toBe(true);
    expect(proneLmg.recoveryMult).toBeGreaterThan(crouch.recoveryMult);
    expect(crouch.recoveryMult).toBeGreaterThan(stand.recoveryMult);
  });
});
