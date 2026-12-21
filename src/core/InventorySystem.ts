import { AMMO_WEIGHT, AmmoType, WEAPONS } from '../data/weapons';
import {
  ActiveChipId,
  AttachmentKind,
  BACKPACK_CAPACITY,
  GripId,
  GRIPS,
  HELMETS,
  MagId,
  MAGS,
  MEDS,
  MedId,
  MUZZLES,
  MuzzleId,
  PassiveChipId,
  SCOPES,
  ScopeId,
  THROWABLES,
  ThrowableId,
  UTILITIES,
  UtilityId,
  VESTS
} from '../data/items';
import { ArmorState, LootItem, WeaponInstance } from './types';

export type ActiveHandSlot = 'primary' | 'secondary' | 'unarmed' | 'throwable';

export interface WeaponSwapResult {
  instance: WeaponInstance;
  slot: 'primary' | 'secondary';
  replacedWeaponId: string | null;
  overflowAttachments: { kind: AttachmentKind; id: string }[];
  transferredCount: number;
}

export type GearSlot = 'helmet' | 'vest' | 'backpack';

export interface DroppedGearInfo {
  kind: GearSlot;
  tier: 1 | 2 | 3;
  durability?: number;
}

export interface OverflowDropEntry {
  kind: 'scope' | 'muzzle' | 'grip' | 'mag' | 'ammo' | 'med' | 'throwable' | 'utility';
  id: string;
  amount?: number;
}

export interface PickupResult {
  success: boolean;
  message: string;
  replacedWeaponId?: string | null;
  overflowAttachments?: { kind: AttachmentKind; id: string }[];
  replacedGear?: DroppedGearInfo | null;
  overflowDrops?: OverflowDropEntry[];
  partialAmount?: number;
}

export class InventorySystem {
  public primary: WeaponInstance | null = null;
  public secondary: WeaponInstance | null = null;
  public handSlot: ActiveHandSlot = 'unarmed';
  public previousWeaponSlot: 'primary' | 'secondary' = 'primary';

  public ammo: Record<AmmoType, number> = {
    '5.56': 0, '7.62': 0, '9mm': 0, '12G': 0, '.300': 0, '.50BMG': 0, 'ENERGY': 0
  };

  public meds: Record<MedId, number> = {
    bandage: 0, first_aid: 0, medkit: 0, energy_drink: 0, painkiller: 0
  };
  public selectedMed: MedId = 'first_aid';

  public throwables: Record<ThrowableId, number> = {
    frag: 0, smoke: 0, flash: 0, molotov: 0
  };
  public selectedThrowable: ThrowableId = 'frag';

  public utilities: Record<UtilityId, number> = {
    armor_repair: 0, portable_plate: 0
  };
  public selectedUtility: UtilityId = 'armor_repair';

  public activeChip: ActiveChipId = 'none';
  public passiveChip: PassiveChipId = 'none';

  public helmet: ArmorState = { tier: 0, durability: 0, maxDurability: 0 };
  public vest: ArmorState = { tier: 0, durability: 0, maxDurability: 0 };
  public backpackTier: 0 | 1 | 2 | 3 = 0;

  public spareScopes: ScopeId[] = [];
  public spareMuzzles: MuzzleId[] = [];
  public spareGrips: GripId[] = [];
  public spareMags: MagId[] = [];

  public reset(trainingLoadout = false): void {
    this.primary = null;
    this.secondary = null;
    this.handSlot = 'unarmed';
    this.previousWeaponSlot = 'primary';
    this.ammo = { '5.56': 0, '7.62': 0, '9mm': 0, '12G': 0, '.300': 0, '.50BMG': 0, 'ENERGY': 0 };
    this.meds = { bandage: 3, first_aid: 1, medkit: 0, energy_drink: 1, painkiller: 0 };
    this.throwables = { frag: 1, smoke: 1, flash: 0, molotov: 0 };
    this.utilities = { armor_repair: 1, portable_plate: 0 };
    this.selectedMed = 'first_aid';
    this.selectedThrowable = 'frag';
    this.selectedUtility = 'armor_repair';
    this.activeChip = 'none';
    this.passiveChip = 'none';
    this.helmet = { tier: 0, durability: 0, maxDurability: 0 };
    this.vest = { tier: 0, durability: 0, maxDurability: 0 };
    this.backpackTier = 0;
    this.spareScopes = [];
    this.spareMuzzles = [];
    this.spareGrips = [];
    this.spareMags = [];

    if (trainingLoadout) {
      this.equipFullLv3AndRepair();
      this.giveWeapon('m416', true);
      this.giveWeapon('amr', true);
      this.ammo['5.56'] = 90;
      this.ammo['7.62'] = 40;
      this.ammo['9mm'] = 60;
      this.ammo['12G'] = 10;
      this.ammo['.300'] = 10;
      this.ammo['.50BMG'] = 10;
      this.ammo['ENERGY'] = 30;
      this.throwables = { frag: 2, smoke: 1, flash: 1, molotov: 1 };
      this.meds = { bandage: 3, first_aid: 1, medkit: 1, energy_drink: 1, painkiller: 1 };
      this.activeChip = 'grapple_hook';
      this.passiveChip = 'grav_boots';
    }
  }

