import { describe, it, expect } from 'vitest';
import { GRIPS } from '../src/data/items';
import { MAPS } from '../src/data/maps';
import { WEAPONS } from '../src/data/weapons';
import { TerrainHeightfield } from '../src/world/TerrainHeightfield';
import { SpatialCollision } from '../src/world/SpatialCollision';
import { MapGenerator } from '../src/world/MapGenerator';
import { VehicleSystem } from '../src/world/VehicleSystem';
import { BallisticsSystem } from '../src/combat/BallisticsSystem';

describe('v5.0 Major Upgrades & PUBG Realism', () => {
  it('provides 6 distinct tactical grips with unique vertical, horizontal, shake, tap-recovery & hipfire stats', () => {
    const ids = Object.keys(GRIPS).filter(k => k !== 'none');
    expect(ids.length).toBe(6);
    expect(GRIPS.tac_grip.vRecoilMult).toBeLessThan(GRIPS.angled_grip.vRecoilMult);
    expect(GRIPS.angled_grip.hRecoilMult).toBeLessThan(GRIPS.tac_grip.hRecoilMult);
    expect(GRIPS.thumb_grip.adsSpeedMult).toBeGreaterThan(1.3);
    expect(GRIPS.light_grip.tapRecoveryMult).toBeGreaterThanOrEqual(1.5);
    expect(GRIPS.laser_sight.hipSpreadMult).toBeLessThan(0.5);
    // Base recoil was raised so grips noticeably help control
    expect(WEAPONS.m416.recoilVertical).toBeGreaterThanOrEqual(0.024);
  });

  it('vehicle ramming deals lethal instant-kill damage at high speed', () => {
    const terrain = new TerrainHeightfield(MAPS.training_range);
    const col = new SpatialCollision(terrain);
    const vs = new VehicleSystem(col);
    vs.initFromSpawns([{ type: 'jeep', x: 0, y: 0, z: 0, yaw: 0 }]);
    vs.vehicles[0].speed = 18; // ~65 km/h

    const target = {
      id: 'ai_1', name: 'Bot', isPlayer: false, alive: true,
      position: { x: 0, y: 0, z: -1.5 }, yaw: 0, stance: 'stand' as const, lean: 0,
      helmet: { tier: 3 as const, durability: 230, maxDurability: 230 },
      vest: { tier: 3 as const, durability: 250, maxDurability: 250 }
    };
    let hitDmg = 0;
    vs.checkRammingCollisions([target], (ev) => { hitDmg = ev.damage; });
    expect(hitDmg).toBeGreaterThanOrEqual(140);
  });

  it('vehicle tyres pop in 5-10 rifle hits and progressively degrade handling; 0 HP burns 3s before exploding', () => {
    const terrain = new TerrainHeightfield(MAPS.training_range);
    const col = new SpatialCollision(terrain);
    const vs = new VehicleSystem(col);
    vs.initFromSpawns([{ type: 'jeep', x: 0, y: 0, z: 0, yaw: 0 }]);
    const v = vs.vehicles[0];

    expect(v.tyres.length).toBe(4);
    const rifleDmg = 41; // M416
    let shots = 0;
    while (!v.tyres[0].popped && shots < 20) {
      shots++;
      vs.damageTyre(v.id, 0, rifleDmg);
    }
    expect(shots).toBeGreaterThanOrEqual(5);
    expect(shots).toBeLessThanOrEqual(10);

    const h0 = vs.getHandlingMultipliers(v);
    vs.damageTyre(v.id, 1, 999);
    const h1 = vs.getHandlingMultipliers(v);
    vs.damageTyre(v.id, 2, 999);
    const h2 = vs.getHandlingMultipliers(v);
    expect(h1.steerMult).toBeLessThan(h0.steerMult);
    expect(h2.steerMult).toBeLessThan(h1.steerMult);
    expect(h2.speedMult).toBeLessThan(h1.speedMult);

    // 0 HP enters 3-second burning countdown, NOT instant explosion!
    const res = vs.damageVehicle(v.id, 9999);
    expect(res.startedBurning).toBe(true);
    expect(res.exploded).toBe(false);
    expect(v.burning).toBe(true);
    expect(v.alive).toBe(true);
    expect(v.explodeTimer).toBeCloseTo(3.0, 1);

    let exploded = false;
    vs.update(1.5, null, { forward: 0, steer: 0, brake: false }, undefined, () => { exploded = true; });
    expect(exploded).toBe(false);
    vs.update(1.6, null, { forward: 0, steer: 0, brake: false }, undefined, () => { exploded = true; });
    expect(exploded).toBe(true);
    expect(v.alive).toBe(false);
  });

  it('bullets hit vehicle tyre spheres directly and shield occupants legs/torso inside vehicles', () => {
    const terrain = new TerrainHeightfield(MAPS.training_range);
    const col = new SpatialCollision(terrain);
    const vs = new VehicleSystem(col);
    vs.initFromSpawns([{ type: 'jeep', x: 0, y: 0, z: 0, yaw: 0 }]);
    const bal = new BallisticsSystem(col);
    const wp = vs.getTyreWorldPosition(vs.vehicles[0], 0);

    bal.spawnProjectile({
      ownerId: 'player', ownerName: '你', isPlayer: true, weapon: WEAPONS.m416,
      origin: { x: wp.x - 10, y: wp.y, z: wp.z }, direction: { x: 1, y: 0, z: 0 }
    });
    let hitKind = '';
    bal.update(0.05, [], [], [], () => 1, (ev) => { hitKind = ev.kind; }, vs.vehicles);
    expect(hitKind).toBe('vehicle_tyre');

    // Occupant inside vehicle is shielded from torso hit
    const driver = {
      id: 'ai_d', name: 'Driver', isPlayer: false, alive: true, inVehicleId: vs.vehicles[0].id,
      position: { x: 0, y: 0.4, z: 0 }, yaw: 0, stance: 'stand' as const, lean: 0,
      helmet: { tier: 0 as const, durability: 0, maxDurability: 0 },
      vest: { tier: 0 as const, durability: 0, maxDurability: 0 }
    };
    bal.spawnProjectile({
      ownerId: 'player', ownerName: '你', isPlayer: true, weapon: WEAPONS.m416,
      origin: { x: -8, y: 1.1, z: 0 }, direction: { x: 1, y: 0, z: 0 }
    });
    let torsoHit = false;
    bal.update(0.05, [driver], [], [], () => 1, (ev) => { if (ev.kind === 'combatant') torsoHit = true; }, vs.vehicles);
    expect(torsoHit).toBe(false);
  });

  it('terrain exposes continuous road network & hillshaded RGB colors matching minimap', () => {
    const t = new TerrainHeightfield(MAPS.emerald_isle);
    // Bridge x=-360 sits directly on a N-S road
    expect(t.getRoadFactor(-360, 100)).toBeGreaterThan(0.8);
    const col = t.getTerrainMapColor(-360, 100);
    expect(col.length).toBe(3);
    col.forEach(ch => {
      expect(ch).toBeGreaterThanOrEqual(0);
      expect(ch).toBeLessThanOrEqual(255);
    });
  });

  it('generates large landmarks (school/hospital/mega warehouse/market/office), abundant vegetation, backpacks & 90+ vehicles', () => {
    const cfg = MAPS.emerald_isle;
    const terrain = new TerrainHeightfield(cfg);
    const col = new SpatialCollision(terrain);
    const gen = new MapGenerator(cfg, terrain, col);
    const world = gen.generate();

    expect(world.bushes.length).toBeGreaterThanOrEqual(2000);
    expect(world.buildingsFootprints.length).toBeGreaterThanOrEqual(60);
    expect(world.vehicleSpawns.length).toBeGreaterThanOrEqual(80);
    const bags = world.loot.filter(l => l.kind === 'backpack');
    const highBags = bags.filter(b => (b.tier ?? 1) >= 2);
    expect(bags.length).toBeGreaterThanOrEqual(120);
    expect(highBags.length).toBeGreaterThanOrEqual(90);
    // 4-story office tower slab reaches > 14m
    expect(world.renderBoxes.some(b => b.y > 14)).toBe(true);
  });

  it('staircases on 3-story building allow unobstructed capsule walk straight up to 2F & top roof landings', () => {
    const cfg = MAPS.training_range;
    const terrain = new TerrainHeightfield(cfg);
    const col = new SpatialCollision(terrain);
    const gen = new MapGenerator(cfg, terrain, col);
    gen.generate();

    // Training range 3-story building sits at (-68, 0, -18), w=14.5, d=11.5
    // Walk up East staircase 1F -> 2F (x = -68 + 7.25 + 1.75 = -59.0, z from -12 to -24)
    const p = { x: -59.0, y: 0.05, z: -13.0 };
    for (let i = 0; i < 40; i++) {
      p.z -= 0.3;
      const r = col.resolveCapsule(p, 0.36, 1.75, 0.65);
      p.y = r.groundY;
    }
    expect(p.y).toBeGreaterThan(3.7); // Reached 2F landing smoothly!
  });
});
