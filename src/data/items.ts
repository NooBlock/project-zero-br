export type ScopeId = 'iron' | 'reddot' | 'scope2x' | 'scope4x' | 'scope6x' | 'scope8x';
export type MuzzleId = 'none' | 'compensator' | 'suppressor';
export type GripId = 'none' | 'tac_grip' | 'angled_grip' | 'half_grip' | 'thumb_grip' | 'light_grip' | 'laser_sight';
export type MagId = 'none' | 'ext_mag' | 'quick_mag' | 'ext_quick_mag';
export type AttachmentKind = 'scope' | 'muzzle' | 'grip' | 'mag';

export interface ScopeSpec {
  id: ScopeId;
  name: string;
  zoomFov: number; // default FOV
  magnification: number;
  defaultZoom: number;
  minZoom?: number;
  maxZoom?: number;
  zoomStep?: number;
  spreadMult: number;
  electronic: boolean; // affected by EMP zone
  weight: number;
  description: string;
}

export const SCOPES: Record<ScopeId, ScopeSpec> = {
  iron: { id: 'iron', name: '机瞄', zoomFov: 60, magnification: 1.0, defaultZoom: 1.0, spreadMult: 1.0, electronic: false, weight: 0, description: '开放式 U 型照门基础瞄准' },
  reddot: { id: 'reddot', name: '红点瞄具', zoomFov: 52, magnification: 1.25, defaultZoom: 1.25, spreadMult: 0.84, electronic: true, weight: 10, description: '无毛玻璃镂空镜框 + 极细醒目红点，近战极速开镜' },
  scope2x: { id: 'scope2x', name: '2倍镜', zoomFov: 38, magnification: 2.0, defaultZoom: 2.0, spreadMult: 0.72, electronic: true, weight: 12, description: '清晰全息环 reticle，适合中近距离跟枪' },
  scope4x: { id: 'scope4x', name: '4倍镜 (1-4x)', zoomFov: 20, magnification: 4.0, defaultZoom: 4.0, minZoom: 1.0, maxZoom: 4.0, zoomStep: 0.25, spreadMult: 0.55, electronic: false, weight: 15, description: 'ACOG 密位分划，开镜时滚轮可 1.0–4.0x 平滑变倍' },
  scope6x: { id: 'scope6x', name: '6倍镜 (3-6x)', zoomFov: 13.5, magnification: 6.0, defaultZoom: 6.0, minZoom: 3.0, maxZoom: 6.0, zoomStep: 0.25, spreadMult: 0.45, electronic: false, weight: 18, description: '战术全能可变倍镜，开镜时滚轮可 3.0–6.0x 平滑变倍' },
  scope8x: { id: 'scope8x', name: '8倍镜 (4-8x)', zoomFov: 10.5, magnification: 8.0, defaultZoom: 8.0, minZoom: 4.0, maxZoom: 8.0, zoomStep: 0.4, spreadMult: 0.36, electronic: false, weight: 20, description: '远程狙击密位镜，开镜时滚轮可 4.0–8.0x 平滑变倍' }
};

export const MUZZLES: Record<MuzzleId, { id: MuzzleId; name: string; recoilMult: number; soundMult: number; hideFlash: boolean; weight: number; description: string }> = {
  none: { id: 'none', name: '无枪口', recoilMult: 1.0, soundMult: 1.0, hideFlash: false, weight: 0, description: '' },
  compensator: { id: 'compensator', name: '枪口补偿器', recoilMult: 0.72, soundMult: 1.0, hideFlash: false, weight: 10, description: '大幅降低 28% 垂直与水平后坐力' },
  suppressor: { id: 'suppressor', name: '消音器', recoilMult: 0.9, soundMult: 0.35, hideFlash: true, weight: 10, description: '降低 65% 枪声传播半径并隐藏枪口火光，微降后坐' }
};

export interface GripSpec {
  id: GripId;
  name: string;
  recoilMult: number;      // legacy summary avg
  vRecoilMult: number;     // vertical recoil kick multiplier
  hRecoilMult: number;     // horizontal sway multiplier
  camShakeMult: number;    // camera/viewmodel shake multiplier
  tapRecoveryMult: number; // single-tap recoil recovery speed multiplier (higher = steadier)
  adsSpeedMult: number;    // ADS transition speed multiplier
  spreadMult: number;      // ADS/overall spread multiplier
  hipSpreadMult: number;   // hipfire/shoulder spread multiplier
  weight: number;
  color: string;
  description: string;
}