  public getActiveWeapon(): WeaponInstance | null {
    if (this.handSlot === 'primary') return this.primary;
    if (this.handSlot === 'secondary') return this.secondary;
    return null;
  }

  public getMaxMagSize(inst: WeaponInstance): number {
    const spec = WEAPONS[inst.weaponId];
    const mult = MAGS[inst.attachments.mag].magMult;
    return Math.round(spec.magSize * mult);
  }

  public getReloadMult(inst: WeaponInstance): number {
    return MAGS[inst.attachments.mag].reloadMult;
  }

  /**
   * Real Backpack Weight Calculation:
   * EXCLUDES: Weapon 1, Weapon 2, their mounted attachments & mag ammo, worn Helmet/Vest/Bag/Chips,
   * AND 1 unit of the default quick-slot throwable (`selectedThrowable`).
   */
  public getCurrentWeight(): number {
    let w = 0;
    // Reserve ammo
    (Object.keys(this.ammo) as AmmoType[]).forEach(cal => {
      w += this.ammo[cal] * AMMO_WEIGHT[cal];
    });
    // Spare attachments
    for (const s of this.spareScopes) w += SCOPES[s].weight;
    for (const m of this.spareMuzzles) w += MUZZLES[m].weight;
    for (const g of this.spareGrips) w += GRIPS[g].weight;
    for (const mg of this.spareMags) w += MAGS[mg].weight;
    // Meds
    (Object.keys(this.meds) as MedId[]).forEach(id => {
      w += this.meds[id] * MEDS[id].weight;
    });
    // Throwables (1 unit in selectedThrowable quick-slot is worn on belt -> 0 weight!)
    (Object.keys(this.throwables) as ThrowableId[]).forEach(id => {
      const qty = this.throwables[id];
      const carried = id === this.selectedThrowable ? Math.max(0, qty - 1) : qty;
      w += carried * THROWABLES[id].weight;
    });
    // Utilities
    (Object.keys(this.utilities) as UtilityId[]).forEach(id => {
      w += this.utilities[id] * UTILITIES[id].weight;
    });
    return Math.round(w * 10) / 10;
  }

  public getCapacity(): number {
    return BACKPACK_CAPACITY[this.backpackTier].cap;
  }

  public getFreeCapacity(): number {
    return Math.max(0, Math.round((this.getCapacity() - this.getCurrentWeight()) * 10) / 10);
  }

  public getItemUnitWeight(item: LootItem): number {
    switch (item.kind) {
      case 'ammo': return item.ammoType ? AMMO_WEIGHT[item.ammoType] : 0;
      case 'scope': return item.scopeId ? SCOPES[item.scopeId].weight : 0;
      case 'muzzle': return item.muzzleId ? MUZZLES[item.muzzleId].weight : 0;
      case 'grip': return item.gripId ? GRIPS[item.gripId].weight : 0;
      case 'mag': return item.magId ? MAGS[item.magId].weight : 0;
      case 'med': return item.medId ? MEDS[item.medId].weight : 0;
      case 'throwable': return item.throwableId ? THROWABLES[item.throwableId].weight : 0;
      case 'utility': return item.utilityId ? UTILITIES[item.utilityId].weight : 0;
      default: return 0; // Weapons, armor, backpacks & chips don't use backpack weight
    }
  }

