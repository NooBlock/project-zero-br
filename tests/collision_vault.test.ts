import { describe, it, expect } from 'vitest';
import { TerrainHeightfield } from '../src/world/TerrainHeightfield';
import { SpatialCollision } from '../src/world/SpatialCollision';
import { MAPS } from '../src/data/maps';

describe('Terrain, Collision & Vaulting', () => {
  it('terrain heightfield is finite everywhere and flat across POI centers', () => {
    const t = new TerrainHeightfield(MAPS.emerald_isle);
    for (const poi of MAPS.emerald_isle.pois) {
      const h0 = t.getHeight(poi.x, poi.z);
      const h1 = t.getHeight(poi.x + 12, poi.z - 8);
      expect(Number.isFinite(h0)).toBe(true);
      expect(h0).toBeCloseTo(poi.elevation, 1);
      expect(h1).toBeCloseTo(poi.elevation, 1);
    }
  });

  it('capsule does not clip through solid wall and vault detects 1.15m wall', () => {
    const col = new SpatialCollision(new TerrainHeightfield(MAPS.training_range));
    col.addBox({ id: 'w1', minX: -4, maxX: 4, minY: 0, maxY: 1.15, minZ: -2.3, maxZ: -1.7, tag: 'cover', vaultable: true });

    const pos = { x: 0, y: 0, z: -1.9 };
    col.resolveCapsule(pos, 0.36, 1.75);
    expect(Math.abs(pos.z - -1.9)).toBeGreaterThan(0.3);

    const vaultCheck = col.checkVault({ x: 0, y: 0, z: -0.6 }, 0);
    expect(vaultCheck.canVault).toBe(true);
    expect(vaultCheck.endPos.z).toBeLessThan(-2.3);
  });

  it('hasHeadClearance prevents standing under low ceiling', () => {
    const col = new SpatialCollision(new TerrainHeightfield(MAPS.training_range));
    col.addBox({ id: 'ceil', minX: -3, maxX: 3, minY: 0.95, maxY: 1.35, minZ: -3, maxZ: 3, tag: 'floor' });
    expect(col.hasHeadClearance({ x: 0, y: 0, z: 0 }, 1.75)).toBe(false);
    expect(col.hasHeadClearance({ x: 0, y: 0, z: 0 }, 0.6)).toBe(true);
  });
});