export const GRIPS: Record<GripId, GripSpec> = {
  none: { id: 'none', name: '无握把', recoilMult: 1.0, vRecoilMult: 1.0, hRecoilMult: 1.0, camShakeMult: 1.0, tapRecoveryMult: 1.0, adsSpeedMult: 1.0, spreadMult: 1.0, hipSpreadMult: 1.0, weight: 0, color: '#64748b', description: '' },
  tac_grip: { id: 'tac_grip', name: '垂直握把', recoilMult: 0.84, vRecoilMult: 0.72, hRecoilMult: 0.96, camShakeMult: 0.85, tapRecoveryMult: 1.12, adsSpeedMult: 1.0, spreadMult: 0.88, hipSpreadMult: 0.95, weight: 10, color: '#34d399', description: '大幅降低 28% 垂直后坐力与 12% 散布，扫射压枪与中远距稳枪首选' },
  angled_grip: { id: 'angled_grip', name: '直角前握把', recoilMult: 0.82, vRecoilMult: 0.94, hRecoilMult: 0.70, camShakeMult: 0.88, tapRecoveryMult: 1.0, adsSpeedMult: 1.28, spreadMult: 0.90, hipSpreadMult: 0.95, weight: 10, color: '#38bdf8', description: '降低 30% 水平抖动并提升 28% 开镜速度，扫射跟枪极佳' },
  half_grip: { id: 'half_grip', name: '半截式握把', recoilMult: 0.81, vRecoilMult: 0.82, hRecoilMult: 0.80, camShakeMult: 0.80, tapRecoveryMult: 1.15, adsSpeedMult: 1.08, spreadMult: 0.86, hipSpreadMult: 0.92, weight: 10, color: '#fb923c', description: '均衡降低 18% 垂直与 20% 水平后坐，减镜头晃动，全自动压枪神装' },
  thumb_grip: { id: 'thumb_grip', name: '拇指握把', recoilMult: 0.89, vRecoilMult: 0.86, hRecoilMult: 0.92, camShakeMult: 0.62, tapRecoveryMult: 1.05, adsSpeedMult: 1.38, spreadMult: 0.88, hipSpreadMult: 0.94, weight: 9, color: '#a78bfa', description: '提升 38% 极速开镜并降低 38% 镜头跳动，近中距先手对枪利器' },
  light_grip: { id: 'light_grip', name: '轻型握把', recoilMult: 0.89, vRecoilMult: 0.90, hRecoilMult: 0.88, camShakeMult: 0.55, tapRecoveryMult: 1.50, adsSpeedMult: 1.12, spreadMult: 0.76, hipSpreadMult: 0.90, weight: 9, color: '#fde047', description: '提升 50% 单发回正速度并减少 45% 镜头跳动，DMR 与步枪单点神器' },
  laser_sight: { id: 'laser_sight', name: '激光瞄准器', recoilMult: 0.96, vRecoilMult: 0.96, hRecoilMult: 0.96, camShakeMult: 0.92, tapRecoveryMult: 1.0, adsSpeedMult: 1.06, spreadMult: 0.78, hipSpreadMult: 0.45, weight: 8, color: '#fb7185', description: '腰射与肩射散布缩减 55%，近战贴脸无需开镜精准泼水' }
};

export const MAGS: Record<MagId, { id: MagId; name: string; magMult: number; reloadMult: number; weight: number; description: string }> = {
  none: { id: 'none', name: '无弹匣', magMult: 1.0, reloadMult: 1.0, weight: 0, description: '' },
  ext_mag: { id: 'ext_mag', name: '扩容弹匣', magMult: 1.35, reloadMult: 1.0, weight: 10, description: '弹匣装弹量提升 35%' },
  quick_mag: { id: 'quick_mag', name: '快速弹匣', magMult: 1.0, reloadMult: 0.75, weight: 8, description: '换弹时间缩短 25%' },
  ext_quick_mag: { id: 'ext_quick_mag', name: '快速扩容弹匣', magMult: 1.35, reloadMult: 0.75, weight: 12, description: '弹匣容量提升 35% 且换弹时间缩短 25%' }
};