  /**
   * Equips a weapon into slot (auto or override).
   * If replacing an existing weapon:
   *  - Returns its mag ammo to reserve ammo pool.
   *  - Directly transfers old weapon's equipped attachments onto the new weapon's empty slots FIRST!
   *  - Any remaining/already-filled attachments go into backpack (overflow returned to drop on ground).
   *  - Returns replacedWeaponId so caller spawns the old weapon onto the ground!
   */
  public giveWeaponWithSwap(weaponId: string, fullAttachments = false, slotOverride?: 'primary' | 'secondary'): WeaponSwapResult {
    const spec = WEAPONS[weaponId];
    const slot = slotOverride ?? (
      !this.primary ? 'primary' :
      !this.secondary ? 'secondary' :
      this.handSlot === 'secondary' ? 'secondary' : 'primary'
    );

    const existing = slot === 'primary' ? this.primary : this.secondary;
    let replacedWeaponId: string | null = null;
    const overflowAttachments: { kind: AttachmentKind; id: string }[] = [];
    let transferredCount = 0;

    const defaultScope: ScopeId = fullAttachments
      ? (spec.category === 'SR' ? 'scope8x' : spec.category === 'DMR' ? 'scope4x' : 'reddot')
      : 'iron';
    const inst: WeaponInstance = {
      weaponId,
      ammoInMag: spec.magSize,
      fireMode: spec.fireModes[0],
      altRpmActive: false,
      scopeZoom: SCOPES[defaultScope].defaultZoom,
      attachments: {
        scope: defaultScope,
        muzzle: fullAttachments ? (spec.category === 'SR' ? 'suppressor' : 'compensator') : 'none',
        grip: fullAttachments ? 'tac_grip' : 'none',
        mag: fullAttachments ? 'ext_quick_mag' : 'none'
      }
    };

    if (existing) {
      replacedWeaponId = existing.weaponId;
      const oldSpec = WEAPONS[existing.weaponId];
      // Return old weapon's loaded mag rounds to reserve!
      this.ammo[oldSpec.ammoType] += existing.ammoInMag;

      // Priority 1: Directly transfer old attachments into new weapon's empty slots!
      if (existing.attachments.scope !== 'iron') {
        if (inst.attachments.scope === 'iron') {
          inst.attachments.scope = existing.attachments.scope;
          inst.scopeZoom = SCOPES[inst.attachments.scope].defaultZoom;
          transferredCount++;
        } else {
          const w = SCOPES[existing.attachments.scope].weight;
          if (this.getFreeCapacity() >= w) this.spareScopes.push(existing.attachments.scope);
          else overflowAttachments.push({ kind: 'scope', id: existing.attachments.scope });
        }
      }
      if (existing.attachments.muzzle !== 'none') {
        if (inst.attachments.muzzle === 'none') {
          inst.attachments.muzzle = existing.attachments.muzzle;
          transferredCount++;
        } else {
          const w = MUZZLES[existing.attachments.muzzle].weight;
          if (this.getFreeCapacity() >= w) this.spareMuzzles.push(existing.attachments.muzzle);
          else overflowAttachments.push({ kind: 'muzzle', id: existing.attachments.muzzle });
        }
      }
      if (existing.attachments.grip !== 'none') {
        if (inst.attachments.grip === 'none') {
          inst.attachments.grip = existing.attachments.grip;
          transferredCount++;
        } else {
          const w = GRIPS[existing.attachments.grip].weight;
          if (this.getFreeCapacity() >= w) this.spareGrips.push(existing.attachments.grip);
          else overflowAttachments.push({ kind: 'grip', id: existing.attachments.grip });
        }
      }
      if (existing.attachments.mag !== 'none') {
        if (inst.attachments.mag === 'none') {
          inst.attachments.mag = existing.attachments.mag;
          transferredCount++;
        } else {
          const w = MAGS[existing.attachments.mag].weight;
          if (this.getFreeCapacity() >= w) this.spareMags.push(existing.attachments.mag);
          else overflowAttachments.push({ kind: 'mag', id: existing.attachments.mag });
        }
      }
    }
    if (fullAttachments) inst.ammoInMag = this.getMaxMagSize(inst);

    if (slot === 'primary') this.primary = inst;
    else this.secondary = inst;
    this.handSlot = slot;
    this.previousWeaponSlot = slot;
    return { instance: inst, slot, replacedWeaponId, overflowAttachments, transferredCount };
  }

  public giveWeapon(weaponId: string, fullAttachments = false, slotOverride?: 'primary' | 'secondary'): WeaponInstance {
    return this.giveWeaponWithSwap(weaponId, fullAttachments, slotOverride).instance;
  }

  public dropWeaponSlot(slot: 'primary' | 'secondary'): { weaponId: string; overflowAttachments: { kind: AttachmentKind; id: string }[] } | null {
    const existing = slot === 'primary' ? this.primary : this.secondary;
    if (!existing) return null;
    const oldSpec = WEAPONS[existing.weaponId];
    this.ammo[oldSpec.ammoType] += existing.ammoInMag;
    const overflowAttachments: { kind: AttachmentKind; id: string }[] = [];

    if (existing.attachments.scope !== 'iron') {
      if (this.getFreeCapacity() >= SCOPES[existing.attachments.scope].weight) this.spareScopes.push(existing.attachments.scope);
      else overflowAttachments.push({ kind: 'scope', id: existing.attachments.scope });
    }
    if (existing.attachments.muzzle !== 'none') {
      if (this.getFreeCapacity() >= MUZZLES[existing.attachments.muzzle].weight) this.spareMuzzles.push(existing.attachments.muzzle);
      else overflowAttachments.push({ kind: 'muzzle', id: existing.attachments.muzzle });
    }
    if (existing.attachments.grip !== 'none') {
      if (this.getFreeCapacity() >= GRIPS[existing.attachments.grip].weight) this.spareGrips.push(existing.attachments.grip);
      else overflowAttachments.push({ kind: 'grip', id: existing.attachments.grip });
    }
    if (existing.attachments.mag !== 'none') {
      if (this.getFreeCapacity() >= MAGS[existing.attachments.mag].weight) this.spareMags.push(existing.attachments.mag);
      else overflowAttachments.push({ kind: 'mag', id: existing.attachments.mag });
    }

    if (slot === 'primary') this.primary = null;
    else this.secondary = null;
    if (this.handSlot === slot) {
      this.handSlot = this.primary ? 'primary' : this.secondary ? 'secondary' : 'unarmed';
    }
    return { weaponId: existing.weaponId, overflowAttachments };
  }

