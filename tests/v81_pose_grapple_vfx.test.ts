import { describe, it, expect } from 'vitest';
import { computeGrappleSlingshotVelocity } from '../src/innovation/InnovationSystem';
import { animateSoldierRig, createSoldierRig } from '../src/render/CharacterAndWeaponRenderer';

describe('v8.1 Tactical Poses, Widowmaker Grapple Slingshot & CC0 VFX Particles', () => {
  it('verifies all 14 CC0 Kenney particle PNG textures exist locally in public/textures/vfx/', async () => {
    const fsMod = 'node:fs';
    const pathMod = 'node:path';
    const fs = await import(/* @vite-ignore */ fsMod) as {
      existsSync: (p: string) => boolean;
      statSync: (p: string) => { size: number };
    };
    const path = await import(/* @vite-ignore */ pathMod) as {
      resolve: (...parts: string[]) => string;
      join: (...parts: string[]) => string;
    };
    const cwd = (globalThis as unknown as { process: { cwd: () => string } }).process.cwd();
    const vfxDir = path.resolve(cwd, 'public', 'textures', 'vfx');
    const expected = [
      'smoke_01.png', 'smoke_02.png', 'smoke_03.png',
      'fire_01.png', 'fire_02.png',
      'flame_01.png', 'flame_02.png', 'flame_04.png',
      'flare_01.png', 'light_02.png',
      'circle_03.png', 'scorch_01.png',
      'dirt_02.png', 'spark_05.png'
    ];
    for (const file of expected) {
      const p = path.join(vfxDir, file);
      expect(fs.existsSync(p), `missing ${p}`).toBe(true);
      expect(fs.statSync(p).size).toBeGreaterThan(5_000);
    }
  });

  it('launches high-arc sky fling on ledge/upward grapple jump and fast forward slingshot on horizontal pull', () => {
    const skyLaunch = computeGrappleSlingshotVelocity({
      pullDir: { x: 0, y: 0.5, z: -0.86 },
      pullSpeed: 36,
      lookDir: { x: 0, y: 0.45, z: -0.89 },
      wishX: 0,
      wishZ: -1,
      nearEdge: true
    });
    expect(skyLaunch.y).toBeGreaterThanOrEqual(14.5);
    expect(Math.hypot(skyLaunch.x, skyLaunch.z)).toBeGreaterThanOrEqual(16);

    const forwardSlingshot = computeGrappleSlingshotVelocity({
      pullDir: { x: 0, y: 0.05, z: -1 },
      pullSpeed: 38,
      lookDir: { x: 0, y: 0.05, z: -1 },
      wishX: 0,
      wishZ: -1,
      nearEdge: false
    });
    expect(Math.hypot(forwardSlingshot.x, forwardSlingshot.z)).toBeGreaterThanOrEqual(22);
    expect(forwardSlingshot.y).toBeGreaterThanOrEqual(11.5);
  });

  it('keeps SoldierRig bodyPivot un-squashed (unit scale) in crouch and prone poses with YXZ root order', () => {
    const rig = createSoldierRig('#2563eb');
    expect(rig.root.rotation.order).toBe('YXZ');

    animateSoldierRig(rig, 'crouch', 0, 1.2, false, false, false, 0.016, 3.0, 'm416', 2, true);
    expect(rig.bodyPivot.scale.y).toBe(1);
    expect(rig.bodyPivot.scale.x).toBe(1);

    animateSoldierRig(rig, 'prone', 0, 1.2, false, false, false, 0.016, 1.8, 'amr', 3, true);
    expect(rig.bodyPivot.scale.y).toBe(1);
    expect(rig.bodyPivot.rotation.x).toBeLessThan(-1.2); // face-down prone pitch on child bodyPivot
    expect(rig.root.rotation.x).toBe(0);
  });
});
