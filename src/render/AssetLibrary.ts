import * as THREE from 'three';
import { AMMO_DISPLAY, WEAPONS } from '../data/weapons';
import { ACTIVE_CHIPS, AttachmentKind, GripId, MagId, MuzzleId, PASSIVE_CHIPS, ScopeId } from '../data/items';
import { LootItem, WeaponAttachments } from '../core/types';
import { pbrMaterials } from './PBRMaterialLibrary';

const matCache = new Map<string, THREE.Material>();

function stdMat(color: string, roughness = 0.55, metalness = 0.25, emissive?: string, emissiveIntensity = 0): THREE.MeshStandardMaterial {
  const key = `${color}|${roughness}|${metalness}|${emissive ?? ''}|${emissiveIntensity}`;
  const hit = matCache.get(key) as THREE.MeshStandardMaterial | undefined;
  if (hit) return hit;
  const m = new THREE.MeshStandardMaterial({
    color,
    roughness,
    metalness,
    emissive: emissive ? new THREE.Color(emissive) : new THREE.Color(0x000000),
    emissiveIntensity
  });
  matCache.set(key, m);
  return m;
}

function addBox(g: THREE.Group, w: number, h: number, d: number, x: number, y: number, z: number, mat: THREE.Material, rx = 0, ry = 0, rz = 0): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  if (rx || ry || rz) m.rotation.set(rx, ry, rz);
  g.add(m);
  return m;
}

function addCyl(g: THREE.Group, rt: number, rb: number, h: number, seg: number, x: number, y: number, z: number, mat: THREE.Material, rx = 0, ry = 0, rz = 0): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat);
  m.position.set(x, y, z);
  if (rx || ry || rz) m.rotation.set(rx, ry, rz);
  g.add(m);
  return m;
}

/**
 * Multi-part recognizable 3D weapon model oriented pointing toward -Z.
 * CRITICAL: Iron sights have an OPEN U-notch and Red Dot is a HOLLOW open-frame reflex optic
 * with transparent crystal lens + tiny bright red dot — ZERO solid opaque box blocking ADS!
 */
