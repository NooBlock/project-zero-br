import * as THREE from 'three';
import { MapConfig } from '../data/maps';
import { ANOMALY_META } from '../data/items';
import { TerrainHeightfield } from '../world/TerrainHeightfield';
import { GeneratedWorldData } from '../world/MapGenerator';
import { ActiveAnomaly, FireZone, GuardDrone, LootItem, SmokeCloud, SteelTarget, TrainingDummy, Vec3 } from '../core/types';
import { Vehicle } from '../world/VehicleSystem';
import { AirdropCrate, CargoPlaneState, DeployedShield } from '../innovation/InnovationSystem';
import { Projectile } from '../combat/BallisticsSystem';
import { ThrownProjectile } from '../combat/ThrowableSystem';
import {
  createHexShieldTexture,
  createSignboardTexture
} from './ProceduralTextures';
import { pbrMaterials, PBRSetName } from './PBRMaterialLibrary';
import { createLootModel } from './AssetLibrary';
import { animateSoldierRig, createSoldierRig, SoldierRig } from './CharacterAndWeaponRenderer';
import { WeatherVisualParams } from '../world/WeatherSystem';

export interface ParticleFX {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  age: number;
  maxAge: number;
}

export class WorldRenderer {
  public readonly scene: THREE.Scene;
  private worldGroup = new THREE.Group();
  private dynamicGroup = new THREE.Group();

  private blueZoneMesh!: THREE.Mesh;
  private anomalyMesh!: THREE.Mesh;
  private pulseWaveMesh!: THREE.Mesh;
  private sunLight!: THREE.DirectionalLight;
  private baseFogColor = new THREE.Color('#cce8f6');
  private baseSkyHorizon = new THREE.Color('#bae6fd');
  private baseFogNear = 380;
  private baseFogFar = 1380;
  private baseSunIntensity = 1.55;
  private weatherPoints: THREE.Points | null = null;
  private weatherPosArr: Float32Array | null = null;
  private weatherVelArr: Float32Array | null = null;
  private weatherRainTex: THREE.CanvasTexture | null = null;
  private weatherSoftTex: THREE.CanvasTexture | null = null;
  private tmpColor = new THREE.Color();
  private arcLine!: THREE.Line;
  private grappleLine!: THREE.Line;
  private planeGroup!: THREE.Group;

