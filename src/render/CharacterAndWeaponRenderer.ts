import * as THREE from 'three';
import { AIAgent } from '../ai/AISystem';
import { Stance, WeaponAttachments } from '../core/types';
import { createWeaponMesh } from './AssetLibrary';

export interface SoldierRig {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  upperBody: THREE.Group;
  head: THREE.Mesh;
  helmet: THREE.Mesh;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  gun: THREE.Mesh;
  chute: THREE.Mesh;
}

export function createSoldierRig(colorHex: string, helmetColor = '#334155', chuteColor = '#f8fafc'): SoldierRig {
  const root = new THREE.Group();
  root.rotation.order = 'YXZ';
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);
  const upperBody = new THREE.Group();
  upperBody.position.y = 0.88;
  bodyPivot.add(upperBody);

  const skinMat = new THREE.MeshStandardMaterial({ color: '#f1c27d', roughness: 0.78 });
  const suitMat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.76 });
  const vestMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.62 });

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.68, 0.32), vestMat);
  torso.position.y = 0.34;
  torso.castShadow = true;
  upperBody.add(torso);

  // Chest tactical mag pouches & shoulder pauldrons
  const pouchMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.72 });
  for (const px of [-0.14, 0, 0.14]) {
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.16, 0.08), pouchMat);
    p.position.set(px, 0.24, -0.18);
    upperBody.add(p);
  }
  const armMat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.74 });
  const leftArm = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.48, 0.16), armMat);
  leftArm.position.set(-0.36, 0.42, -0.06);
  leftArm.rotation.x = 0.45;
  const rightArm = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.48, 0.16), armMat);
  rightArm.position.set(0.36, 0.42, -0.14);
  rightArm.rotation.x = 0.85;
  upperBody.add(leftArm, rightArm);

  const backpack = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.45, 0.22), new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.78 }));
  backpack.position.set(0, 0.35, 0.24);
  backpack.castShadow = true;
  upperBody.add(backpack);

  const head = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.32, 0.32), skinMat);
  head.position.y = 0.82;
  upperBody.add(head);

  const helmet = new THREE.Mesh(
    new THREE.SphereGeometry(0.22, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.65),
    new THREE.MeshStandardMaterial({ color: helmetColor, roughness: 0.42, metalness: 0.4 })
  );
  helmet.position.y = 0.89;
  helmet.castShadow = true;
  const nvgMount = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.08, 0.06), new THREE.MeshStandardMaterial({ color: '#0f172a', metalness: 0.8 }));
  nvgMount.position.set(0, 0.96, -0.20);
  upperBody.add(helmet, nvgMount);

  const gun = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.12, 0.86), new THREE.MeshStandardMaterial({ color: '#0f172a', metalness: 0.6, roughness: 0.35 }));
  gun.position.set(0.32, 0.38, -0.38);
  upperBody.add(gun);

  const leftLeg = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.85, 0.23), suitMat);
  leftLeg.position.set(-0.15, 0.42, 0);
  leftLeg.castShadow = true;
  const rightLeg = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.85, 0.23), suitMat);
  rightLeg.position.set(0.15, 0.42, 0);
  rightLeg.castShadow = true;
  const kneeMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.6 });
  const lk = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, 0.06), kneeMat);
  lk.position.set(0, 0.02, -0.12); leftLeg.add(lk);
  const rk = lk.clone(); rightLeg.add(rk);
  bodyPivot.add(leftLeg, rightLeg);

  const chute = new THREE.Mesh(
    new THREE.SphereGeometry(2.6, 12, 7, 0, Math.PI * 2, 0, Math.PI * 0.5),
    new THREE.MeshStandardMaterial({ color: chuteColor, side: THREE.DoubleSide })
  );
  chute.position.y = 3.4;
  chute.visible = false;
  root.add(chute);

  return { root, bodyPivot, upperBody, head, helmet, leftLeg, rightLeg, gun, chute };
}