  public equipFullLv3AndRepair(): void {
    this.helmet = { tier: 3, durability: HELMETS[3].maxDurability, maxDurability: HELMETS[3].maxDurability };
    this.vest = { tier: 3, durability: VESTS[3].maxDurability, maxDurability: VESTS[3].maxDurability };
    this.backpackTier = 3;
    this.utilities.armor_repair = Math.max(this.utilities.armor_repair, 2);
    this.utilities.portable_plate = Math.max(this.utilities.portable_plate, 2);
    this.meds.medkit = Math.max(this.meds.medkit, 1);
    this.meds.first_aid = Math.max(this.meds.first_aid, 2);
    this.meds.painkiller = Math.max(this.meds.painkiller, 2);
    this.meds.energy_drink = Math.max(this.meds.energy_drink, 2);
  }

  public canUseArmorRepair(utilityId: UtilityId): { ok: boolean; reason?: string } {
    const helmetNeeds = this.helmet.tier > 0 && this.helmet.durability < this.helmet.maxDurability - 0.5;
    const vestNeeds = this.vest.tier > 0 && this.vest.durability < this.vest.maxDurability - 0.5;
    if (utilityId === 'armor_repair') {
      const canGrantVest = this.vest.tier === 0;
      if (!helmetNeeds && !vestNeeds && !canGrantVest) {
        return { ok: false, reason: '头盔与防弹衣耐久已满，无需修理！' };
      }
      return { ok: true };
    }
    if (this.vest.tier === 0) {
      return { ok: false, reason: '未装备防弹衣，无法使用应急插板！' };
    }
    if (!vestNeeds) {
      return { ok: false, reason: '防弹衣耐久已满，无需插板！' };
    }
    return { ok: true };
  }

  public applyArmorRepair(utilityId: UtilityId): { helmetRestored: number; vestRestored: number } {
    const spec = UTILITIES[utilityId];
    let hRestored = 0;
    let vRestored = 0;
    if (this.helmet.tier > 0) {
      const add = this.helmet.maxDurability * spec.repairFraction;
      const before = this.helmet.durability;
      this.helmet.durability = Math.min(this.helmet.maxDurability, this.helmet.durability + add);
      hRestored = this.helmet.durability - before;
    }
    if (this.vest.tier > 0) {
      const add = spec.flatVestAdd ?? this.vest.maxDurability * spec.repairFraction;
      const before = this.vest.durability;
      this.vest.durability = Math.min(this.vest.maxDurability, this.vest.durability + add);
      vRestored = this.vest.durability - before;
    } else if (utilityId === 'armor_repair') {
      this.vest = { tier: 1, durability: VESTS[1].maxDurability * 0.5, maxDurability: VESTS[1].maxDurability };
      vRestored = this.vest.durability;
    }
    return { helmetRestored: hRestored, vestRestored: vRestored };
  }