  private hexTex: THREE.Texture;
  private tracerGeo = new THREE.CylinderGeometry(0.035, 0.035, 1.0, 4);
  private tracerMeshes: THREE.Mesh[] = [];
  private thrownMeshes = new Map<number, THREE.Mesh>();
  private lootMeshes = new Map<string, THREE.Group>();
  private vehicleMeshes = new Map<string, THREE.Group>();
  private shieldMeshes = new Map<string, THREE.Mesh>();
  private airdropMeshes = new Map<string, THREE.Group>();
  private droneMeshes = new Map<string, THREE.Group>();
  private smokeMeshes = new Map<number, THREE.Group>();
  private fireMeshes = new Map<number, THREE.Mesh>();
  private targetMeshes = new Map<string, THREE.Group>();
  private dummyRigs = new Map<string, { rig: SoldierRig; barFill: THREE.Mesh }>();
  private particles: ParticleFX[] = [];
  private particleGeo = new THREE.BoxGeometry(0.14, 0.14, 0.14);

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.scene.add(this.worldGroup);
    this.scene.add(this.dynamicGroup);
    this.tracerGeo.rotateX(Math.PI / 2);
    this.hexTex = createHexShieldTexture();
  }

  public clearWorld(): void {
    this.worldGroup.clear();
    this.dynamicGroup.clear();
    this.tracerMeshes = [];
    this.thrownMeshes.clear();
    this.lootMeshes.clear();
    this.vehicleMeshes.clear();
    this.shieldMeshes.clear();
    this.airdropMeshes.clear();
    this.droneMeshes.clear();
    this.smokeMeshes.clear();
    this.fireMeshes.clear();
    this.targetMeshes.clear();
    this.dummyRigs.clear();
    this.particles = [];
  }

  public buildWorld(config: MapConfig, terrain: TerrainHeightfield, data: GeneratedWorldData): void {
    this.clearWorld();

    // Rich Sky & Atmospheric Fog
    this.baseSkyHorizon.set(config.skyHorizonColor);
    this.baseFogColor.set(config.fogColor);
    this.baseFogNear = config.fogNear;
    this.baseFogFar = config.fogFar;
    this.baseSunIntensity = config.sunIntensity;
    this.scene.background = new THREE.Color(config.skyHorizonColor);
    this.scene.fog = new THREE.Fog(config.fogColor, config.fogNear, config.fogFar);

    // Dynamic 3D Weather Particle Field (rain / snow / sand)
    const pCount = 960;
    const pPos = new Float32Array(pCount * 3);
    const pVel = new Float32Array(pCount);
    for (let i = 0; i < pCount; i++) {
      pPos[i * 3] = (Math.random() - 0.5) * 56;
      pPos[i * 3 + 1] = Math.random() * 26;
      pPos[i * 3 + 2] = (Math.random() - 0.5) * 56;
      pVel[i] = 0.75 + Math.random() * 0.5;
    }
    if (!this.weatherRainTex) {
      const rc = document.createElement('canvas');
      rc.width = 16; rc.height = 64;
      const rctx = rc.getContext('2d')!;
      const rg = rctx.createLinearGradient(8, 0, 8, 64);
      rg.addColorStop(0, 'rgba(224,242,254,0)');
      rg.addColorStop(0.5, 'rgba(224,242,254,0.95)');
      rg.addColorStop(1, 'rgba(186,230,253,0)');
      rctx.fillStyle = rg;
      rctx.fillRect(6, 0, 4, 64);
      this.weatherRainTex = new THREE.CanvasTexture(rc);
    }
    if (!this.weatherSoftTex) {
      const sc = document.createElement('canvas');
      sc.width = 32; sc.height = 32;
      const sctx = sc.getContext('2d')!;
      const sg = sctx.createRadialGradient(16, 16, 1, 16, 16, 15);
      sg.addColorStop(0, 'rgba(255,255,255,1)');
      sg.addColorStop(0.5, 'rgba(255,255,255,0.55)');
      sg.addColorStop(1, 'rgba(255,255,255,0)');
      sctx.fillStyle = sg;
      sctx.fillRect(0, 0, 32, 32);
      this.weatherSoftTex = new THREE.CanvasTexture(sc);
    }
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
    const pMat = new THREE.PointsMaterial({ color: '#e0f2fe', map: this.weatherRainTex, size: 0.72, transparent: true, opacity: 0.68, depthWrite: false, alphaTest: 0.02 });
    this.weatherPoints = new THREE.Points(pGeo, pMat);
    this.weatherPoints.visible = false;
    this.weatherPoints.frustumCulled = false;
    this.weatherPosArr = pPos;
    this.weatherVelArr = pVel;
    this.worldGroup.add(this.weatherPoints);

    // Three-point outdoor lighting (crisp sunlit highlights + cool sky bounce)
    const hemi = new THREE.HemisphereLight(config.skyHorizonColor, config.groundColorMid, 0.92);
    this.worldGroup.add(hemi);

    const sun = new THREE.DirectionalLight(config.sunColor, config.sunIntensity);
    sun.position.set(160, 220, 130);
    sun.castShadow = true;
    sun.shadow.mapSize.width = 2048;
    sun.shadow.mapSize.height = 2048;
    sun.shadow.camera.near = 20;
    sun.shadow.camera.far = 520;
    sun.shadow.camera.left = -95;
    sun.shadow.camera.right = 95;
    sun.shadow.camera.top = 95;
    sun.shadow.camera.bottom = -95;
    sun.shadow.bias = -0.0005;
    this.sunLight = sun;
    this.worldGroup.add(sun);
    this.worldGroup.add(sun.target);

    const fill = new THREE.DirectionalLight('#bae6fd', 0.35);
    fill.position.set(-300, 180, -250);
    this.worldGroup.add(fill);

    // Sky Dome
    const skyR = Math.max(2400, config.size * 1.15);
    const skyGeo = new THREE.SphereGeometry(skyR, 24, 14);
    const skyPos = skyGeo.attributes.position;
    const skyCols: number[] = [];
    const cTop = new THREE.Color(config.skyTopColor);
    const cHor = new THREE.Color(config.skyHorizonColor);
    const tmpC = new THREE.Color();
    for (let i = 0; i < skyPos.count; i++) {
      const y = Math.max(0, skyPos.getY(i) / skyR);
      tmpC.copy(cHor).lerp(cTop, Math.pow(y, 0.58));
      skyCols.push(tmpC.r, tmpC.g, tmpC.b);
    }
    skyGeo.setAttribute('color', new THREE.Float32BufferAttribute(skyCols, 3));
    this.worldGroup.add(new THREE.Mesh(skyGeo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false })));

    // Textured Terrain Mesh sharing exact pre-baked gridHeights with physics heightfield (0mm hillside sinking!)
    const segs = terrain.gridSegs;
    const geo = new THREE.PlaneGeometry(config.size, config.size, segs, segs);
    geo.rotateX(-Math.PI / 2);
    const posAttr = geo.attributes.position;
    const colors: number[] = [];

    for (let i = 0; i < posAttr.count; i++) {
      const x = posAttr.getX(i);
      const z = posAttr.getZ(i);
      const y = terrain.gridHeights[i];
      posAttr.setY(i, y);
      const [r, g, b] = terrain.getTerrainMapColor(x, z);
      colors.push(r / 255, g / 255, b / 255);
    }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    const biomePbr: Record<MapConfig['id'], PBRSetName> = {
      emerald_isle: 'grass',
      crimson_mesa: 'sand',
      aurora_tundra: 'snow',
      training_range: 'concrete'
    };
    const terrainRep = config.id === 'training_range' ? 42 : 140;
    const terrainMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.94,
      metalness: 0.02
    });
    pbrMaterials.bindPBR(terrainMat, biomePbr[config.id], {
      repeatX: terrainRep,
      repeatY: terrainRep,
      normalScale: 0.85,
      roughness: 0.94,
      metalness: 0.02
    });
    const terrainMesh = new THREE.Mesh(geo, terrainMat);
    terrainMesh.receiveShadow = true;
    this.worldGroup.add(terrainMesh);

    // Water plane
    if (config.waterLevel > -50) {
      const wGeo = new THREE.PlaneGeometry(config.size * 1.35, config.size * 1.35);
      wGeo.rotateX(-Math.PI / 2);
      const wMat = new THREE.MeshStandardMaterial({
        color: '#0284c7',
        transparent: true,
        opacity: 0.74,
        roughness: 0.22,
        metalness: 0.15
      });
      const water = new THREE.Mesh(wGeo, wMat);
      water.position.y = config.waterLevel;
      this.worldGroup.add(water);
    }

    // Textured Instanced Architectural Boxes
    const colorBuckets = new Map<string, typeof data.renderBoxes>();
    for (const b of data.renderBoxes) {
      const key = `${b.color}|${b.kind}|${b.penetrable ? 'p' : 's'}`;
      let list = colorBuckets.get(key);
      if (!list) {
        list = [];
        colorBuckets.set(key, list);
      }
      list.push(b);
    }
    const unitBox = new THREE.BoxGeometry(1, 1, 1);
    const dummy = new THREE.Object3D();
    for (const [key, list] of colorBuckets.entries()) {
      const [col, kind, penFlag] = key.split('|');
      const cLower = col.toLowerCase();
      const isGlass = penFlag === 'p' && cLower === '#0284c7';
      const isBrick = ['#991b1b', '#b91c1c', '#7c2d12', '#9a3412', '#a16207', '#b45309', '#c2410c', '#92400e'].includes(cLower);
      const isWood = ['#78350f', '#713f12', '#854d0e', '#5c4033', '#6b4423'].includes(cLower);
      let pbrSet: PBRSetName | null = null;
      let repX = 1;
      let repY = 1;
      let nScale = 0.65;
      if (!isGlass) {
        if (kind === 'container') { pbrSet = 'metal'; repX = 1; repY = 1; nScale = 0.72; }
        else if (kind === 'bridge') { pbrSet = 'asphalt'; repX = 2; repY = 10; nScale = 0.65; }
        else if (isWood) { pbrSet = 'wood'; repX = 1; repY = 1; nScale = 0.7; }
        else if (isBrick) { pbrSet = 'brick'; repX = 2; repY = 1; nScale = 0.78; }
        else if (kind === 'wall' || kind === 'cover' || kind === 'floor' || kind === 'stair' || kind === 'ramp') {
          pbrSet = 'concrete'; repX = 2; repY = 1; nScale = 0.55;
        }
      }

      const mat = new THREE.MeshStandardMaterial({
        color: col,
        roughness: kind === 'container' ? 0.48 : kind === 'stair' ? 0.80 : isGlass ? 0.22 : 0.86,
        metalness: kind === 'container' ? 0.45 : kind === 'stair' ? 0.12 : isGlass ? 0.2 : 0.06,
        transparent: isGlass,
        opacity: isGlass ? 0.52 : 1.0
      });
      if (pbrSet) {
        pbrMaterials.bindPBR(mat, pbrSet, {
          repeatX: repX,
          repeatY: repY,
          normalScale: nScale,
          tintColor: col
        });
      }
      const im = new THREE.InstancedMesh(unitBox, mat, list.length);
      im.castShadow = kind !== 'floor' && kind !== 'bridge';
      im.receiveShadow = true;
      list.forEach((b, idx) => {
        dummy.position.set(b.x, b.y, b.z);
        if (kind === 'ramp') {
          const axis = b.rampAxis ?? 'z-';
          if (axis === 'z-') {
            dummy.rotation.set(Math.atan2(b.h, Math.max(0.5, b.d)), 0, 0);
            dummy.scale.set(b.w, 0.28, Math.hypot(b.d, b.h));
          } else if (axis === 'z+') {
            dummy.rotation.set(-Math.atan2(b.h, Math.max(0.5, b.d)), 0, 0);
            dummy.scale.set(b.w, 0.28, Math.hypot(b.d, b.h));
          } else if (axis === 'x+') {
            dummy.rotation.set(0, 0, Math.atan2(b.h, Math.max(0.5, b.w)));
            dummy.scale.set(Math.hypot(b.w, b.h), 0.28, b.d);
          } else {
            dummy.rotation.set(0, 0, -Math.atan2(b.h, Math.max(0.5, b.w)));
            dummy.scale.set(Math.hypot(b.w, b.h), 0.28, b.d);
          }
        } else {
          // Flat horizontal boxes — includes 'stair' steps (never tilted like ramps!)
          dummy.rotation.set(0, b.rotationY ?? 0, 0);
          dummy.scale.set(b.w, b.h, b.d);
        }
        dummy.updateMatrix();
        im.setMatrixAt(idx, dummy.matrix);
      });
      im.instanceMatrix.needsUpdate = true;
      this.worldGroup.add(im);
    }

    // Lush Multi-Layered Instanced Trees (2x canopy depth!)
    if (data.trees.length > 0) {
      const trunkGeo = new THREE.CylinderGeometry(0.26, 0.40, 4.2, 7);
      const trunkMat = new THREE.MeshStandardMaterial({ color: config.treeTrunkColor, roughness: 0.92 });
      pbrMaterials.bindPBR(trunkMat, 'wood', { repeatX: 1, repeatY: 2, normalScale: 0.75, tintColor: config.treeTrunkColor });
      const trunkIM = new THREE.InstancedMesh(trunkGeo, trunkMat, data.trees.length);

      const c1Geo = config.id === 'aurora_tundra'
        ? new THREE.ConeGeometry(2.6, 5.2, 7)
        : config.id === 'crimson_mesa'
        ? new THREE.CylinderGeometry(0.32, 0.4, 3.8, 7)
        : new THREE.DodecahedronGeometry(2.5, 0);
      const c1Mat = new THREE.MeshStandardMaterial({ color: config.treeColor, roughness: 0.85 });
      const c1IM = new THREE.InstancedMesh(c1Geo, c1Mat, data.trees.length);

      const c2Geo = config.id === 'aurora_tundra'
        ? new THREE.ConeGeometry(1.9, 4.2, 7)
        : new THREE.DodecahedronGeometry(1.7, 0);
      const c2Color = new THREE.Color(config.treeColor).offsetHSL(0.02, 0.04, 0.06);
      const c2Mat = new THREE.MeshStandardMaterial({ color: c2Color, roughness: 0.85 });
      const c2IM = new THREE.InstancedMesh(c2Geo, c2Mat, data.trees.length);

      data.trees.forEach((t, i) => {
        dummy.position.set(t.x, t.y + 2.0 * t.scale, t.z);
        dummy.rotation.set(0, i * 1.1, 0);
        dummy.scale.setScalar(t.scale);
        dummy.updateMatrix();
        trunkIM.setMatrixAt(i, dummy.matrix);

        dummy.position.set(t.x, t.y + (config.id === 'crimson_mesa' ? 2.5 : 4.5) * t.scale, t.z);
        dummy.updateMatrix();
        c1IM.setMatrixAt(i, dummy.matrix);

        if (config.id !== 'crimson_mesa') {
          dummy.position.set(t.x + 0.35 * t.scale, t.y + 6.8 * t.scale, t.z - 0.25 * t.scale);
          dummy.updateMatrix();
          c2IM.setMatrixAt(i, dummy.matrix);
        } else {
          dummy.scale.setScalar(0.001);
          dummy.updateMatrix();
          c2IM.setMatrixAt(i, dummy.matrix);
        }
      });
      trunkIM.instanceMatrix.needsUpdate = true;
      c1IM.instanceMatrix.needsUpdate = true;
      c2IM.instanceMatrix.needsUpdate = true;
      this.worldGroup.add(trunkIM, c1IM, c2IM);
    }

    // Instanced Bushes / Tactical Grass Clusters (2,400+ in 1 draw call!)
    if (data.bushes.length > 0) {
      const bGeo = new THREE.DodecahedronGeometry(0.95, 1);
      const bMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.92, metalness: 0.02 });
      const bIM = new THREE.InstancedMesh(bGeo, bMat, data.bushes.length);
      const bColor = new THREE.Color();
      data.bushes.forEach((b, i) => {
        dummy.position.set(b.x, b.y + 0.42 * b.scale, b.z);
        dummy.rotation.set(0, i * 1.13, 0);
        dummy.scale.set(b.scale * 1.15, b.scale * 0.62, b.scale * 1.05);
        dummy.updateMatrix();
        bIM.setMatrixAt(i, dummy.matrix);
        bColor.set(b.color);
        bIM.setColorAt(i, bColor);
      });
      bIM.instanceMatrix.needsUpdate = true;
      if (bIM.instanceColor) bIM.instanceColor.needsUpdate = true;
      this.worldGroup.add(bIM);
    }

    // Instanced sculpted rocks
    if (data.rocks.length > 0) {
      const rGeo = new THREE.DodecahedronGeometry(0.56, 1);
      const rMat = new THREE.MeshStandardMaterial({ color: config.cliffColor, roughness: 0.94 });
      pbrMaterials.bindPBR(rMat, 'rock', { repeatX: 2, repeatY: 2, normalScale: 0.95, tintColor: config.cliffColor });
      const rIM = new THREE.InstancedMesh(rGeo, rMat, data.rocks.length);
      data.rocks.forEach((rk, i) => {
        dummy.position.set(rk.x, rk.y + rk.sy * 0.35, rk.z);
        dummy.rotation.set(0.2, rk.rotY, 0.15);
        dummy.scale.set(rk.sx, rk.sy, rk.sz);
        dummy.updateMatrix();
        rIM.setMatrixAt(i, dummy.matrix);
      });
      rIM.instanceMatrix.needsUpdate = true;
      this.worldGroup.add(rIM);
    }

    // 3D Overhead Signboards (Training Range!) — dual FrontSide planes so text is never mirrored!
    for (const sb of data.signboards) {
      const tex = createSignboardTexture(sb.title, sb.subtitle, sb.color);
      const grp = new THREE.Group();
      grp.position.set(sb.x, sb.y, sb.z);
      if (sb.rotY) grp.rotation.y = sb.rotY;
      const mat = new THREE.MeshBasicMaterial({ map: tex, side: THREE.FrontSide });
      const front = new THREE.Mesh(new THREE.PlaneGeometry(sb.w, sb.h), mat);
      front.position.z = 0.04;
      const back = new THREE.Mesh(new THREE.PlaneGeometry(sb.w, sb.h), mat);
      back.position.z = -0.04;
      back.rotation.y = Math.PI;
      const board = new THREE.Mesh(new THREE.BoxGeometry(sb.w + 0.14, sb.h + 0.14, 0.06), new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.8 }));
      grp.add(board, front, back);
      this.worldGroup.add(grp);
    }

    // Blue Zone cylinder wall
    const zGeo = new THREE.CylinderGeometry(1, 1, 280, 64, 1, true);
    const zMat = new THREE.MeshBasicMaterial({
      color: '#3b82f6',
      transparent: true,
      opacity: 0.24,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    this.blueZoneMesh = new THREE.Mesh(zGeo, zMat);
    this.blueZoneMesh.position.y = 95;
    this.blueZoneMesh.visible = !config.isTrainingRange;
    this.dynamicGroup.add(this.blueZoneMesh);

    // Anomaly Dome
    const aGeo = new THREE.SphereGeometry(1, 28, 16, 0, Math.PI * 2, 0, Math.PI * 0.55);
    const aMat = new THREE.MeshBasicMaterial({ color: '#38bdf8', transparent: true, opacity: 0.15, side: THREE.DoubleSide, depthWrite: false });
    this.anomalyMesh = new THREE.Mesh(aGeo, aMat);
    this.anomalyMesh.visible = false;
    this.dynamicGroup.add(this.anomalyMesh);

    // Pulse Radar Expanding 3D Wave Sphere
    this.pulseWaveMesh = new THREE.Mesh(
      new THREE.SphereGeometry(1, 28, 16),
      new THREE.MeshBasicMaterial({ color: '#38bdf8', transparent: true, opacity: 0.28, wireframe: true, depthWrite: false })
    );
    this.pulseWaveMesh.visible = false;
    this.dynamicGroup.add(this.pulseWaveMesh);

    // Grenade preview arc & Grapple line
    this.arcLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), new THREE.LineBasicMaterial({ color: '#fde047' }));
    this.arcLine.visible = false;
    this.dynamicGroup.add(this.arcLine);

    this.grappleLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), new THREE.LineBasicMaterial({ color: '#fbbf24' }));
    this.grappleLine.visible = false;
    this.dynamicGroup.add(this.grappleLine);

    // Transport / Airdrop Cargo Plane
    this.planeGroup = this.createPlaneMesh();
    this.planeGroup.visible = false;
    this.dynamicGroup.add(this.planeGroup);

    // Humanoid Silhouette Steel Targets
    for (const st of data.steelTargets) {
      const g = new THREE.Group();
      const bodyMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', metalness: 0.45, roughness: 0.35 });
      const torso = new THREE.Mesh(new THREE.BoxGeometry(st.width * 0.85, st.height * 0.65, 0.18), bodyMat);
      torso.position.y = -0.15;
      const head = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.18, 14), bodyMat);
      head.rotation.x = Math.PI / 2;
      head.position.y = st.height * 0.36;
      const bull = new THREE.Mesh(new THREE.CircleGeometry(0.24, 16), new THREE.MeshBasicMaterial({ color: '#ef4444', side: THREE.DoubleSide }));
      bull.position.set(0, 0.05, 0.11);
      g.add(torso, head, bull);
      g.position.set(st.x, st.y, st.z);
      g.userData.bodyMat = bodyMat;
      this.dynamicGroup.add(g);
      this.targetMeshes.set(st.id, g);
    }

    // Armored Lv1/2/3 Training Dummies
    for (const d of data.trainingDummies) {
      const armorColor = d.vestTier === 3 ? '#f59e0b' : d.vestTier === 2 ? '#38bdf8' : '#94a3b8';
      const rig = createSoldierRig('#334155', armorColor);
      rig.root.position.set(d.x, d.y, d.z);
      rig.root.rotation.y = Math.PI; // Facing shooter (South +Z)!
      this.dynamicGroup.add(rig.root);

      const barBg = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.14), new THREE.MeshBasicMaterial({ color: '#0f172a', side: THREE.DoubleSide }));
      barBg.position.set(0, 2.25, 0);
      const barFill = new THREE.Mesh(new THREE.PlaneGeometry(1.04, 0.09), new THREE.MeshBasicMaterial({ color: armorColor, side: THREE.DoubleSide }));
      barFill.position.set(0, 2.25, 0.02);
      rig.root.add(barBg, barFill);

      this.dummyRigs.set(d.id, { rig, barFill });
    }
  }

  private createPlaneMesh(): THREE.Group {
    const g = new THREE.Group();
    const bodyMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.55, metalness: 0.4 });
    const wingMat = new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.5 });
    const fuse = new THREE.Mesh(new THREE.BoxGeometry(6.5, 5.2, 28), bodyMat);
    const wing = new THREE.Mesh(new THREE.BoxGeometry(36, 1.0, 6.2), wingMat);
    wing.position.set(0, 1.6, 0.5);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(13, 0.7, 3.8), bodyMat);
    tail.position.set(0, 1.8, 12.2);
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.9, 6.2, 5.0), new THREE.MeshStandardMaterial({ color: '#ef4444' }));
    fin.position.set(0, 4.0, 12.2);
    // Glowing rear jump ramp light
    const light = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.2, 0.5), new THREE.MeshBasicMaterial({ color: '#22c55e' }));
    light.position.set(0, -1.2, 14.1);
    g.add(fuse, wing, tail, fin, light);
    return g;
  }

  public spawnImpactParticles(pos: Vec3, colorHex: string, count = 5): void {
    const mat = new THREE.MeshBasicMaterial({ color: colorHex });
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(this.particleGeo, mat);
      m.position.set(pos.x, pos.y, pos.z);
      this.dynamicGroup.add(m);
      this.particles.push({
        mesh: m,
        vel: new THREE.Vector3((Math.random() - 0.5) * 6.5, 1.5 + Math.random() * 5.5, (Math.random() - 0.5) * 6.5),
        age: 0,
        maxAge: 0.35 + Math.random() * 0.25
      });
    }
  }

  public syncDynamic(params: {
    dt: number;
    time: number;
    blueX: number;
    blueZ: number;
    blueRadius: number;
    zoneEnabled: boolean;
    anomaly: ActiveAnomaly;
    pulseWaveOrigin: Vec3;
    pulseWaveRemaining: number;
    projectiles: Projectile[];
    thrown: ThrownProjectile[];
    visibleLoot: LootItem[];
    vehicles: Vehicle[];
    shields: DeployedShield[];
    airdrops: AirdropCrate[];
    drones: GuardDrone[];
    smokeClouds: SmokeCloud[];
    fireZones: FireZone[];
    steelTargets: SteelTarget[];
    trainingDummies: TrainingDummy[];
    plane: CargoPlaneState;
    playerPos: Vec3;
    arcPoints: Vec3[] | null;
    grappleActive: boolean;
    grappleTarget: Vec3;
    weather?: WeatherVisualParams;
  }): void {
    // Apply Dynamic Weather Fog, Lighting & Particles
    if (params.weather && this.scene.fog instanceof THREE.Fog) {
      const wv = params.weather;
      this.scene.fog.near = this.baseFogNear * wv.fogNearMult;
      this.scene.fog.far = Math.max(this.scene.fog.near + 60, this.baseFogFar * wv.fogFarMult);
      if (wv.fogTintHex && wv.tintAlpha > 0.01) {
        this.tmpColor.set(wv.fogTintHex);
        this.scene.fog.color.copy(this.baseFogColor).lerp(this.tmpColor, Math.min(1, wv.tintAlpha));
        (this.scene.background as THREE.Color).copy(this.baseSkyHorizon).lerp(this.tmpColor, Math.min(1, wv.tintAlpha * 0.92));
      } else {
        this.scene.fog.color.copy(this.baseFogColor);
        (this.scene.background as THREE.Color).copy(this.baseSkyHorizon);
      }
      if (this.sunLight) {
        this.sunLight.intensity = this.baseSunIntensity * wv.sunIntensityMult;
      }

      if (this.weatherPoints && this.weatherPosArr && this.weatherVelArr) {
        if (wv.particleType === 'none' || wv.particleStrength <= 0.03) {
          this.weatherPoints.visible = false;
        } else {
          this.weatherPoints.visible = true;
          const mat = this.weatherPoints.material as THREE.PointsMaterial;
          const isRain = wv.particleType === 'rain';
          const isSnow = wv.particleType === 'snow';
          const desiredMap = isRain ? this.weatherRainTex : this.weatherSoftTex;
          if (mat.map !== desiredMap) {
            mat.map = desiredMap;
            mat.needsUpdate = true;
          }
          mat.color.set(isRain ? '#bae6fd' : isSnow ? '#ffffff' : '#f5c28b');
          mat.size = isRain ? 0.95 : isSnow ? 0.42 : 0.68;
          mat.opacity = (isRain ? 0.68 : isSnow ? 0.82 : 0.42) * wv.particleStrength;
          const px = params.playerPos.x;
          const py = params.playerPos.y;
          const pz = params.playerPos.z;
          const arr = this.weatherPosArr;
          const vel = this.weatherVelArr;
          const vyBase = isRain ? -28 : isSnow ? -3.2 : -1.8;
          const vxBase = isRain ? -3.5 : isSnow ? 4.8 : 18.0;
          const vzBase = isRain ? 1.5 : isSnow ? 2.4 : 6.5;
          for (let i = 0; i < vel.length; i++) {
            const idx = i * 3;
            arr[idx] += vxBase * vel[i] * params.dt;
            arr[idx + 1] += vyBase * vel[i] * params.dt;
            arr[idx + 2] += vzBase * vel[i] * params.dt;
            // Wrap around player in a 56x26x56 volume
            let rx = arr[idx] - px;
            let ry = arr[idx + 1] - (py - 2);
            let rz = arr[idx + 2] - pz;
            if (rx > 28) rx -= 56; else if (rx < -28) rx += 56;
            if (rz > 28) rz -= 56; else if (rz < -28) rz += 56;
            if (ry < 0) ry += 26; else if (ry > 26) ry -= 26;
            arr[idx] = px + rx;
            arr[idx + 1] = py - 2 + ry;
            arr[idx + 2] = pz + rz;
          }
          (this.weatherPoints.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
        }
      }
    }

    // Update player-following crisp directional shadow frustum
    if (this.sunLight) {
      this.sunLight.position.set(params.playerPos.x + 85, params.playerPos.y + 125, params.playerPos.z + 65);
      this.sunLight.target.position.set(params.playerPos.x, params.playerPos.y, params.playerPos.z);
    }

    // Blue zone wall
    if (params.zoneEnabled && params.blueRadius > 0.2) {
      this.blueZoneMesh.visible = true;
      this.blueZoneMesh.position.set(params.blueX, 95, params.blueZ);
      this.blueZoneMesh.scale.set(params.blueRadius, 1, params.blueRadius);
    } else {
      this.blueZoneMesh.visible = false;
    }

    // Anomaly dome
    if (params.anomaly.type !== 'NONE') {
      const meta = ANOMALY_META[params.anomaly.type];
      this.anomalyMesh.visible = true;
      this.anomalyMesh.position.set(params.anomaly.x, 0, params.anomaly.z);
      this.anomalyMesh.scale.set(params.anomaly.radius, Math.min(110, params.anomaly.radius * 0.65), params.anomaly.radius);
      (this.anomalyMesh.material as THREE.MeshBasicMaterial).color.set(meta.color);
    } else {
      this.anomalyMesh.visible = false;
    }

    // Expanding 3D Pulse Radar Wave Sphere
    if (params.pulseWaveRemaining > 0) {
      const elapsed = 4.5 - params.pulseWaveRemaining;
      const r = Math.min(95, elapsed * 58);
      this.pulseWaveMesh.visible = elapsed < 2.2;
      this.pulseWaveMesh.position.set(params.pulseWaveOrigin.x, params.pulseWaveOrigin.y + 1, params.pulseWaveOrigin.z);
      this.pulseWaveMesh.scale.setScalar(Math.max(1, r));
      (this.pulseWaveMesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.35 * (1 - elapsed / 2.2));
    } else {
      this.pulseWaveMesh.visible = false;
    }

    // Plane
    this.planeGroup.visible = params.plane.active;
    if (params.plane.active) {
      this.planeGroup.position.set(params.plane.x, params.plane.y, params.plane.z);
      this.planeGroup.rotation.y = params.plane.yaw;
    }

    // Arc & Grapple lines
    if (params.arcPoints && params.arcPoints.length >= 2) {
      this.arcLine.visible = true;
      this.arcLine.geometry.dispose();
      this.arcLine.geometry = new THREE.BufferGeometry().setFromPoints(params.arcPoints.map(p => new THREE.Vector3(p.x, p.y, p.z)));
    } else {
      this.arcLine.visible = false;
    }
    if (params.grappleActive) {
      this.grappleLine.visible = true;
      this.grappleLine.geometry.dispose();
      this.grappleLine.geometry = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(params.playerPos.x, params.playerPos.y + 1.2, params.playerPos.z),
        new THREE.Vector3(params.grappleTarget.x, params.grappleTarget.y, params.grappleTarget.z)
      ]);
    } else {
      this.grappleLine.visible = false;
    }

    // Tracers
    while (this.tracerMeshes.length < params.projectiles.length) {
      const m = new THREE.Mesh(this.tracerGeo, new THREE.MeshBasicMaterial({ color: '#fde047' }));
      this.dynamicGroup.add(m);
      this.tracerMeshes.push(m);
    }
    for (let i = 0; i < this.tracerMeshes.length; i++) {
      const m = this.tracerMeshes[i];
      if (i < params.projectiles.length) {
        const p = params.projectiles[i];
        m.visible = true;
        const speed = Math.hypot(p.velocity.x, p.velocity.y, p.velocity.z);
        const len = Math.max(1.2, Math.min(8.5, speed * 0.013));
        m.position.set(p.position.x, p.position.y, p.position.z);
        m.scale.set(p.weapon.ammoType === 'ENERGY' ? 2.2 : p.weapon.ammoType === '.50BMG' ? 2.1 : 1.0, p.weapon.ammoType === 'ENERGY' ? 2.2 : 1.0, len);
        m.lookAt(p.position.x + p.velocity.x, p.position.y + p.velocity.y, p.position.z + p.velocity.z);
        (m.material as THREE.MeshBasicMaterial).color.set(p.color);
      } else {
        m.visible = false;
      }
    }

    // Thrown grenades
    const seenThrown = new Set<number>();
    for (const th of params.thrown) {
      seenThrown.add(th.id);
      let m = this.thrownMeshes.get(th.id);
      if (!m) {
        m = new THREE.Mesh(
          new THREE.SphereGeometry(0.18, 10, 10),
          new THREE.MeshStandardMaterial({ color: th.type === 'frag' ? '#3f6212' : th.type === 'smoke' ? '#94a3b8' : th.type === 'flash' ? '#fde047' : '#f97316' })
        );
        this.dynamicGroup.add(m);
        this.thrownMeshes.set(th.id, m);
      }
      m.position.set(th.position.x, th.position.y, th.position.z);
    }
    for (const [id, m] of this.thrownMeshes.entries()) {
      if (!seenThrown.has(id)) { this.dynamicGroup.remove(m); this.thrownMeshes.delete(id); }
    }

    // UNIQUE 3D LOOT MODELS (queried O(1) via LootSpatialIndex!)
    const seenLoot = new Set<string>();
    for (const item of params.visibleLoot) {
      if (item.kind === 'airdrop') continue;
      seenLoot.add(item.id);
      let g = this.lootMeshes.get(item.id);
      if (!g) {
        g = createLootModel(item);
        this.dynamicGroup.add(g);
        this.lootMeshes.set(item.id, g);
      }
      g.position.set(item.position.x, item.position.y, item.position.z);
      if (item.kind !== 'deathbox' && !item.respawnTemplate) {
        g.rotation.y = params.time * 0.9 + item.position.x * 0.2;
      }
    }
    for (const [id, g] of this.lootMeshes.entries()) {
      if (!seenLoot.has(id)) { this.dynamicGroup.remove(g); this.lootMeshes.delete(id); }
    }

    // Vehicles
    const seenVeh = new Set<string>();
    for (const v of params.vehicles) {
      if (!v.alive) continue;
      seenVeh.add(v.id);
      let g = this.vehicleMeshes.get(v.id);
      if (!g) {
        g = this.createVehicleMesh(v.type);
        this.dynamicGroup.add(g);
        this.vehicleMeshes.set(v.id, g);
      }
      g.position.set(v.x, v.y, v.z);
      g.rotation.set(v.pitch, v.yaw, v.roll, 'YXZ');

      // Visually deflate popped tyres!
      const wheelGroups = g.userData.wheelGroups as THREE.Group[] | undefined;
      if (wheelGroups) {
        for (let ti = 0; ti < wheelGroups.length && ti < v.tyres.length; ti++) {
          const wg = wheelGroups[ti];
          const ty = v.tyres[ti];
          if (ty.popped) {
            wg.scale.set(1.0, 0.56, 0.72);
            wg.position.y = ty.localY - 0.14;
          } else {
            wg.scale.set(1, 1, 1);
            wg.position.y = ty.localY;
          }
        }
      }

      // Emit black smoke & sparks during 3-second burning countdown!
      if (v.burning && Math.random() < Math.min(1, params.dt * 28)) {
        const fx = -Math.sin(v.yaw);
        const fz = -Math.cos(v.yaw);
        const hoodPt = { x: v.x + fx * 1.2 + (Math.random() - 0.5) * 0.6, y: v.y + 1.45, z: v.z + fz * 1.2 + (Math.random() - 0.5) * 0.6 };
        this.spawnImpactParticles(hoodPt, Math.random() < 0.35 ? '#f97316' : '#27272a', 1);
      }
    }
    for (const [id, g] of this.vehicleMeshes.entries()) {
      if (!seenVeh.has(id)) { this.dynamicGroup.remove(g); this.vehicleMeshes.delete(id); }
    }

    // Energy Shields
    const seenSh = new Set<string>();
    for (const s of params.shields) {
      seenSh.add(s.id);
      let m = this.shieldMeshes.get(s.id);
      if (!m) {
        m = new THREE.Mesh(
          new THREE.BoxGeometry(3.8, 2.1, 0.25),
          new THREE.MeshBasicMaterial({ map: this.hexTex, transparent: true, opacity: 0.85, side: THREE.DoubleSide })
        );
        this.dynamicGroup.add(m);
        this.shieldMeshes.set(s.id, m);
      }
      m.position.set(s.x, s.y + 1.05, s.z);
      m.rotation.y = s.yaw;
    }
    for (const [id, m] of this.shieldMeshes.entries()) {
      if (!seenSh.has(id)) { this.dynamicGroup.remove(m); this.shieldMeshes.delete(id); }
    }

    // Airdrops
    const seenDrop = new Set<string>();
    for (const a of params.airdrops) {
      seenDrop.add(a.id);
      let g = this.airdropMeshes.get(a.id);
      if (!g) {
        g = new THREE.Group();
        const crate = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.6, 1.8), new THREE.MeshStandardMaterial({ color: '#dc2626', roughness: 0.5 }));
        crate.position.y = 0.8;
        const stripe = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.42, 1.86), new THREE.MeshBasicMaterial({ color: '#1d4ed8' }));
        stripe.position.y = 0.85;
        const chute = new THREE.Mesh(new THREE.SphereGeometry(2.8, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.5), new THREE.MeshStandardMaterial({ color: '#f8fafc', side: THREE.DoubleSide }));
        chute.position.y = 4.4;
        chute.name = 'chute';
        const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.72, 75, 8), new THREE.MeshBasicMaterial({ color: '#ef4444', transparent: true, opacity: 0.34, depthWrite: false }));
        beacon.position.y = 38;
        g.add(crate, stripe, chute, beacon);
        this.dynamicGroup.add(g);
        this.airdropMeshes.set(a.id, g);
      }
      g.position.set(a.x, a.y, a.z);
      const chute = g.getObjectByName('chute');
      if (chute) chute.visible = a.state === 'falling';
    }
    for (const [id, g] of this.airdropMeshes.entries()) {
      if (!seenDrop.has(id)) { this.dynamicGroup.remove(g); this.airdropMeshes.delete(id); }
    }

    // Guard Drones
    const seenDr = new Set<string>();
    for (const d of params.drones) {
      if (!d.alive) continue;
      seenDr.add(d.id);
      let g = this.droneMeshes.get(d.id);
      if (!g) {
        g = new THREE.Group();
        const body = new THREE.Mesh(new THREE.OctahedronGeometry(0.65, 0), new THREE.MeshStandardMaterial({ color: '#18181b', emissive: '#ef4444', emissiveIntensity: 0.8 }));
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.92, 0.08, 6, 14), new THREE.MeshBasicMaterial({ color: '#fb7185' }));
        ring.rotation.x = Math.PI / 2;
        g.add(body, ring);
        this.dynamicGroup.add(g);
        this.droneMeshes.set(d.id, g);
      }
      g.position.set(d.x, d.y, d.z);
      g.rotation.y = params.time * 3.0;
    }
    for (const [id, g] of this.droneMeshes.entries()) {
      if (!seenDr.has(id)) { this.dynamicGroup.remove(g); this.droneMeshes.delete(id); }
    }

    // Smoke clouds
    const seenSm = new Set<number>();
    for (const s of params.smokeClouds) {
      seenSm.add(s.id);
      let g = this.smokeMeshes.get(s.id);
      if (!g) {
        g = new THREE.Group();
        const mat = new THREE.MeshLambertMaterial({ color: '#cbd5e1', transparent: true, opacity: 0.84 });
        for (let k = 0; k < 6; k++) {
          const puff = new THREE.Mesh(new THREE.DodecahedronGeometry(s.radius * 0.56, 1), mat);
          puff.position.set((Math.random() - 0.5) * 4, Math.random() * 2.5, (Math.random() - 0.5) * 4);
          g.add(puff);
        }
        this.dynamicGroup.add(g);
        this.smokeMeshes.set(s.id, g);
      }
      const grow = Math.min(1, s.age / 1.5 + 0.25);
      const fade = s.age > s.maxAge - 3 ? Math.max(0, (s.maxAge - s.age) / 3) : 1;
      g.position.set(s.x, s.y, s.z);
      g.scale.setScalar(grow * (0.85 + fade * 0.15));
    }
    for (const [id, g] of this.smokeMeshes.entries()) {
      if (!seenSm.has(id)) { this.dynamicGroup.remove(g); this.smokeMeshes.delete(id); }
    }

    // Fire zones
    const seenF = new Set<number>();
    for (const f of params.fireZones) {
      seenF.add(f.id);
      let m = this.fireMeshes.get(f.id);
      if (!m) {
        m = new THREE.Mesh(
          new THREE.CylinderGeometry(f.radius, f.radius, 0.35, 18),
          new THREE.MeshBasicMaterial({ color: '#f97316', transparent: true, opacity: 0.65 })
        );
        this.dynamicGroup.add(m);
        this.fireMeshes.set(f.id, m);
      }
      m.position.set(f.x, f.y + 0.18, f.z);
    }
    for (const [id, m] of this.fireMeshes.entries()) {
      if (!seenF.has(id)) { this.dynamicGroup.remove(m); this.fireMeshes.delete(id); }
    }

    // Steel Targets
    for (const st of params.steelTargets) {
      const g = this.targetMeshes.get(st.id);
      if (!g) continue;
      g.position.set(st.x, st.y, st.z);
      const mat = g.userData.bodyMat as THREE.MeshStandardMaterial;
      mat.emissive.set(st.hitFlash > 0 ? '#ef4444' : '#000000');
      mat.emissiveIntensity = st.hitFlash * 2.2;
    }

    // Armored Training Dummies
    for (const d of params.trainingDummies) {
      const entry = this.dummyRigs.get(d.id);
      if (!entry) continue;
      entry.rig.root.visible = d.alive;
      if (d.alive) {
        entry.barFill.scale.x = Math.max(0.01, d.hp / d.maxHp);
        animateSoldierRig(entry.rig, 'stand', 0, 0, false, false, false, params.dt, 0, null, d.helmetTier, true);
      }
    }

    // Particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.age += params.dt;
      if (pt.age >= pt.maxAge) {
        this.dynamicGroup.remove(pt.mesh);
        this.particles.splice(i, 1);
      } else {
        pt.vel.y -= 14 * params.dt;
        pt.mesh.position.addScaledVector(pt.vel, params.dt);
        pt.mesh.scale.setScalar(1 - pt.age / pt.maxAge);
      }
    }
  }

  private createVehicleMesh(type: 'jeep' | 'bike'): THREE.Group {
    const g = new THREE.Group();
    if (type === 'jeep') {
      const armorMat = new THREE.MeshStandardMaterial({ color: '#3f6212', roughness: 0.58, metalness: 0.25 });
      const darkMat = new THREE.MeshStandardMaterial({ color: '#1f2937', metalness: 0.72, roughness: 0.35 });
      const body = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.72, 4.2), armorMat);
      body.position.y = 0.78; body.castShadow = true; body.receiveShadow = true;
      const hood = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.22, 1.38), new THREE.MeshStandardMaterial({ color: '#4d7c0f', roughness: 0.45, metalness: 0.35 }));
      hood.position.set(0, 1.24, -1.32);
      // Open-frame cockpit (roll-cage pillars + roof + dashboard + steering wheel) so FPP driving view is crystal clear!
      const roof = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.12, 2.15), new THREE.MeshStandardMaterial({ color: '#365314', roughness: 0.55, metalness: 0.2 }));
      roof.position.set(0, 2.08, 0.28); roof.castShadow = true;
      const pillarGeo = new THREE.BoxGeometry(0.11, 0.92, 0.11);
      for (const [px, pz] of [[-0.88, -0.74], [0.88, -0.74], [-0.88, 1.26], [0.88, 1.26]]) {
        const pil = new THREE.Mesh(pillarGeo, darkMat);
        pil.position.set(px, 1.62, pz);
        g.add(pil);
      }
      const dashboard = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.32, 0.36), new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.72 }));
      dashboard.position.set(0, 1.22, -0.78);
      const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.025, 8, 16), new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.6 }));
      wheel.position.set(-0.45, 1.35, -0.52);
      wheel.rotation.x = -0.55;
      const seatGeo = new THREE.BoxGeometry(0.56, 0.58, 0.14);
      const seatMat = new THREE.MeshStandardMaterial({ color: '#27272a', roughness: 0.85 });
      const seatL = new THREE.Mesh(seatGeo, seatMat); seatL.position.set(-0.45, 1.30, 0.42);
      const seatR = new THREE.Mesh(seatGeo, seatMat); seatR.position.set(0.45, 1.30, 0.42);
      const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.74, 0.66, 0.05), new THREE.MeshStandardMaterial({ color: '#bae6fd', roughness: 0.06, metalness: 0.75, transparent: true, opacity: 0.24 }));
      windshield.position.set(0, 1.69, -0.76);
      const bumper = new THREE.Mesh(new THREE.BoxGeometry(2.26, 0.26, 0.28), darkMat);
      bumper.position.set(0, 0.62, -2.18);
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.22, 0.1), new THREE.MeshBasicMaterial({ color: '#fef9c3' }));
      hl.position.set(-0.7, 0.96, -2.12);
      const hr = hl.clone(); hr.position.x = 0.7;
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.18, 0.08), new THREE.MeshBasicMaterial({ color: '#ef4444' }));
      tl.position.set(-0.75, 0.95, 2.12);
      const tr = tl.clone(); tr.position.x = 0.75;
      const wheelMat = new THREE.MeshStandardMaterial({ color: '#18181b', roughness: 0.88 });
      const rimMat = new THREE.MeshStandardMaterial({ color: '#94a3b8', metalness: 0.85, roughness: 0.25 });
      const wGeo = new THREE.CylinderGeometry(0.47, 0.47, 0.38, 16);
      wGeo.rotateZ(Math.PI / 2);
      const rGeo = new THREE.CylinderGeometry(0.26, 0.26, 0.40, 12);
      rGeo.rotateZ(Math.PI / 2);
      const wheelGroups: THREE.Group[] = [];
      for (const [wx, wz] of [[-1.12, -1.3], [1.12, -1.3], [-1.12, 1.3], [1.12, 1.3]]) {
        const wg = new THREE.Group();
        wg.position.set(wx, 0.47, wz);
        const w = new THREE.Mesh(wGeo, wheelMat); w.castShadow = true;
        const r = new THREE.Mesh(rGeo, rimMat);
        wg.add(w, r);
        wheelGroups.push(wg);
        g.add(wg);
      }
      g.userData.wheelGroups = wheelGroups;
      // Spare tire mounted on rear!
      const spare = new THREE.Mesh(wGeo, wheelMat);
      spare.rotation.y = Math.PI / 2;
      spare.position.set(0, 1.15, 2.25);
      spare.scale.setScalar(0.85);
      g.add(body, hood, roof, dashboard, wheel, seatL, seatR, windshield, bumper, hl, hr, tl, tr, spare);
    } else {
      const frame = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.54, 2.05), new THREE.MeshStandardMaterial({ color: '#dc2626', roughness: 0.38, metalness: 0.42 }));
      frame.position.y = 0.76; frame.castShadow = true;
      const seat = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.14, 0.78), new THREE.MeshStandardMaterial({ color: '#18181b', roughness: 0.85 }));
      seat.position.set(0, 1.04, 0.15);
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.08, 0.08), new THREE.MeshStandardMaterial({ color: '#1f2937', metalness: 0.7 }));
      bar.position.set(0, 1.18, -0.68);
      const dash = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.14, 0.12), new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.4 }));
      dash.position.set(0, 1.24, -0.78);
      const visor = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.28, 0.04), new THREE.MeshStandardMaterial({ color: '#bae6fd', transparent: true, opacity: 0.32 }));
      visor.position.set(0, 1.38, -0.84); visor.rotation.x = -0.35;
      const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.9, 10), new THREE.MeshStandardMaterial({ color: '#cbd5e1', metalness: 0.9, roughness: 0.2 }));
      exhaust.rotation.x = Math.PI / 2 - 0.15;
      exhaust.position.set(0.28, 0.62, 0.7);
      const wheelMat = new THREE.MeshStandardMaterial({ color: '#18181b', roughness: 0.9 });
      const wGeo = new THREE.CylinderGeometry(0.40, 0.40, 0.24, 16);
      wGeo.rotateZ(Math.PI / 2);
      const wg1 = new THREE.Group(); wg1.position.set(0, 0.40, -0.88);
      const w1 = new THREE.Mesh(wGeo, wheelMat); w1.castShadow = true; wg1.add(w1);
      const wg2 = new THREE.Group(); wg2.position.set(0, 0.40, 0.88);
      const w2 = new THREE.Mesh(wGeo, wheelMat); w2.castShadow = true; wg2.add(w2);
      g.userData.wheelGroups = [wg1, wg2];
      g.add(frame, seat, bar, dash, visor, exhaust, wg1, wg2);
    }
    return g;
  }
}
