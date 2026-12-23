import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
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
  // Upgraded rigged GLTF fields
  isRigged?: boolean;
  gltfModel?: THREE.Object3D;
  mixer?: THREE.AnimationMixer;
  actions?: {
    idle?: THREE.AnimationAction;
    walk?: THREE.AnimationAction;
    run?: THREE.AnimationAction;
  };
  currentAction?: 'idle' | 'walk' | 'run';
  hipsBone?: THREE.Object3D | null;
  hipsRestZ?: number;
  spineBone?: THREE.Object3D | null;
  spine1?: THREE.Object3D | null;
  spine2?: THREE.Object3D | null;
  neckBone?: THREE.Object3D | null;
  headBone?: THREE.Object3D | null;
  rightArmBone?: THREE.Object3D | null;
  rightForeArmBone?: THREE.Object3D | null;
  rightHandBone?: THREE.Object3D | null;
  leftArmBone?: THREE.Object3D | null;
  leftForeArmBone?: THREE.Object3D | null;
  leftHandBone?: THREE.Object3D | null;
  leftUpLegBone?: THREE.Object3D | null;
  leftLegBone?: THREE.Object3D | null;
  leftFootBone?: THREE.Object3D | null;
  rightUpLegBone?: THREE.Object3D | null;
  rightLegBone?: THREE.Object3D | null;
  rightFootBone?: THREE.Object3D | null;
  weaponMount?: THREE.Group | null;
  attachedGun?: THREE.Group | null;
  attachedGunSig?: string | null;
  attachedHelmet?: THREE.Mesh | null;
  attachedHelmetTier?: number;
  factionColor: string;
  helmetColor: string;
  chuteColor: string;
  animMaterials?: THREE.MeshStandardMaterial[];
  origTintColors?: THREE.Color[];
  lastSpeed?: number;
}

interface SoldierTemplate {
  scene: THREE.Object3D;
  animations: THREE.AnimationClip[];
  scaleFactor: number;
  footOffsetY: number;
}

let cachedTemplate: SoldierTemplate | null = null;
let templatePromise: Promise<SoldierTemplate | null> | null = null;
const templateListeners = new Set<(tpl: SoldierTemplate) => void>();

function findBone(root: THREE.Object3D, suffix: string): THREE.Object3D | null {
  const target = suffix.toLowerCase();
  let found: THREE.Object3D | null = null;
  root.traverse(obj => {
    if (found) return;
    const clean = obj.name.replace(/[:_\s-]/g, '').toLowerCase();
    if (clean.endsWith(target)) found = obj;
  });
  return found;
}

export function loadSoldierTemplate(): Promise<SoldierTemplate | null> {
  if (cachedTemplate) return Promise.resolve(cachedTemplate);
  if (templatePromise) return templatePromise;
  if (typeof window === 'undefined') return Promise.resolve(null);

  const loader = new GLTFLoader();
  templatePromise = loader
    .loadAsync('/models/Soldier.glb')
    .then(gltf => {
      const root = gltf.scene;
      root.traverse(obj => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          m.castShadow = true;
          m.receiveShadow = true;
          const mats = Array.isArray(m.material) ? m.material : [m.material];
          for (const mat of mats) {
            const std = mat as THREE.MeshStandardMaterial;
            if (std.map) { std.map.colorSpace = THREE.SRGBColorSpace; std.map.needsUpdate = true; }
            if (std.normalMap) { std.normalMap.colorSpace = THREE.NoColorSpace; std.normalMap.needsUpdate = true; }
            if (std.roughnessMap) { std.roughnessMap.colorSpace = THREE.NoColorSpace; std.roughnessMap.needsUpdate = true; }
            if (std.metalnessMap) { std.metalnessMap.colorSpace = THREE.NoColorSpace; std.metalnessMap.needsUpdate = true; }
          }
        }
      });

      root.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(root);
      const size = new THREE.Vector3();
      box.getSize(size);
      const scaleFactor = size.y > 0.01 ? 1.78 / size.y : 1.0;
      const footOffsetY = -box.min.y * scaleFactor;

      const tpl: SoldierTemplate = {
        scene: root,
        animations: gltf.animations ?? [],
        scaleFactor,
        footOffsetY
      };
      cachedTemplate = tpl;
      for (const cb of templateListeners) cb(tpl);
      return tpl;
    })
    .catch(() => {
      templatePromise = null;
      return null;
    });
  return templatePromise;
}