  /**
   * Automatically sheds excess items when backpack capacity shrinks (dropping or downgrading a bag)
   * until current carried weight fits strictly within the new capacity.
   */
  public extractOverflowItems(): OverflowDropEntry[] {
    const drops: OverflowDropEntry[] = [];
    const activeCalibers = new Set<AmmoType>();
    if (this.primary) activeCalibers.add(WEAPONS[this.primary.weaponId].ammoType);
    if (this.secondary) activeCalibers.add(WEAPONS[this.secondary.weaponId].ammoType);

    const dropOneStep = (): boolean => {
      const excess = this.getCurrentWeight() - this.getCapacity();
      if (excess <= 0.05) return false;

      // 1. Spare attachments first
      if (this.spareScopes.length > 0) { drops.push({ kind: 'scope', id: this.spareScopes.pop()! }); return true; }
      if (this.spareMuzzles.length > 0) { drops.push({ kind: 'muzzle', id: this.spareMuzzles.pop()! }); return true; }
      if (this.spareGrips.length > 0) { drops.push({ kind: 'grip', id: this.spareGrips.pop()! }); return true; }
      if (this.spareMags.length > 0) { drops.push({ kind: 'mag', id: this.spareMags.pop()! }); return true; }

      // 2. Unused ammo calibers, then active calibers (trim only the exact excess rounds!)
      const allCalibers = Object.keys(this.ammo) as AmmoType[];
      const orderedCalibers = [
        ...allCalibers.filter(c => !activeCalibers.has(c)),
        ...allCalibers.filter(c => activeCalibers.has(c))
      ];
      for (const cal of orderedCalibers) {
        const have = this.ammo[cal];
        if (have <= 0) continue;
        const unitW = AMMO_WEIGHT[cal];
        const needDrop = Math.min(have, Math.max(1, Math.ceil(excess / Math.max(0.01, unitW))));
        this.ammo[cal] -= needDrop;
        drops.push({ kind: 'ammo', id: cal, amount: needDrop });
        return true;
      }

      // 3. Excess throwables (keep the 1 free unit of selectedThrowable since it weighs 0!)
      for (const tid of Object.keys(this.throwables) as ThrowableId[]) {
        const have = this.throwables[tid];
        const freeSlot = tid === this.selectedThrowable ? 1 : 0;
        if (have <= freeSlot) continue;
        const unitW = THROWABLES[tid].weight;
        const needDrop = Math.min(have - freeSlot, Math.max(1, Math.ceil(excess / Math.max(0.01, unitW))));
        this.throwables[tid] -= needDrop;
        drops.push({ kind: 'throwable', id: tid, amount: needDrop });
        return true;
      }

      // 4. Armor repair utilities
      for (const uid of ['portable_plate', 'armor_repair'] as UtilityId[]) {
        const have = this.utilities[uid];
        if (have <= 0) continue;
        const unitW = UTILITIES[uid].weight;
        const needDrop = Math.min(have, Math.max(1, Math.ceil(excess / Math.max(0.01, unitW))));
        this.utilities[uid] -= needDrop;
        drops.push({ kind: 'utility', id: uid, amount: needDrop });
        return true;
      }

      // 5. Meds last (smallest/most expendable first)
      for (const mid of ['bandage', 'energy_drink', 'painkiller', 'first_aid', 'medkit'] as MedId[]) {
        const have = this.meds[mid];
        if (have <= 0) continue;
        const unitW = MEDS[mid].weight;
        const needDrop = Math.min(have, Math.max(1, Math.ceil(excess / Math.max(0.01, unitW))));
        this.meds[mid] -= needDrop;
        drops.push({ kind: 'med', id: mid, amount: needDrop });
        return true;
      }

      return false;
    };

    let guard = 0;
    while (this.getCurrentWeight() > this.getCapacity() + 0.05 && guard++ < 80) {
      if (!dropOneStep()) break;
    }
    return drops;
  }

  public dropGearSlot(slot: GearSlot): { dropped: DroppedGearInfo; overflowDrops: OverflowDropEntry[] } | null {
    if (slot === 'helmet') {
      if (this.helmet.tier === 0) return null;
      const dropped: DroppedGearInfo = { kind: 'helmet', tier: this.helmet.tier as 1 | 2 | 3, durability: Math.round(this.helmet.durability) };
      this.helmet = { tier: 0, durability: 0, maxDurability: 0 };
      return { dropped, overflowDrops: [] };
    }
    if (slot === 'vest') {
      if (this.vest.tier === 0) return null;
      const dropped: DroppedGearInfo = { kind: 'vest', tier: this.vest.tier as 1 | 2 | 3, durability: Math.round(this.vest.durability) };
      this.vest = { tier: 0, durability: 0, maxDurability: 0 };
      return { dropped, overflowDrops: [] };
    }
    if (this.backpackTier === 0) return null;
    const dropped: DroppedGearInfo = { kind: 'backpack', tier: this.backpackTier as 1 | 2 | 3 };
    this.backpackTier = 0;
    const overflowDrops = this.extractOverflowItems();
    return { dropped, overflowDrops };
  }