export interface ArmorSpec {
  tier: 0 | 1 | 2 | 3;
  name: string;
  reduction: number;
  maxDurability: number;
}

export const HELMETS: Record<0 | 1 | 2 | 3, ArmorSpec> = {
  0: { tier: 0, name: '无头盔', reduction: 0, maxDurability: 0 },
  1: { tier: 1, name: '1级防暴盔', reduction: 0.30, maxDurability: 80 },
  2: { tier: 2, name: '2级战术盔', reduction: 0.40, maxDurability: 150 },
  3: { tier: 3, name: '3级特种盔', reduction: 0.55, maxDurability: 230 }
};

export const VESTS: Record<0 | 1 | 2 | 3, ArmorSpec> = {
  0: { tier: 0, name: '无防弹衣', reduction: 0, maxDurability: 0 },
  1: { tier: 1, name: '1级防弹衣', reduction: 0.30, maxDurability: 200 },
  2: { tier: 2, name: '2级防弹衣', reduction: 0.40, maxDurability: 220 },
  3: { tier: 3, name: '3级防弹衣', reduction: 0.55, maxDurability: 250 }
};

export const BACKPACK_CAPACITY: Record<0 | 1 | 2 | 3, { name: string; cap: number }> = {
  0: { name: '无背包', cap: 120 },
  1: { name: '1级背包', cap: 210 },
  2: { name: '2级背包', cap: 300 },
  3: { name: '3级背包', cap: 420 }
};

export type MedId = 'bandage' | 'first_aid' | 'medkit' | 'energy_drink' | 'painkiller';

export interface MedSpec {
  id: MedId;
  name: string;
  shortName: string;
  useTime: number;
  healTo?: number;
  healAdd?: number;
  boostAdd?: number;
  weight: number;
  color: string;
}

export const MEDS: Record<MedId, MedSpec> = {
  bandage: { id: 'bandage', name: '绷带', shortName: '绷带', useTime: 2.5, healAdd: 14, weight: 2, color: '#e2e8f0' },
  first_aid: { id: 'first_aid', name: '急救包', shortName: '急救包', useTime: 4.5, healTo: 75, weight: 10, color: '#4ade80' },
  medkit: { id: 'medkit', name: '全效医疗箱', shortName: '医疗箱', useTime: 6.5, healTo: 100, weight: 18, color: '#22c55e' },
  energy_drink: { id: 'energy_drink', name: '能量饮料', shortName: '饮料', useTime: 3.0, boostAdd: 40, weight: 4, color: '#38bdf8' },
  painkiller: { id: 'painkiller', name: '止痛药', shortName: '止痛药', useTime: 4.2, boostAdd: 60, weight: 8, color: '#fb923c' }
};

export type ThrowableId = 'frag' | 'smoke' | 'flash' | 'molotov';

export interface ThrowableSpec {
  id: ThrowableId;
  name: string;
  shortName: string;
  fuseTime: number;
  radius: number;
  maxDamage: number;
  throwSpeedHigh: number;
  throwSpeedLow: number;
  weight: number;
  color: string;
}

export const THROWABLES: Record<ThrowableId, ThrowableSpec> = {
  frag: {
    id: 'frag',
    name: '破片手雷',
    shortName: '手雷',
    fuseTime: 5.0,
    radius: 17.5,
    maxDamage: 185,
    throwSpeedHigh: 25,
    throwSpeedLow: 12.5,
    weight: 16,
    color: '#ef4444'
  },
  smoke: {
    id: 'smoke',
    name: '烟雾弹',
    shortName: '烟雾',
    fuseTime: 2.5,
    radius: 8.5,
    maxDamage: 0,
    throwSpeedHigh: 23,
    throwSpeedLow: 11.5,
    weight: 12,
    color: '#94a3b8'
  },
  flash: {
    id: 'flash',
    name: '震爆闪光弹',
    shortName: '闪光',
    fuseTime: 2.2,
    radius: 15,
    maxDamage: 0,
    throwSpeedHigh: 24,
    throwSpeedLow: 12,
    weight: 10,
    color: '#fde047'
  },
  molotov: {
    id: 'molotov',
    name: '燃烧瓶',
    shortName: '燃烧',
    fuseTime: 0, // bursts on impact
    radius: 5.2,
    maxDamage: 18, // DPS
    throwSpeedHigh: 22,
    throwSpeedLow: 11,
    weight: 14,
    color: '#f97316'
  }
};

