export type MapId = 'emerald_isle' | 'crimson_mesa' | 'aurora_tundra' | 'training_range';

export interface POIConfig {
  name: string;
  x: number;
  z: number;
  radius: number;
  elevation: number;
  buildings: number;
  tier: 'low' | 'mid' | 'high';
}

export interface MapConfig {
  id: MapId;
  name: string;
  subtitle: string;
  size: number;
  halfSize: number;
  seed: number;
  isTrainingRange: boolean;
  waterLevel: number;
  hasFrozenLake?: boolean;
  lakeCenter?: { x: number; z: number; rx: number; rz: number };
  skyTopColor: string;
  skyHorizonColor: string;
  fogColor: string;
  fogNear: number;
  fogFar: number;
  sunColor: string;
  sunIntensity: number;
  groundColorLow: string;
  groundColorMid: string;
  groundColorHigh: string;
  cliffColor: string;
  treeColor: string;
  treeTrunkColor: string;
  heightScale: number;
  treeCount: number;
  rockCount: number;
  vehicleCount: number;
  aiCount: number;
  pois: POIConfig[];
  accentColor: string;
}

export const MAPS: Record<MapId, MapConfig> = {
  emerald_isle: {
    id: 'emerald_isle',
    name: '翡翠海岛',
    subtitle: '3.6km超大岛屿 · 18大城区 · 80人空降 · 动态天气 · 多层建筑',
    size: 3600,
    halfSize: 1800,
    seed: 10247,
    isTrainingRange: false,
    waterLevel: -3.2,
    skyTopColor: '#1d4ed8',
    skyHorizonColor: '#bae6fd',
    fogColor: '#cce8f6',
    fogNear: 380,
    fogFar: 1380,
    sunColor: '#fff7ed',
    sunIntensity: 1.55,
    groundColorLow: '#d4be86',
    groundColorMid: '#5c8c4a',
    groundColorHigh: '#708a5a',
    cliffColor: '#6b7280',
    treeColor: '#2d6127',
    treeTrunkColor: '#5c4033',
    heightScale: 38,
    treeCount: 2200,
    rockCount: 780,
    vehicleCount: 92,
    aiCount: 79,
    accentColor: '#22c55e',
    pois: [
      { name: '中央大城', x: 0, z: -80, radius: 145, elevation: 6, buildings: 10, tier: 'high' },
      { name: '南境军事基地', x: 680, z: 980, radius: 165, elevation: 8, buildings: 12, tier: 'high' },
      { name: '西港集装箱', x: -1080, z: 620, radius: 155, elevation: 2, buildings: 10, tier: 'high' },
      { name: '核电工业园', x: 1120, z: -120, radius: 150, elevation: 7, buildings: 10, tier: 'high' },
      { name: '北峰雷达站', x: -240, z: -1150, radius: 130, elevation: 24, buildings: 8, tier: 'high' },
      { name: 'P城交叉口', x: -560, z: -260, radius: 120, elevation: 9, buildings: 8, tier: 'mid' },
      { name: '学校体育馆', x: 460, z: -480, radius: 125, elevation: 11, buildings: 8, tier: 'high' },
      { name: '东岸港口', x: 1080, z: 540, radius: 130, elevation: 3, buildings: 8, tier: 'mid' },
      { name: '西郊农场群', x: -1140, z: -380, radius: 115, elevation: 10, buildings: 7, tier: 'mid' },
      { name: '北境小镇', x: 520, z: -1180, radius: 120, elevation: 12, buildings: 7, tier: 'mid' },
      { name: '靶场村落', x: -820, z: -960, radius: 110, elevation: 14, buildings: 6, tier: 'mid' },
      { name: '南岸渔村', x: -420, z: 1040, radius: 110, elevation: 3, buildings: 7, tier: 'mid' },
      { name: '河畔加油站', x: 180, z: 380, radius: 90, elevation: 4, buildings: 5, tier: 'mid' },
      { name: '迷雾森林营', x: -780, z: 160, radius: 95, elevation: 12, buildings: 5, tier: 'low' },
      { name: '东山瞭望台', x: 860, z: -720, radius: 95, elevation: 19, buildings: 6, tier: 'mid' },
      { name: '铁桥检查站', x: -190, z: 680, radius: 88, elevation: 4, buildings: 5, tier: 'low' },
      { name: '西北灯塔', x: -1350, z: -1050, radius: 95, elevation: 15, buildings: 5, tier: 'low' },
      { name: '东南机场', x: 1260, z: 1120, radius: 135, elevation: 5, buildings: 8, tier: 'high' }
    ]
  },
  crimson_mesa: {
    id: 'crimson_mesa',
    name: '赤沙峡谷',
    subtitle: '3.6km红岩荒漠 · 油田高架 · 80人远距狙战 · 动态沙暴',
    size: 3600,
    halfSize: 1800,
    seed: 88321,
    isTrainingRange: false,
    waterLevel: -99,
    skyTopColor: '#9a3412',
    skyHorizonColor: '#fed7aa',
    fogColor: '#eac4a0',
    fogNear: 380,
    fogFar: 1350,
    sunColor: '#ffedd5',
    sunIntensity: 1.65,
    groundColorLow: '#d9ab7a',
    groundColorMid: '#c47f4d',
    groundColorHigh: '#9c4c2f',
    cliffColor: '#7c2d12',
    treeColor: '#5f6f3e',
    treeTrunkColor: '#6b4c35',
    heightScale: 48,
    treeCount: 960,
    rockCount: 1080,
    vehicleCount: 96,
    aiCount: 79,
    accentColor: '#f97316',
    pois: [
      { name: '狮城核心', x: 60, z: 100, radius: 160, elevation: 8, buildings: 11, tier: 'high' },
      { name: '大油田平台', x: -720, z: -640, radius: 155, elevation: 10, buildings: 10, tier: 'high' },
      { name: '红岩采石场', x: 880, z: -720, radius: 150, elevation: 26, buildings: 9, tier: 'high' },
      { name: '废弃机场', x: -960, z: 860, radius: 160, elevation: 7, buildings: 10, tier: 'high' },
      { name: '绿洲庄园', x: 1020, z: 760, radius: 140, elevation: 3, buildings: 9, tier: 'high' },
      { name: '高速公路镇', x: -480, z: 0, radius: 120, elevation: 7, buildings: 8, tier: 'mid' },
      { name: '东境炼厂', x: 680, z: -60, radius: 125, elevation: 9, buildings: 8, tier: 'mid' },
      { name: '北谷小镇', x: 40, z: -1020, radius: 125, elevation: 18, buildings: 8, tier: 'mid' },
      { name: '南境兵站', x: -120, z: 1060, radius: 130, elevation: 12, buildings: 8, tier: 'high' },
      { name: '峡谷哨所', x: -1160, z: 80, radius: 105, elevation: 16, buildings: 6, tier: 'mid' },
      { name: '风蚀矿场', x: 1180, z: -480, radius: 110, elevation: 22, buildings: 6, tier: 'mid' },
      { name: '西部牧场', x: -1180, z: -980, radius: 110, elevation: 14, buildings: 6, tier: 'low' },
      { name: '太阳神庙', x: 520, z: 1140, radius: 115, elevation: 16, buildings: 7, tier: 'mid' },
      { name: '断崖营地', x: -480, z: -1240, radius: 100, elevation: 28, buildings: 6, tier: 'mid' },
      { name: '红土仓库', x: 420, z: -560, radius: 95, elevation: 14, buildings: 5, tier: 'low' },
      { name: '沙暴驿站', x: -560, z: 540, radius: 95, elevation: 8, buildings: 5, tier: 'low' },
      { name: '东部油库', x: 1240, z: 260, radius: 105, elevation: 6, buildings: 6, tier: 'mid' },
      { name: '北峰雷达', x: 760, z: -1280, radius: 110, elevation: 30, buildings: 6, tier: 'high' }
    ]
  },
  aurora_tundra: {
    id: 'aurora_tundra',
    name: '极光冻原',
    subtitle: '3.6km雪原冰湖 · 科研基地 · 80人低摩擦漂移 · 动态暴雪',
    size: 3600,
    halfSize: 1800,
    seed: 55193,
    isTrainingRange: false,
    waterLevel: -99,
    hasFrozenLake: true,
    lakeCenter: { x: 0, z: 40, rx: 380, rz: 280 },
    skyTopColor: '#0f172a',
    skyHorizonColor: '#67e8f9',
    fogColor: '#cbd5e1',
    fogNear: 360,
    fogFar: 1320,
    sunColor: '#e0f2fe',
    sunIntensity: 1.45,
    groundColorLow: '#93c5fd',
    groundColorMid: '#e2e8f0',
    groundColorHigh: '#f8fafc',
    cliffColor: '#475569',
    treeColor: '#1e3a34',
    treeTrunkColor: '#3f2e21',
    heightScale: 44,
    treeCount: 1950,
    rockCount: 880,
    vehicleCount: 90,
    aiCount: 79,
    accentColor: '#38bdf8',
    pois: [
      { name: '极光主控区', x: 640, z: -720, radius: 160, elevation: 14, buildings: 11, tier: 'high' },
      { name: '冰湖科研站', x: -640, z: 60, radius: 150, elevation: 6, buildings: 10, tier: 'high' },
      { name: '重工冰港', x: 860, z: 740, radius: 155, elevation: 7, buildings: 10, tier: 'high' },
      { name: '雪域城堡', x: -120, z: -860, radius: 140, elevation: 22, buildings: 9, tier: 'high' },
      { name: '冻原航天城', x: -940, z: 880, radius: 155, elevation: 8, buildings: 10, tier: 'high' },
      { name: '雪松滑雪镇', x: -860, z: -680, radius: 125, elevation: 18, buildings: 8, tier: 'mid' },
      { name: '冰封大桥镇', x: 640, z: 80, radius: 120, elevation: 6, buildings: 7, tier: 'mid' },
      { name: '南山补给站', x: -160, z: 980, radius: 120, elevation: 10, buildings: 7, tier: 'mid' },
      { name: '极地雷达塔', x: 1180, z: -260, radius: 110, elevation: 24, buildings: 6, tier: 'mid' },
      { name: '冰川矿场', x: 240, z: -1260, radius: 115, elevation: 26, buildings: 7, tier: 'high' },
      { name: '林场锯木厂', x: -1240, z: -280, radius: 110, elevation: 12, buildings: 6, tier: 'low' },
      { name: '湖心冰堡', x: 0, z: 40, radius: 95, elevation: 1.5, buildings: 5, tier: 'high' },
      { name: '西北哨所', x: -1240, z: -1120, radius: 105, elevation: 20, buildings: 6, tier: 'mid' },
      { name: '东南港口', x: 1260, z: 1120, radius: 120, elevation: 4, buildings: 7, tier: 'mid' },
      { name: '白桦村', x: 420, z: 1180, radius: 105, elevation: 8, buildings: 6, tier: 'low' },
      { name: '北境军库', x: 1120, z: -1080, radius: 115, elevation: 16, buildings: 7, tier: 'high' },
      { name: '寒风驿站', x: -520, z: 540, radius: 95, elevation: 5, buildings: 5, tier: 'low' },
      { name: '雪岭观察站', x: -540, z: -1220, radius: 100, elevation: 28, buildings: 6, tier: 'mid' }
    ]
  },
  training_range: {
    id: 'training_range',
    name: '战术训练靶场',
    subtitle: '全品类武器与配件自动补货 · 护甲假人靶场 · 25-300m 弹道标尺',
    size: 640,
    halfSize: 320,
    seed: 7777,
    isTrainingRange: true,
    waterLevel: -99,
    skyTopColor: '#1d4ed8',
    skyHorizonColor: '#dbeafe',
    fogColor: '#dbeafe',
    fogNear: 360,
    fogFar: 900,
    sunColor: '#fffbeb',
    sunIntensity: 1.6,
    groundColorLow: '#64748b',
    groundColorMid: '#6b8e5e',
    groundColorHigh: '#7c8f73',
    cliffColor: '#475569',
    treeColor: '#2f5d30',
    treeTrunkColor: '#5c4033',
    heightScale: 6,
    treeCount: 120,
    rockCount: 38,
    vehicleCount: 6,
    aiCount: 0,
    accentColor: '#eab308',
    pois: [
      { name: '全武器/配件台', x: 0, z: 10, radius: 42, elevation: 0, buildings: 0, tier: 'high' },
      { name: 'Lv1-3假人测伤区', x: 0, z: -35, radius: 22, elevation: 0, buildings: 0, tier: 'high' },
      { name: 'CQB攻楼攀爬区', x: -58, z: 18, radius: 34, elevation: 0, buildings: 0, tier: 'mid' },
      { name: '载具试驾赛道', x: 78, z: 12, radius: 52, elevation: 0, buildings: 0, tier: 'mid' }
    ]
  }
};

export const MAP_LIST: MapConfig[] = [
  MAPS.emerald_isle,
  MAPS.crimson_mesa,
  MAPS.aurora_tundra,
  MAPS.training_range
];
