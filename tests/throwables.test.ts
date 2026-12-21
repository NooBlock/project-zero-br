import { describe, it, expect } from 'vitest';
import { ThrowableSystem } from '../src/combat/ThrowableSystem';
import { TerrainHeightfield } from '../src/world/TerrainHeightfield';
import { SpatialCollision } from '../src/world/SpatialCollision';
import { MAPS } from '../src/data/maps';

describe('ThrowableSystem (5s frag pin)', () => {
  it('pulls pin starting exact 5.00s countdown and detonates in hand at 0.00s', () => {
    const ts = new ThrowableSystem(new SpatialCollision(new TerrainHeightfield(MAPS.training_range)));
    ts.startAim('frag');
    expect(ts.pullPin()).toBe(true);
    expect(ts.cookFuseRemaining).toBeCloseTo(5.0, 2);

    let detonated = false;
    ts.updatePlayerCook(3.0, { x: 0, y: 0, z: 0 }, 'player', '你', () => { detonated = true; });
    expect(detonated).toBe(false);
    expect(ts.cookFuseRemaining).toBeCloseTo(2.0, 2);

    ts.updatePlayerCook(2.05, { x: 0, y: 0, z: 0 }, 'player', '你', () => { detonated = true; });
    expect(detonated).toBe(true);
  });

  it('releasing cooked grenade preserves remaining fuse time', () => {
    const ts = new ThrowableSystem(new SpatialCollision(new TerrainHeightfield(MAPS.training_range)));
    ts.startAim('frag');
    ts.pullPin();
    ts.updatePlayerCook(3.2, { x: 0, y: 0, z: 0 }, 'player', '你', () => {});
    const proj = ts.releaseThrow({ x: 0, y: 1.6, z: 0 }, { x: 0, y: 0, z: -1 }, 'player', '你', true);
    expect(proj.fuseRemaining).toBeCloseTo(1.8, 2);

    let boom = false;
    for (let i = 0; i < 60; i++) {
      ts.update(1 / 60, () => 1.0, () => { boom = true; });
    }
    expect(boom).toBe(false);
    for (let i = 0; i < 60; i++) {
      ts.update(1 / 60, () => 1.0, () => { boom = true; });
    }
    expect(boom).toBe(true);
  });

  it('smoke cloud blocks AI line of sight', () => {
    const ts = new ThrowableSystem(new SpatialCollision(new TerrainHeightfield(MAPS.training_range)));
    ts.smokeClouds.push({ id: 1, x: 0, y: 1.5, z: -10, radius: 8, age: 3, maxAge: 18 });
    expect(ts.isBlockedBySmoke({ x: 0, y: 1.5, z: 0 }, { x: 0, y: 1.5, z: -20 })).toBe(true);
    expect(ts.isBlockedBySmoke({ x: 30, y: 1.5, z: 0 }, { x: 30, y: 1.5, z: -20 })).toBe(false);
  });
});
