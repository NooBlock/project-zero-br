import { describe, it, expect } from 'vitest';
import { GRIPS, MAGS, THROWABLES, HELMETS, VESTS } from '../src/data/items';
import { MAPS } from '../src/data/maps';
import { InventorySystem } from '../src/core/InventorySystem';
import { computeFragDamage } from '../src/combat/ThrowableSystem';
import { WeatherSystem } from '../src/world/WeatherSystem';
import { TerrainHeightfield } from '../src/world/TerrainHeightfield';
import { SpatialCollision } from '../src/world/SpatialCollision';
import { MapGenerator } from '../src/world/MapGenerator';
import { VehicleSystem } from '../src/world/VehicleSystem';

describe('v4.0 Major Upgrades & Fixes', () => {
  it('separates foregrip and magazine into distinct slots and auto-equips pickups onto empty weapon slots', () => {
    const inv = new InventorySystem();
    inv.reset(false);
    inv.backpackTier = 3;
    inv.giveWeapon('m416', false, 'primary');
    expect(inv.primary!.attachments).toEqual({ scope: 'iron', muzzle: 'none', grip: 'none', mag: 'none' });

    inv.pickupLoot({ id: 'g1', kind: 'grip', label: '直角前握把', position: { x: 0, y: 0, z: 0 }, color: '#34d399', rarity: 'rare', gripId: 'angled_grip' });
    inv.pickupLoot({ id: 'm1', kind: 'mag', label: '快速扩容弹匣', position: { x: 0, y: 0, z: 0 }, color: '#a3e635', rarity: 'epic', magId: 'ext_quick_mag' });
    expect(inv.primary!.attachments.grip).toBe('angled_grip');
    expect(inv.primary!.attachments.mag).toBe('ext_quick_mag');
    expect(inv.getMaxMagSize(inv.primary!)).toBe(Math.round(30 * MAGS.ext_quick_mag.magMult));
    expect(inv.getReloadMult(inv.primary!)).toBe(0.75);
    expect(GRIPS.angled_grip.adsSpeedMult).toBeGreaterThan(1.0);

    // Extra grip goes to spareGrips; extra mag goes to spareMags
    inv.pickupLoot({ id: 'g2', kind: 'grip', label: '战术垂直握把', position: { x: 0, y: 0, z: 0 }, color: '#34d399', rarity: 'rare', gripId: 'tac_grip' });
    inv.pickupLoot({ id: 'm2', kind: 'mag', label: '快速弹匣', position: { x: 0, y: 0, z: 0 }, color: '#a3e635', rarity: 'rare', magId: 'quick_mag' });
    expect(inv.spareGrips).toContain('tac_grip');
    expect(inv.spareMags).toContain('quick_mag');
  });

  it('blocks wasting armor repair / portable plate when armor durability is already full', () => {
    const inv = new InventorySystem();
    inv.reset(false);
    inv.helmet = { tier: 3, durability: HELMETS[3].maxDurability, maxDurability: HELMETS[3].maxDurability };
    inv.vest = { tier: 3, durability: VESTS[3].maxDurability, maxDurability: VESTS[3].maxDurability };

    expect(inv.canUseArmorRepair('armor_repair').ok).toBe(false);
    expect(inv.canUseArmorRepair('portable_plate').ok).toBe(false);

    // Damaged helmet allows armor_repair but not portable_plate
    inv.helmet.durability = 100;
    expect(inv.canUseArmorRepair('armor_repair').ok).toBe(true);
    expect(inv.canUseArmorRepair('portable_plate').ok).toBe(false);

    // Damaged vest allows both
    inv.vest.durability = 120;
    expect(inv.canUseArmorRepair('portable_plate').ok).toBe(true);
  });

  it('frag grenade has lethal 5.5m inner core and wide 17.5m blast radius', () => {
    expect(THROWABLES.frag.radius).toBe(17.5);
    expect(THROWABLES.frag.maxDamage).toBe(185);
    expect(computeFragDamage(0, 17.5, 185)).toBe(185);
    expect(computeFragDamage(5.0, 17.5, 185)).toBeGreaterThanOrEqual(135);
    expect(computeFragDamage(10.0, 17.5, 185)).toBeGreaterThan(60);
    expect(computeFragDamage(17.6, 17.5, 185)).toBe(0);
  });

  it('vehicles have substantially increased HP for survivability', () => {
    const terrain = new TerrainHeightfield(MAPS.training_range);
    const col = new SpatialCollision(terrain);
    const vs = new VehicleSystem(col);
    vs.initFromSpawns([
      { type: 'jeep', x: 0, y: 0, z: 0, yaw: 0 },
      { type: 'bike', x: 10, y: 0, z: 0, yaw: 0 }
    ]);
    expect(vs.vehicles[0].maxHp).toBe(3400);
    expect(vs.vehicles[1].maxHp).toBe(1600);
  });

  it('dynamic weather system reduces sprint speed and AI/fog visibility smoothly', () => {
    const ws = new WeatherSystem();
    ws.initForMap('emerald_isle');
    ws.setWeather('CLEAR', true);
    expect(ws.getSpeedMult(true)).toBe(1.0);
    expect(ws.getVisionMult()).toBe(1.0);

    ws.setWeather('BLIZZARD', true);
    expect(ws.getSpeedMult(true)).toBeLessThan(0.85);
    expect(ws.getVisionMult()).toBeLessThan(0.5);

    ws.setWeather('RAIN', false);
    ws.update(4.0);
    expect(ws.blend).toBeCloseTo(0.5, 1);
  });

  it('80-player maps generate 3-story multi-window buildings with vaultable upper windows', () => {
    const cfg = MAPS.training_range;
    const terrain = new TerrainHeightfield(cfg);
    const col = new SpatialCollision(terrain);
    const gen = new MapGenerator(cfg, terrain, col);
    const world = gen.generate();

    // 3-story building rooftop slab sits above y = 11.0m
    const highFloors = world.renderBoxes.filter(b => (b.kind === 'floor' || b.kind === 'roof') && b.y > 10.5);
    expect(highFloors.length).toBeGreaterThanOrEqual(1);

    // Upper-floor vaultable windows exist at 2F (y ~ 3.9m) and 3F (y ~ 7.8m)
    const allNear = col.queryAABB(-90, -40, -45, 5);
    const f2Windows = allNear.filter(b => b.vaultable && b.minY > 3.5 && b.minY < 4.5);
    const f3Windows = allNear.filter(b => b.vaultable && b.minY > 7.4 && b.minY < 8.5);
    expect(f2Windows.length).toBeGreaterThanOrEqual(4);
    expect(f3Windows.length).toBeGreaterThanOrEqual(4);

    expect(MAPS.emerald_isle.aiCount).toBe(79);
    expect(MAPS.crimson_mesa.aiCount).toBe(79);
    expect(MAPS.aurora_tundra.aiCount).toBe(79);
  });
});