export function createWeaponMesh(
  weaponId: string,
  attachments?: Partial<WeaponAttachments>,
  isFpp = false
): THREE.Group {
  const g = new THREE.Group();
  const w = WEAPONS[weaponId] ?? WEAPONS.m416;

  const isWood = weaponId === 'akm' || weaponId === 'sks' || weaponId === 'kar98k' || weaponId === 's686';
  const isSciFi = w.ammoType === 'ENERGY';
  const isHeavySR = weaponId === 'amr' || weaponId === 'awm';

  const metalDark = stdMat(w.barrelColor, 0.36, 0.72);
  pbrMaterials.bindPBR(metalDark, 'gunmetal', { repeatX: 2, repeatY: 2, normalScale: 0.45, tintColor: w.barrelColor, roughness: 0.42, metalness: 0.74 });
  const receiverMat = stdMat(w.colorAccent, isWood ? 0.65 : 0.42, isWood ? 0.08 : 0.48);
  if (!isWood && !isSciFi) {
    pbrMaterials.bindPBR(receiverMat, 'gunmetal', { repeatX: 2, repeatY: 2, normalScale: 0.38, tintColor: w.colorAccent, roughness: 0.45, metalness: 0.55 });
  }
  const woodMat = stdMat('#8b4e23', 0.78, 0.05);
  pbrMaterials.bindPBR(woodMat, 'wood', { repeatX: 1, repeatY: 1, normalScale: 0.6, tintColor: '#a16207', roughness: 0.80, metalness: 0.05 });
  const polymerMat = stdMat('#1f2937', 0.68, 0.15);
  const glowCyan = stdMat('#38bdf8', 0.2, 0.5, '#0ea5e9', 1.2);
  const railMat = stdMat('#334155', 0.4, 0.65);

  const scaleLen = Math.max(0.65, Math.min(1.42, w.length / 0.85));

  // Main Receiver body with rail ribs, charging handle & trigger guard
  addBox(g, 0.056, 0.072, 0.28, 0, 0.015, 0.02, receiverMat);
  addBox(g, 0.036, 0.012, 0.28, 0, 0.055, -0.02, railMat);
  for (let r = 0; r < 6; r++) {
    addBox(g, 0.038, 0.005, 0.012, 0, 0.062, 0.08 - r * 0.04, metalDark);
  }
  addBox(g, 0.01, 0.026, 0.08, 0.029, 0.022, 0.0, stdMat('#94a3b8', 0.28, 0.85));
  // Trigger guard & trigger
  addBox(g, 0.02, 0.008, 0.068, 0, -0.042, 0.035, metalDark);
  addBox(g, 0.009, 0.028, 0.009, 0, -0.028, 0.048, stdMat('#cbd5e1', 0.3, 0.85), 0.25, 0, 0);
  // Charging handle
  addBox(g, 0.034, 0.012, 0.016, 0.032, 0.036, 0.06, stdMat('#cbd5e1', 0.35, 0.8));

  // Pistol grip
  addBox(g, 0.036, 0.10, 0.052, 0, -0.06, 0.095, isWood ? woodMat : polymerMat, 0.32, 0, 0);

  // Stock
  if (weaponId === 'vector') {
    addBox(g, 0.034, 0.048, 0.16, 0, 0.005, 0.23, polymerMat);
  } else if (isWood) {
    addBox(g, 0.044, 0.082, 0.26, 0, -0.012, 0.27, woodMat, -0.08, 0, 0);
  } else {
    addBox(g, 0.032, 0.03, 0.18, 0, 0.01, 0.23, polymerMat);
    addBox(g, 0.042, 0.10, 0.045, 0, -0.005, 0.32, polymerMat);
  }

  // Handguard & Barrel variations
  if (weaponId === 's686') {
    addCyl(g, 0.015, 0.015, 0.56 * scaleLen, 10, -0.017, 0.032, -0.34 * scaleLen, metalDark, Math.PI / 2, 0, 0);
    addCyl(g, 0.015, 0.015, 0.56 * scaleLen, 10, 0.017, 0.032, -0.34 * scaleLen, metalDark, Math.PI / 2, 0, 0);
    addBox(g, 0.052, 0.042, 0.24, 0, 0.0, -0.22, woodMat);
  } else if (weaponId === 'railx') {
    addBox(g, 0.022, 0.032, 0.62, -0.022, 0.025, -0.38, metalDark);
    addBox(g, 0.022, 0.032, 0.62, 0.022, 0.025, -0.38, metalDark);
    addBox(g, 0.018, 0.016, 0.58, 0, 0.025, -0.37, glowCyan);
    addBox(g, 0.068, 0.058, 0.24, 0, 0.018, -0.18, receiverMat);
    for (let i = 0; i < 3; i++) {
      addBox(g, 0.066, 0.056, 0.025, 0, 0.025, -0.24 - i * 0.14, glowCyan);
    }
  } else if (weaponId === 'pulse_ar') {
    addBox(g, 0.058, 0.064, 0.30, 0, 0.022, -0.22, receiverMat);
    addBox(g, 0.016, 0.022, 0.26, 0, 0.022, -0.22, glowCyan);
    addCyl(g, 0.016, 0.018, 0.26, 10, 0, 0.025, -0.44, metalDark, Math.PI / 2, 0, 0);
  } else if (weaponId === 'amr') {
    addBox(g, 0.072, 0.088, 0.36, 0, 0.018, -0.15, receiverMat);
    addCyl(g, 0.020, 0.023, 0.72, 12, 0, 0.032, -0.62, metalDark, Math.PI / 2, 0, 0);
    addBox(g, 0.068, 0.062, 0.12, 0, 0.032, -0.99, metalDark);
    addBox(g, 0.074, 0.018, 0.07, 0, 0.032, -0.99, stdMat('#be123c', 0.4, 0.5));
    addCyl(g, 0.008, 0.008, 0.26, 6, -0.038, -0.025, -0.42, railMat, Math.PI / 2 - 0.18, 0, 0);
    addCyl(g, 0.008, 0.008, 0.26, 6, 0.038, -0.025, -0.42, railMat, Math.PI / 2 - 0.18, 0, 0);
  } else if (weaponId === 'awm') {
    addBox(g, 0.058, 0.068, 0.32, 0, 0.01, -0.16, stdMat('#15803d', 0.55, 0.2));
    addCyl(g, 0.014, 0.017, 0.64, 12, 0, 0.032, -0.58, metalDark, Math.PI / 2, 0, 0);
  } else {
    const hgColor = isWood ? woodMat : polymerMat;
    addBox(g, 0.052, 0.058, 0.24 * Math.min(1.2, scaleLen), 0, 0.018, -0.22, hgColor);
    const bLen = (w.category === 'SMG' ? 0.20 : w.category === 'DMR' || w.category === 'SR' ? 0.48 : 0.34) * Math.min(1.25, scaleLen);
    addCyl(g, w.category === 'LMG' ? 0.015 : 0.012, 0.013, bLen, 10, 0, 0.028, -0.32 - bLen * 0.42, metalDark, Math.PI / 2, 0, 0);
  }

  // Animated 3D Bolt Handle Group for Bolt-Action Sniper Rifles (Kar98k / AWM / AMR)
  if (w.category === 'SR') {
    const boltGrp = new THREE.Group();
    boltGrp.name = 'bolt_handle';
    boltGrp.position.set(0.032, 0.032, 0.02);
    const boltMat = stdMat('#e2e8f0', 0.25, 0.88);
    addCyl(boltGrp, 0.006, 0.006, 0.056, 8, 0.026, -0.004, 0, boltMat, 0, 0, Math.PI / 2);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.013, 10, 8), boltMat);
    knob.position.set(0.054, -0.004, 0);
    boltGrp.add(knob);
    g.add(boltGrp);
  }

  // Magazine
  const magId = attachments?.mag ?? 'none';
  const isExtMag = magId === 'ext_mag' || magId === 'ext_quick_mag';
  const isQuickMag = magId === 'quick_mag' || magId === 'ext_quick_mag';
  if (w.category === 'LMG') {
    addBox(g, 0.11, 0.11, 0.11, weaponId === 'mg3' ? -0.05 : 0, -0.065, -0.07, stdMat('#365314', 0.65, 0.3));
  } else if (weaponId === 'amr') {
    addBox(g, 0.048, isExtMag ? 0.145 : 0.115, 0.105, 0, -0.065, -0.05, metalDark);
  } else if (weaponId === 'akm' || weaponId === 'groza' || weaponId === 'sks') {
    addBox(g, 0.032, isExtMag ? 0.175 : 0.13, 0.058, 0, -0.075, -0.08, polymerMat, 0.32, 0, 0);
    if (isQuickMag) addBox(g, 0.036, 0.022, 0.062, 0, -0.145, -0.065, stdMat('#a3e635', 0.4, 0.2), 0.32, 0, 0);
  } else if (weaponId !== 's686' && weaponId !== 'kar98k') {
    addBox(g, 0.030, isExtMag ? 0.17 : 0.125, 0.052, 0, -0.07, -0.085, isSciFi ? glowCyan : polymerMat, 0.12, 0, 0);
    if (isQuickMag) addBox(g, 0.035, 0.02, 0.058, 0, -0.14, -0.078, stdMat('#a3e635', 0.4, 0.2), 0.12, 0, 0);
  }

  // Muzzle Attachment
  if (attachments?.muzzle === 'suppressor') {
    const mz = weaponId === 'amr' ? -1.12 : weaponId === 'awm' ? -0.96 : -0.62 * scaleLen;
    addCyl(g, 0.024, 0.024, 0.22, 12, 0, 0.028, mz, stdMat('#0f172a', 0.45, 0.72), Math.PI / 2, 0, 0);
  } else if (attachments?.muzzle === 'compensator') {
    const mz = weaponId === 'amr' ? -1.08 : weaponId === 'awm' ? -0.92 : -0.58 * scaleLen;
    addBox(g, 0.036, 0.032, 0.07, 0, 0.028, mz, stdMat('#475569', 0.35, 0.8));
  }

  // Foregrip Attachment (6 distinct grips + laser sight!)
  if (attachments?.grip === 'tac_grip') {
    addCyl(g, 0.015, 0.017, 0.095, 8, 0, -0.052, -0.24, polymerMat);
  } else if (attachments?.grip === 'angled_grip') {
    addBox(g, 0.034, 0.048, 0.085, 0, -0.028, -0.24, stdMat('#38bdf8', 0.45, 0.35), -0.45, 0, 0);
  } else if (attachments?.grip === 'half_grip') {
    addBox(g, 0.028, 0.068, 0.042, 0, -0.042, -0.24, stdMat('#fb923c', 0.52, 0.25), 0.18, 0, 0);
  } else if (attachments?.grip === 'thumb_grip') {
    addBox(g, 0.032, 0.046, 0.058, 0, -0.032, -0.24, stdMat('#a78bfa', 0.48, 0.3), -0.25, 0, 0);
  } else if (attachments?.grip === 'light_grip') {
    addBox(g, 0.024, 0.072, 0.036, 0, -0.044, -0.24, stdMat('#fde047', 0.45, 0.35));
  } else if (attachments?.grip === 'laser_sight') {
    addBox(g, 0.034, 0.028, 0.082, 0.022, -0.026, -0.26, polymerMat);
    addCyl(g, 0.008, 0.008, 0.025, 8, 0.022, -0.026, -0.305, stdMat('#fb7185', 0.2, 0.5, '#ef4444', 1.8), Math.PI / 2, 0, 0);
  }

  // OPTIC / SIGHTS — ALWAYS HOLLOW / CLEAR, NEVER A BLACK CUBE!
  const scopeId: ScopeId = attachments?.scope ?? 'iron';
  if (scopeId === 'iron') {
    addBox(g, 0.008, 0.026, 0.018, -0.019, 0.072, 0.08, metalDark);
    addBox(g, 0.008, 0.026, 0.018, 0.019, 0.072, 0.08, metalDark);
    const frontZ = weaponId === 'amr' ? -0.90 : -0.45 * Math.min(1.15, scaleLen);
    addBox(g, 0.005, 0.024, 0.008, 0, 0.068, frontZ, stdMat('#22c55e', 0.3, 0.2, '#4ade80', 0.8));
  } else if (scopeId === 'reddot') {
    // 100% CRYSTAL-CLEAR HOLLOW REFLEX OPTIC — NO FROSTED GLASS, ULTRA-THIN BEZEL!
    const oz = 0.02;
    const baseY = 0.064;
    addBox(g, 0.056, 0.008, 0.072, 0, baseY, oz, metalDark);
    addBox(g, 0.0042, 0.050, 0.048, -0.028, baseY + 0.028, oz, metalDark);
    addBox(g, 0.0042, 0.050, 0.048, 0.028, baseY + 0.028, oz, metalDark);
    addBox(g, 0.060, 0.0042, 0.048, 0, baseY + 0.052, oz, metalDark);
    // Tiny pinpoint dot ONLY on ground loot model (FPP uses razor-sharp 3px HUD dot!)
    if (!isFpp) {
      const dot = new THREE.Mesh(
        new THREE.SphereGeometry(0.0022, 8, 8),
        new THREE.MeshBasicMaterial({ color: '#ff1e38' })
      );
      dot.position.set(0, baseY + 0.028, oz);
      g.add(dot);
    }
  } else {
    const scLen = scopeId === 'scope8x' ? 0.30 : scopeId === 'scope6x' ? 0.24 : scopeId === 'scope4x' ? 0.19 : 0.14;
    const scR = scopeId === 'scope8x' ? 0.027 : scopeId === 'scope6x' ? 0.024 : 0.021;
    addBox(g, 0.036, 0.026, 0.022, 0, 0.068, -0.03, railMat);
    addBox(g, 0.036, 0.026, 0.022, 0, 0.068, 0.04, railMat);
    addCyl(g, scR * 0.85, scR * 0.85, scLen, 16, 0, 0.095, 0.0, metalDark, Math.PI / 2, 0, 0);
    if (scopeId === 'scope6x') {
      // Distinctive amber power-ring accent on 6x variable scope
      addCyl(g, scR * 0.94, scR * 0.94, 0.022, 16, 0, 0.095, 0.055, stdMat('#f59e0b', 0.3, 0.7), Math.PI / 2, 0, 0);
    }
    addCyl(g, scR * 1.15, scR * 0.9, 0.055, 16, 0, 0.095, -scLen * 0.5, metalDark, Math.PI / 2, 0, 0);
    addCyl(g, scR * 1.0, scR * 1.0, 0.008, 16, 0, 0.095, -scLen * 0.53, stdMat('#0284c7', 0.1, 0.9, '#38bdf8', 0.45), Math.PI / 2, 0, 0);
  }

  // Stylized Tactical Gloved Hands for FPP immersion
  if (isFpp) {
    const gloveMat = stdMat('#27272a', 0.82, 0.08);
    const sleeveMat = stdMat('#1e3a5f', 0.85, 0.05);
    addBox(g, 0.055, 0.065, 0.09, 0.022, -0.055, 0.11, gloveMat);
    addBox(g, 0.068, 0.072, 0.18, 0.06, -0.10, 0.25, sleeveMat, 0.2, -0.25, 0);
    addBox(g, 0.058, 0.052, 0.095, -0.028, -0.032, -0.22, gloveMat);
    addBox(g, 0.068, 0.068, 0.24, -0.12, -0.09, -0.08, sleeveMat, 0.15, 0.45, 0);
  }

  if (isHeavySR) {
    addBox(g, 0.06, 0.015, 0.14, 0, 0.048, -0.18, stdMat(w.colorAccent, 0.4, 0.4));
  }

  return g;
}

