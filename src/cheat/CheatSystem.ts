import { AnomalyType } from '../data/items';
import { WeatherType } from '../world/WeatherSystem';

export interface CheatState {
  godMode: boolean;
  infiniteAmmo: boolean;
  noRecoil: boolean;
  oneShotKill: boolean;
  aimbot: boolean;
  unlimitedBoostAndCooldown: boolean;
  noclipFly: boolean;
  speedMult: number;
  jumpMult: number;
  espEnemies: boolean;
  espLootAndVehicles: boolean;
  freezeAI: boolean;
  zonePaused: boolean;
}

export class CheatSystem {
  public state: CheatState = {
    godMode: false,
    infiniteAmmo: false,
    noRecoil: false,
    oneShotKill: false,
    aimbot: false,
    unlimitedBoostAndCooldown: false,
    noclipFly: false,
    speedMult: 1.0,
    jumpMult: 1.0,
    espEnemies: false,
    espLootAndVehicles: false,
    freezeAI: false,
    zonePaused: false
  };

  public isOpen = false;

  // Callbacks wired by GameEngine
  public onTeleportCrosshair?: () => void;
  public onSpawnWeapon?: (weaponId: string) => void;
  public onGiveFullLv3?: () => void;
  public onEquipActiveChip?: (chipId: string) => void;
  public onEquipPassiveChip?: (chipId: string) => void;
  public onCallAirdrop?: () => void;
  public onForceShrinkZone?: () => void;
  public onToggleZonePause?: (paused: boolean) => void;
  public onToggleFreezeAI?: (frozen: boolean) => void;
  public onKillAllAI?: () => void;
  public onTriggerAnomaly?: (type: AnomalyType) => void;
  public onSetWeather?: (type: WeatherType) => void;
  public onHealFull?: () => void;
}