export function isSoldierModelReady(): boolean {
  return cachedTemplate !== null;
}

function createPlaceholderParts(rig: SoldierRig): void {
  const skinMat = new THREE.MeshStandardMaterial({ color: '#f1c27d', roughness: 0.78 });
  const suitMat = new THREE.MeshStandardMaterial({ color: rig.factionColor, roughness: 0.76 });
  const vestMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.62 });

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.68, 0.32), vestMat);
  torso.position.y = 0.34;
  torso.castShadow = true;
  rig.upperBody.add(torso);

  const armMat = new THREE.MeshStandardMaterial({ color: rig.factionColor, roughness: 0.74 });
  const leftArm = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.48, 0.16), armMat);
  leftArm.position.set(-0.36, 0.42, -0.06);
  leftArm.rotation.x = 0.45;
  const rightArm = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.48, 0.16), armMat);
  rightArm.position.set(0.36, 0.42, -0.14);
  rightArm.rotation.x = 0.85;
  rig.upperBody.add(leftArm, rightArm);

  const backpack = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.45, 0.22), new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.78 }));
  backpack.position.set(0, 0.35, 0.24);
  backpack.castShadow = true;
  rig.upperBody.add(backpack);

  rig.head.material = skinMat;
  rig.head.position.y = 0.82;
  rig.upperBody.add(rig.head);

  rig.helmet.material = new THREE.MeshStandardMaterial({ color: rig.helmetColor, roughness: 0.42, metalness: 0.4 });
  rig.helmet.position.y = 0.89;
  rig.helmet.castShadow = true;
  rig.upperBody.add(rig.helmet);

  rig.gun.material = new THREE.MeshStandardMaterial({ color: '#0f172a', metalness: 0.6, roughness: 0.35 });
  rig.gun.position.set(0.32, 0.38, -0.38);
  rig.upperBody.add(rig.gun);

  rig.leftLeg.material = suitMat;
  rig.leftLeg.position.set(-0.15, 0.42, 0);
  rig.leftLeg.castShadow = true;
  rig.rightLeg.material = suitMat;
  rig.rightLeg.position.set(0.15, 0.42, 0);
  rig.rightLeg.castShadow = true;
  rig.bodyPivot.add(rig.leftLeg, rig.rightLeg);
}