  public pickupLoot(item: LootItem, maxAmount?: number, forceSwap = false): PickupResult {
    switch (item.kind) {
      case 'weapon': {
        if (!item.weaponId) return { success: false, message: '' };
        const w = WEAPONS[item.weaponId];
        const sw = this.giveWeaponWithSwap(item.weaponId, false);
        return {
          success: true,
          message: sw.replacedWeaponId
            ? (sw.transferredCount > 0 ? `换装 ${w.shortName}（${sw.transferredCount}件配件已自动转移，原枪已落地）` : `换装 ${w.shortName}（原枪已落至地面）`)
            : `装备 ${w.shortName}`,
          replacedWeaponId: sw.replacedWeaponId,
          overflowAttachments: sw.overflowAttachments
        };
      }
      case 'ammo': {
        if (!item.ammoType) return { success: false, message: '' };
        const amt = item.amount ?? 30;
        const targetAmt = maxAmount !== undefined ? Math.max(1, Math.min(amt, maxAmount)) : amt;
        const unitW = AMMO_WEIGHT[item.ammoType];
        const maxFit = Math.floor(this.getFreeCapacity() / Math.max(0.01, unitW));
        if (maxFit <= 0) return { success: false, message: '背包容量不足！请丢弃物品或换更大背包' };
        const take = Math.min(targetAmt, maxFit);
        this.ammo[item.ammoType] += take;
        return { success: true, message: `+${take} ${item.ammoType}${take < targetAmt ? ' (背包已满)' : ''}`, partialAmount: take };
      }
      case 'helmet': {
        const tier = item.tier ?? 1;
        const maxDur = HELMETS[tier].maxDurability;
        const itemDur = item.durability !== undefined ? Math.max(1, Math.min(maxDur, item.durability)) : maxDur;
        if (forceSwap || tier > this.helmet.tier || (tier === this.helmet.tier && this.helmet.durability < itemDur - 1)) {
          const prev: DroppedGearInfo | null = this.helmet.tier > 0 && this.helmet.durability > 0.5
            ? { kind: 'helmet', tier: this.helmet.tier as 1 | 2 | 3, durability: Math.round(this.helmet.durability) }
            : null;
          this.helmet = { tier, durability: itemDur, maxDurability: maxDur };
          return {
            success: true,
            message: itemDur < maxDur - 1
              ? `装备 ${HELMETS[tier].name} (${Math.round(itemDur)}/${maxDur})${prev ? ' · 旧盔已落地' : ''}`
              : `装备 ${HELMETS[tier].name}${prev ? ' · 旧盔已落地' : ''}`,
            replacedGear: prev
          };
        }
        return { success: false, message: '已有更高级或耐久更高的头盔' };
      }
      case 'vest': {
        const tier = item.tier ?? 1;
        const maxDur = VESTS[tier].maxDurability;
        const itemDur = item.durability !== undefined ? Math.max(1, Math.min(maxDur, item.durability)) : maxDur;
        if (forceSwap || tier > this.vest.tier || (tier === this.vest.tier && this.vest.durability < itemDur - 1)) {
          const prev: DroppedGearInfo | null = this.vest.tier > 0 && this.vest.durability > 0.5
            ? { kind: 'vest', tier: this.vest.tier as 1 | 2 | 3, durability: Math.round(this.vest.durability) }
            : null;
          this.vest = { tier, durability: itemDur, maxDurability: maxDur };
          return {
            success: true,
            message: itemDur < maxDur - 1
              ? `装备 ${VESTS[tier].name} (${Math.round(itemDur)}/${maxDur})${prev ? ' · 旧甲已落地' : ''}`
              : `装备 ${VESTS[tier].name}${prev ? ' · 旧甲已落地' : ''}`,
            replacedGear: prev
          };
        }
        return { success: false, message: '已有更高级或耐久更高的防弹衣' };
      }
      case 'backpack': {
        const tier = item.tier ?? 1;
        if (tier === this.backpackTier) return { success: false, message: '已装备同等级背包' };
        if (forceSwap || tier > this.backpackTier) {
          const prev: DroppedGearInfo | null = this.backpackTier > 0
            ? { kind: 'backpack', tier: this.backpackTier as 1 | 2 | 3 }
            : null;
          this.backpackTier = tier;
          const overflowDrops = this.extractOverflowItems();
          return {
            success: true,
            message: `装备 ${BACKPACK_CAPACITY[tier].name} (容量 ${BACKPACK_CAPACITY[tier].cap})${prev ? ' · 旧包已落地' : ''}${overflowDrops.length > 0 ? ` · 超重掉落${overflowDrops.length}项` : ''}`,
            replacedGear: prev,
            overflowDrops
          };
        }
        return { success: false, message: '已有更高级背包' };
      }
      case 'scope': {
        const sid = item.scopeId ?? 'reddot';
        const target = this.getActiveWeapon() ?? this.primary ?? this.secondary;
        if (target && target.attachments.scope === 'iron') {
          target.attachments.scope = sid;
          target.scopeZoom = SCOPES[sid].defaultZoom;
          return { success: true, message: `自动装配 ${item.label}` };
        }
        const other = target === this.primary ? this.secondary : this.primary;
        if (other && other.attachments.scope === 'iron') {
          other.attachments.scope = sid;
          other.scopeZoom = SCOPES[sid].defaultZoom;
          return { success: true, message: `装配至副枪: ${item.label}` };
        }
        if (this.getFreeCapacity() < SCOPES[sid].weight) return { success: false, message: '背包容量不足！' };
        this.spareScopes.push(sid);
        return { success: true, message: `放入背包: ${item.label}` };
      }
      case 'muzzle': {
        const mid = item.muzzleId ?? 'compensator';
        const target = this.getActiveWeapon() ?? this.primary ?? this.secondary;
        if (target && target.attachments.muzzle === 'none') {
          target.attachments.muzzle = mid;
          return { success: true, message: `自动装配 ${item.label}` };
        }
        const other = target === this.primary ? this.secondary : this.primary;
        if (other && other.attachments.muzzle === 'none') {
          other.attachments.muzzle = mid;
          return { success: true, message: `装配至另一武器: ${item.label}` };
        }
        if (this.getFreeCapacity() < MUZZLES[mid].weight) return { success: false, message: '背包容量不足！' };
        this.spareMuzzles.push(mid);
        return { success: true, message: `放入背包: ${item.label}` };
      }
      case 'grip': {
        const gid = item.gripId ?? 'tac_grip';
        const target = this.getActiveWeapon() ?? this.primary ?? this.secondary;
        if (target && target.attachments.grip === 'none') {
          target.attachments.grip = gid;
          return { success: true, message: `自动装配 ${item.label}` };
        }
        const other = target === this.primary ? this.secondary : this.primary;
        if (other && other.attachments.grip === 'none') {
          other.attachments.grip = gid;
          return { success: true, message: `装配至另一武器: ${item.label}` };
        }
        if (this.getFreeCapacity() < GRIPS[gid].weight) return { success: false, message: '背包容量不足！' };
        this.spareGrips.push(gid);
        return { success: true, message: `放入背包: ${item.label}` };
      }
      case 'mag': {
        const mgid = item.magId ?? 'ext_mag';
        const target = this.getActiveWeapon() ?? this.primary ?? this.secondary;
        if (target && target.attachments.mag === 'none') {
          target.attachments.mag = mgid;
          return { success: true, message: `自动装配 ${item.label}` };
        }
        const other = target === this.primary ? this.secondary : this.primary;
        if (other && other.attachments.mag === 'none') {
          other.attachments.mag = mgid;
          return { success: true, message: `装配至另一武器: ${item.label}` };
        }
        if (this.getFreeCapacity() < MAGS[mgid].weight) return { success: false, message: '背包容量不足！' };
        this.spareMags.push(mgid);
        return { success: true, message: `放入背包: ${item.label}` };
      }
      case 'med': {
        if (!item.medId) return { success: false, message: '' };
        const amt = item.amount ?? 1;
        const targetAmt = maxAmount !== undefined ? Math.max(1, Math.min(amt, maxAmount)) : amt;
        const unitW = MEDS[item.medId].weight;
        const maxFit = Math.floor(this.getFreeCapacity() / Math.max(0.01, unitW));
        if (maxFit <= 0) return { success: false, message: '背包容量不足！' };
        const take = Math.min(targetAmt, maxFit);
        this.meds[item.medId] += take;
        return { success: true, message: `拾取 ${item.label} ×${take}`, partialAmount: take };
      }
      case 'throwable': {
        if (!item.throwableId) return { success: false, message: '' };
        const amt = item.amount ?? 1;
        const targetAmt = maxAmount !== undefined ? Math.max(1, Math.min(amt, maxAmount)) : amt;
        const freeUnit = item.throwableId === this.selectedThrowable && this.throwables[item.throwableId] === 0 ? 1 : 0;
        const unitW = THROWABLES[item.throwableId].weight;
        const maxFit = freeUnit + Math.floor(this.getFreeCapacity() / Math.max(0.01, unitW));
        if (maxFit <= 0) return { success: false, message: '背包容量不足！' };
        const take = Math.min(targetAmt, maxFit);
        this.throwables[item.throwableId] += take;
        return { success: true, message: `拾取 ${item.label} ×${take}`, partialAmount: take };
      }
      case 'utility': {
        if (!item.utilityId) return { success: false, message: '' };
        const amt = item.amount ?? 1;
        const targetAmt = maxAmount !== undefined ? Math.max(1, Math.min(amt, maxAmount)) : amt;
        const unitW = UTILITIES[item.utilityId].weight;
        const maxFit = Math.floor(this.getFreeCapacity() / Math.max(0.01, unitW));
        if (maxFit <= 0) return { success: false, message: '背包容量不足！' };
        const take = Math.min(targetAmt, maxFit);
        this.utilities[item.utilityId] += take;
        return { success: true, message: `拾取 ${item.label} ×${take}`, partialAmount: take };
      }
      case 'activeChip': {
        if (!item.activeChipId) return { success: false, message: '' };
        this.activeChip = item.activeChipId;
        return { success: true, message: `装备主动芯片: ${item.label}` };
      }
      case 'passiveChip': {
        if (!item.passiveChipId) return { success: false, message: '' };
        this.passiveChip = item.passiveChipId;
        return { success: true, message: `装备被动芯片: ${item.label}` };
      }
      default:
        return { success: false, message: '' };
    }
  }