/**
 * Distinct, unmistakable 3D ground/table loot models
 */
export function createLootModel(item: LootItem): THREE.Group {
  const g = new THREE.Group();

  const rarityColor =
    item.rarity === 'mythic' ? '#f43f5e' :
    item.rarity === 'epic' ? '#a855f7' :
    item.rarity === 'rare' ? '#38bdf8' : '#cbd5e1';

  if (item.kind !== 'airdrop' && item.kind !== 'deathbox') {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.28, 0.36, 20),
      new THREE.MeshBasicMaterial({ color: rarityColor, transparent: true, opacity: item.rarity === 'common' ? 0.32 : 0.72, side: THREE.DoubleSide })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.03;
    g.add(ring);
  }

  switch (item.kind) {
    case 'weapon': {
      const wm = createWeaponMesh(item.weaponId ?? 'm416');
      wm.scale.setScalar(1.22);
      wm.position.y = 0.26;
      wm.rotation.z = 0.28;
      g.add(wm);
      break;
    }
    case 'ammo': {
      const bandColor = item.ammoType ? AMMO_DISPLAY[item.ammoType].color : '#22c55e';
      const boxMat = item.ammoType === 'ENERGY'
        ? stdMat('#0e7490', 0.28, 0.6, '#22d3ee', 0.75)
        : stdMat('#3f4d36', 0.7, 0.25);
      addBox(g, 0.42, 0.22, 0.28, 0, 0.14, 0, boxMat);
      addBox(g, 0.44, 0.06, 0.30, 0, 0.15, 0, stdMat(bandColor, 0.45, 0.2));
      addBox(g, 0.16, 0.04, 0.04, 0, 0.27, 0, stdMat('#1f2937', 0.4, 0.8));
      break;
    }
    case 'helmet': {
      const c = item.tier === 3 ? '#1e293b' : item.tier === 2 ? '#3f6212' : '#4b5563';
      const accent = item.tier === 3 ? '#f59e0b' : item.tier === 2 ? '#38bdf8' : '#94a3b8';
      const dome = new THREE.Mesh(
        new THREE.SphereGeometry(0.24, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.62),
        stdMat(c, 0.45, 0.4)
      );
      dome.position.y = 0.18;
      g.add(dome);
      addCyl(g, 0.25, 0.26, 0.05, 14, 0, 0.13, 0, stdMat(accent, 0.4, 0.5));
      if (item.tier === 3) {
        addBox(g, 0.28, 0.19, 0.04, 0, 0.16, -0.22, stdMat('#0f172a', 0.35, 0.75));
        addBox(g, 0.20, 0.036, 0.05, 0, 0.18, -0.225, stdMat('#38bdf8', 0.2, 0.8, '#38bdf8', 0.5));
      }
      break;
    }
    case 'vest': {
      const c = item.tier === 3 ? '#1e293b' : item.tier === 2 ? '#365314' : '#475569';
      const plate = item.tier === 3 ? '#f59e0b' : item.tier === 2 ? '#38bdf8' : '#94a3b8';
      addBox(g, 0.40, 0.42, 0.20, 0, 0.26, 0, stdMat(c, 0.75, 0.2));
      addBox(g, 0.28, 0.24, 0.23, 0, 0.28, 0, stdMat(plate, 0.5, 0.35));
      addBox(g, 0.09, 0.12, 0.18, -0.14, 0.50, 0, stdMat(c, 0.8, 0.1));
      addBox(g, 0.09, 0.12, 0.18, 0.14, 0.50, 0, stdMat(c, 0.8, 0.1));
      break;
    }
    case 'backpack': {
      const s = item.tier === 3 ? 1.2 : item.tier === 2 ? 1.05 : 0.9;
      const c = item.tier === 3 ? '#4c1d95' : item.tier === 2 ? '#1e40af' : '#475569';
      addBox(g, 0.38 * s, 0.46 * s, 0.24 * s, 0, 0.26 * s, 0, stdMat(c, 0.8, 0.1));
      addBox(g, 0.34 * s, 0.12 * s, 0.26 * s, 0, 0.44 * s, 0, stdMat('#1f2937', 0.75, 0.15));
      addBox(g, 0.10 * s, 0.22 * s, 0.14 * s, -0.22 * s, 0.22 * s, 0, stdMat('#334155', 0.75, 0.15));
      addBox(g, 0.10 * s, 0.22 * s, 0.14 * s, 0.22 * s, 0.22 * s, 0, stdMat('#334155', 0.75, 0.15));
      break;
    }
    case 'scope': {
      if (item.scopeId === 'reddot') {
        addBox(g, 0.24, 0.045, 0.28, 0, 0.12, 0, stdMat('#1e293b', 0.35, 0.72));
        addBox(g, 0.024, 0.16, 0.20, -0.105, 0.22, 0, stdMat('#0f172a', 0.35, 0.75));
        addBox(g, 0.024, 0.16, 0.20, 0.105, 0.22, 0, stdMat('#0f172a', 0.35, 0.75));
        addBox(g, 0.23, 0.024, 0.20, 0, 0.30, 0, stdMat('#0f172a', 0.35, 0.75));
        const dot = new THREE.Mesh(new THREE.SphereGeometry(0.014, 8, 8), new THREE.MeshBasicMaterial({ color: '#ff1e38' }));
        dot.position.set(0, 0.22, 0);
        g.add(dot);
      } else {
        const len = item.scopeId === 'scope8x' ? 0.60 : item.scopeId === 'scope6x' ? 0.50 : item.scopeId === 'scope4x' ? 0.42 : 0.32;
        addCyl(g, 0.085, 0.085, len, 16, 0, 0.22, 0, stdMat('#0f172a', 0.30, 0.80), 0, 0, Math.PI / 2);
        if (item.scopeId === 'scope6x') {
          addCyl(g, 0.098, 0.098, 0.06, 16, -0.09, 0.22, 0, stdMat('#f59e0b', 0.3, 0.65), 0, 0, Math.PI / 2);
        }
        addCyl(g, 0.115, 0.088, 0.12, 16, len * 0.46, 0.22, 0, stdMat('#1e293b', 0.28, 0.82), 0, 0, Math.PI / 2);
        addCyl(g, 0.10, 0.10, 0.02, 16, len * 0.53, 0.22, 0, stdMat('#38bdf8', 0.1, 0.9, '#38bdf8', 0.8), 0, 0, Math.PI / 2);
        addCyl(g, 0.042, 0.042, 0.095, 10, 0, 0.32, 0, stdMat(item.scopeId === 'scope6x' ? '#fbbf24' : '#f59e0b', 0.35, 0.7));
      }
      break;
    }
    case 'muzzle': {
      const isSup = item.muzzleId === 'suppressor';
      addCyl(g, isSup ? 0.068 : 0.078, isSup ? 0.068 : 0.072, isSup ? 0.48 : 0.26, 12, 0, 0.18, 0, stdMat(isSup ? '#111827' : '#475569', 0.35, 0.85), 0, 0, Math.PI / 2);
      if (isSup) {
        addCyl(g, 0.074, 0.074, 0.05, 12, -0.14, 0.18, 0, stdMat('#64748b', 0.3, 0.85), 0, 0, Math.PI / 2);
      } else {
        addBox(g, 0.04, 0.17, 0.17, 0, 0.18, 0, stdMat('#0f172a', 0.4, 0.8));
      }
      break;
    }
    case 'grip': {
      const gCol = item.gripId === 'angled_grip' ? '#38bdf8' : item.gripId === 'half_grip' ? '#fb923c' : item.gripId === 'thumb_grip' ? '#a78bfa' : item.gripId === 'light_grip' ? '#fde047' : item.gripId === 'laser_sight' ? '#fb7185' : '#34d399';
      if (item.gripId === 'laser_sight') {
        addBox(g, 0.26, 0.16, 0.34, 0, 0.18, 0, stdMat('#1f2937', 0.48, 0.4));
        addCyl(g, 0.055, 0.055, 0.10, 10, 0, 0.18, -0.20, stdMat(gCol, 0.2, 0.5, '#ef4444', 1.6), Math.PI / 2, 0, 0);
      } else if (item.gripId === 'angled_grip') {
        addBox(g, 0.16, 0.14, 0.34, 0, 0.18, 0, stdMat('#1f2937', 0.58, 0.25), -0.45, 0, 0);
        addBox(g, 0.18, 0.05, 0.22, 0, 0.27, 0, stdMat(gCol, 0.4, 0.25));
      } else {
        addCyl(g, 0.058, 0.072, item.gripId === 'half_grip' ? 0.26 : 0.34, 10, 0, 0.20, 0, stdMat(item.gripId === 'half_grip' ? '#c2410c' : '#1f2937', 0.6, 0.22));
        addBox(g, 0.14, 0.06, 0.16, 0, 0.35, 0, stdMat(gCol, 0.4, 0.5));
      }
      break;
    }
    case 'mag': {
      const isExt = item.magId === 'ext_mag' || item.magId === 'ext_quick_mag';
      const isQuick = item.magId === 'quick_mag' || item.magId === 'ext_quick_mag';
      addBox(g, 0.12, isExt ? 0.42 : 0.30, 0.20, 0, 0.22, 0, stdMat('#1f2937', 0.5, 0.45), 0.18, 0, 0);
      if (isQuick) {
        addBox(g, 0.135, 0.07, 0.215, 0, 0.12, 0, stdMat('#a3e635', 0.4, 0.2));
      } else {
        addBox(g, 0.13, 0.05, 0.21, 0, 0.34, 0, stdMat('#fbbf24', 0.4, 0.3));
      }
      break;
    }
    case 'med': {
      if (item.medId === 'energy_drink') {
        addCyl(g, 0.085, 0.085, 0.34, 12, 0, 0.20, 0, stdMat('#0284c7', 0.25, 0.65));
        addCyl(g, 0.082, 0.082, 0.06, 12, 0, 0.36, 0, stdMat('#e2e8f0', 0.2, 0.9));
      } else if (item.medId === 'painkiller') {
        addCyl(g, 0.09, 0.09, 0.26, 12, 0, 0.16, 0, stdMat('#ea580c', 0.45, 0.1));
        addCyl(g, 0.082, 0.082, 0.07, 12, 0, 0.32, 0, stdMat('#f8fafc', 0.5, 0.1));
      } else if (item.medId === 'bandage') {
        addCyl(g, 0.14, 0.14, 0.18, 12, 0, 0.14, 0, stdMat('#f8fafc', 0.85, 0.02));
        addBox(g, 0.06, 0.06, 0.29, 0, 0.14, 0, stdMat('#ef4444', 0.5, 0.1));
      } else {
        const isBig = item.medId === 'medkit';
        const s = isBig ? 1.25 : 1.0;
        addBox(g, 0.42 * s, 0.20 * s, 0.30 * s, 0, 0.14 * s, 0, stdMat(isBig ? '#15803d' : '#f8fafc', 0.45, 0.15));
        addBox(g, 0.18 * s, 0.03, 0.06 * s, 0, 0.25 * s, 0, stdMat('#ef4444', 0.4, 0.1));
        addBox(g, 0.06 * s, 0.03, 0.18 * s, 0, 0.25 * s, 0, stdMat('#ef4444', 0.4, 0.1));
        addBox(g, 0.14 * s, 0.04, 0.05, 0, 0.14 * s, 0.16 * s, stdMat('#334155', 0.5, 0.4));
      }
      break;
    }
    case 'throwable': {
      if (item.throwableId === 'frag') {
        const body = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8), stdMat('#3f6212', 0.6, 0.3));
        body.scale.set(0.95, 1.18, 0.95);
        body.position.y = 0.19;
        g.add(body);
        addCyl(g, 0.045, 0.055, 0.08, 8, 0, 0.36, 0, stdMat('#94a3b8', 0.3, 0.85));
        addCyl(g, 0.145, 0.145, 0.03, 10, 0, 0.21, 0, stdMat('#ef4444', 0.4, 0.2));
      } else if (item.throwableId === 'smoke') {
        addCyl(g, 0.085, 0.085, 0.38, 12, 0, 0.21, 0, stdMat('#94a3b8', 0.5, 0.4));
        addCyl(g, 0.09, 0.09, 0.08, 12, 0, 0.24, 0, stdMat('#f8fafc', 0.5, 0.2));
      } else if (item.throwableId === 'flash') {
        addCyl(g, 0.078, 0.078, 0.34, 12, 0, 0.19, 0, stdMat('#334155', 0.35, 0.75));
        addCyl(g, 0.082, 0.082, 0.07, 12, 0, 0.22, 0, stdMat('#fde047', 0.3, 0.3, '#facc15', 0.5));
      } else {
        addCyl(g, 0.06, 0.095, 0.28, 10, 0, 0.16, 0, stdMat('#b45309', 0.25, 0.1));
        addCyl(g, 0.032, 0.045, 0.14, 8, 0, 0.35, 0, stdMat('#b45309', 0.25, 0.1));
        addBox(g, 0.05, 0.08, 0.05, 0, 0.44, 0, stdMat('#f97316', 0.3, 0.0, '#fb923c', 1.4));
      }
      break;
    }
    case 'utility': {
      if (item.utilityId === 'armor_repair') {
        addBox(g, 0.44, 0.24, 0.30, 0, 0.16, 0, stdMat('#1e3a8a', 0.4, 0.55));
        addBox(g, 0.30, 0.05, 0.12, 0, 0.29, 0, stdMat('#38bdf8', 0.2, 0.5, '#38bdf8', 1.1));
      } else {
        addBox(g, 0.34, 0.38, 0.07, 0, 0.24, 0, stdMat('#4c1d95', 0.45, 0.4), -0.35, 0, 0);
        addBox(g, 0.22, 0.22, 0.085, 0, 0.24, 0, stdMat('#a78bfa', 0.3, 0.6), -0.35, 0, 0);
      }
      break;
    }
    case 'activeChip':
    case 'passiveChip': {
      const col = item.kind === 'activeChip'
        ? ACTIVE_CHIPS[item.activeChipId ?? 'pulse_radar'].color
        : PASSIVE_CHIPS[item.passiveChipId ?? 'grav_boots'].color;
      addCyl(g, 0.22, 0.22, 0.08, 6, 0, 0.26, 0, stdMat('#0f172a', 0.3, 0.8), Math.PI / 4, 0, 0);
      addCyl(g, 0.13, 0.13, 0.11, 6, 0, 0.26, 0, stdMat(col, 0.2, 0.5, col, 1.3), Math.PI / 4, 0, 0);
      break;
    }
    case 'deathbox': {
      addBox(g, 1.0, 0.54, 0.62, 0, 0.27, 0, stdMat('#7c4a1d', 0.78, 0.12));
      addBox(g, 1.04, 0.10, 0.66, 0, 0.46, 0, stdMat('#eab308', 0.35, 0.5, '#facc15', 0.5));
      break;
    }
    default:
      break;
  }

  return g;
}

