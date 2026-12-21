export type KeyAction =
  | 'moveForward'
  | 'moveBack'
  | 'moveLeft'
  | 'moveRight'
  | 'sprint'
  | 'jumpVault'
  | 'crouch'
  | 'prone'
  | 'leanLeft'
  | 'leanRight'
  | 'ads'
  | 'shoulderAim'
  | 'fire'
  | 'reloadOrPin'
  | 'toggleCamera'
  | 'freeLook'
  | 'slotPrimary'
  | 'slotSecondary'
  | 'slotUnarmed'
  | 'slotMed'
  | 'throwableWheel'
  | 'slotUtility'
  | 'activeChip'
  | 'interact'
  | 'fireMode'
  | 'inventory'
  | 'map'
  | 'cheatMenu'
  | 'pause';

export const ACTION_LABELS: Record<KeyAction, string> = {
  moveForward: '前进',
  moveBack: '后退',
  moveLeft: '向左移动',
  moveRight: '向右移动',
  sprint: '冲刺 / 屏息',
  jumpVault: '跳跃 / 攀爬翻越',
  crouch: '蹲下 (切换)',
  prone: '卧倒 (切换)',
  leanLeft: '左探头 (QE Peak)',
  leanRight: '右探头 (QE Peak)',
  ads: '开镜瞄准 (ADS)',
  shoulderAim: '肩射 (Hold)',
  fire: '开火 / 扔雷',
  reloadOrPin: '换弹 / 手雷拉环5秒',
  toggleCamera: '切换 FPP / TPP',
  freeLook: '自由视角 (按住环顾四周)',
  slotPrimary: '主武器',
  slotSecondary: '副武器',
  slotUnarmed: '空手收枪',
  slotMed: '医疗与饮料 (按4/轮盘)',
  throwableWheel: '投掷物轮盘',
  slotUtility: '辅助物品 (修甲仪)',
  activeChip: '主动战术芯片',
  interact: '互动 / 拾取 / 载具 / 跳伞',
  fireMode: '切换开火模式 / 射速',
  inventory: '背包与配件',
  map: '战术大地图',
  cheatMenu: '作弊沙盒控制台',
  pause: '暂停 / 设置'
};

export const DEFAULT_KEYBINDS: Record<KeyAction, string> = {
  moveForward: 'KeyW',
  moveBack: 'KeyS',
  moveLeft: 'KeyA',
  moveRight: 'KeyD',
  sprint: 'ShiftLeft',
  jumpVault: 'Space',
  crouch: 'KeyC',
  prone: 'KeyZ',
  leanLeft: 'KeyQ',
  leanRight: 'KeyE',
  ads: 'Mouse2',
  shoulderAim: 'ControlLeft',
  fire: 'Mouse0',
  reloadOrPin: 'KeyR',
  toggleCamera: 'KeyV',
  freeLook: 'AltLeft',
  slotPrimary: 'Digit1',
  slotSecondary: 'Digit2',
  slotUnarmed: 'Digit3',
  slotMed: 'Digit4',
  throwableWheel: 'KeyG',
  slotUtility: 'KeyX',
  activeChip: 'KeyT',
  interact: 'KeyF',
  fireMode: 'KeyB',
  inventory: 'Tab',
  map: 'KeyM',
  cheatMenu: 'F9',
  pause: 'Escape'
};

export interface GameSettings {
  mouseSensitivity: number;
  adsSensitivity: number;
  fov: number;
  leanToggle: boolean;
  sprintToggle: boolean;
  rightClickMapTeleport: boolean;
  volume: number;
}

export const DEFAULT_SETTINGS: GameSettings = {
  mouseSensitivity: 1.0,
  adsSensitivity: 0.72,
  fov: 76,
  leanToggle: false, // Default HOLD per user spec!
  sprintToggle: true, // Default TOGGLE (tap Shift once to sprint) per user request!
  rightClickMapTeleport: true,
  volume: 0.65
};

export function formatCodeLabel(code: string): string {
  if (code === 'Mouse0') return '鼠标左键';
  if (code === 'Mouse1') return '鼠标中键';
  if (code === 'Mouse2') return '鼠标右键';
  if (code === 'ControlLeft') return 'Left Ctrl';
  if (code === 'ControlRight') return 'Right Ctrl';
  if (code === 'ShiftLeft') return 'Left Shift';
  if (code === 'ShiftRight') return 'Right Shift';
  if (code === 'AltLeft') return 'Left Alt';
  if (code === 'AltRight') return 'Right Alt';
  if (code === 'Space') return 'Space';
  if (code === 'Escape') return 'Esc';
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  return code;
}

export class KeybindManager {
  public binds: Record<KeyAction, string> = { ...DEFAULT_KEYBINDS };
  public settings: GameSettings = { ...DEFAULT_SETTINGS };

  constructor() {
    this.load();
  }

  public load(): void {
    try {
      const b = localStorage.getItem('pz_keybinds_v1');
      if (b) this.binds = { ...DEFAULT_KEYBINDS, ...JSON.parse(b) };
      const s = localStorage.getItem('pz_settings_v1');
      if (s) this.settings = { ...DEFAULT_SETTINGS, ...JSON.parse(s) };
    } catch {
      // ignore storage errors
    }
  }

  public save(): void {
    try {
      localStorage.setItem('pz_keybinds_v1', JSON.stringify(this.binds));
      localStorage.setItem('pz_settings_v1', JSON.stringify(this.settings));
    } catch {
      // ignore
    }
  }

  public setBind(action: KeyAction, code: string): void {
    this.binds[action] = code;
    this.save();
  }

  public resetDefaults(): void {
    this.binds = { ...DEFAULT_KEYBINDS };
    this.settings = { ...DEFAULT_SETTINGS };
    this.save();
  }

  public matches(action: KeyAction, code: string): boolean {
    if (action === 'cheatMenu' && code === 'Backquote') return true;
    return this.binds[action] === code;
  }

  public async requestFullscreenWithLock(): Promise<void> {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      }
      const nav = navigator as Navigator & { keyboard?: { lock?: (codes: string[]) => Promise<void> } };
      if (nav.keyboard?.lock) {
        await nav.keyboard.lock(['ControlLeft', 'AltLeft', 'KeyW', 'Tab', 'Escape']);
      }
    } catch {
      // gracefully ignore if unsupported
    }
  }
}