function attachRiggedModelToRig(rig: SoldierRig, tpl: SoldierTemplate): void {
  if (rig.isRigged) return;
  rig.bodyPivot.clear();

  const clone = SkeletonUtils.clone(tpl.scene);
  clone.scale.setScalar(tpl.scaleFactor);
  clone.position.set(0, tpl.footOffsetY, 0);
  clone.rotation.set(0, 0, 0);

  const tint = new THREE.Color(rig.factionColor);
  const animMaterials: THREE.MeshStandardMaterial[] = [];
  const origTintColors: THREE.Color[] = [];

  clone.traverse(obj => {
    if ((obj as THREE.Mesh).isMesh) {
      const mesh = obj as THREE.Mesh;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      const isVisor = mesh.name.toLowerCase().includes('visor');
      if (Array.isArray(mesh.material)) {
        mesh.material = mesh.material.map(m => m.clone());
      } else {
        mesh.material = mesh.material.clone();
      }
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const rawMat of mats) {
        const mat = rawMat as THREE.MeshStandardMaterial;
        if (mat.color) {
          if (isVisor) {
            mat.color.copy(tint).lerp(new THREE.Color('#38bdf8'), 0.4);
            mat.metalness = 0.85;
            mat.roughness = 0.18;
          } else {
            mat.color.set('#ffffff').lerp(tint, 0.42);
            mat.roughness = Math.max(0.45, mat.roughness ?? 0.65);
          }
          animMaterials.push(mat);
          origTintColors.push(mat.color.clone());
        }
      }
    }
  });

  const mixer = new THREE.AnimationMixer(clone);
  const actions: SoldierRig['actions'] = {};
  for (const clip of tpl.animations) {
    const n = clip.name.toLowerCase();
    if (n.includes('idle')) actions.idle = mixer.clipAction(clip);
    else if (n.includes('walk')) actions.walk = mixer.clipAction(clip);
    else if (n.includes('run')) actions.run = mixer.clipAction(clip);
  }
  if (actions.idle) {
    actions.idle.play();
    rig.currentAction = 'idle';
  }

  rig.bodyPivot.add(clone);
  rig.gltfModel = clone;
  rig.mixer = mixer;
  rig.actions = actions;
  rig.animMaterials = animMaterials;
  rig.origTintColors = origTintColors;

  rig.hipsBone = findBone(clone, 'mixamorigHips') ?? findBone(clone, 'Hips');
  rig.hipsRestZ = rig.hipsBone ? rig.hipsBone.position.z : 106.13;
  rig.spineBone = findBone(clone, 'mixamorigSpine') ?? findBone(clone, 'Spine');
  rig.spine1 = findBone(clone, 'mixamorigSpine1') ?? findBone(clone, 'Spine1');
  rig.spine2 = findBone(clone, 'mixamorigSpine2') ?? findBone(clone, 'Spine2');
  rig.neckBone = findBone(clone, 'mixamorigNeck') ?? findBone(clone, 'Neck');
  rig.headBone = findBone(clone, 'mixamorigHead') ?? findBone(clone, 'Head');
  rig.rightArmBone = findBone(clone, 'mixamorigRightArm') ?? findBone(clone, 'RightArm');
  rig.rightForeArmBone = findBone(clone, 'mixamorigRightForeArm') ?? findBone(clone, 'RightForeArm');
  rig.rightHandBone = findBone(clone, 'mixamorigRightHand') ?? findBone(clone, 'RightHand');
  rig.leftArmBone = findBone(clone, 'mixamorigLeftArm') ?? findBone(clone, 'LeftArm');
  rig.leftForeArmBone = findBone(clone, 'mixamorigLeftForeArm') ?? findBone(clone, 'LeftForeArm');
  rig.leftHandBone = findBone(clone, 'mixamorigLeftHand') ?? findBone(clone, 'LeftHand');
  rig.leftUpLegBone = findBone(clone, 'mixamorigLeftUpLeg') ?? findBone(clone, 'LeftUpLeg');
  rig.leftLegBone = findBone(clone, 'mixamorigLeftLeg') ?? findBone(clone, 'LeftLeg');
  rig.leftFootBone = findBone(clone, 'mixamorigLeftFoot') ?? findBone(clone, 'LeftFoot');
  rig.rightUpLegBone = findBone(clone, 'mixamorigRightUpLeg') ?? findBone(clone, 'RightUpLeg');
  rig.rightLegBone = findBone(clone, 'mixamorigRightLeg') ?? findBone(clone, 'RightLeg');
  rig.rightFootBone = findBone(clone, 'mixamorigRightFoot') ?? findBone(clone, 'RightFoot');

  // Dedicated cm-space weapon mount attached to upper chest (Spine2):
  // Spine2 axes (verified): +X = LEFT, +Y = UP, +Z = FORWARD (world -Z).
  // Node Character scales by 0.01, so weaponMount scales by 105 (~1.05x real-world meter scale!).
  if (rig.spine2) {
    const mount = new THREE.Group();
    mount.name = 'tpp_weapon_mount';
    mount.position.set(-16, 4, 34); // right shoulder/chest forward
    // createWeaponMesh points down -Z; in Spine2 local space +Z is forward, so rotate Y by PI!
    mount.rotation.set(0.04, Math.PI + 0.08, 0);
    mount.scale.setScalar(105);
    rig.spine2.add(mount);
    rig.weaponMount = mount;
  }

  // Attach tactical helmet shell on Head bone (cm space!)
  if (rig.headBone) {
    const hMesh = new THREE.Mesh(
      new THREE.SphereGeometry(14.5, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.56),
      new THREE.MeshStandardMaterial({ color: rig.helmetColor, roughness: 0.42, metalness: 0.45 })
    );
    hMesh.position.set(0, 10.5, 1.5);
    hMesh.visible = false;
    rig.headBone.add(hMesh);
    rig.attachedHelmet = hMesh;
    rig.attachedHelmetTier = 0;
  }

  rig.isRigged = true;
}