  public swapWeaponSlots(): void {
    const tmp = this.primary;
    this.primary = this.secondary;
    this.secondary = tmp;
  }

  public unequipAttachment(kind: AttachmentKind, slot: 'primary' | 'secondary'): boolean {
    const w = slot === 'primary' ? this.primary : this.secondary;
    if (!w) return false;
    if (kind === 'scope' && w.attachments.scope !== 'iron') {
      this.spareScopes.push(w.attachments.scope);
      w.attachments.scope = 'iron';
      w.scopeZoom = 1.0;
      return true;
    }
    if (kind === 'muzzle' && w.attachments.muzzle !== 'none') {
      this.spareMuzzles.push(w.attachments.muzzle);
      w.attachments.muzzle = 'none';
      return true;
    }
    if (kind === 'grip' && w.attachments.grip !== 'none') {
      this.spareGrips.push(w.attachments.grip);
      w.attachments.grip = 'none';
      return true;
    }
    if (kind === 'mag' && w.attachments.mag !== 'none') {
      this.spareMags.push(w.attachments.mag);
      w.attachments.mag = 'none';
      return true;
    }
    return false;
  }

  public swapAttachmentBetweenWeapons(kind: AttachmentKind, fromSlot: 'primary' | 'secondary', toSlot: 'primary' | 'secondary'): boolean {
    if (fromSlot === toSlot) return false;
    const a = fromSlot === 'primary' ? this.primary : this.secondary;
    const b = toSlot === 'primary' ? this.primary : this.secondary;
    if (!a || !b) return false;
    if (kind === 'scope') {
      const tmp = a.attachments.scope;
      a.attachments.scope = b.attachments.scope;
      b.attachments.scope = tmp;
      a.scopeZoom = SCOPES[a.attachments.scope].defaultZoom;
      b.scopeZoom = SCOPES[b.attachments.scope].defaultZoom;
    } else if (kind === 'muzzle') {
      const tmp = a.attachments.muzzle;
      a.attachments.muzzle = b.attachments.muzzle;
      b.attachments.muzzle = tmp;
    } else if (kind === 'grip') {
      const tmp = a.attachments.grip;
      a.attachments.grip = b.attachments.grip;
      b.attachments.grip = tmp;
    } else {
      const tmp = a.attachments.mag;
      a.attachments.mag = b.attachments.mag;
      b.attachments.mag = tmp;
    }
    return true;
  }