export function getItemSvgIcon(kind: string, subId?: string): string {
  const s = 'width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"';
  switch (kind) {
    case 'weapon':
      return `<svg width="46" height="18" viewBox="0 0 64 24" fill="currentColor"><path d="M4 11h14l3-3h26l2 2h12v3H49l-2 2H34l-3 7h-6l2-7H18l-2 4H9l1-4H4z"/></svg>`;
    case 'ammo':
      return `<svg ${s}><rect x="4" y="6" width="16" height="13" rx="2"/><path d="M8 6V4h8v2M4 12h16"/></svg>`;
    case 'scope':
      return `<svg ${s}><circle cx="12" cy="12" r="8"/><path d="M12 4v3M12 17v3M4 12h3M17 12h3"/><circle cx="12" cy="12" r="1.5" fill="#ef4444" stroke="none"/></svg>`;
    case 'muzzle':
      return `<svg ${s}><rect x="3" y="9" width="18" height="6" rx="2"/><path d="M9 9v6M15 9v6"/></svg>`;
    case 'grip':
      return subId === 'angled_grip'
        ? `<svg ${s}><path d="M5 8h14v3l-4 7H9l2-7H5z"/></svg>`
        : `<svg ${s}><path d="M7 5h10v3h-3l1 13H9l1-13H7z"/></svg>`;
    case 'mag':
      return `<svg ${s}><path d="M9 3h7l-2 18H7z"/><path d="M8 15h6"/></svg>`;
    case 'helmet':
      return `<svg ${s}><path d="M5 14a7 7 0 0 1 14 0v3H5z"/><path d="M5 14h14"/></svg>`;
    case 'vest':
      return `<svg ${s}><path d="M7 4h4l1 2 1-2h4l2 5-2 2v9H7v-9l-2-2z"/></svg>`;
    case 'backpack':
      return `<svg ${s}><rect x="6" y="7" width="12" height="14" rx="2"/><path d="M9 7V5a3 3 0 0 1 6 0v2M6 13h12"/></svg>`;
    case 'med':
      return subId === 'energy_drink'
        ? `<svg ${s}><rect x="8" y="4" width="8" height="16" rx="2"/><path d="M8 9h8M8 15h8"/></svg>`
        : `<svg ${s}><rect x="4" y="6" width="16" height="13" rx="2"/><path d="M12 9v7M8.5 12.5h7"/></svg>`;
    case 'throwable':
      return `<svg ${s}><circle cx="12" cy="14" r="6"/><path d="M10 8V5h4v3M14 5l4 2"/></svg>`;
    case 'utility':
      return `<svg ${s}><path d="M12 3l8 4v6c0 5-3.5 7.5-8 8-4.5-.5-8-3-8-8V7z"/><path d="M12 8v6M9 11h6"/></svg>`;
    case 'activeChip':
    case 'passiveChip':
      return `<svg ${s}><polygon points="12 2 20 7 20 17 12 22 4 17 4 7"/><circle cx="12" cy="12" r="3"/></svg>`;
    default:
      return `<svg ${s}><rect x="5" y="5" width="14" height="14" rx="2"/></svg>`;
  }
}

export function getAttachmentName(kind: AttachmentKind, id: ScopeId | MuzzleId | GripId | MagId): string {
  if (kind === 'scope') {
    return id === 'iron' ? '机瞄' : id === 'reddot' ? '红点' : id === 'scope2x' ? '2倍镜' : id === 'scope4x' ? '4倍镜' : id === 'scope6x' ? '6倍镜' : '8倍镜';
  }
  if (kind === 'muzzle') {
    return id === 'none' ? '无枪口' : id === 'suppressor' ? '消音器' : '补偿器';
  }
  if (kind === 'grip') {
    return id === 'none' ? '无握把'
      : id === 'angled_grip' ? '直角握把'
      : id === 'half_grip' ? '半截握把'
      : id === 'thumb_grip' ? '拇指握把'
      : id === 'light_grip' ? '轻型握把'
      : id === 'laser_sight' ? '激光瞄具'
      : '垂直握把';
  }
  return id === 'none' ? '无弹匣' : id === 'ext_quick_mag' ? '快扩弹匣' : id === 'quick_mag' ? '快速弹匣' : '扩容弹匣';
}