export function createSoldierRig(colorHex: string, helmetColor = '#334155', chuteColor = '#f8fafc'): SoldierRig {
  const root = new THREE.Group();
  root.rotation.order = 'YXZ';
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);
  const upperBody = new THREE.Group();
  upperBody.position.y = 0.88;
  bodyPivot.add(upperBody);

  const head = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.32, 0.32));
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.22, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.65));
  const leftLeg = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.85, 0.23));
  const rightLeg = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.85, 0.23));
  const gun = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.12, 0.86));

  const chute = new THREE.Mesh(
    new THREE.SphereGeometry(2.6, 12, 7, 0, Math.PI * 2, 0, Math.PI * 0.5),
    new THREE.MeshStandardMaterial({ color: chuteColor, side: THREE.DoubleSide })
  );
  chute.position.y = 3.4;
  chute.visible = false;
  root.add(chute);

  const rig: SoldierRig = {
    root,
    bodyPivot,
    upperBody,
    head,
    helmet,
    leftLeg,
    rightLeg,
    gun,
    chute,
    factionColor: colorHex,
    helmetColor,
    chuteColor,
    isRigged: false
  };

  if (cachedTemplate) {
    attachRiggedModelToRig(rig, cachedTemplate);
  } else {
    createPlaceholderParts(rig);
    void loadSoldierTemplate().then(tpl => {
      if (tpl && !rig.isRigged) attachRiggedModelToRig(rig, tpl);
    });
  }

  return rig;
}

function updateAttachedWeaponAndHelmet(
  rig: SoldierRig,
  weaponId: string | null | undefined,
  attachments: Partial<WeaponAttachments> | undefined,
  helmetTier = 0,
  showGun = true
): void {
  if (!rig.isRigged) {
    rig.gun.visible = showGun && Boolean(weaponId);
    return;
  }

  if (rig.weaponMount) {
    const wantId = showGun && weaponId ? weaponId : null;
    const sig = wantId
      ? `${wantId}|${attachments?.scope ?? 'iron'}|${attachments?.muzzle ?? 'none'}|${attachments?.grip ?? 'none'}|${attachments?.mag ?? 'none'}`
      : '';
    if (sig !== rig.attachedGunSig) {
      if (rig.attachedGun) {
        rig.weaponMount.remove(rig.attachedGun);
        rig.attachedGun = null;
      }
      rig.attachedGunSig = sig;
      if (wantId) {
        const wMesh = createWeaponMesh(wantId, attachments, false);
        wMesh.traverse(o => {
          if ((o as THREE.Mesh).isMesh) {
            o.castShadow = true;
            o.receiveShadow = true;
          }
        });
        rig.weaponMount.add(wMesh);
        rig.attachedGun = wMesh;
      }
    }
    if (rig.attachedGun) rig.attachedGun.visible = Boolean(wantId);
  }

  if (rig.attachedHelmet && rig.attachedHelmetTier !== helmetTier) {
    rig.attachedHelmetTier = helmetTier;
    rig.attachedHelmet.visible = helmetTier > 0;
    const mat = rig.attachedHelmet.material as THREE.MeshStandardMaterial;
    mat.color.set(helmetTier === 3 ? '#f59e0b' : helmetTier === 2 ? '#38bdf8' : '#64748b');
  }
}

function transitionAction(rig: SoldierRig, next: 'idle' | 'walk' | 'run'): void {
  if (!rig.actions || rig.currentAction === next) return;
  const from = rig.currentAction ? rig.actions[rig.currentAction] : undefined;
  const to = rig.actions[next];
  if (!to) return;
  if (from) from.fadeOut(0.18);
  to.reset().fadeIn(0.18).play();
  rig.currentAction = next;
}

const _tmpBp = new THREE.Vector3();
const _tmpBq = new THREE.Quaternion();
const _tmpBs = new THREE.Vector3();
const _tmpCp = new THREE.Vector3();
const _tmpPq = new THREE.Quaternion();
const _tmpCurDir = new THREE.Vector3();
const _tmpTargetDir = new THREE.Vector3();
const _tmpDeltaQ = new THREE.Quaternion();
const _tmpRootInvQ = new THREE.Quaternion();

/**
 * Aims a bone so the vector (bone -> child) aligns with desiredDir in the soldier's bodyPivot local frame.
 * Works regardless of Mixamo bind-pose pre-rotations, player yaw, or prone bodyPivot pitch!
 */