export function animateSoldierRig(rig: SoldierRig, stance: Stance, lean: number, walkPhase: number, parachuting: boolean, freefalling = false, camo = false): void {
  rig.chute.visible = parachuting;

  rig.root.traverse(obj => {
    if ((obj as THREE.Mesh).isMesh && obj !== rig.chute) {
      const mat = (obj as THREE.Mesh).material as THREE.MeshStandardMaterial;
      if (mat && mat.opacity !== undefined) {
        if (camo) {
          mat.transparent = true;
          mat.opacity = 0.22;
          mat.emissive?.set('#a855f7');
          mat.emissiveIntensity = 0.55;
        } else {
          mat.transparent = false;
          mat.opacity = 1.0;
          if (mat.emissive) {
            mat.emissive.set('#000000');
            mat.emissiveIntensity = 0;
          }
        }
      }
    }
  });

  if (freefalling) {
    // Belly-down forward skydive pose (-Z is forward, +Y is up)
    rig.bodyPivot.rotation.x = -Math.PI * 0.42;
    rig.bodyPivot.position.set(0, 0.45, 0.35);
    rig.upperBody.position.y = 0.88;
    rig.upperBody.rotation.z = 0;
    rig.head.rotation.x = 0.55;
    rig.helmet.rotation.x = 0.55;
    rig.gun.rotation.x = 0;
    rig.leftLeg.rotation.x = -0.25;
    rig.rightLeg.rotation.x = -0.25;
    rig.leftLeg.rotation.z = -0.14;
    rig.rightLeg.rotation.z = 0.14;
  } else if (stance === 'prone') {
    // True face-down prone pose: rotate -90 deg around local X so chest (-Z) faces ground (-Y),
    // back & backpack (+Z) face sky (+Y), head (+Y) points forward (-Z) and looks ahead!
    rig.bodyPivot.rotation.x = -Math.PI / 2 + 0.08;
    rig.bodyPivot.position.set(0, 0.24, 0.68);
    rig.upperBody.position.y = 0.86;
    rig.upperBody.rotation.z = -lean * 0.28;
    rig.head.rotation.x = Math.PI / 2 - 0.32;
    rig.helmet.rotation.x = Math.PI / 2 - 0.32;
    rig.gun.rotation.x = Math.PI / 2 - 0.12;
    rig.gun.position.set(0.24, 0.44, -0.32);
    rig.leftLeg.scale.y = 1.0;
    rig.rightLeg.scale.y = 1.0;
    rig.leftLeg.position.y = 0.42;
    rig.rightLeg.position.y = 0.42;
    rig.leftLeg.rotation.x = Math.sin(walkPhase) * 0.12;
    rig.rightLeg.rotation.x = -Math.sin(walkPhase) * 0.12;
    rig.leftLeg.rotation.z = -0.12;
    rig.rightLeg.rotation.z = 0.12;
  } else if (stance === 'crouch') {
    rig.bodyPivot.rotation.x = 0;
    rig.bodyPivot.position.set(0, 0, 0);
    rig.upperBody.position.y = 0.52;
    rig.upperBody.rotation.z = -lean * 0.35;
    rig.head.rotation.x = 0;
    rig.helmet.rotation.x = 0;
    rig.gun.rotation.x = 0;
    rig.gun.position.set(0.32, 0.38, -0.38);
    rig.leftLeg.scale.y = 0.62;
    rig.rightLeg.scale.y = 0.62;
    rig.leftLeg.position.y = 0.26;
    rig.rightLeg.position.y = 0.26;
    rig.leftLeg.rotation.x = Math.sin(walkPhase) * 0.25;
    rig.rightLeg.rotation.x = -Math.sin(walkPhase) * 0.25;
    rig.leftLeg.rotation.z = 0;
    rig.rightLeg.rotation.z = 0;
  } else {
    rig.bodyPivot.rotation.x = 0;
    rig.bodyPivot.position.set(0, 0, 0);
    rig.upperBody.position.y = 0.88;
    rig.upperBody.rotation.z = -lean * 0.35;
    rig.head.rotation.x = 0;
    rig.helmet.rotation.x = 0;
    rig.gun.rotation.x = 0;
    rig.gun.position.set(0.32, 0.38, -0.38);
    rig.leftLeg.scale.y = 1.0;
    rig.rightLeg.scale.y = 1.0;
    rig.leftLeg.position.y = 0.42;
    rig.rightLeg.position.y = 0.42;
    rig.leftLeg.rotation.x = Math.sin(walkPhase) * 0.45;
    rig.rightLeg.rotation.x = -Math.sin(walkPhase) * 0.45;
    rig.leftLeg.rotation.z = 0;
    rig.rightLeg.rotation.z = 0;
  }
}