  public equipSpareScope(scopeId: ScopeId, slot: 'primary' | 'secondary'): void {
    const w = slot === 'primary' ? this.primary : this.secondary;
    if (!w) return;
    const idx = this.spareScopes.indexOf(scopeId);
    if (idx === -1) return;
    this.spareScopes.splice(idx, 1);
    if (w.attachments.scope !== 'iron') this.spareScopes.push(w.attachments.scope);
    w.attachments.scope = scopeId;
    w.scopeZoom = SCOPES[scopeId].defaultZoom;
  }

  public equipSpareMuzzle(muzzleId: MuzzleId, slot: 'primary' | 'secondary'): void {
    const w = slot === 'primary' ? this.primary : this.secondary;
    if (!w) return;
    const idx = this.spareMuzzles.indexOf(muzzleId);
    if (idx === -1) return;
    this.spareMuzzles.splice(idx, 1);
    if (w.attachments.muzzle !== 'none') this.spareMuzzles.push(w.attachments.muzzle);
    w.attachments.muzzle = muzzleId;
  }

  public equipSpareGrip(gripId: GripId, slot: 'primary' | 'secondary'): void {
    const w = slot === 'primary' ? this.primary : this.secondary;
    if (!w) return;
    const idx = this.spareGrips.indexOf(gripId);
    if (idx === -1) return;
    this.spareGrips.splice(idx, 1);
    if (w.attachments.grip !== 'none') this.spareGrips.push(w.attachments.grip);
    w.attachments.grip = gripId;
  }

  public equipSpareMag(magId: MagId, slot: 'primary' | 'secondary'): void {
    const w = slot === 'primary' ? this.primary : this.secondary;
    if (!w) return;
    const idx = this.spareMags.indexOf(magId);
    if (idx === -1) return;
    this.spareMags.splice(idx, 1);
    if (w.attachments.mag !== 'none') this.spareMags.push(w.attachments.mag);
    w.attachments.mag = magId;
  }

  public dropStackItem(kind: 'ammo' | 'med' | 'throwable' | 'utility', key: string, amount?: number): number {
    if (kind === 'ammo') {
      const k = key as AmmoType;
      const take = Math.min(this.ammo[k], amount ?? 30);
      this.ammo[k] -= take;
      return take;
    }
    if (kind === 'med') {
      const k = key as MedId;
      const take = Math.min(this.meds[k], amount ?? 1);
      this.meds[k] -= take;
      return take;
    }
    if (kind === 'throwable') {
      const k = key as ThrowableId;
      const take = Math.min(this.throwables[k], amount ?? 1);
      this.throwables[k] -= take;
      return take;
    }
    const k = key as UtilityId;
    const take = Math.min(this.utilities[k], amount ?? 1);
    this.utilities[k] -= take;
    return take;
  }
}