function aimBoneInFrame(
  bone: THREE.Object3D | null | undefined,
  child: THREE.Object3D | null | undefined,
  frameObj: THREE.Object3D,
  dx: number,
  dy: number,
  dz: number
): void {
  if (!bone || !child || !bone.parent) return;
  frameObj.getWorldQuaternion(_tmpRootInvQ);
  _tmpTargetDir.set(dx, dy, dz).normalize().applyQuaternion(_tmpRootInvQ);

  bone.updateMatrixWorld(true);
  bone.matrixWorld.decompose(_tmpBp, _tmpBq, _tmpBs);
  child.getWorldPosition(_tmpCp);
  _tmpCurDir.subVectors(_tmpCp, _tmpBp);
  if (_tmpCurDir.lengthSq() < 1e-6) return;
  _tmpCurDir.normalize();

  _tmpDeltaQ.setFromUnitVectors(_tmpCurDir, _tmpTargetDir);
  _tmpDeltaQ.multiply(_tmpBq); // new world quat
  bone.parent.getWorldQuaternion(_tmpPq);
  bone.quaternion.copy(_tmpPq.invert().multiply(_tmpDeltaQ));
  bone.updateMatrixWorld(true);
}

export function animateSoldierRig(
  rig: SoldierRig,
  stance: Stance,
  lean: number,
  walkPhase: number,
  parachuting: boolean,
  freefalling = false,
  camo = false,
  dt = 0.016,
  moveSpeed = 0,
  weaponId: string | null = null,
  helmetTier = 0,
  updateMixer = true,
  attachments?: Partial<WeaponAttachments>
): void {
  rig.chute.visible = parachuting;

  if (rig.isRigged && rig.mixer && rig.animMaterials) {
    // Optical camo translucency
    for (let i = 0; i < rig.animMaterials.length; i++) {
      const mat = rig.animMaterials[i];
      if (camo) {
        mat.transparent = true;
        mat.opacity = 0.24;
        mat.emissive.set('#a855f7');
        mat.emissiveIntensity = 0.55;
      } else {
        mat.transparent = false;
        mat.opacity = 1.0;
        mat.emissive.set('#000000');
        mat.emissiveIntensity = 0;
      }
    }

    // Drive base locomotion clip (Idle / Walk / Run)
    if (freefalling || parachuting || stance === 'prone') {
      transitionAction(rig, 'idle');
    } else if (moveSpeed > 5.2 && stance === 'stand') {
      transitionAction(rig, 'run');
    } else if (moveSpeed > 0.35) {
      transitionAction(rig, 'walk');
    } else {
      transitionAction(rig, 'idle');
    }
    if (updateMixer) {
      rig.mixer.update(Math.min(0.05, Math.max(0, dt)));
    }

    // Always keep unit scale — NEVER squash the body vertically!
    rig.bodyPivot.scale.set(1, 1, 1);

    const hasWeapon = Boolean(weaponId) && !parachuting && !freefalling;

    // 1. Stance-specific bodyPivot & hip/leg skeletal overrides (strict YXZ child bodyPivot!)
    if (freefalling) {
      rig.bodyPivot.rotation.set(-Math.PI * 0.42, 0, 0);
      rig.bodyPivot.position.set(0, 0.52, 0.45);
      if (rig.hipsBone) rig.hipsBone.position.z = rig.hipsRestZ ?? 106.13;
      if (rig.spine1) rig.spine1.rotation.z = 0;
      rig.root.updateMatrixWorld(true);
      aimBoneInFrame(rig.leftArmBone, rig.leftForeArmBone, rig.bodyPivot, -0.78, 0.25, 0.52);
      aimBoneInFrame(rig.rightArmBone, rig.rightForeArmBone, rig.bodyPivot, 0.78, 0.25, 0.52);
      aimBoneInFrame(rig.leftUpLegBone, rig.leftLegBone, rig.bodyPivot, -0.22, -0.92, 0.32);
      aimBoneInFrame(rig.rightUpLegBone, rig.rightLegBone, rig.bodyPivot, 0.22, -0.92, 0.32);
    } else if (parachuting) {
      rig.bodyPivot.rotation.set(0.06, 0, 0);
      rig.bodyPivot.position.set(0, 0, 0);
      if (rig.hipsBone) rig.hipsBone.position.z = rig.hipsRestZ ?? 106.13;
      rig.root.updateMatrixWorld(true);
      aimBoneInFrame(rig.leftUpLegBone, rig.leftLegBone, rig.bodyPivot, -0.10, -0.82, -0.56);
      aimBoneInFrame(rig.leftLegBone, rig.leftFootBone, rig.bodyPivot, 0.02, -0.88, 0.46);
      aimBoneInFrame(rig.rightUpLegBone, rig.rightLegBone, rig.bodyPivot, 0.10, -0.88, -0.46);
      aimBoneInFrame(rig.rightLegBone, rig.rightFootBone, rig.bodyPivot, 0.02, -0.92, 0.38);
      aimBoneInFrame(rig.leftArmBone, rig.leftForeArmBone, rig.bodyPivot, -0.32, 0.88, 0.28);
      aimBoneInFrame(rig.rightArmBone, rig.rightForeArmBone, rig.bodyPivot, 0.32, 0.88, 0.28);
    } else if (stance === 'prone') {
      // Face-down prone crawl: rotate ONLY child bodyPivot around local X!
      rig.bodyPivot.rotation.set(-Math.PI / 2 + 0.06, 0, 0);
      rig.bodyPivot.position.set(0, 0.22, 0.78);
      if (rig.hipsBone) rig.hipsBone.position.z = rig.hipsRestZ ?? 106.13;
      if (rig.spine1) rig.spine1.rotation.z = -lean * 0.20;
      rig.root.updateMatrixWorld(true);

      const crawl = moveSpeed > 0.25 ? Math.sin(walkPhase * 1.15) : 0;
      // Lift head/upper chest to look straight ahead along world -Z
      aimBoneInFrame(rig.spine2, rig.neckBone, rig.bodyPivot, 0, 0.96, -0.28);
      aimBoneInFrame(rig.neckBone, rig.headBone, rig.bodyPivot, 0, 0.72, -0.68);
      // Legs extended flat behind with alternating crawl bend
      aimBoneInFrame(rig.leftUpLegBone, rig.leftLegBone, rig.bodyPivot, -0.18 - Math.max(0, crawl) * 0.16, -0.96, Math.max(0, crawl) * 0.22);
      aimBoneInFrame(rig.leftLegBone, rig.leftFootBone, rig.bodyPivot, -0.05, -0.94, Math.max(0, crawl) * 0.35 + 0.08);
      aimBoneInFrame(rig.rightUpLegBone, rig.rightLegBone, rig.bodyPivot, 0.18 + Math.max(0, -crawl) * 0.16, -0.96, Math.max(0, -crawl) * 0.22);
      aimBoneInFrame(rig.rightLegBone, rig.rightFootBone, rig.bodyPivot, 0.05, -0.94, Math.max(0, -crawl) * 0.35 + 0.08);
    } else if (stance === 'crouch') {
      // Genuine skeletal knee-bend tactical crouch (NO vertical scale squash, feet firmly grounded!)
      rig.bodyPivot.rotation.set(0, 0, 0);
      rig.bodyPivot.position.set(0, 0, 0);
      if (rig.hipsBone) rig.hipsBone.position.z = (rig.hipsRestZ ?? 106.13) - 30;
      if (rig.spine1) rig.spine1.rotation.z = -lean * 0.30;
      rig.root.updateMatrixWorld(true);

      const stride = moveSpeed > 0.25 ? Math.sin(walkPhase * 1.2) * 0.24 : 0;
      aimBoneInFrame(rig.spineBone, rig.spine2, rig.bodyPivot, 0, 0.94, -0.34);
      aimBoneInFrame(rig.neckBone, rig.headBone, rig.bodyPivot, 0, 0.98, 0.18);
      aimBoneInFrame(rig.leftUpLegBone, rig.leftLegBone, rig.bodyPivot, -0.12, -0.48 + stride * 0.35, -0.86 + stride * 0.3);
      aimBoneInFrame(rig.leftLegBone, rig.leftFootBone, rig.bodyPivot, 0.02, -0.94, 0.32 - stride * 0.35);
      aimBoneInFrame(rig.rightUpLegBone, rig.rightLegBone, rig.bodyPivot, 0.12, -0.76 - stride * 0.35, -0.62 - stride * 0.3);
      aimBoneInFrame(rig.rightLegBone, rig.rightFootBone, rig.bodyPivot, 0.02, -0.90, 0.44 + stride * 0.35);
    } else {
      // Standing pose (keep natural Idle/Walk/Run legs, apply lean)
      rig.bodyPivot.rotation.set(0, 0, 0);
      rig.bodyPivot.position.set(0, 0, 0);
      if (rig.hipsBone && rig.hipsRestZ !== undefined) rig.hipsBone.position.z = rig.hipsRestZ;
      if (rig.spine1) rig.spine1.rotation.z = -lean * 0.32;
      rig.root.updateMatrixWorld(true);
    }

    // 2. Two-handed tactical rifle holding pose via world-space IK (works in Stand / Crouch / Prone!)
    if (hasWeapon && !freefalling && !parachuting) {
      if (rig.weaponMount) {
        rig.weaponMount.position.set(-16, -2, 34);
        rig.weaponMount.rotation.set(0.02, Math.PI + 0.06, 0);
      }
      aimBoneInFrame(rig.rightArmBone, rig.rightForeArmBone, rig.bodyPivot, 0.12, -0.76, -0.64);
      aimBoneInFrame(rig.rightForeArmBone, rig.rightHandBone, rig.bodyPivot, -0.16, 0.24, -0.95);
      aimBoneInFrame(rig.leftArmBone, rig.leftForeArmBone, rig.bodyPivot, 0.34, -0.56, -0.75);
      aimBoneInFrame(rig.leftForeArmBone, rig.leftHandBone, rig.bodyPivot, 0.54, 0.14, -0.82);
    }

    updateAttachedWeaponAndHelmet(rig, weaponId, attachments, helmetTier, !parachuting && !freefalling);
    return;
  }

  // Fallback geometric placeholder animation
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

  rig.bodyPivot.scale.set(1, 1, 1);
  if (freefalling) {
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
  updateAttachedWeaponAndHelmet(rig, weaponId, attachments, helmetTier, !parachuting && !freefalling);
}

export class ViewmodelAndCharacterRenderer {
  public readonly playerRig: SoldierRig;
  private aiRigs = new Map<string, SoldierRig>();
  private aiPrevPos = new Map<string, { x: number; z: number }>();
  private entityGroup = new THREE.Group();
  private frameIdx = 0;

  public readonly vmAnchor = new THREE.Group();
  public readonly vmGroup = new THREE.Group();
  private vmWeaponRoot: THREE.Group | null = null;
  private vmFlash: THREE.Mesh;
  private vmGrenade: THREE.Mesh;
  private currentSignature = '';
  private lastCamoState = false;
  private flashTimer = 0;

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

  public preloadSoldierModel(): Promise<boolean> {
    return loadSoldierTemplate().then(tpl => Boolean(tpl));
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
      this.lastCamoState = false;
    }
    this.vmWeaponRoot.visible = true;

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

  public syncAIAgents(agents: AIAgent[], playerPos?: { x: number; z: number }, dt = 0.016): void {
    this.frameIdx++;
    const seen = new Set<string>();
    const safeDt = Math.max(0.001, dt);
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
      const dist = playerPos ? Math.hypot(a.position.x - playerPos.x, a.position.z - playerPos.z) : 0;
      if (playerPos && dist > 480) {
        rig.root.visible = false;
        this.aiPrevPos.set(a.id, { x: a.position.x, z: a.position.z });
        continue;
      }
      rig.root.visible = true;
      const prev = this.aiPrevPos.get(a.id);
      const speed = prev ? Math.hypot(a.position.x - prev.x, a.position.z - prev.z) / safeDt : 0;
      this.aiPrevPos.set(a.id, { x: a.position.x, z: a.position.z });

      rig.root.position.set(a.position.x, a.position.y, a.position.z);
      rig.root.rotation.y = a.yaw;
      const shouldTickMixer = dist < 160 || this.frameIdx % 3 === 0;
      animateSoldierRig(
        rig,
        a.stance,
        a.lean,
        a.walkPhase,
        Boolean(a.isParachuting),
        a.state === 'FREEFALL',
        false,
        shouldTickMixer ? safeDt * (dist < 160 ? 1 : 3) : 0,
        speed,
        a.weaponId,
        a.helmet.tier,
        shouldTickMixer,
        a.attachments
      );
    }
    for (const [id, rig] of this.aiRigs.entries()) {
      if (!seen.has(id)) {
        this.entityGroup.remove(rig.root);
        this.aiRigs.delete(id);
        this.aiPrevPos.delete(id);
      }
    }
  }
}
