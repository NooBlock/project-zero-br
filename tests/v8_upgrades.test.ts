import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { AMMO_DISPLAY, AmmoType } from '../src/data/weapons';
import { ALL_PBR_SETS, configurePBRTextureColorSpace } from '../src/render/PBRMaterialLibrary';
import { clampMapViewport, computeCompassMarkerOffset, mapCanvasToWorld, worldToMapCanvas } from '../src/core/MapCompassUtils';

describe('v8.0 Zoomable Map/Marker Compass, CC0 PBR Assets, Rigged Soldier, Real SFX & Ammo Colors', () => {
  it('verifies all downloaded CC0 PBR maps, Soldier.glb, and gun SFX exist locally inside workspace public/', async () => {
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
    const pub = path.resolve(cwd, 'public');
    const soldierPath = path.join(pub, 'models', 'Soldier.glb');
    expect(fs.existsSync(soldierPath)).toBe(true);
    expect(fs.statSync(soldierPath).size).toBeGreaterThan(500_000);

    for (const setName of ALL_PBR_SETS) {
      for (const mapFile of ['diff.jpg', 'nor.jpg', 'rough.jpg']) {
        const p = path.join(pub, 'textures', 'pbr', setName, mapFile);
        expect(fs.existsSync(p), `missing ${p}`).toBe(true);
        expect(fs.statSync(p).size).toBeGreaterThan(10_000);
      }
    }

    const requiredSfx = [
      'ak47_shot.ogg', 'ak47_silenced.ogg', 'awp_shot.ogg', 'mp5_shot.ogg',
      'tommy_shot.ogg', 'remington_shot.ogg', 'deagle_shot.ogg', 'deagle_silenced.ogg',
      'ak47_reload.ogg', 'awp_reload.ogg', 'remington_reload.ogg',
      'explosion.ogg', 'grenade_throw.ogg', 'ak47_click.ogg'
    ];
    for (const s of requiredSfx) {
      const p = path.join(pub, 'audio', 'sfx', s);
      expect(fs.existsSync(p), `missing ${p}`).toBe(true);
      expect(fs.statSync(p).size).toBeGreaterThan(2_000);
    }
  });

  it('enforces SRGBColorSpace for albedo maps and NoColorSpace (linear) for normal/roughness maps', () => {
    const diff = new THREE.Texture();
    const nor = new THREE.Texture();
    const rough = new THREE.Texture();
    configurePBRTextureColorSpace(diff, 'albedo');
    configurePBRTextureColorSpace(nor, 'normal');
    configurePBRTextureColorSpace(rough, 'roughness');
    expect(diff.colorSpace).toBe(THREE.SRGBColorSpace);
    expect(nor.colorSpace).toBe(THREE.NoColorSpace);
    expect(rough.colorSpace).toBe(THREE.NoColorSpace);
  });

  it('computes accurate compass bearing, relative marker angle, distance, and invertible zoom/pan coordinates', () => {
    // Facing North (yaw = 0), marker due East (+X) => bearing 90°, relDeg +90°
    const east = computeCompassMarkerOffset({ x: 0, z: 0 }, 0, { x: 200, z: 0 });
    expect(east.markerBearingDeg).toBeCloseTo(90, 2);
    expect(east.camBearingDeg).toBeCloseTo(0, 2);
    expect(east.relDeg).toBeCloseTo(90, 2);
    expect(east.distance).toBeCloseTo(200, 2);

    // Facing East (yaw = -PI/2), marker due East => relDeg 0°
    const straight = computeCompassMarkerOffset({ x: 0, z: 0 }, -Math.PI / 2, { x: 200, z: 0 });
    expect(straight.relDeg).toBeCloseTo(0, 2);

    // Facing North, marker due West (-X) => bearing 270°, relDeg -90°
    const west = computeCompassMarkerOffset({ x: 0, z: 0 }, 0, { x: -150, z: 0 });
    expect(west.markerBearingDeg).toBeCloseTo(270, 2);
    expect(west.relDeg).toBeCloseTo(-90, 2);

    // Viewport clamping & world <-> canvas roundtrip
    const vp = clampMapViewport(1900, -1900, 2.5, 1800);
    expect(vp.zoom).toBe(2.5);
    expect(vp.centerX).toBeCloseTo(1800 - 1800 / 2.5, 2);
    expect(vp.centerZ).toBeCloseTo(-(1800 - 1800 / 2.5), 2);
    const overZoom = clampMapViewport(0, 0, 12, 1800);
    expect(overZoom.zoom).toBe(6);

    const canvasPt = worldToMapCanvas(1234, -987, vp, 600, 600, 1800);
    const backWorld = mapCanvasToWorld(canvasPt.x, canvasPt.y, vp, 600, 600, 1800);
    expect(backWorld.x).toBeCloseTo(1234, 3);
    expect(backWorld.z).toBeCloseTo(-987, 3);
  });

  it('assigns 7 completely distinct high-contrast colors to all 7 ammo calibers', () => {
    const calibers: AmmoType[] = ['5.56', '7.62', '9mm', '12G', '.300', '.50BMG', 'ENERGY'];
    const colors = calibers.map(c => AMMO_DISPLAY[c].color.toLowerCase());
    expect(new Set(colors).size).toBe(7);
  });
});
