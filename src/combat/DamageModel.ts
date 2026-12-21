import { WeaponSpec } from '../data/weapons';
import { HELMETS, VESTS } from '../data/items';
import { ArmorState } from '../core/types';

export type HitZone = 'head' | 'torso' | 'limb';

export interface HitDamageInput {
  weapon: WeaponSpec;
  hitZone: HitZone;
  distance: number;
  targetHp: number;
  helmet: ArmorState;
  vest: ArmorState;
  damageScale?: number; // e.g. 0.75 after penetrating thin cover
  oneShotKill?: boolean;
  godMode?: boolean;
}

export interface HitDamageResult {
  rawDamage: number;
  hpDamage: number;
  armorDamage: number;
  armorBroken: boolean;
  remainingHp: number;
  killed: boolean;
  isHeadshot: boolean;
}

export function computeDropoffMultiplier(weapon: WeaponSpec, distance: number): number {
  if (distance <= weapon.dropoffStart) return 1.0;
  if (distance >= weapon.dropoffEnd) return weapon.minDamageMult;
  const span = Math.max(1, weapon.dropoffEnd - weapon.dropoffStart);
  const t = (distance - weapon.dropoffStart) / span;
  return 1.0 + (weapon.minDamageMult - 1.0) * t;
}

export function computeHitDamage(input: HitDamageInput): HitDamageResult {
  const { weapon, hitZone, distance, targetHp, helmet, vest, damageScale = 1, oneShotKill, godMode } = input;
  const isHeadshot = hitZone === 'head';

  if (godMode) {
    return { rawDamage: 0, hpDamage: 0, armorDamage: 0, armorBroken: false, remainingHp: targetHp, killed: false, isHeadshot };
  }

  if (oneShotKill) {
    return {
      rawDamage: 999,
      hpDamage: targetHp,
      armorDamage: 0,
      armorBroken: false,
      remainingHp: 0,
      killed: true,
      isHeadshot
    };
  }

  const dropoff = computeDropoffMultiplier(weapon, distance);
  const zoneMult = hitZone === 'head' ? weapon.headshotMult : hitZone === 'limb' ? weapon.limbMult : 1.0;
  const rawDamage = weapon.damage * dropoff * zoneMult * damageScale;

  let hpDamage = rawDamage;
  let armorDamage = 0;
  let armorBroken = false;

  if (hitZone === 'head' && helmet.tier > 0 && helmet.durability > 0) {
    const spec = HELMETS[helmet.tier];
    hpDamage = rawDamage * (1 - spec.reduction);
    armorDamage = Math.min(helmet.durability, rawDamage * 0.65 + (weapon.armorShredOnHit ?? 0));
    armorBroken = helmet.durability - armorDamage <= 0.01;
  } else if (hitZone === 'torso' && vest.tier > 0 && vest.durability > 0) {
    const spec = VESTS[vest.tier];
    hpDamage = rawDamage * (1 - spec.reduction);
    armorDamage = Math.min(vest.durability, rawDamage * 0.65 + (weapon.armorShredOnHit ?? 0));
    armorBroken = vest.durability - armorDamage <= 0.01;
  }

  const remainingHp = Math.max(0, targetHp - hpDamage);
  return {
    rawDamage,
    hpDamage,
    armorDamage,
    armorBroken,
    remainingHp,
    killed: remainingHp <= 0.001,
    isHeadshot
  };
}