export class ViewmodelAndCharacterRenderer {
  public readonly playerRig: SoldierRig;
  private aiRigs = new Map<string, SoldierRig>();
  private entityGroup = new THREE.Group();

  public readonly vmAnchor = new THREE.Group();
  public readonly vmGroup = new THREE.Group();
  private vmWeaponRoot: THREE.Group | null = null;
  private vmFlash: THREE.Mesh;
  private vmGrenade: THREE.Mesh;
  private currentSignature = '';
  private lastCamoState = false;
  private flashTimer = 0;

  // Holographic translucent cloak material for FPP optical camo!
  private camoMaterial = new THREE.MeshBasicMaterial({
    color: '#c084fc',
    transparent: true,
    opacity: 0.28,
    wireframe: false,
    depthWrite: false
  });
  private origMats = new WeakMap<THREE.Mesh, THREE.Material | THREE.Material[]>();

  constructor(scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
    scene.add(this.entityGroup);

    this.playerRig = createSoldierRig('#2563eb', '#1d4ed8', '#38bdf8');
    this.entityGroup.add(this.playerRig.root);

    this.vmFlash = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.032, 0),
      new THREE.MeshBasicMaterial({ color: '#fef08a', transparent: true, opacity: 0.88 })
    );
    this.vmFlash.position.set(0, 0.028, -0.78);
    this.vmFlash.visible = false;

    this.vmGrenade = new THREE.Group() as unknown as THREE.Mesh;
    const gBody = new THREE.Mesh(
      new THREE.SphereGeometry(0.068, 12, 10),
      new THREE.MeshStandardMaterial({ color: '#3f6212', roughness: 0.5 })
    );
    gBody.scale.set(0.95, 1.18, 0.95);
    const gBand = new THREE.Mesh(
      new THREE.CylinderGeometry(0.068, 0.068, 0.018, 12),
      new THREE.MeshBasicMaterial({ color: '#ef4444' })
    );
    const gRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.024, 0.004, 6, 12),
      new THREE.MeshStandardMaterial({ color: '#e2e8f0', metalness: 0.9, roughness: 0.2 })
    );
    gRing.position.set(0.03, 0.095, 0);
    (this.vmGrenade as unknown as THREE.Group).add(gBody, gBand, gRing);
    this.vmGrenade.position.set(0.22, -0.20, -0.44);
    this.vmGrenade.visible = false;

    this.vmAnchor.rotation.order = 'YXZ';
    this.vmAnchor.add(this.vmGroup);
    this.vmGroup.add(this.vmFlash, this.vmGrenade);
    camera.add(this.vmAnchor);
  }

  public triggerMuzzleFlash(color = '#fef08a'): void {
    this.flashTimer = 0.032;
    (this.vmFlash.material as THREE.MeshBasicMaterial).color.set(color);
    this.vmFlash.visible = true;
    this.vmFlash.rotation.z = Math.random() * Math.PI;
  }

  public updateViewmodel(params: {
    dt: number;
    time: number;
    showFpp: boolean;
    weaponId: string | null;
    attachments?: WeaponAttachments;
    isThrowableHand: boolean;
    isCooked: boolean;
    isAds: boolean;
    isShoulder: boolean;
    recoilKick: number;
    reloadProgress: number;
    boltProgress?: number;
    bobPhase: number;
    isMoving: boolean;
    camoActive: boolean;
    freeLookYaw?: number;
    freeLookPitch?: number;
  }): void {
    this.vmAnchor.rotation.set(-(params.freeLookPitch ?? 0), -(params.freeLookYaw ?? 0), 0);
    if (this.flashTimer > 0) {
      this.flashTimer -= params.dt;
      if (this.flashTimer <= 0) this.vmFlash.visible = false;
    }

    if (!params.showFpp) {
      this.vmGroup.visible = false;
      return;
    }
    this.vmGroup.visible = true;

    if (params.isThrowableHand) {
      if (this.vmWeaponRoot) this.vmWeaponRoot.visible = false;
      this.vmGrenade.visible = true;
      const pulse = params.isCooked ? 1.0 + Math.sin(params.time * 16) * 0.08 : 1.0;
      this.vmGrenade.scale.setScalar(pulse);
      return;
    }

    this.vmGrenade.visible = false;
    if (!params.weaponId) {
      if (this.vmWeaponRoot) this.vmWeaponRoot.visible = false;
      return;
    }

    const sig = `${params.weaponId}|${params.attachments?.scope ?? 'iron'}|${params.attachments?.muzzle ?? 'none'}|${params.attachments?.grip ?? 'none'}|${params.attachments?.mag ?? 'none'}`;
    if (sig !== this.currentSignature || !this.vmWeaponRoot) {
      if (this.vmWeaponRoot) this.vmGroup.remove(this.vmWeaponRoot);
      this.vmWeaponRoot = createWeaponMesh(params.weaponId, params.attachments, true);
      this.vmGroup.add(this.vmWeaponRoot);
      this.currentSignature = sig;
      this.lastCamoState = false; // re-apply cloak if active!
    }
    this.vmWeaponRoot.visible = true;

    // OPTICAL CAMO FPP TRANSLUCENT HOLOGRAPHIC SHIMMER!
    if (params.camoActive) {
      this.camoMaterial.opacity = 0.22 + Math.sin(params.time * 9) * 0.06;
    }
    if (params.camoActive !== this.lastCamoState && this.vmWeaponRoot) {
      this.lastCamoState = params.camoActive;
      this.vmWeaponRoot.traverse(obj => {
        if ((obj as THREE.Mesh).isMesh) {
          const mesh = obj as THREE.Mesh;
          if (!this.origMats.has(mesh)) this.origMats.set(mesh, mesh.material);
          mesh.material = params.camoActive ? this.camoMaterial : (this.origMats.get(mesh) ?? mesh.material);
        }
      });
    }

    const bobX = params.isMoving ? Math.cos(params.bobPhase) * (params.isAds ? 0.0018 : 0.011) : 0;
    const bobY = params.isMoving ? Math.abs(Math.sin(params.bobPhase)) * (params.isAds ? 0.0018 : 0.013) : 0;
    const reloadTilt = params.reloadProgress > 0 ? Math.sin(params.reloadProgress * Math.PI) * 0.58 : 0;

    // 4-phase physical bolt-action rifle & bolt handle cycling animation
    const bp = params.boltProgress ?? 0;
    let boltTiltZ = 0;
    let boltTiltX = 0;
    let boltTiltY = 0;
    let boltOffY = 0;
    let boltOffZ = 0;
    const boltHandle = this.vmWeaponRoot.getObjectByName('bolt_handle');
    if (bp > 0.001 && bp < 0.999) {
      const env = bp >= 0.08 && bp <= 0.92 ? Math.sin(((bp - 0.08) / 0.84) * Math.PI) : 0;
      boltTiltZ = env * 0.30;
      boltTiltX = env * 0.14;
      boltTiltY = -env * 0.10;
      boltOffY = -env * 0.032;
      boltOffZ = env * 0.052;
      if (boltHandle) {
        let lift = 0;
        let pull = 0;
        if (bp < 0.12) { lift = 0; pull = 0; }
        else if (bp < 0.30) { lift = (bp - 0.12) / 0.18; pull = 0; }
        else if (bp < 0.54) { lift = 1; pull = (bp - 0.30) / 0.24; }
        else if (bp < 0.76) { lift = 1; pull = 1 - (bp - 0.54) / 0.22; }
        else if (bp < 0.92) { lift = 1 - (bp - 0.76) / 0.16; pull = 0; }
        boltHandle.rotation.z = lift * 0.95;
        boltHandle.position.set(0.032, 0.032 + lift * 0.012, 0.02 + pull * 0.095);
      }
    } else if (boltHandle) {
      boltHandle.rotation.z = 0;
      boltHandle.position.set(0.032, 0.032, 0.02);
    }

    // Center the hollow red-dot window / open U-notch iron sights perfectly on the camera center axis!
    const scopeId = params.attachments?.scope ?? 'iron';
    const adsY = scopeId === 'reddot' ? -0.092 : -0.073;

    if (params.isAds) {
      this.vmGroup.position.set(0 + bobX, adsY - bobY - reloadTilt * 0.14 + boltOffY, -0.34 + params.recoilKick * 0.85 + boltOffZ);
      this.vmGroup.rotation.set(params.recoilKick * 1.2 - reloadTilt + boltTiltX, boltTiltY, boltTiltZ);
    } else if (params.isShoulder) {
      this.vmGroup.position.set(0.14 + bobX, -0.14 - bobY - reloadTilt * 0.2 + boltOffY, -0.40 + params.recoilKick * 1.0 + boltOffZ);
      this.vmGroup.rotation.set(params.recoilKick * 1.4 - reloadTilt + boltTiltX, 0.03 + boltTiltY, boltTiltZ);
    } else {
      this.vmGroup.position.set(0.24 + bobX, -0.20 - bobY - reloadTilt * 0.22 + boltOffY, -0.46 + params.recoilKick * 1.2 + boltOffZ);
      this.vmGroup.rotation.set(params.recoilKick * 1.6 - reloadTilt + boltTiltX, 0.05 + boltTiltY, -reloadTilt * 0.35 + boltTiltZ);
    }
  }

  public syncAIAgents(agents: AIAgent[], playerPos?: { x: number; z: number }): void {
    const seen = new Set<string>();
    for (const a of agents) {
      if (!a.alive || a.inPlane || a.inVehicleId) continue;
      seen.add(a.id);
      let rig = this.aiRigs.get(a.id);
      if (!rig) {
        rig = createSoldierRig(
          '#b91c1c',
          a.helmet.tier === 3 ? '#f59e0b' : a.helmet.tier === 2 ? '#38bdf8' : '#334155',
          a.chuteColor
        );
        this.entityGroup.add(rig.root);
        this.aiRigs.set(a.id, rig);
      }
      if (playerPos) {
        const d = Math.hypot(a.position.x - playerPos.x, a.position.z - playerPos.z);
        if (d > 480) {
          rig.root.visible = false;
          continue;
        }
      }
      rig.root.visible = true;
      rig.root.position.set(a.position.x, a.position.y, a.position.z);
      rig.root.rotation.y = a.yaw;
      rig.gun.visible = Boolean(a.weaponId) && !a.isParachuting && a.state !== 'FREEFALL';
      animateSoldierRig(rig, a.stance, a.lean, a.walkPhase, Boolean(a.isParachuting), a.state === 'FREEFALL', false);
    }
    for (const [id, rig] of this.aiRigs.entries()) {
      if (!seen.has(id)) {
        this.entityGroup.remove(rig.root);
        this.aiRigs.delete(id);
      }
    }
  }
}