export type UtilityId = 'armor_repair' | 'portable_plate';

export interface UtilitySpec {
  id: UtilityId;
  name: string;
  shortName: string;
  useTime: number;
  repairFraction: number; // fraction of max durability restored
  flatVestAdd?: number;
  weight: number;
  color: string;
  description: string;
}

export const UTILITIES: Record<UtilityId, UtilitySpec> = {
  armor_repair: {
    id: 'armor_repair',
    name: '护甲修理装置',
    shortName: '修甲仪',
    useTime: 3.5,
    repairFraction: 0.5,
    weight: 14,
    color: '#60a5fa',
    description: '修复当前头盔与防弹衣 50% 耐久'
  },
  portable_plate: {
    id: 'portable_plate',
    name: '应急插板',
    shortName: '插板',
    useTime: 1.8,
    repairFraction: 0.25,
    flatVestAdd: 45,
    weight: 10,
    color: '#a78bfa',
    description: '快速补充防弹衣 45 点耐久'
  }
};

export type ActiveChipId = 'none' | 'pulse_radar' | 'grapple_hook' | 'energy_shield' | 'optic_camo';
export type PassiveChipId = 'none' | 'grav_boots' | 'bounty_chip';

export interface ActiveChipSpec {
  id: ActiveChipId;
  name: string;
  shortName: string;
  cooldown: number;
  duration: number;
  color: string;
  description: string;
}

export const ACTIVE_CHIPS: Record<ActiveChipId, ActiveChipSpec> = {
  none: { id: 'none', name: '未装备芯片', shortName: '无芯片', cooldown: 0, duration: 0, color: '#64748b', description: '拾取或作弊台装备' },
  pulse_radar: { id: 'pulse_radar', name: '脉冲扫描雷达', shortName: '雷达', cooldown: 20, duration: 4.5, color: '#38bdf8', description: '释放 95m 电磁波，高亮标记周围敌人' },
  grapple_hook: { id: 'grapple_hook', name: '战术钩索', shortName: '钩索', cooldown: 11, duration: 0.65, color: '#fbbf24', description: '牵引至 48m 内准星瞄准的高台/掩体' },
  energy_shield: { id: 'energy_shield', name: '便携能量掩体', shortName: '光盾', cooldown: 22, duration: 18, color: '#22d3ee', description: ' déployer 450耐久六边形能量光盾' },
  optic_camo: { id: 'optic_camo', name: '光学迷彩', shortName: '隐身', cooldown: 25, duration: 6.5, color: '#c084fc', description: '进入隐身大幅降低AI发现距离（开火破隐）' }
};

export const PASSIVE_CHIPS: Record<PassiveChipId, { id: PassiveChipId; name: string; shortName: string; color: string; description: string }> = {
  none: { id: 'none', name: '无被动芯片', shortName: '无被动', color: '#64748b', description: '拾取或作弊台装备' },
  grav_boots: { id: 'grav_boots', name: '重力跃升靴', shortName: '跃升靴', color: '#34d399', description: '跳高+45%、坠落伤-70%、攀爬加速' },
  bounty_chip: { id: 'bounty_chip', name: '猎杀赏金芯片', shortName: '赏金', color: '#f43f5e', description: '击杀回甲回能量，并短暂指引最近敌人' }
};

// Fix typo in energy_shield description cleanly right away
ACTIVE_CHIPS.energy_shield.description = '展开 450 耐久六边形防弹光盾掩体';

export type AnomalyType = 'NONE' | 'LOW_GRAVITY' | 'EMP_SILENCE' | 'LOOT_RIFT';

export const ANOMALY_META: Record<AnomalyType, { name: string; color: string; description: string }> = {
  NONE: { name: '正常', color: '#94a3b8', description: '' },
  LOW_GRAVITY: { name: '低重力跃迁场', color: '#38bdf8', description: '区域重力降至 40%，跳跃翻倍、抛雷超远！' },
  EMP_SILENCE: { name: 'EMP 电磁静默区', color: '#a855f7', description: '禁用主动芯片与电子瞄具，回归纯粹硬核枪战！' },
  LOOT_RIFT: { name: '高能物资裂隙', color: '#f59e0b', description: '空域能量涌动，中心涌现高阶三级套与稀有补给！' }
};
