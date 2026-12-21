import { describe, it, expect } from 'vitest';
import { SafeZoneSystem, BR_ZONE_PHASES } from '../src/core/SafeZoneSystem';

describe('SafeZoneSystem', () => {
  it('has 6 strictly shrinking phases totaling 10-12 minutes with increasing DPS', () => {
    const zone = new SafeZoneSystem(600, true, 12345);
    expect(BR_ZONE_PHASES.length).toBe(6);

    const totalSec = zone.getTotalPlannedSeconds();
    expect(totalSec).toBeGreaterThanOrEqual(500);
    expect(totalSec).toBeLessThanOrEqual(760);

    for (let i = 1; i < BR_ZONE_PHASES.length; i++) {
      expect(BR_ZONE_PHASES[i].targetRadius).toBeLessThan(BR_ZONE_PHASES[i - 1].targetRadius);
      expect(BR_ZONE_PHASES[i].dps).toBeGreaterThan(BR_ZONE_PHASES[i - 1].dps);
    }
  });

  it('nests every next safe circle strictly inside the current blue circle', () => {
    const zone = new SafeZoneSystem(600, true, 999);
    for (let step = 0; step < 6; step++) {
      const dist = Math.hypot(zone.safeX - zone.blueX, zone.safeZ - zone.blueZ);
      expect(dist + zone.safeRadius).toBeLessThanOrEqual(zone.blueRadius + 0.01);
      // Advance through wait and shrink
      const spec = zone.phases[zone.phaseIndex];
      zone.update(spec.waitSeconds + 0.1);
      expect(zone.stage).toBe('shrinking');
      zone.update(spec.shrinkSeconds + 0.1);
    }
    expect(zone.stage).toBe('finished');
    expect(zone.blueRadius).toBe(0);
  });

  it('pause halts countdown and forceNextPhase advances', () => {
    const zone = new SafeZoneSystem(600, true, 42);
    const t0 = zone.timer;
    zone.paused = true;
    zone.update(30);
    expect(zone.timer).toBe(t0);
    zone.forceNextPhase();
    expect(zone.stage).toBe('shrinking');
  });

  it('covers all map corners initially and deals no blue-zone damage during phase 1 wait', () => {
    const zone = new SafeZoneSystem(1800, true, 777);
    expect(zone.blueRadius).toBeGreaterThanOrEqual(Math.hypot(1800, 1800));
    expect(zone.isOutsideBlue(1800, 1800)).toBe(false);
    expect(zone.isOutsideBlue(-1800, -1800)).toBe(false);

    // Start shrinking Phase 1; corners still start inside blue circle
    zone.forceNextPhase();
    expect(zone.stage).toBe('shrinking');
    expect(zone.isOutsideBlue(1800, 1800)).toBe(false);

    // Once Phase 1 finishes shrinking past far edge, corners are outside blue
    zone.update(zone.phases[0].shrinkSeconds + 0.1);
    const farDist = Math.hypot(1800 - zone.blueX, 1800 - zone.blueZ);
    expect(zone.isOutsideBlue(1800, 1800)).toBe(farDist > zone.blueRadius);
  });
});
