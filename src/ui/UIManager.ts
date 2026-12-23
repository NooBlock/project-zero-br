import { GameEngine, MAP_LIST } from '../game/GameEngine';
import { AMMO_DISPLAY, AmmoType, WEAPON_LIST, WEAPONS } from '../data/weapons';
import { clampMapViewport, computeCompassMarkerOffset, mapCanvasToWorld, worldToMapCanvas } from '../core/MapCompassUtils';
import {
  ACTIVE_CHIPS,
  ActiveChipId,
  ANOMALY_META,
  AnomalyType,
  AttachmentKind,
  GRIPS,
  MAGS,
  MEDS,
  MedId,
  MUZZLES,
  PASSIVE_CHIPS,
  PassiveChipId,
  SCOPES,
  THROWABLES,
  ThrowableId,
  UTILITIES,
  UtilityId
} from '../data/items';
import { ACTION_LABELS, formatCodeLabel, KeyAction } from '../input/KeybindManager';
import { AIDifficulty } from '../core/types';
import { getItemSvgIcon } from '../render/AssetLibrary';
import { WEATHER_LIST, WEATHER_SPECS, WeatherType } from '../world/WeatherSystem';

interface DragPayload {
  source: 'ground' | 'container' | 'spare' | 'equipped' | 'weaponSlot' | 'gearSlot' | 'stack';
  kind: string;
  id?: string;
  containerId?: string;
  subId?: string;
  slot?: 'primary' | 'secondary';
  gearSlot?: 'helmet' | 'vest' | 'backpack';
  stackKey?: string;
  stackQty?: number;
}

type PauseTab = 'settings' | 'codex';
type CodexCat = 'weapons' | 'attachments' | 'armor' | 'meds' | 'throwables' | 'chips';

export class UIManager {
  private engine: GameEngine;
  private root: HTMLElement;
  private hudTimer = 0;
  private lastModalKey = '';
  private isDragging = false;
  private currentDrag: DragPayload | null = null;

  private hudLayer!: HTMLDivElement;
  private modalLayer!: HTMLDivElement;
  private minimapCanvas: HTMLCanvasElement | null = null;
  private fullmapCanvas: HTMLCanvasElement | null = null;
  private topoCanvas: HTMLCanvasElement | null = null;
  private topoMapKey = '';
  private rebindingAction: KeyAction | null = null;
  private pauseTab: PauseTab = 'settings';
  private codexCat: CodexCat = 'weapons';
  private wheelMouseHandler: ((ev: MouseEvent) => void) | null = null;
  private mapZoom = 1;
  private mapCenterX = 0;
  private mapCenterZ = 0;
  private mapWindowCleanup: (() => void) | null = null;
  private lastMapId = '';

  constructor(engine: GameEngine, root: HTMLElement) {
    this.engine = engine;
    this.root = root;

    this.hudLayer = document.createElement('div');
    this.modalLayer = document.createElement('div');
    this.root.appendChild(this.hudLayer);
    this.root.appendChild(this.modalLayer);

    this.engine.onUIUpdate = () => this.tick();
    this.renderModalState(true);
  }

  private getModalKey(): string {
    const e = this.engine;
    const invKey = e.inventoryOpen
      ? [
          e.inventory.primary?.weaponId, e.inventory.primary?.attachments.scope, e.inventory.primary?.attachments.muzzle, e.inventory.primary?.attachments.grip, e.inventory.primary?.attachments.mag,
          e.inventory.secondary?.weaponId, e.inventory.secondary?.attachments.scope, e.inventory.secondary?.attachments.muzzle, e.inventory.secondary?.attachments.grip, e.inventory.secondary?.attachments.mag,
          e.inventory.spareScopes.join(','), e.inventory.spareMuzzles.join(','), e.inventory.spareGrips.join(','), e.inventory.spareMags.join(','),
          e.getVicinityLoot(5.5).map(l => l.id).join(','),
          e.getNearbyContainers().map(c => c.id + (c.contents?.length ?? 0)).join(',')
        ].join('|')
      : '';
    return [
      e.phase,
      e.selectedMapId,
      e.difficulty,
      e.inventoryOpen,
      invKey,
      e.mapOpen,
      e.pauseOpen,
      this.pauseTab,
      this.codexCat,
      e.cheat.isOpen,
      e.wheelMode,
      e.weather.getActiveWeather(),
      this.rebindingAction ?? '',
      JSON.stringify(e.cheat.state)
    ].join('||');
  }

  public tick(): void {
    if (!this.isDragging) {
      const key = this.getModalKey();
      if (key !== this.lastModalKey) {
        this.renderModalState(false);
      }
    }

    const now = performance.now();
    if (now - this.hudTimer >= 50) {
      this.hudTimer = now;
      if (this.engine.phase === 'playing' || this.engine.phase === 'plane') {
        this.renderHUD();
        this.drawMinimap();
      } else {
        this.hudLayer.innerHTML = '';
        this.minimapCanvas = null;
      }
      if (this.engine.mapOpen && this.fullmapCanvas) {
        this.drawFullMap();
      }
    }
  }

  private renderModalState(force: boolean): void {
    const key = this.getModalKey();
    if (!force && key === this.lastModalKey) return;
    this.lastModalKey = key;

    const e = this.engine;
    this.fullmapCanvas = null;
    if (this.mapWindowCleanup) {
      this.mapWindowCleanup();
      this.mapWindowCleanup = null;
    }
    this.detachWheelMouseListener();

    if (e.phase === 'lobby') { this.renderLobby(); return; }
    if (e.phase === 'ended') { this.renderEnded(); return; }
    if (e.pauseOpen) { this.renderPauseSettings(); return; }
    if (e.cheat.isOpen) { this.renderCheatDrawer(); return; }
    if (e.inventoryOpen) { this.renderInventory(); return; }
    if (e.mapOpen) { this.renderFullMapModal(); return; }
    if (e.wheelMode !== 'none') { this.renderWheel(e.wheelMode); return; }
    this.modalLayer.innerHTML = '';
  }

  private renderLobby(): void {
    const e = this.engine;
    const diffs: { id: AIDifficulty; label: string }[] = [
      { id: 'rookie', label: '新手' }, { id: 'standard', label: '标准' },
      { id: 'veteran', label: '老兵' }, { id: 'nightmare', label: '地狱' }
    ];

    this.modalLayer.innerHTML = `
      <div class="lobby">
        <div class="lobby-header">
          <div>
            <div class="brand-title">绝境零点 · PROJECT ZERO</div>
            <div class="brand-sub">3.6km开放战场 · 80人同步空降 · 动态天气 · 多层建筑战术攻防</div>
          </div>
          <div style="display:flex;gap:10px;">
            <button class="btn" id="btn-fullscreen">全屏锁定快捷键</button>
          </div>
        </div>

        <div class="lobby-grid">
          <div class="panel">
            <h3 style="margin-bottom:12px;color:#fbbf24;">选择战场地图</h3>
            <div class="map-cards">
              ${MAP_LIST.map(m => `
                <div class="map-card ${e.selectedMapId === m.id ? 'selected' : ''}" data-map="${m.id}" style="border-top:3px solid ${m.accentColor}">
                  <span class="badge">${m.isTrainingRange ? '靶场测试 · 自动补货' : `${m.size}m × ${m.size}m · ${m.aiCount + 1}人`}</span>
                  <h3>${m.name}</h3>
                  <p>${m.subtitle}</p>
                </div>
              `).join('')}
            </div>
          </div>

          <div class="panel" style="display:flex;flex-direction:column;justify-content:space-between;">
            <div>
              <h3 style="color:#38bdf8;">AI 战术难度</h3>
              <div class="diff-row">
                ${diffs.map(d => `<button class="btn ${e.difficulty === d.id ? 'active' : ''}" data-diff="${d.id}">${d.label}</button>`).join('')}
              </div>

              <h3 style="color:#fbbf24;font-size:14px;margin-top:6px;">核心操作速览（Esc 设置可改绑 & 切奔跑/探头模式）</h3>
              <div class="controls-grid">
                <div><span class="key-chip">右键长按</span> 开镜 ADS (镂空红点/密位镜)</div>
                <div><span class="key-chip">Ctrl</span> 肩射瞄准</div>
                <div><span class="key-chip">Shift</span> 奔跑 (默认按一次切换)</div>
                <div><span class="key-chip">Q/E</span> 左右探头 (默认按住)</div>
                <div><span class="key-chip">V</span> 第一/第三视角</div>
                <div><span class="key-chip">C</span>/<span class="key-chip">Z</span> 蹲 / 卧（切换）</div>
                <div><span class="key-chip">Space</span> 跳跃 / 攀爬翻越</div>
                <div><span class="key-chip">Tab</span> PUBG三栏拖拽背包</div>
                <div><span class="key-chip">G</span> 手雷 · <span class="key-chip">R</span> 5秒拉环</div>
                <div><span class="key-chip">4</span> 医疗 · <span class="key-chip">X</span> 修甲仪</div>
                <div><span class="key-chip">T</span> 主动战术芯片</div>
                <div><span class="key-chip">F9</span> / <span class="key-chip">\`</span> 全能作弊台</div>
              </div>
            </div>

            <div style="display:flex;gap:12px;margin-top:16px;">
              <button class="btn primary" style="flex:1;" id="btn-start">开始行动</button>
              <button class="btn" id="btn-quick-range">进入训练靶场</button>
            </div>
          </div>
        </div>

        <div style="font-size:12px;color:#64748b;display:flex;justify-content:space-between;">
          <span>16把独立建模武器 · 倍镜/枪口/握把/弹匣四槽配件 · 环形轮盘快捷使用</span>
          <span>18大城区 · 2–3层多窗建筑 · 动态天气影响视野与移速 · 第一人称载具驾驶</span>
        </div>
      </div>
    `;

    this.modalLayer.querySelectorAll('[data-map]').forEach(el => {
      el.addEventListener('click', () => { e.selectedMapId = el.getAttribute('data-map') as typeof e.selectedMapId; this.renderModalState(true); });
    });
    this.modalLayer.querySelectorAll('[data-diff]').forEach(el => {
      el.addEventListener('click', () => { e.difficulty = el.getAttribute('data-diff') as AIDifficulty; this.renderModalState(true); });
    });
    this.modalLayer.querySelector('#btn-start')?.addEventListener('click', () => e.startMatch(e.selectedMapId, e.difficulty));
    this.modalLayer.querySelector('#btn-quick-range')?.addEventListener('click', () => e.startMatch('training_range', e.difficulty));
    this.modalLayer.querySelector('#btn-fullscreen')?.addEventListener('click', () => void e.keybinds.requestFullscreenWithLock());
  }

  private renderScopeOverlay(info: { scopeId: string; empFlicker: boolean; currentZoom: number; minZoom?: number; maxZoom?: number }): string {
    const { scopeId, empFlicker, currentZoom, minZoom, maxZoom } = info;
    const flicker = empFlicker ? (Math.sin(performance.now() * 0.04) > 0 ? 0.15 : 1) : 1;
    const zoomBadge = minZoom !== undefined && maxZoom !== undefined
      ? `<div class="scope-zoom-badge">
           <span>${currentZoom.toFixed(1)}×</span>
           <div class="scope-zoom-track"><div class="scope-zoom-thumb" style="left:${((currentZoom - minZoom) / (maxZoom - minZoom)) * 100}%"></div></div>
           <span style="color:#94a3b8;font-size:10px">${minZoom}-${maxZoom}x 滚轮</span>
         </div>`
      : '';

    if (scopeId === 'scope2x') {
      return `
        <div class="scope-overlay scope2x">
          <svg width="260" height="260" viewBox="0 0 260 260" style="opacity:${flicker}">
            <circle cx="130" cy="130" r="118" fill="none" stroke="#09090b" stroke-width="10"/>
            <circle cx="130" cy="130" r="32" fill="none" stroke="#22c55e" stroke-width="1.8" stroke-dasharray="14 8"/>
            <circle cx="130" cy="130" r="2.2" fill="#22c55e"/>
            <line x1="130" y1="78" x2="130" y2="96" stroke="#22c55e" stroke-width="1.8"/>
            <line x1="130" y1="164" x2="130" y2="182" stroke="#22c55e" stroke-width="1.8"/>
            <line x1="78" y1="130" x2="96" y2="130" stroke="#22c55e" stroke-width="1.8"/>
            <line x1="164" y1="130" x2="182" y2="130" stroke="#22c55e" stroke-width="1.8"/>
          </svg>
        </div>
      `;
    }
    if (scopeId === 'scope4x') {
      return `
        <div class="scope-overlay">
          <svg width="520" height="520" viewBox="0 0 520 520">
            <circle cx="260" cy="260" r="245" fill="none" stroke="#09090b" stroke-width="18"/>
            <line x1="260" y1="268" x2="260" y2="495" stroke="rgba(0,0,0,0.9)" stroke-width="1.8"/>
            <line x1="18" y1="260" x2="210" y2="260" stroke="rgba(0,0,0,0.85)" stroke-width="1.5"/>
            <line x1="310" y1="260" x2="502" y2="260" stroke="rgba(0,0,0,0.85)" stroke-width="1.5"/>
            <path d="M251 268 L260 259 L269 268" fill="none" stroke="#ef4444" stroke-width="2.4"/>
            <line x1="246" y1="292" x2="274" y2="292" stroke="#000" stroke-width="1.8"/><text x="282" y="295" font-size="11" fill="#f8fafc">2</text>
            <line x1="248" y1="322" x2="272" y2="322" stroke="#000" stroke-width="1.8"/><text x="280" y="325" font-size="11" fill="#f8fafc">3</text>
            <line x1="250" y1="358" x2="270" y2="358" stroke="#000" stroke-width="1.8"/><text x="278" y="361" font-size="11" fill="#f8fafc">4</text>
          </svg>
        </div>
        ${zoomBadge}
      `;
    }
    if (scopeId === 'scope6x') {
      return `
        <div class="scope-overlay">
          <svg width="540" height="540" viewBox="0 0 540 540">
            <circle cx="270" cy="270" r="254" fill="none" stroke="#09090b" stroke-width="19"/>
            <line x1="18" y1="270" x2="522" y2="270" stroke="rgba(0,0,0,0.82)" stroke-width="1.3"/>
            <line x1="270" y1="18" x2="270" y2="522" stroke="rgba(0,0,0,0.82)" stroke-width="1.3"/>
            <circle cx="270" cy="270" r="18" fill="none" stroke="rgba(239,68,68,0.85)" stroke-width="1.4"/>
            <line x1="256" y1="305" x2="284" y2="305" stroke="#000" stroke-width="1.6"/>
            <line x1="259" y1="340" x2="281" y2="340" stroke="#000" stroke-width="1.6"/>
            <line x1="262" y1="375" x2="278" y2="375" stroke="#000" stroke-width="1.6"/>
            <circle cx="270" cy="270" r="2.1" fill="#ff1e38"/>
          </svg>
        </div>
        ${zoomBadge}
      `;
    }
    return `
      <div class="scope-overlay">
        <svg width="560" height="560" viewBox="0 0 560 560">
          <circle cx="280" cy="280" r="264" fill="none" stroke="#09090b" stroke-width="20"/>
          <line x1="20" y1="280" x2="540" y2="280" stroke="rgba(0,0,0,0.88)" stroke-width="1.4"/>
          <line x1="280" y1="20" x2="280" y2="540" stroke="rgba(0,0,0,0.88)" stroke-width="1.4"/>
          ${[1, 2, 3, 4, 5].map(i => `
            <circle cx="${280 + i * 28}" cy="280" r="2.0" fill="#000"/>
            <circle cx="${280 - i * 28}" cy="280" r="2.0" fill="#000"/>
            <circle cx="280" cy="${280 + i * 28}" r="2.0" fill="#000"/>
            <circle cx="280" cy="${280 - i * 28}" r="2.0" fill="#000"/>
          `).join('')}
          <circle cx="280" cy="280" r="2.2" fill="#ff1e38"/>
        </svg>
      </div>
      ${zoomBadge}
    `;
  }

  private renderHUD(): void {
    const e = this.engine;
    const inv = e.inventory;
    const zone = e.zone.getSnapshot();
    const bearing = (((-e.getCameraYaw() * 180) / Math.PI) % 360 + 360) % 360;
    const cardinal = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(bearing / 45) % 8];
    const aliveTotal = e.mapConfig.isTrainingRange ? 1 : e.ai.getAliveCount() + (e.playerAlive ? 1 : 0);

    const spreadPx = e.isAds ? 3 : e.isShoulder ? 9 : Math.min(34, 15 + Math.hypot(e.playerVel.x, e.playerVel.z) * 1.4 + e.recoilKick * 80);
    const scopeOverlay = e.getActiveScopeOverlay();
    const outsideBlue = !e.isFreefalling && !e.isParachuting && e.zone.isOutsideBlue(e.playerPos.x, e.playerPos.z);

    const floatHtml = e.floatingNumbers.map(f => {
      const p = e.projectToScreen(f.position);
      if (!p.visible) return '';
      return `<div class="floating-dmg" style="left:${p.x}px;top:${p.y}px;color:${f.color};opacity:${1 - f.age / f.maxAge}">${f.text}</div>`;
    }).join('');

    const anomalyMeta = e.innovation.anomaly.type !== 'NONE' ? ANOMALY_META[e.innovation.anomaly.type] : null;
    const inLowGrav = e.innovation.isInsideAnomaly(e.playerPos.x, e.playerPos.z, 'LOW_GRAVITY');
    const inEmp = e.innovation.isInsideAnomaly(e.playerPos.x, e.playerPos.z, 'EMP_SILENCE');
    const camoOn = e.innovation.camoActiveTimer > 0;
    const chipSpec = ACTIVE_CHIPS[inv.activeChip];
    const chipCd = e.innovation.chipCooldown;
    const showCheatPill = Object.values(e.cheat.state).some(v => v === true || (typeof v === 'number' && v > 1.01));

    const agl = Math.max(0, Math.round(e.playerPos.y - e.collision.getLandingSurfaceY(e.playerPos.x, e.playerPos.z, e.playerPos.y + 0.5)));
    const wSpec = e.weather.getActiveSpec();
    const wSpdPenalty = Math.round((1 - wSpec.sprintSpeedMult) * 100);
    const activeVeh = e.inVehicleId ? e.vehicles.vehicles.find(v => v.id === e.inVehicleId && v.alive) : null;
    const activeBuffs: string[] = [];
    if (camoOn) activeBuffs.push(`<div class="buff-pill">✦ 光学迷彩生效中 ${e.innovation.camoActiveTimer.toFixed(1)}s · 开火解除</div>`);

    let vehicleHudHtml = '';
    if (activeVeh) {
      const handling = e.vehicles.getHandlingMultipliers(activeVeh);
      const tyreCls = (hp: number, maxHp: number, popped: boolean) => popped || hp <= 0 ? 'tyre-bad' : hp / maxHp <= 0.6 ? 'tyre-warn' : 'tyre-good';
      const tyreHtml = activeVeh.type === 'jeep'
        ? `<div class="veh-chassis">
            <div class="tyre-dot ${tyreCls(activeVeh.tyres[0].hp, activeVeh.tyres[0].maxHp, activeVeh.tyres[0].popped)}" style="left:-7px;top:6px;" title="左前胎"></div>
            <div class="tyre-dot ${tyreCls(activeVeh.tyres[1].hp, activeVeh.tyres[1].maxHp, activeVeh.tyres[1].popped)}" style="right:-7px;top:6px;" title="右前胎"></div>
            <div class="tyre-dot ${tyreCls(activeVeh.tyres[2].hp, activeVeh.tyres[2].maxHp, activeVeh.tyres[2].popped)}" style="left:-7px;bottom:6px;" title="左后胎"></div>
            <div class="tyre-dot ${tyreCls(activeVeh.tyres[3].hp, activeVeh.tyres[3].maxHp, activeVeh.tyres[3].popped)}" style="right:-7px;bottom:6px;" title="右后胎"></div>
          </div>`
        : `<div class="veh-chassis bike">
            <div class="tyre-dot ${tyreCls(activeVeh.tyres[0].hp, activeVeh.tyres[0].maxHp, activeVeh.tyres[0].popped)}" style="left:5px;top:-4px;" title="前轮"></div>
            <div class="tyre-dot ${tyreCls(activeVeh.tyres[1].hp, activeVeh.tyres[1].maxHp, activeVeh.tyres[1].popped)}" style="left:5px;bottom:-4px;" title="后轮"></div>
          </div>`;
      const hpPct = Math.max(0, Math.min(100, (activeVeh.hp / Math.max(1, activeVeh.maxHp)) * 100));
      vehicleHudHtml = `
        <div class="vehicle-hud ${activeVeh.burning ? 'veh-burning' : ''}">
          ${tyreHtml}
          <div style="min-width:170px;">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:3px;">
              <b>${activeVeh.type === 'jeep' ? '越野吉普' : '高速摩托'} · ${Math.abs(Math.round(activeVeh.speed * 3.6))} km/h</b>
              <span style="color:#38bdf8">[V] ${e.cameraMode.toUpperCase()}</span>
            </div>
            <div class="bar-bg" style="height:8px;"><div class="bar-hp" style="width:${hpPct}%;background:${activeVeh.burning ? '#ef4444' : hpPct > 50 ? '#22c55e' : '#f59e0b'}"></div></div>
            <div style="display:flex;justify-content:space-between;margin-top:4px;font-size:10px;color:${activeVeh.burning ? '#fecaca' : '#cbd5e1'}">
              ${activeVeh.burning
                ? `<b>🔥 即将爆炸 ${Math.max(0, activeVeh.explodeTimer).toFixed(1)}s！按 F 跳车</b>`
                : `<span>耐久 ${Math.round(activeVeh.hp)}/${activeVeh.maxHp}</span>`}
              ${handling.poppedCount > 0 ? `<span style="color:#fb7185">爆胎×${handling.poppedCount} · 操控-${Math.round((1 - handling.steerMult) * 100)}%</span>` : '<span style="color:#4ade80">轮胎完好</span>'}
            </div>
          </div>
        </div>
      `;
    }
    if (e.isFreeLooking) activeBuffs.push(`<div class="buff-pill" style="border-color:#22d3ee;color:#a5f3fc">👁 自由视角 (${formatCodeLabel(e.keybinds.binds.freeLook)})</div>`);
    if (outsideBlue) activeBuffs.push(`<div class="buff-pill" style="border-color:#3b82f6;background:rgba(30,58,138,0.85);color:#bfdbfe">⚡ 你正处于毒圈外 (-${zone.dps} HP/s) · 请尽快进入安全区</div>`);
    if (e.inFireZone) activeBuffs.push(`<div class="buff-pill" style="border-color:#f97316;background:rgba(154,52,18,0.85);color:#fed7aa">🔥 处于燃烧区域！请尽快离开</div>`);
    if (e.innovation.radarActiveTimer > 0) activeBuffs.push(`<div class="buff-pill" style="border-color:#38bdf8;color:#bae6fd">◉ 脉冲雷达扫描中 ${e.innovation.radarActiveTimer.toFixed(1)}s</div>`);
    if (e.sprintToggled && e.keybinds.settings.sprintToggle) activeBuffs.push(`<div class="buff-pill" style="border-color:#fbbf24;color:#fef08a">⚡ 冲刺已开启</div>`);
    if (inLowGrav) activeBuffs.push(`<div class="buff-pill" style="border-color:#38bdf8">↑ 低重力场</div>`);
    if (inEmp) activeBuffs.push(`<div class="buff-pill" style="border-color:#a855f7">⚠ EMP静默区</div>`);

    const prevMap = this.minimapCanvas;

    const activeW = inv.getActiveWeapon();
    const isRedDotAds = e.isAds && activeW?.attachments.scope === 'reddot';
    const boltState = e.getBoltCycleState();

    const markerInfo = e.mapMarker ? computeCompassMarkerOffset(e.playerPos, e.getCameraYaw(), e.mapMarker) : null;
    const compassTicksHtml = (() => {
      const cardLabels: Record<number, string> = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
      const halfSpan = 75;
      const startDeg = Math.floor((bearing - halfSpan) / 15) * 15;
      const parts: string[] = [];
      for (let d = startDeg; d <= bearing + halfSpan; d += 15) {
        const rel = d - bearing;
        const pct = 50 + (rel / halfSpan) * 50;
        if (pct < 2 || pct > 98) continue;
        const norm = ((d % 360) + 360) % 360;
        const cName = cardLabels[norm];
        const isMajor = Boolean(cName);
        parts.push(`<div class="compass-tick ${isMajor ? 'major' : ''}" style="left:${pct.toFixed(1)}%"><span>${cName ?? norm}</span><i></i></div>`);
      }
      if (markerInfo) {
        const clamped = Math.max(-72, Math.min(72, markerInfo.relDeg));
        const pct = 50 + (clamped / halfSpan) * 50;
        const edge = markerInfo.relDeg < -72 ? '◀' : markerInfo.relDeg > 72 ? '▶' : '▼';
        parts.push(`<div class="compass-marker-pin" style="left:${pct.toFixed(1)}%" title="标点 ${Math.round(markerInfo.markerBearingDeg)}°">${edge}</div>`);
      }
      return parts.join('');
    })();

    this.hudLayer.innerHTML = `
      ${e.damageFlash > 0.02 ? `<div class="damage-vignette" style="opacity:${e.damageFlash}"></div>` : ''}
      ${outsideBlue ? `<div class="blue-vignette"></div>` : ''}
      ${camoOn ? `<div class="camo-vignette"></div>` : ''}
      ${e.innovation.camoDecloakFlash > 0.02 ? `<div class="decloak-flash" style="opacity:${e.innovation.camoDecloakFlash}"></div>` : ''}
      ${inLowGrav ? `<div class="lowgrav-vignette"></div>` : ''}
      ${inEmp ? `<div class="emp-vignette"></div>` : ''}
      ${e.flashBlindTimer > 0 ? `<div class="flash-overlay" style="opacity:${Math.min(0.95, e.flashBlindTimer * 0.45)}"></div>` : ''}
      ${scopeOverlay ? this.renderScopeOverlay(scopeOverlay) : ''}
      ${isRedDotAds ? `<div class="reddot-pinpoint"></div>` : ''}

      <div class="hud-stats">
        <div class="hud-stats-row">
          <div class="stat-pill"><span>存活</span><b>${aliveTotal}</b></div>
          <div class="stat-pill"><span>击杀</span><b style="color:#fb7185">${e.stats.kills}</b></div>
        </div>
        ${showCheatPill ? `<div class="stat-pill" style="border-color:#f43f5e;color:#fda4af;font-size:11px;padding:3px 8px;">⚡ 作弊模式启用</div>` : ''}
      </div>

      <div class="hud-top">
        <div class="compass">
          <div class="compass-tape">${compassTicksHtml}</div>
          <div class="compass-center-caret"></div>
          <div class="compass-readout">
            <span style="color:#94a3b8">${cardinal}</span>
            <span style="color:#fde047">${Math.round(bearing)}°</span>
            <span style="color:#38bdf8">${e.cameraMode.toUpperCase()}${activeVeh ? '·车' : ''}</span>
          </div>
        </div>
        ${markerInfo ? `<div class="compass-marker-pill">📍 标点 ${Math.round(markerInfo.markerBearingDeg)}° · ${markerInfo.distance >= 1000 ? `${(markerInfo.distance / 1000).toFixed(2)}km` : `${Math.round(markerInfo.distance)}m`}</div>` : ''}
        <div style="display:flex;gap:6px;align-items:center;margin-top:2px;">
          <div class="weather-pill" style="border-color:${wSpec.color};color:${wSpec.color}">
            <span>${wSpec.icon} ${wSpec.name}</span>
            ${wSpdPenalty > 0 ? `<span style="color:#fbbf24">移速-${wSpdPenalty}%</span>` : ''}
          </div>
          ${anomalyMeta ? `<div class="anomaly-banner" style="margin-top:0;border-color:${anomalyMeta.color};color:${anomalyMeta.color}">异象: ${anomalyMeta.name}</div>` : ''}
        </div>
      </div>

      <div class="kill-feed">
        ${e.killFeed.map(kf => `
          <div class="kf-row ${kf.isPlayerInvolved ? 'player' : ''}">
            <b>${kf.killerName}</b> <span style="color:#fde047">[${kf.weaponName}${kf.headshot ? ' 爆头' : ''}]</span> <b>${kf.victimName}</b>
          </div>
        `).join('')}
      </div>

      <div class="minimap-wrap" id="minimap-host"></div>
      <div class="zone-timer">
        ${zone.stage === 'disabled'
          ? '<span style="color:#eab308">训练靶场 · 无毒圈</span>'
          : `${zone.paused ? '⏸ ' : ''}第 ${zone.phase} 圈 · ${zone.stage === 'waiting' ? '等待' : '缩圈'} <b>${Math.ceil(zone.timer)}s</b>`}
      </div>

      ${(e.isFreefalling || e.isParachuting) ? `
        <div class="altimeter-box">
          <div style="font-size:10px;color:#94a3b8">${e.isParachuting ? '开伞' : '俯冲'}</div>
          <div style="font-size:20px;font-weight:900;color:#38bdf8">${agl}</div>
          <div style="font-size:10px;color:#94a3b8">米高度</div>
        </div>
      ` : ''}

      ${!scopeOverlay && e.phase === 'playing' && !e.isAds ? `
        <div class="crosshair">
          <div class="ch-dot"></div>
          <div class="ch-line" style="width:8px;height:2px;left:${spreadPx}px;top:-1px"></div>
          <div class="ch-line" style="width:8px;height:2px;right:${spreadPx}px;top:-1px"></div>
          <div class="ch-line" style="width:2px;height:8px;top:${spreadPx}px;left:-1px"></div>
          <div class="ch-line" style="width:2px;height:8px;bottom:${spreadPx}px;left:-1px"></div>
        </div>
      ` : ''}

      ${e.hitmarkerTimer > 0 ? `
        <div class="hitmarker">
          <svg viewBox="0 0 24 24" width="24" height="24">
            <path d="M4 4l5 5M20 4l-5 5M4 20l5-5M20 20l-5-5" stroke="${e.hitmarkerColor}" stroke-width="2.6" stroke-linecap="round"/>
          </svg>
        </div>
      ` : ''}

      ${e.throwables.isAiming ? `
        <div class="cook-timer">
          ${e.throwables.isCooked
            ? `已拉环! 剩余 ${Math.max(0, e.throwables.cookFuseRemaining).toFixed(2)}s`
            : `${e.throwables.lowThrow ? '低抛' : '高抛'} · 按 [R] 拉环5秒 (右键切抛法)`}
        </div>
      ` : ''}

      ${e.toastMessage && e.getToastRemaining() > 0 ? `<div class="toast-msg">${e.toastMessage}</div>` : ''}
      ${e.interactPrompt ? `<div class="prompt-box">${e.interactPrompt}</div>` : ''}
      ${e.channel ? `
        <div class="progress-bar-wrap">
          <div>${e.channel.label}</div>
          <div class="progress-bar"><div class="progress-fill" style="width:${Math.min(100, (e.channel.elapsed / e.channel.duration) * 100)}%"></div></div>
        </div>
      ` : ''}
      ${boltState ? `
        <div class="bolt-cycle-hud ${boltState.isRail ? 'rail' : ''}">
          <div style="display:flex;justify-content:space-between;align-items:center;font-size:11px;font-weight:700;">
            <span>${boltState.isRail ? '⚡' : '⚙'} ${boltState.label}</span>
            <span style="font-family:monospace;">${boltState.remaining.toFixed(1)}s</span>
          </div>
          <div class="bolt-cycle-bar"><div class="bolt-cycle-fill" style="width:${Math.round(boltState.progress * 100)}%"></div></div>
        </div>
      ` : ''}

      ${floatHtml}

      ${vehicleHudHtml}
      ${activeBuffs.length > 0 ? `<div class="buff-strip" style="${activeVeh ? 'bottom:170px' : ''}">${activeBuffs.join('')}</div>` : ''}

      ${!e.pointerLocked && !e.inventoryOpen && !e.mapOpen && !e.pauseOpen && !e.cheat.isOpen && e.wheelMode === 'none'
        ? `<div class="lock-hint" id="btn-relock" style="${activeVeh ? 'bottom:186px;' : ''}">点击画面锁定鼠标瞄准 · Tab 拖拽背包 · F9 作弊控制台</div>`
        : ''}

      <div class="hud-bottom">
        <div class="vitals-box">
          <div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:3px;">
            <span>HP <b>${Math.round(e.hp)}</b>${e.cheat.state.godMode ? ' <span style="color:#34d399">[无敌]</span>' : ''}</span>
            <span style="color:#94a3b8">${e.stance === 'prone' ? (activeW && (WEAPONS[activeW.weaponId].category === 'LMG' || activeW.weaponId === 'amr') ? '卧倒·脚架' : '卧倒') : e.stance === 'crouch' ? '蹲下' : '站立'} ${e.lean < -0.2 ? '◀探' : e.lean > 0.2 ? '探▶' : ''}</span>
          </div>
          <div class="bar-bg"><div class="bar-hp" style="width:${Math.max(0, (e.hp / e.maxHp) * 100)}%;background:${e.hp > 50 ? '#22c55e' : e.hp > 25 ? '#f59e0b' : '#ef4444'}"></div></div>
          <div class="bar-boost"><div style="width:${e.boost}%"></div></div>
          <div class="armor-row">
            <span>头 Lv${inv.helmet.tier} (${Math.round(inv.helmet.durability)})</span>
            <span>甲 Lv${inv.vest.tier} (${Math.round(inv.vest.durability)})</span>
            <span>包 Lv${inv.backpackTier}</span>
          </div>
        </div>

        <div class="slot-card ${inv.handSlot === 'primary' ? 'active' : ''}">
          <div class="sub">[1] 主武器</div>
          <div class="big">${inv.primary ? WEAPONS[inv.primary.weaponId].shortName : '空'}</div>
          <div class="sub">${inv.primary ? `${inv.primary.ammoInMag}/${inv.ammo[WEAPONS[inv.primary.weaponId].ammoType]} ${inv.primary.altRpmActive ? '990R' : inv.primary.fireMode}` : '-'}</div>
        </div>
        <div class="slot-card ${inv.handSlot === 'secondary' ? 'active' : ''}">
          <div class="sub">[2] 副武器</div>
          <div class="big">${inv.secondary ? WEAPONS[inv.secondary.weaponId].shortName : '空'}</div>
          <div class="sub">${inv.secondary ? `${inv.secondary.ammoInMag}/${inv.ammo[WEAPONS[inv.secondary.weaponId].ammoType]} ${inv.secondary.altRpmActive ? '990R' : inv.secondary.fireMode}` : '-'}</div>
        </div>
        <div class="slot-card ${inv.handSlot === 'unarmed' ? 'active' : ''}" style="min-width:60px">
          <div class="sub">[3]</div><div class="big">空手</div><div class="sub">+移速</div>
        </div>
        <div class="slot-card" style="min-width:70px">
          <div class="sub">[4] 医疗</div><div class="big">${MEDS[inv.selectedMed].shortName}</div><div class="sub">×${inv.meds[inv.selectedMed]}</div>
        </div>
        <div class="slot-card ${inv.handSlot === 'throwable' ? 'active' : ''}" style="min-width:70px">
          <div class="sub">[G] 投掷</div><div class="big">${THROWABLES[inv.selectedThrowable].shortName}</div><div class="sub">×${inv.throwables[inv.selectedThrowable]}</div>
        </div>
        <div class="slot-card" style="min-width:70px">
          <div class="sub">[X] 辅助</div><div class="big">${UTILITIES[inv.selectedUtility].shortName}</div><div class="sub">×${inv.utilities[inv.selectedUtility]}</div>
        </div>
        <div class="slot-card" style="min-width:80px;border-color:${chipCd > 0 ? '#64748b' : chipSpec.color}">
          <div class="sub">[T] 芯片</div><div class="big" style="color:${chipSpec.color}">${chipSpec.shortName}</div><div class="sub">${chipCd > 0 ? `${chipCd.toFixed(1)}s` : '就绪'}</div>
        </div>
      </div>
    `;

    const host = this.hudLayer.querySelector('#minimap-host');
    if (host) {
      if (!prevMap) {
        const c = document.createElement('canvas');
        c.width = 180; c.height = 180;
        this.minimapCanvas = c;
      }
      host.appendChild(this.minimapCanvas!);
    }
    this.hudLayer.querySelector('#btn-relock')?.addEventListener('click', () => e.requestPointerLock());
  }

  private ensureTopoMap(): HTMLCanvasElement {
    const e = this.engine;
    const key = `${e.mapConfig.id}|${e.mapConfig.seed}|${e.worldData.buildingsFootprints.length}`;
    if (this.topoCanvas && this.topoMapKey === key) return this.topoCanvas;

    const size = e.mapConfig.isTrainingRange ? 512 : 1024;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const img = ctx.createImageData(size, size);
    const half = e.mapConfig.halfSize;

    for (let py = 0; py < size; py++) {
      const wz = (py / (size - 1) * 2 - 1) * half;
      for (let px = 0; px < size; px++) {
        const wx = (px / (size - 1) * 2 - 1) * half;
        const [r, g, b] = e.terrain.getTerrainMapColor(wx, wz);
        const idx = (py * size + px) * 4;
        img.data[idx] = r;
        img.data[idx + 1] = g;
        img.data[idx + 2] = b;
        img.data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);

    // Draw exact building footprints onto map!
    for (const bf of e.worldData.buildingsFootprints) {
      const mx = ((bf.x + half) / (half * 2)) * size;
      const mz = ((bf.z + half) / (half * 2)) * size;
      const mw = Math.max(2, (bf.w / (half * 2)) * size);
      const md = Math.max(2, (bf.d / (half * 2)) * size);
      ctx.fillStyle = bf.color;
      ctx.strokeStyle = 'rgba(15,23,42,0.85)';
      ctx.lineWidth = 0.8;
      ctx.fillRect(mx - mw / 2, mz - md / 2, mw, md);
      ctx.strokeRect(mx - mw / 2, mz - md / 2, mw, md);
    }

    this.topoCanvas = canvas;
    this.topoMapKey = key;
    return canvas;
  }

  private drawMinimap(): void {
    const c = this.minimapCanvas;
    if (!c) return;
    const ctx = c.getContext('2d')!;
    const e = this.engine;
    const W = c.width; const H = c.height;
    const viewRange = e.mapConfig.isTrainingRange ? 150 : 420;
    const half = e.mapConfig.halfSize;

    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, W, H);

    // Sample cropped region of cached high-res terrain/roads/slope/buildings map!
    const topo = this.ensureTopoMap();
    const tw = topo.width;
    const sx = ((e.playerPos.x - viewRange + half) / (half * 2)) * tw;
    const sz = ((e.playerPos.z - viewRange + half) / (half * 2)) * tw;
    const sSize = ((viewRange * 2) / (half * 2)) * tw;
    ctx.drawImage(topo, sx, sz, sSize, sSize, 0, 0, W, H);

    const toM = (wx: number, wz: number) => ({
      x: W / 2 + ((wx - e.playerPos.x) / viewRange) * (W / 2),
      y: H / 2 + ((wz - e.playerPos.z) / viewRange) * (H / 2)
    });

    ctx.font = 'bold 9.5px system-ui'; ctx.textAlign = 'center';
    for (const p of e.mapConfig.pois) {
      const m = toM(p.x, p.z);
      if (m.x < -30 || m.x > W + 30 || m.y < -20 || m.y > H + 20) continue;
      ctx.fillStyle = 'rgba(0,0,0,0.65)'; ctx.fillText(p.name, m.x + 1, m.y + 4);
      ctx.fillStyle = 'rgba(255,255,255,0.92)'; ctx.fillText(p.name, m.x, m.y + 3);
    }

    if (e.innovation.anomaly.type !== 'NONE') {
      const am = toM(e.innovation.anomaly.x, e.innovation.anomaly.z);
      ctx.strokeStyle = ANOMALY_META[e.innovation.anomaly.type].color; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(am.x, am.y, (e.innovation.anomaly.radius / viewRange) * (W / 2), 0, Math.PI * 2); ctx.stroke();
    }

    if (e.zone.stage !== 'disabled') {
      const sm = toM(e.zone.safeX, e.zone.safeZ);
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(sm.x, sm.y, (e.zone.safeRadius / viewRange) * (W / 2), 0, Math.PI * 2); ctx.stroke();
      const bm = toM(e.zone.blueX, e.zone.blueZ);
      ctx.strokeStyle = '#3b82f6'; ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.arc(bm.x, bm.y, (e.zone.blueRadius / viewRange) * (W / 2), 0, Math.PI * 2); ctx.stroke();
    }

    for (const a of e.innovation.airdrops) {
      const am = toM(a.x, a.z); ctx.fillStyle = '#ef4444'; ctx.fillRect(am.x - 4, am.y - 4, 8, 8);
    }
    for (const g of e.recentGunshots) {
      const gm = toM(g.x, g.z); ctx.fillStyle = '#f97316'; ctx.beginPath(); ctx.arc(gm.x, gm.y, 3.5, 0, Math.PI * 2); ctx.fill();
    }
    if (e.cheat.state.espEnemies || e.innovation.radarActiveTimer > 0) {
      for (const a of e.ai.agents) {
        if (!a.alive || a.inPlane) continue;
        const am = toM(a.position.x, a.position.z); ctx.fillStyle = '#fb7185'; ctx.beginPath(); ctx.arc(am.x, am.y, 2.6, 0, Math.PI * 2); ctx.fill();
      }
    }
    if (e.mapMarker) {
      const mp = toM(e.mapMarker.x, e.mapMarker.z);
      const pad = 10;
      const inBounds = mp.x >= pad && mp.x <= W - pad && mp.y >= pad && mp.y <= H - pad;
      if (inBounds) {
        ctx.fillStyle = '#fbbf24';
        ctx.beginPath(); ctx.arc(mp.x, mp.y, 4.5, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#0f172a'; ctx.lineWidth = 1.5; ctx.stroke();
      } else {
        const ang = Math.atan2(mp.y - H / 2, mp.x - W / 2);
        const ex = Math.max(pad, Math.min(W - pad, W / 2 + Math.cos(ang) * (W / 2 - pad)));
        const ey = Math.max(pad, Math.min(H - pad, H / 2 + Math.sin(ang) * (H / 2 - pad)));
        ctx.save(); ctx.translate(ex, ey); ctx.rotate(ang + Math.PI / 2);
        ctx.fillStyle = '#fbbf24';
        ctx.beginPath(); ctx.moveTo(0, -6); ctx.lineTo(5, 4); ctx.lineTo(-5, 4); ctx.closePath(); ctx.fill();
        ctx.restore();
      }
    }
    const viewYawDiff = e.inVehicleId ? e.vehicleLookYawOffset : e.freeLookYawOffset;
    if (Math.abs(viewYawDiff) > 0.04) {
      ctx.save(); ctx.translate(W / 2, H / 2); ctx.rotate(-e.getCameraYaw());
      ctx.fillStyle = 'rgba(34, 211, 238, 0.28)';
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, 26, -Math.PI / 2 - 0.42, -Math.PI / 2 + 0.42); ctx.closePath(); ctx.fill();
      ctx.restore();
    }
    ctx.save(); ctx.translate(W / 2, H / 2); ctx.rotate(-e.yaw);
    ctx.fillStyle = '#fde047'; ctx.beginPath(); ctx.moveTo(0, -7); ctx.lineTo(5, 5); ctx.lineTo(0, 2); ctx.lineTo(-5, 5); ctx.closePath(); ctx.fill();
    ctx.restore();
  }

  private detachWheelMouseListener(): void {
    if (this.wheelMouseHandler) {
      window.removeEventListener('mousemove', this.wheelMouseHandler);
      this.wheelMouseHandler = null;
    }
  }

  private renderWheel(kind: 'throwable' | 'med' | 'utility'): void {
    const e = this.engine;
    type WheelEntry = { id: string; name: string; count: number; color: string; selected: boolean };
    let entries: WheelEntry[] = [];
    let title = '';
    let onPick: (id: string) => void = () => {};

    if (kind === 'throwable') {
      title = '投掷物 [G]';
      const list: ThrowableId[] = ['frag', 'smoke', 'flash', 'molotov'];
      entries = list.map(id => ({ id, name: THROWABLES[id].shortName, count: e.inventory.throwables[id], color: THROWABLES[id].color, selected: e.inventory.selectedThrowable === id }));
      onPick = (id) => e.selectThrowableAndEquip(id as ThrowableId);
    } else if (kind === 'med') {
      title = '医疗品 [4]';
      const list: MedId[] = ['bandage', 'first_aid', 'medkit', 'energy_drink', 'painkiller'];
      entries = list.map(id => ({ id, name: MEDS[id].shortName, count: e.inventory.meds[id], color: MEDS[id].color, selected: e.inventory.selectedMed === id }));
      onPick = (id) => e.selectMedAndUse(id as MedId);
    } else {
      title = '护甲辅助 [X]';
      const list: UtilityId[] = ['armor_repair', 'portable_plate'];
      entries = list.map(id => ({ id, name: UTILITIES[id].shortName, count: e.inventory.utilities[id], color: UTILITIES[id].color, selected: e.inventory.selectedUtility === id }));
      onPick = (id) => e.selectUtilityAndUse(id as UtilityId);
    }

    const cx = 160, cy = 160, rIn = 58, rOut = 148;
    const n = entries.length;
    const step = (Math.PI * 2) / n;
    const startOffset = -Math.PI / 2 - step / 2;

    const arcPath = (a0: number, a1: number): string => {
      const gap = 0.035;
      const s = a0 + gap;
      const t = a1 - gap;
      const large = t - s > Math.PI ? 1 : 0;
      const x1 = cx + Math.cos(s) * rOut, y1 = cy + Math.sin(s) * rOut;
      const x2 = cx + Math.cos(t) * rOut, y2 = cy + Math.sin(t) * rOut;
      const x3 = cx + Math.cos(t) * rIn, y3 = cy + Math.sin(t) * rIn;
      const x4 = cx + Math.cos(s) * rIn, y4 = cy + Math.sin(s) * rIn;
      return `M ${x1.toFixed(1)} ${y1.toFixed(1)} A ${rOut} ${rOut} 0 ${large} 1 ${x2.toFixed(1)} ${y2.toFixed(1)} L ${x3.toFixed(1)} ${y3.toFixed(1)} A ${rIn} ${rIn} 0 ${large} 0 ${x4.toFixed(1)} ${y4.toFixed(1)} Z`;
    };

    const slicesSvg = entries.map((item, idx) => {
      const a0 = startOffset + idx * step;
      const a1 = a0 + step;
      return `<path class="radial-slice ${item.count <= 0 ? 'empty' : ''} ${item.selected ? 'active' : ''}" data-idx="${idx}" data-pick="${item.id}" d="${arcPath(a0, a1)}" />`;
    }).join('');

    const labelsHtml = entries.map((item, idx) => {
      const midA = startOffset + (idx + 0.5) * step;
      const lr = (rIn + rOut) / 2;
      const lx = cx + Math.cos(midA) * lr;
      const ly = cy + Math.sin(midA) * lr;
      return `<div class="radial-label ${item.count <= 0 ? 'empty' : ''} ${item.selected ? 'active' : ''}" data-lbl-idx="${idx}" style="left:${lx}px;top:${ly}px">
        <div style="font-size:13px;color:${item.count > 0 ? item.color : '#64748b'}">${item.name}</div>
        <div style="font-size:11px;color:#cbd5e1">×${item.count}</div>
      </div>`;
    }).join('');

    const defaultIdx = Math.max(0, entries.findIndex(x => x.selected));
    e.wheelHoverId = entries[defaultIdx]?.id ?? null;

    this.modalLayer.innerHTML = `
      <div class="radial-wheel-backdrop">
        <div class="radial-wheel-wrap">
          <svg class="radial-wheel-svg" viewBox="0 0 320 320">${slicesSvg}</svg>
          ${labelsHtml}
          <div class="radial-hub" id="wheel-hub">
            <div style="font-size:10px;color:#94a3b8">${title}</div>
            <div style="font-size:15px;font-weight:900;color:#fbbf24;margin:2px 0;" id="hub-name">${entries[defaultIdx]?.name ?? ''}</div>
            <div style="font-size:10px;color:#38bdf8" id="hub-sub">松开立即使用</div>
          </div>
        </div>
      </div>
    `;

    const setHighlight = (idx: number) => {
      const item = entries[idx];
      if (!item) return;
      e.wheelHoverId = item.id;
      this.modalLayer.querySelectorAll('.radial-slice').forEach(el => {
        el.classList.toggle('active', Number(el.getAttribute('data-idx')) === idx);
      });
      this.modalLayer.querySelectorAll('.radial-label').forEach(el => {
        el.classList.toggle('active', Number(el.getAttribute('data-lbl-idx')) === idx);
      });
      const hn = this.modalLayer.querySelector('#hub-name');
      const hs = this.modalLayer.querySelector('#hub-sub');
      if (hn) hn.textContent = item.name;
      if (hs) hs.textContent = item.count > 0 ? `剩余 ×${item.count} · 松开使用` : '当前无库存';
    };

    this.modalLayer.querySelectorAll('[data-pick]').forEach(el => {
      el.addEventListener('click', () => {
        this.detachWheelMouseListener();
        onPick(el.getAttribute('data-pick')!);
      });
    });

    this.wheelMouseHandler = (ev: MouseEvent) => {
      const dx = ev.clientX - window.innerWidth / 2;
      const dy = ev.clientY - window.innerHeight / 2;
      if (Math.hypot(dx, dy) < 26) return;
      let ang = Math.atan2(dy, dx) - startOffset;
      while (ang < 0) ang += Math.PI * 2;
      while (ang >= Math.PI * 2) ang -= Math.PI * 2;
      const idx = Math.floor(ang / step) % n;
      setHighlight(idx);
    };
    window.addEventListener('mousemove', this.wheelMouseHandler);
  }

  /** PUBG-STYLE 3-COLUMN DRAG-AND-DROP TAB INVENTORY */
  private renderInventory(): void {
    const e = this.engine;
    const inv = e.inventory;
    const vicinity = e.getVicinityLoot(5.5);
    const containers = e.getNearbyContainers();

    const curW = inv.getCurrentWeight();
    const maxW = inv.getCapacity();
    const wPct = Math.min(100, (curW / Math.max(1, maxW)) * 100);
    const wColor = wPct > 88 ? '#ef4444' : wPct > 65 ? '#f59e0b' : '#22c55e';

    const renderWeaponCard = (slot: 'primary' | 'secondary') => {
      const w = inv[slot];
      if (!w) {
        return `<div class="weapon-drop-card" data-drop-weapon="${slot}">
          <div style="color:#64748b;font-size:12px;">${slot === 'primary' ? '主武器 [1]' : '副武器 [2]'}：空槽（拖入武器装备）</div>
        </div>`;
      }
      const spec = WEAPONS[w.weaponId];
      const scId = w.attachments.scope;
      const mzId = w.attachments.muzzle;
      const grId = w.attachments.grip;
      const mgId = w.attachments.mag;

      return `
        <div class="weapon-drop-card" draggable="true" data-drag-weapon-slot="${slot}" data-drop-weapon="${slot}">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <div style="display:flex;align-items:center;gap:8px;color:${spec.isAirdropOnly ? '#fb7185' : '#f8fafc'}">
              ${getItemSvgIcon('weapon')}
              <div><b>[${slot === 'primary' ? '1' : '2'}] ${spec.shortName}</b> <small class="ammo-tag" style="color:${AMMO_DISPLAY[spec.ammoType].color};border-color:${AMMO_DISPLAY[spec.ammoType].color}66">${spec.ammoType}</small></div>
            </div>
            <b style="color:${AMMO_DISPLAY[spec.ammoType].color}">${w.ammoInMag}/${inv.ammo[spec.ammoType]}</b>
          </div>
          <div class="att-slots">
            <div class="att-slot ${scId !== 'iron' ? 'filled' : ''}" draggable="${scId !== 'iron'}" data-eq-kind="scope" data-eq-slot="${slot}" data-eq-id="${scId}" data-drop-att="scope:${slot}">
              <span style="color:#38bdf8">${getItemSvgIcon('scope')}</span>
              <span>${SCOPES[scId].name}</span>
            </div>
            <div class="att-slot ${mzId !== 'none' ? 'filled' : ''}" draggable="${mzId !== 'none'}" data-eq-kind="muzzle" data-eq-slot="${slot}" data-eq-id="${mzId}" data-drop-att="muzzle:${slot}">
              <span style="color:#94a3b8">${getItemSvgIcon('muzzle')}</span>
              <span>${MUZZLES[mzId].name}</span>
            </div>
            <div class="att-slot ${grId !== 'none' ? 'filled' : ''}" draggable="${grId !== 'none'}" data-eq-kind="grip" data-eq-slot="${slot}" data-eq-id="${grId}" data-drop-att="grip:${slot}">
              <span style="color:#34d399">${getItemSvgIcon('grip', grId)}</span>
              <span>${GRIPS[grId].name}</span>
            </div>
            <div class="att-slot ${mgId !== 'none' ? 'filled' : ''}" draggable="${mgId !== 'none'}" data-eq-kind="mag" data-eq-slot="${slot}" data-eq-id="${mgId}" data-drop-att="mag:${slot}">
              <span style="color:#a3e635">${getItemSvgIcon('mag', mgId)}</span>
              <span>${MAGS[mgId].name}</span>
            </div>
          </div>
          <div style="font-size:10px;color:#94a3b8;margin-top:5px;">直接拖动武器卡至另一枪位互换 · 换枪自动转移配件 · 拖至左侧丢弃</div>
        </div>
      `;
    };

    this.modalLayer.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-card">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <div>
              <h2>战术背包与附近物资 (Tab 关闭)</h2>
              <small style="color:#94a3b8">支持拖拽拾取(含空投/盒子) · 右键快速拾取/丢弃 · <b>Shift+左键/右键/拖拽</b> 拾取或丢弃一半数量</small>
            </div>
            <div style="display:flex;gap:8px;">
              <button class="btn" id="btn-swap-wpns">互换 1/2 枪位</button>
              <button class="btn active" id="btn-inv-close">关闭</button>
            </div>
          </div>

          <div class="pubg-inv-grid">
            <!-- LEFT: VICINITY / GROUND LOOT -->
            <div class="inv-col" id="col-vicinity">
              <h4 style="color:#fbbf24;margin-bottom:8px;">附近地面物资 (${vicinity.length})</h4>
              ${containers.map(c => `
                <div style="margin-bottom:8px;padding:6px;background:rgba(234,179,8,0.08);border-radius:6px;border:1px solid rgba(234,179,8,0.35);">
                  <div style="font-size:11px;font-weight:700;color:#fbbf24;margin-bottom:4px;display:flex;justify-content:space-between;gap:6px;">
                    <span>★ ${c.label}</span>
                    ${c.subLabel ? `<span style="font-size:10px;color:#cbd5e1;font-weight:400;">${c.subLabel}</span>` : ''}
                  </div>
                  ${(c.contents ?? []).map(item => {
                    const aCol = item.kind === 'ammo' && item.ammoType ? AMMO_DISPLAY[item.ammoType].color : '';
                    const rowStyle = aCol ? `border-left:3.5px solid ${aCol};background:${aCol}18;` : '';
                    const icoCol = aCol || item.color;
                    return `
                    <div class="inv-item" style="${rowStyle}" draggable="true" data-drag-cid="${c.id}" data-drag-iid="${item.id}" data-drag-kind="${item.kind}">
                      <div class="inv-item-left"><span style="color:${icoCol}">${getItemSvgIcon(item.kind, item.scopeId ?? item.medId ?? item.gripId ?? item.magId)}</span><span style="${aCol ? `color:${aCol};font-weight:700;` : ''}">${item.label}${item.subLabel ? ` <small style="color:#cbd5e1">${item.subLabel}</small>` : ''}</span></div>
                      <button class="btn" style="padding:2px 7px;font-size:10px;" data-cid="${c.id}" data-iid="${item.id}">拾取</button>
                    </div>`;
                  }).join('')}
                </div>
              `).join('')}

              ${vicinity.length === 0 ? '<p style="font-size:12px;color:#64748b;">周围 5.5m 内暂无散落物资（拖到此处可丢弃物品）</p>' : vicinity.map(item => {
                const aCol = item.kind === 'ammo' && item.ammoType ? AMMO_DISPLAY[item.ammoType].color : '';
                const rowStyle = aCol ? `border-left:3.5px solid ${aCol};background:${aCol}18;` : '';
                const icoCol = aCol || (item.rarity === 'mythic' ? '#f43f5e' : item.rarity === 'epic' ? '#c084fc' : item.rarity === 'rare' ? '#38bdf8' : '#cbd5e1');
                return `
                <div class="inv-item" style="${rowStyle}" draggable="true" data-g-id="${item.id}" data-g-kind="${item.kind}" data-g-sub="${item.scopeId ?? item.muzzleId ?? item.gripId ?? item.magId ?? item.weaponId ?? ''}">
                  <div class="inv-item-left">
                    <span style="color:${icoCol}">${getItemSvgIcon(item.kind, item.scopeId ?? item.medId ?? item.gripId ?? item.magId)}</span>
                    <div>
                      <div style="font-weight:${aCol ? 700 : 600};${aCol ? `color:${aCol}` : ''}">${item.label}</div>
                      ${item.subLabel ? `<div style="font-size:10px;color:#94a3b8">${item.subLabel}</div>` : ''}
                    </div>
                  </div>
                  <button class="btn" style="padding:2px 7px;font-size:10px;" data-pick-g="${item.id}">拾取</button>
                </div>`;
              }).join('')}
            </div>

            <!-- MIDDLE: BACKPACK & CAPACITY BAR -->
            <div class="inv-col" id="col-backpack">
              <h4 style="color:#38bdf8;margin-bottom:6px;">背包 · 容量 · 备用配件</h4>
              <div class="cap-bar-wrap">
                <div style="display:flex;justify-content:space-between;font-size:11px;">
                  <span>背包容量 <b>${curW.toFixed(0)} / ${maxW}</b></span>
                  <span style="color:${wColor};font-weight:700">${Math.round(wPct)}%</span>
                </div>
                <div class="cap-bar-bg"><div class="cap-bar-fill" style="width:${wPct}%;background:${wColor}"></div></div>
                <div style="font-size:9.5px;color:#94a3b8;margin-top:3px;">注：1/2号武器、已装配件与首槽手雷不计入背包重量</div>
              </div>
              <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-bottom:4px;font-size:11px;text-align:center;">
                <div class="panel" style="padding:5px;cursor:${inv.helmet.tier > 0 ? 'grab' : 'default'};" draggable="${inv.helmet.tier > 0}" data-drag-gear="helmet" data-drop-gear="helmet" title="拖入头盔更换 · 拖至左侧/右键丢弃">${getItemSvgIcon('helmet')}<div>头 Lv${inv.helmet.tier}</div><small>${Math.round(inv.helmet.durability)}</small></div>
                <div class="panel" style="padding:5px;cursor:${inv.vest.tier > 0 ? 'grab' : 'default'};" draggable="${inv.vest.tier > 0}" data-drag-gear="vest" data-drop-gear="vest" title="拖入防弹衣更换 · 拖至左侧/右键丢弃">${getItemSvgIcon('vest')}<div>甲 Lv${inv.vest.tier}</div><small>${Math.round(inv.vest.durability)}</small></div>
                <div class="panel" style="padding:5px;cursor:${inv.backpackTier > 0 ? 'grab' : 'default'};" draggable="${inv.backpackTier > 0}" data-drag-gear="backpack" data-drop-gear="backpack" title="拖入背包更换 · 拖至左侧/右键丢弃(超重自动掉落)">${getItemSvgIcon('backpack')}<div>包 Lv${inv.backpackTier}</div><small>容 ${maxW}</small></div>
              </div>
              <div style="font-size:9.5px;color:#64748b;text-align:center;margin-bottom:6px;">头/甲/包支持拖入替换 · 拖左侧/右键丢弃（丢包超重自动掉物）</div>

              <div style="font-size:11px;color:#c084fc;margin:6px 0 4px;font-weight:700;">备用配件 (拖至右侧装配 / 拖左侧丢弃)</div>
              ${inv.spareScopes.length + inv.spareMuzzles.length + inv.spareGrips.length + inv.spareMags.length === 0
                ? '<div style="font-size:11px;color:#64748b;margin-bottom:6px;">暂无备用配件</div>' : ''}
              ${inv.spareScopes.map(s => `<div class="inv-item" draggable="true" data-sp-kind="scope" data-sp-id="${s}"><div class="inv-item-left"><span style="color:#38bdf8">${getItemSvgIcon('scope')}</span><span>${SCOPES[s].name} <small style="color:#64748b">(${SCOPES[s].weight})</small></span></div><button class="btn" style="padding:2px 6px;font-size:10px;" data-eq-sp="scope:${s}">装主枪</button></div>`).join('')}
              ${inv.spareMuzzles.map(m => `<div class="inv-item" draggable="true" data-sp-kind="muzzle" data-sp-id="${m}"><div class="inv-item-left"><span style="color:#94a3b8">${getItemSvgIcon('muzzle')}</span><span>${MUZZLES[m].name} <small style="color:#64748b">(${MUZZLES[m].weight})</small></span></div><button class="btn" style="padding:2px 6px;font-size:10px;" data-eq-sp="muzzle:${m}">装主枪</button></div>`).join('')}
              ${inv.spareGrips.map(g => `<div class="inv-item" draggable="true" data-sp-kind="grip" data-sp-id="${g}"><div class="inv-item-left"><span style="color:#34d399">${getItemSvgIcon('grip', g)}</span><span>${GRIPS[g].name} <small style="color:#64748b">(${GRIPS[g].weight})</small></span></div><button class="btn" style="padding:2px 6px;font-size:10px;" data-eq-sp="grip:${g}">装主枪</button></div>`).join('')}
              ${inv.spareMags.map(mg => `<div class="inv-item" draggable="true" data-sp-kind="mag" data-sp-id="${mg}"><div class="inv-item-left"><span style="color:#a3e635">${getItemSvgIcon('mag', mg)}</span><span>${MAGS[mg].name} <small style="color:#64748b">(${MAGS[mg].weight})</small></span></div><button class="btn" style="padding:2px 6px;font-size:10px;" data-eq-sp="mag:${mg}">装主枪</button></div>`).join('')}

              <div style="font-size:11px;color:#fbbf24;margin:10px 0 4px;font-weight:700;">弹药储备 (拖左侧/右键丢弃 · Shift+右键丢一半)</div>
              <div style="display:grid;grid-template-columns:repeat(2,1fr);gap:5px;font-size:11px;">
                ${Object.entries(inv.ammo).filter(([, v]) => v > 0).map(([k, v]) => {
                  const meta = AMMO_DISPLAY[k as AmmoType];
                  const col = meta?.color ?? '#fbbf24';
                  const lbl = meta?.label ?? k;
                  return `<div class="inv-item ammo-chip" draggable="true" data-stack-kind="ammo" data-stack-key="${k}" data-stack-qty="${v}" style="margin-bottom:1px;border-left:4px solid ${col};background:${col}1f;border-color:${col}55;">
                    <span style="display:flex;align-items:center;gap:5px;min-width:0;">
                      <i class="ammo-dot" style="background:${col};box-shadow:0 0 6px ${col}aa;"></i>
                      <span style="color:${col};font-weight:700;white-space:nowrap;">${lbl}</span>
                      <b style="color:#f8fafc;">${v}</b>
                    </span>
                    <button class="btn" style="padding:1px 5px;font-size:10px;" data-drop-stack="ammo:${k}:30">-</button>
                  </div>`;
                }).join('')}
              </div>

              <div style="font-size:11px;color:#4ade80;margin:8px 0 4px;font-weight:700;">医疗 / 投掷 / 辅助 (拖左侧/右键全丢 · Shift+右键丢一半)</div>
              ${(Object.keys(inv.meds) as MedId[]).filter(k => inv.meds[k] > 0).map(k => `<div class="inv-item" draggable="true" data-stack-kind="med" data-stack-key="${k}" data-stack-qty="${inv.meds[k]}" style="margin-bottom:2px;"><span>${MEDS[k].shortName} ×${inv.meds[k]}</span><button class="btn" style="padding:1px 5px;font-size:10px;" data-drop-stack="med:${k}:1">丢</button></div>`).join('')}
              ${(Object.keys(inv.throwables) as ThrowableId[]).filter(k => inv.throwables[k] > 0).map(k => `<div class="inv-item" draggable="true" data-stack-kind="throwable" data-stack-key="${k}" data-stack-qty="${inv.throwables[k]}" style="margin-bottom:2px;"><span>${THROWABLES[k].shortName} ×${inv.throwables[k]}${k === inv.selectedThrowable ? ' <small style="color:#38bdf8">[首槽免重]</small>' : ''}</span><button class="btn" style="padding:1px 5px;font-size:10px;" data-drop-stack="throwable:${k}:1">丢</button></div>`).join('')}
              ${(Object.keys(inv.utilities) as UtilityId[]).filter(k => inv.utilities[k] > 0).map(k => `<div class="inv-item" draggable="true" data-stack-kind="utility" data-stack-key="${k}" data-stack-qty="${inv.utilities[k]}" style="margin-bottom:2px;"><span>${UTILITIES[k].shortName} ×${inv.utilities[k]}</span><button class="btn" style="padding:1px 5px;font-size:10px;" data-drop-stack="utility:${k}:1">丢</button></div>`).join('')}

              <div style="font-size:11px;color:#34d399;margin:8px 0 4px;font-weight:700;">战术芯片</div>
              <div class="inv-item" style="cursor:default;"><span>主动 [T]：<b>${ACTIVE_CHIPS[inv.activeChip].name}</b></span></div>
              <div class="inv-item" style="cursor:default;"><span>被动：<b>${PASSIVE_CHIPS[inv.passiveChip].name}</b></span></div>
            </div>

            <!-- RIGHT: WEAPONS & DROP ZONES -->
            <div class="inv-col">
              <h4 style="color:#34d399;margin-bottom:8px;">装备武器与配件槽</h4>
              ${renderWeaponCard('primary')}
              ${renderWeaponCard('secondary')}
            </div>
          </div>
        </div>
      </div>
    `;

    // Close / Swap buttons
    this.modalLayer.querySelector('#btn-inv-close')?.addEventListener('click', () => e.toggleOverlay('inventory'));
    this.modalLayer.querySelector('#btn-swap-wpns')?.addEventListener('click', () => { inv.swapWeaponSlots(); this.renderModalState(true); });

    // Container & Quick pickup buttons (hold Shift to pick HALF!)
    this.modalLayer.querySelectorAll('[data-cid]').forEach(el => el.addEventListener('click', (ev) => {
      e.lootFromContainer(el.getAttribute('data-cid')!, el.getAttribute('data-iid')!, undefined, (ev as MouseEvent).shiftKey);
      this.renderModalState(true);
    }));
    this.modalLayer.querySelectorAll('[data-pick-g]').forEach(el => el.addEventListener('click', (ev) => {
      e.pickupGroundLootById(el.getAttribute('data-pick-g')!, undefined, (ev as MouseEvent).shiftKey);
      this.renderModalState(true);
    }));
    this.modalLayer.querySelectorAll('[data-eq-sp]').forEach(el => {
      el.addEventListener('click', () => {
        const [k, id] = el.getAttribute('data-eq-sp')!.split(':');
        if (k === 'scope') inv.equipSpareScope(id as any, 'primary');
        else if (k === 'muzzle') inv.equipSpareMuzzle(id as any, 'primary');
        else if (k === 'grip') inv.equipSpareGrip(id as any, 'primary');
        else inv.equipSpareMag(id as any, 'primary');
        this.renderModalState(true);
      });
    });

    // Click equipped attachment to unequip into backpack
    this.modalLayer.querySelectorAll('[data-eq-kind]').forEach(el => {
      el.addEventListener('click', () => {
        const k = el.getAttribute('data-eq-kind') as AttachmentKind;
        const sl = el.getAttribute('data-eq-slot') as 'primary' | 'secondary';
        if (inv.unequipAttachment(k, sl)) this.renderModalState(true);
      });
      el.addEventListener('dragstart', () => {
        this.isDragging = true;
        this.currentDrag = {
          source: 'equipped',
          kind: el.getAttribute('data-eq-kind')!,
          id: el.getAttribute('data-eq-id')!,
          slot: el.getAttribute('data-eq-slot') as 'primary' | 'secondary'
        };
      });
      el.addEventListener('dragend', () => { this.isDragging = false; this.currentDrag = null; });
    });

    // Ground items draggable + right-click quick loot
    this.modalLayer.querySelectorAll('[data-g-id]').forEach(el => {
      el.addEventListener('dragstart', () => {
        this.isDragging = true;
        this.currentDrag = { source: 'ground', kind: el.getAttribute('data-g-kind')!, id: el.getAttribute('data-g-id')!, subId: el.getAttribute('data-g-sub')! };
      });
      el.addEventListener('dragend', () => { this.isDragging = false; this.currentDrag = null; });
      el.addEventListener('contextmenu', (ev) => {
        ev.preventDefault();
        e.pickupGroundLootById(el.getAttribute('data-g-id')!, undefined, (ev as MouseEvent).shiftKey);
        this.renderModalState(true);
      });
    });

    // Container (Deathbox / Airdrop) items draggable + right-click quick loot!
    this.modalLayer.querySelectorAll('[data-drag-cid]').forEach(el => {
      el.addEventListener('dragstart', () => {
        this.isDragging = true;
        this.currentDrag = {
          source: 'container',
          containerId: el.getAttribute('data-drag-cid')!,
          id: el.getAttribute('data-drag-iid')!,
          kind: el.getAttribute('data-drag-kind')!
        };
      });
      el.addEventListener('dragend', () => { this.isDragging = false; this.currentDrag = null; });
      el.addEventListener('contextmenu', (ev) => {
        ev.preventDefault();
        e.lootFromContainer(el.getAttribute('data-drag-cid')!, el.getAttribute('data-drag-iid')!, undefined, (ev as MouseEvent).shiftKey);
        this.renderModalState(true);
      });
    });

    // Spare attachments draggable + right-click drop to ground!
    this.modalLayer.querySelectorAll('[data-sp-kind]').forEach(el => {
      el.addEventListener('dragstart', () => {
        this.isDragging = true;
        this.currentDrag = { source: 'spare', kind: el.getAttribute('data-sp-kind')!, id: el.getAttribute('data-sp-id')! };
      });
      el.addEventListener('dragend', () => { this.isDragging = false; this.currentDrag = null; });
      el.addEventListener('contextmenu', (ev) => {
        ev.preventDefault();
        e.dropSpareAttachment(el.getAttribute('data-sp-kind') as AttachmentKind, el.getAttribute('data-sp-id')!);
        this.renderModalState(true);
      });
    });

    // Backpack stack items draggable + Right-click drop ALL / Shift+Right-click drop HALF!
    this.modalLayer.querySelectorAll('[data-stack-kind]').forEach(el => {
      const kind = el.getAttribute('data-stack-kind') as 'ammo' | 'med' | 'throwable' | 'utility';
      const key = el.getAttribute('data-stack-key')!;
      const qty = parseInt(el.getAttribute('data-stack-qty')!, 10);
      el.addEventListener('dragstart', () => {
        this.isDragging = true;
        this.currentDrag = { source: 'stack', kind, stackKey: key, stackQty: qty };
      });
      el.addEventListener('dragend', () => { this.isDragging = false; this.currentDrag = null; });
      el.addEventListener('contextmenu', (ev) => {
        ev.preventDefault();
        const me = ev as MouseEvent;
        const dropAmt = me.shiftKey ? Math.max(1, Math.floor(qty / 2)) : qty;
        e.dropStackFromBackpack(kind, key, dropAmt);
        this.renderModalState(true);
      });
    });

    // Stack drop buttons
    this.modalLayer.querySelectorAll('[data-drop-stack]').forEach(el => {
      el.addEventListener('click', () => {
        const [kind, key, amt] = el.getAttribute('data-drop-stack')!.split(':');
        e.dropStackFromBackpack(kind as any, key, parseInt(amt, 10));
      });
    });

    // Directly draggable Weapon [1] & [2] cards (also right-click drops weapon!)
    this.modalLayer.querySelectorAll('[data-drag-weapon-slot]').forEach(el => {
      const slot = el.getAttribute('data-drag-weapon-slot') as 'primary' | 'secondary';
      el.addEventListener('dragstart', (ev) => {
        if ((ev.target as HTMLElement).closest('.att-slot')) return;
        this.isDragging = true;
        this.currentDrag = { source: 'weaponSlot', kind: 'weapon', slot };
      });
      el.addEventListener('dragend', () => { this.isDragging = false; this.currentDrag = null; });
      el.addEventListener('contextmenu', (ev) => {
        if ((ev.target as HTMLElement).closest('.att-slot')) return;
        ev.preventDefault();
        e.dropWeaponSlotToGround(slot);
        this.renderModalState(true);
      });
    });

    // Drop target: Weapon Card (equip ground/container weapon OR swap 1↔2 OR attach!)
    this.modalLayer.querySelectorAll('[data-drop-weapon]').forEach(el => {
      const slot = el.getAttribute('data-drop-weapon') as 'primary' | 'secondary';
      el.addEventListener('dragover', (ev) => { ev.preventDefault(); el.classList.add('drag-over'); });
      el.addEventListener('dragleave', () => el.classList.remove('drag-over'));
      el.addEventListener('drop', (ev) => {
        ev.preventDefault();
        el.classList.remove('drag-over');
        const d = this.currentDrag;
        this.isDragging = false; this.currentDrag = null;
        if (!d) return;
        if (d.source === 'weaponSlot' && d.slot && d.slot !== slot) {
          inv.swapWeaponSlots();
          e.showToast('已互换主/副武器槽位', 1.2);
        } else if (d.source === 'ground' && d.id) {
          e.pickupGroundLootById(d.id, slot);
        } else if (d.source === 'container' && d.containerId && d.id) {
          e.lootFromContainer(d.containerId, d.id, slot);
        } else if (d.source === 'spare' && d.id) {
          if (d.kind === 'scope') inv.equipSpareScope(d.id as any, slot);
          else if (d.kind === 'muzzle') inv.equipSpareMuzzle(d.id as any, slot);
          else if (d.kind === 'grip') inv.equipSpareGrip(d.id as any, slot);
          else if (d.kind === 'mag') inv.equipSpareMag(d.id as any, slot);
        } else if (d.source === 'equipped' && d.slot && d.slot !== slot) {
          inv.swapAttachmentBetweenWeapons(d.kind as any, d.slot, slot);
        }
        this.renderModalState(true);
      });
    });

    // Drop target: Backpack column (pickup ground/container item OR unequip attachment)
    const bpCol = this.modalLayer.querySelector('#col-backpack');
    bpCol?.addEventListener('dragover', (ev) => { ev.preventDefault(); bpCol.classList.add('drag-over'); });
    bpCol?.addEventListener('dragleave', () => bpCol.classList.remove('drag-over'));
    bpCol?.addEventListener('drop', (ev) => {
      ev.preventDefault(); bpCol.classList.remove('drag-over');
      const d = this.currentDrag; this.isDragging = false; this.currentDrag = null;
      if (!d) return;
      const de = ev as DragEvent;
      if (d.source === 'ground' && d.id) e.pickupGroundLootById(d.id, undefined, de.shiftKey);
      else if (d.source === 'container' && d.containerId && d.id) e.lootFromContainer(d.containerId, d.id, undefined, de.shiftKey);
      else if (d.source === 'equipped' && d.slot) inv.unequipAttachment(d.kind as any, d.slot);
      this.renderModalState(true);
    });

    // Directly draggable & droppable Helmet / Vest / Backpack cards (right-click drops; drag-drop swaps!)
    this.modalLayer.querySelectorAll('[data-drag-gear]').forEach(el => {
      const slot = el.getAttribute('data-drag-gear') as 'helmet' | 'vest' | 'backpack';
      el.addEventListener('dragstart', () => {
        this.isDragging = true;
        this.currentDrag = { source: 'gearSlot', kind: slot, gearSlot: slot };
      });
      el.addEventListener('dragend', () => { this.isDragging = false; this.currentDrag = null; });
      el.addEventListener('contextmenu', (ev) => {
        ev.preventDefault();
        e.dropGearSlotToGround(slot);
        this.renderModalState(true);
      });
      el.addEventListener('dragover', (ev) => { ev.preventDefault(); el.classList.add('drag-over'); });
      el.addEventListener('dragleave', () => el.classList.remove('drag-over'));
      el.addEventListener('drop', (ev) => {
        ev.preventDefault();
        el.classList.remove('drag-over');
        const d = this.currentDrag;
        this.isDragging = false; this.currentDrag = null;
        if (!d) return;
        if (d.source === 'ground' && d.id && d.kind === slot) {
          e.pickupGroundLootById(d.id, undefined, false, true);
        } else if (d.source === 'container' && d.containerId && d.id && d.kind === slot) {
          e.lootFromContainer(d.containerId, d.id, undefined, false, true);
        }
        this.renderModalState(true);
      });
    });

    // Drop target: Vicinity column (drop weapon, gear, spare, equipped attachment, or stack item; hold Shift for HALF!)
    const vicCol = this.modalLayer.querySelector('#col-vicinity');
    vicCol?.addEventListener('dragover', (ev) => { ev.preventDefault(); vicCol.classList.add('drag-over'); });
    vicCol?.addEventListener('dragleave', () => vicCol.classList.remove('drag-over'));
    vicCol?.addEventListener('drop', (ev) => {
      ev.preventDefault(); vicCol.classList.remove('drag-over');
      const d = this.currentDrag; this.isDragging = false; this.currentDrag = null;
      if (!d) return;
      const de = ev as DragEvent;
      if (d.source === 'weaponSlot' && d.slot) e.dropWeaponSlotToGround(d.slot);
      else if (d.source === 'gearSlot' && d.gearSlot) e.dropGearSlotToGround(d.gearSlot);
      else if (d.source === 'spare' && d.id) e.dropSpareAttachment(d.kind as any, d.id);
      else if (d.source === 'stack' && d.stackKey && d.stackQty) {
        const dropAmt = de.shiftKey ? Math.max(1, Math.floor(d.stackQty / 2)) : d.stackQty;
        e.dropStackFromBackpack(d.kind as any, d.stackKey, dropAmt);
      } else if (d.source === 'equipped' && d.slot && d.id) {
        if (inv.unequipAttachment(d.kind as any, d.slot)) e.dropSpareAttachment(d.kind as any, d.id);
      }
      this.renderModalState(true);
    });
  }

  private renderFullMapModal(): void {
    const e = this.engine;
    if (this.lastMapId !== e.mapConfig.id) {
      this.lastMapId = e.mapConfig.id;
      this.mapZoom = 1;
      this.mapCenterX = 0;
      this.mapCenterZ = 0;
    }
    const clamped = clampMapViewport(this.mapCenterX, this.mapCenterZ, this.mapZoom, e.mapConfig.halfSize);
    this.mapCenterX = clamped.centerX;
    this.mapCenterZ = clamped.centerZ;
    this.mapZoom = clamped.zoom;

    this.modalLayer.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-card" style="width:min(760px,95vw);text-align:center;">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
            <h3>${e.mapConfig.name} (${e.mapConfig.size}m) · 战术大地图</h3>
            <div class="map-toolbar">
              <span class="map-zoom-badge" id="map-zoom-val">${this.mapZoom.toFixed(1)}×</span>
              <button class="btn" id="btn-map-center">定位到我</button>
              <button class="btn" id="btn-map-reset">重置 1×</button>
              <button class="btn ${e.mapMarker ? 'active' : ''}" id="btn-map-clear-marker">清除标点</button>
              <button class="btn" id="btn-map-close">关闭 (M)</button>
            </div>
          </div>
          <p style="font-size:11.5px;color:#38bdf8;margin-top:5px;">滚轮缩放 (1–6×) · 左键拖拽平移 · 左键单击设置/取消标点 · 右键瞬移</p>
          <canvas class="fullmap-canvas" id="fullmap-canvas" width="600" height="600"></canvas>
        </div>
      </div>
    `;
    const c = this.modalLayer.querySelector('#fullmap-canvas') as HTMLCanvasElement;
    this.fullmapCanvas = c;

    const updateZoomBadge = () => {
      const el = this.modalLayer.querySelector('#map-zoom-val');
      if (el) el.textContent = `${this.mapZoom.toFixed(1)}×`;
      const clr = this.modalLayer.querySelector('#btn-map-clear-marker');
      if (clr) clr.classList.toggle('active', Boolean(e.mapMarker));
    };

    const getVp = () => {
      const vp = clampMapViewport(this.mapCenterX, this.mapCenterZ, this.mapZoom, e.mapConfig.halfSize);
      this.mapCenterX = vp.centerX;
      this.mapCenterZ = vp.centerZ;
      this.mapZoom = vp.zoom;
      return vp;
    };

    this.modalLayer.querySelector('#btn-map-close')?.addEventListener('click', () => e.toggleOverlay('map'));
    this.modalLayer.querySelector('#btn-map-center')?.addEventListener('click', () => {
      this.mapCenterX = e.playerPos.x;
      this.mapCenterZ = e.playerPos.z;
      getVp();
      this.drawFullMap();
    });
    this.modalLayer.querySelector('#btn-map-reset')?.addEventListener('click', () => {
      this.mapZoom = 1;
      this.mapCenterX = 0;
      this.mapCenterZ = 0;
      updateZoomBadge();
      this.drawFullMap();
    });
    this.modalLayer.querySelector('#btn-map-clear-marker')?.addEventListener('click', () => {
      e.clearMapMarker();
      updateZoomBadge();
      this.drawFullMap();
    });

    // Mouse wheel zoom anchored at cursor world coordinates
    c.addEventListener('wheel', (ev) => {
      ev.preventDefault();
      const rect = c.getBoundingClientRect();
      const mx = ((ev.clientX - rect.left) / rect.width) * c.width;
      const my = ((ev.clientY - rect.top) / rect.height) * c.height;
      const vpBefore = getVp();
      const anchorW = mapCanvasToWorld(mx, my, vpBefore, c.width, c.height, e.mapConfig.halfSize);
      const factor = ev.deltaY < 0 ? 1.25 : 0.8;
      const nextZoom = Math.max(1, Math.min(6, vpBefore.zoom * factor));
      const newHalf = e.mapConfig.halfSize / nextZoom;
      const nextCx = anchorW.x - (mx / c.width - 0.5) * (newHalf * 2);
      const nextCz = anchorW.z - (my / c.height - 0.5) * (newHalf * 2);
      const vpAfter = clampMapViewport(nextCx, nextCz, nextZoom, e.mapConfig.halfSize);
      this.mapCenterX = vpAfter.centerX;
      this.mapCenterZ = vpAfter.centerZ;
      this.mapZoom = vpAfter.zoom;
      updateZoomBadge();
      this.drawFullMap();
    }, { passive: false });

    // Left-drag pan & Left-click place/toggle marker
    let dragging = false;
    let moved = false;
    let downX = 0;
    let downY = 0;
    let startCx = 0;
    let startCz = 0;

    const onDown = (ev: MouseEvent) => {
      if (ev.button !== 0) return;
      dragging = true;
      moved = false;
      downX = ev.clientX;
      downY = ev.clientY;
      startCx = this.mapCenterX;
      startCz = this.mapCenterZ;
      c.style.cursor = 'grabbing';
    };
    const onMove = (ev: MouseEvent) => {
      if (!dragging) return;
      const dx = ev.clientX - downX;
      const dy = ev.clientY - downY;
      if (Math.hypot(dx, dy) > 4) moved = true;
      if (!moved) return;
      const rect = c.getBoundingClientRect();
      const viewSpan = (e.mapConfig.halfSize / this.mapZoom) * 2;
      const vp = clampMapViewport(
        startCx - (dx / Math.max(1, rect.width)) * viewSpan,
        startCz - (dy / Math.max(1, rect.height)) * viewSpan,
        this.mapZoom,
        e.mapConfig.halfSize
      );
      this.mapCenterX = vp.centerX;
      this.mapCenterZ = vp.centerZ;
      this.drawFullMap();
    };
    const onUp = (ev: MouseEvent) => {
      if (!dragging) return;
      dragging = false;
      c.style.cursor = 'grab';
      if (!moved && ev.button === 0) {
        const rect = c.getBoundingClientRect();
        const mx = ((ev.clientX - rect.left) / rect.width) * c.width;
        const my = ((ev.clientY - rect.top) / rect.height) * c.height;
        const vp = getVp();
        if (e.mapMarker) {
          const ep = worldToMapCanvas(e.mapMarker.x, e.mapMarker.z, vp, c.width, c.height, e.mapConfig.halfSize);
          if (Math.hypot(ep.x - mx, ep.y - my) < 14) {
            e.clearMapMarker();
            updateZoomBadge();
            this.drawFullMap();
            return;
          }
        }
        const wPos = mapCanvasToWorld(mx, my, vp, c.width, c.height, e.mapConfig.halfSize);
        e.setMapMarker(wPos.x, wPos.z);
        updateZoomBadge();
        this.drawFullMap();
      }
    };

    c.style.cursor = 'grab';
    c.addEventListener('mousedown', onDown);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    this.mapWindowCleanup = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };

    // Right-click teleport works accurately at any zoom/pan!
    c.addEventListener('contextmenu', (ev) => {
      ev.preventDefault();
      const rect = c.getBoundingClientRect();
      const mx = ((ev.clientX - rect.left) / rect.width) * c.width;
      const my = ((ev.clientY - rect.top) / rect.height) * c.height;
      const wPos = mapCanvasToWorld(mx, my, getVp(), c.width, c.height, e.mapConfig.halfSize);
      e.teleportTo(wPos.x, wPos.z);
      e.showToast(`已瞬移至 (${Math.round(wPos.x)}, ${Math.round(wPos.z)})`);
      e.toggleOverlay('map');
    });
    this.drawFullMap();
  }

  private drawFullMap(): void {
    const c = this.fullmapCanvas;
    if (!c) return;
    const ctx = c.getContext('2d')!;
    const e = this.engine;
    const W = c.width; const H = c.height;
    const half = e.mapConfig.halfSize;
    const vp = clampMapViewport(this.mapCenterX, this.mapCenterZ, this.mapZoom, half);
    const toP = (wx: number, wz: number) => worldToMapCanvas(wx, wz, vp, W, H, half);
    const pxPerWorld = (W * vp.zoom) / (half * 2);

    const topo = this.ensureTopoMap();
    const viewHalf = half / vp.zoom;
    const sx = ((vp.centerX - viewHalf + half) / (half * 2)) * topo.width;
    const sy = ((vp.centerZ - viewHalf + half) / (half * 2)) * topo.height;
    const sw = ((viewHalf * 2) / (half * 2)) * topo.width;
    const sh = ((viewHalf * 2) / (half * 2)) * topo.height;
    ctx.clearRect(0, 0, W, H);
    ctx.drawImage(topo, sx, sy, sw, sh, 0, 0, W, H);

    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 1;
    const gridCount = vp.zoom >= 3 ? 12 : 6;
    for (let i = 1; i < gridCount; i++) {
      const worldCoord = -half + (i / gridCount) * (half * 2);
      const pv = toP(worldCoord, worldCoord);
      ctx.beginPath(); ctx.moveTo(pv.x, 0); ctx.lineTo(pv.x, H); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, pv.y); ctx.lineTo(W, pv.y); ctx.stroke();
    }
    ctx.font = `bold ${vp.zoom >= 2.2 ? 12 : 10.5}px system-ui`;
    ctx.textAlign = 'center';
    for (const poi of e.mapConfig.pois) {
      const p = toP(poi.x, poi.z);
      if (p.x < -60 || p.x > W + 60 || p.y < -20 || p.y > H + 20) continue;
      ctx.fillStyle = 'rgba(0,0,0,0.72)'; ctx.fillText(poi.name, p.x + 1, p.y + 4);
      ctx.fillStyle = '#fff'; ctx.fillText(poi.name, p.x, p.y + 3);
    }
    if (e.innovation.plane.active && e.innovation.plane.isMatchPlane) {
      const s = toP(e.innovation.plane.startX, e.innovation.plane.startZ);
      const t = toP(e.innovation.plane.endX, e.innovation.plane.endZ);
      ctx.strokeStyle = 'rgba(255,255,255,0.68)'; ctx.setLineDash([6, 6]); ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.lineTo(t.x, t.y); ctx.stroke(); ctx.setLineDash([]);
    }
    if (e.innovation.anomaly.type !== 'NONE') {
      const a = toP(e.innovation.anomaly.x, e.innovation.anomaly.z);
      ctx.strokeStyle = ANOMALY_META[e.innovation.anomaly.type].color; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(a.x, a.y, e.innovation.anomaly.radius * pxPerWorld, 0, Math.PI * 2); ctx.stroke();
    }
    if (e.zone.stage !== 'disabled') {
      const s = toP(e.zone.safeX, e.zone.safeZ);
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(s.x, s.y, e.zone.safeRadius * pxPerWorld, 0, Math.PI * 2); ctx.stroke();
      const b = toP(e.zone.blueX, e.zone.blueZ);
      ctx.strokeStyle = '#3b82f6'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(b.x, b.y, e.zone.blueRadius * pxPerWorld, 0, Math.PI * 2); ctx.stroke();
    }
    for (const drop of e.innovation.airdrops) {
      const p = toP(drop.x, drop.z); ctx.fillStyle = '#ef4444'; ctx.fillRect(p.x - 5, p.y - 5, 10, 10);
    }
    if (e.cheat.state.espEnemies) {
      for (const a of e.ai.agents) {
        if (!a.alive) continue;
        const p = toP(a.position.x, a.position.z); ctx.fillStyle = '#fb7185'; ctx.beginPath(); ctx.arc(p.x, p.y, 3.2, 0, Math.PI * 2); ctx.fill();
      }
    }

    const pl = toP(e.playerPos.x, e.playerPos.z);

    // Tactical map marker + dashed line + distance badge
    if (e.mapMarker) {
      const mp = toP(e.mapMarker.x, e.mapMarker.z);
      const dist = Math.hypot(e.mapMarker.x - e.playerPos.x, e.mapMarker.z - e.playerPos.z);
      ctx.strokeStyle = 'rgba(251,191,36,0.85)';
      ctx.lineWidth = 1.8;
      ctx.setLineDash([5, 5]);
      ctx.beginPath(); ctx.moveTo(pl.x, pl.y); ctx.lineTo(mp.x, mp.y); ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = '#fbbf24';
      ctx.beginPath();
      ctx.moveTo(mp.x, mp.y);
      ctx.lineTo(mp.x - 7, mp.y - 14);
      ctx.arc(mp.x, mp.y - 15, 7, Math.PI, 0, false);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#0f172a'; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.fillStyle = '#0f172a';
      ctx.beginPath(); ctx.arc(mp.x, mp.y - 15, 2.8, 0, Math.PI * 2); ctx.fill();

      const dLabel = dist >= 1000 ? `${(dist / 1000).toFixed(2)}km` : `${Math.round(dist)}m`;
      ctx.font = 'bold 11px system-ui';
      ctx.fillStyle = 'rgba(2,6,23,0.85)';
      ctx.fillRect(mp.x - 24, mp.y + 4, 48, 15);
      ctx.fillStyle = '#fde047';
      ctx.fillText(dLabel, mp.x, mp.y + 15);
    }

    ctx.fillStyle = '#fde047'; ctx.beginPath(); ctx.arc(pl.x, pl.y, 6, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#000'; ctx.lineWidth = 1.5; ctx.stroke();
  }

  private renderCheatDrawer(): void {
    const e = this.engine;
    const cs = e.cheat.state;
    const toggles: { key: keyof typeof cs; label: string }[] = [
      { key: 'godMode', label: '无敌模式' }, { key: 'infiniteAmmo', label: '无限弹药/免换弹' },
      { key: 'noRecoil', label: '零后坐力/零散布' }, { key: 'oneShotKill', label: '一击必杀' },
      { key: 'aimbot', label: '自动瞄准 (自瞄)' }, { key: 'unlimitedBoostAndCooldown', label: '无限能量/零CD' },
      { key: 'noclipFly', label: '穿墙飞行模式' }, { key: 'espEnemies', label: '敌人透视 ESP' },
      { key: 'espLootAndVehicles', label: '物资/载具/空投透视' }, { key: 'freezeAI', label: '冻结全部 AI' },
      { key: 'zonePaused', label: '暂停毒圈计时' }
    ];

    this.modalLayer.innerHTML = `
      <div class="cheat-drawer">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;gap:6px;">
          <h3 style="color:#fb7185;font-size:14px;">⚡ 沙盒作弊台 (F9)</h3>
          <div style="display:flex;gap:5px;">
            <button class="btn danger" style="padding:3px 7px;font-size:11px;" id="btn-cheat-reset">全关</button>
            <button class="btn" style="padding:3px 8px;font-size:11px;" id="btn-cheat-close">关闭</button>
          </div>
        </div>
        <div class="cheat-section"><h4>战斗与透视开关</h4><div class="toggle-grid">${toggles.map(t => `<button class="toggle-btn ${cs[t.key] ? 'on' : ''}" data-tog="${t.key}">${cs[t.key] ? '✓ ' : ''}${t.label}</button>`).join('')}</div></div>
        <div class="cheat-section"><h4>移速与跳跃倍率</h4>
          <label style="font-size:11px;display:block;margin-bottom:6px;">移速倍率: <b id="lbl-spd">${cs.speedMult.toFixed(1)}×</b><input type="range" id="rng-spd" min="1" max="4" step="0.2" value="${cs.speedMult}" style="width:100%" /></label>
          <label style="font-size:11px;display:block;">跳跃倍率: <b id="lbl-jmp">${cs.jumpMult.toFixed(1)}×</b><input type="range" id="rng-jmp" min="1" max="3.5" step="0.2" value="${cs.jumpMult}" style="width:100%" /></label>
        </div>
        <div class="cheat-section"><h4>空间传送 & 补给</h4><div class="toggle-grid">
          <button class="btn" id="ch-tp-cross">瞬移至准星</button><button class="btn" id="ch-lv3">满配三级套+修甲</button>
          <button class="btn" id="ch-heal">回满血与能量</button><button class="btn" id="ch-airdrop">召唤护卫空投</button>
        </div></div>
        <div class="cheat-section"><h4>一键刷满配武器</h4><div style="display:flex;gap:6px;">
          <select id="sel-wpn" style="flex:1;background:#1e293b;color:#fff;border:1px solid #475569;border-radius:6px;padding:6px;font-size:12px;">${WEAPON_LIST.map(w => `<option value="${w.id}">${w.isAirdropOnly ? '★ ' : ''}${w.name}</option>`).join('')}</select>
          <button class="btn active" id="ch-spawn-wpn">刷出</button>
        </div></div>
        <div class="cheat-section"><h4>装备战术芯片</h4><div style="display:grid;grid-template-columns:1fr 1fr;gap:5px;">
          ${(['pulse_radar', 'grapple_hook', 'energy_shield', 'optic_camo'] as ActiveChipId[]).map(id => `<button class="btn" style="font-size:11px;padding:5px;" data-achip="${id}">${ACTIVE_CHIPS[id].shortName}</button>`).join('')}
          ${(['grav_boots', 'bounty_chip'] as PassiveChipId[]).map(id => `<button class="btn" style="font-size:11px;padding:5px;" data-pchip="${id}">[被动]${PASSIVE_CHIPS[id].shortName}</button>`).join('')}
        </div></div>
        <div class="cheat-section"><h4>动态天气切换</h4><div class="toggle-grid">
          ${WEATHER_LIST.map(w => `<button class="toggle-btn ${e.weather.getActiveWeather() === w ? 'on' : ''}" data-weather="${w}">${WEATHER_SPECS[w].icon} ${WEATHER_SPECS[w].name}</button>`).join('')}
        </div></div>
        <div class="cheat-section" style="border-bottom:none;"><h4>战局与异象控制</h4><div class="toggle-grid">
          <button class="btn" id="ch-zone-next">快进缩圈</button><button class="btn danger" id="ch-kill-ai">消灭全部 AI</button>
          <button class="btn" data-anom="LOW_GRAVITY">低重力异象</button><button class="btn" data-anom="EMP_SILENCE">EMP静默异象</button>
          <button class="btn" data-anom="LOOT_RIFT">物资裂隙异象</button><button class="btn" data-anom="NONE">清除异象</button>
        </div></div>
      </div>
    `;

    this.modalLayer.querySelector('#btn-cheat-close')?.addEventListener('click', () => e.toggleOverlay('cheat'));
    this.modalLayer.querySelector('#btn-cheat-reset')?.addEventListener('click', () => {
      cs.godMode = false; cs.infiniteAmmo = false; cs.noRecoil = false; cs.oneShotKill = false;
      cs.aimbot = false; cs.unlimitedBoostAndCooldown = false; cs.noclipFly = false;
      cs.speedMult = 1.0; cs.jumpMult = 1.0; cs.espEnemies = false; cs.espLootAndVehicles = false;
      cs.freezeAI = false; cs.zonePaused = false;
      e.cheat.onToggleFreezeAI?.(false); e.cheat.onToggleZonePause?.(false);
      e.showToast('已关闭全部作弊开关'); this.renderModalState(true);
    });
    this.modalLayer.querySelectorAll('[data-tog]').forEach(el => {
      el.addEventListener('click', () => {
        const k = el.getAttribute('data-tog') as keyof typeof cs;
        (cs as unknown as Record<string, boolean>)[k] = !cs[k];
        if (k === 'freezeAI') e.cheat.onToggleFreezeAI?.(cs.freezeAI);
        if (k === 'zonePaused') e.cheat.onToggleZonePause?.(cs.zonePaused);
        this.renderModalState(true);
      });
    });
    const spd = this.modalLayer.querySelector('#rng-spd') as HTMLInputElement;
    spd?.addEventListener('input', () => { cs.speedMult = parseFloat(spd.value); const l = this.modalLayer.querySelector('#lbl-spd'); if (l) l.textContent = `${cs.speedMult.toFixed(1)}×`; });
    const jmp = this.modalLayer.querySelector('#rng-jmp') as HTMLInputElement;
    jmp?.addEventListener('input', () => { cs.jumpMult = parseFloat(jmp.value); const l = this.modalLayer.querySelector('#lbl-jmp'); if (l) l.textContent = `${cs.jumpMult.toFixed(1)}×`; });
    this.modalLayer.querySelector('#ch-tp-cross')?.addEventListener('click', () => e.cheat.onTeleportCrosshair?.());
    this.modalLayer.querySelector('#ch-lv3')?.addEventListener('click', () => e.cheat.onGiveFullLv3?.());
    this.modalLayer.querySelector('#ch-heal')?.addEventListener('click', () => e.cheat.onHealFull?.());
    this.modalLayer.querySelector('#ch-airdrop')?.addEventListener('click', () => e.cheat.onCallAirdrop?.());
    this.modalLayer.querySelector('#ch-zone-next')?.addEventListener('click', () => e.cheat.onForceShrinkZone?.());
    this.modalLayer.querySelector('#ch-kill-ai')?.addEventListener('click', () => e.cheat.onKillAllAI?.());
    this.modalLayer.querySelector('#ch-spawn-wpn')?.addEventListener('click', () => {
      const sel = this.modalLayer.querySelector('#sel-wpn') as HTMLSelectElement;
      e.cheat.onSpawnWeapon?.(sel.value);
    });
    this.modalLayer.querySelectorAll('[data-achip]').forEach(el => el.addEventListener('click', () => e.cheat.onEquipActiveChip?.(el.getAttribute('data-achip')!)));
    this.modalLayer.querySelectorAll('[data-pchip]').forEach(el => el.addEventListener('click', () => e.cheat.onEquipPassiveChip?.(el.getAttribute('data-pchip')!)));
    this.modalLayer.querySelectorAll('[data-anom]').forEach(el => el.addEventListener('click', () => e.cheat.onTriggerAnomaly?.(el.getAttribute('data-anom') as AnomalyType)));
    this.modalLayer.querySelectorAll('[data-weather]').forEach(el => el.addEventListener('click', () => e.cheat.onSetWeather?.(el.getAttribute('data-weather') as WeatherType)));
  }

  private renderCodexHTML(): string {
    const cats: { id: CodexCat; label: string }[] = [
      { id: 'weapons', label: '武器库 (16)' },
      { id: 'attachments', label: '倍镜与配件' },
      { id: 'armor', label: '护甲与背包' },
      { id: 'meds', label: '医疗与修甲' },
      { id: 'throwables', label: '投掷物' },
      { id: 'chips', label: '芯片与异象' }
    ];
    let cards = '';
    if (this.codexCat === 'weapons') {
      cards = WEAPON_LIST.map(w => `
        <div class="codex-card" style="border-top:2px solid ${w.isAirdropOnly ? '#f43f5e' : '#38bdf8'}">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;">
            <b>${w.name}</b>
            ${w.isAirdropOnly ? '<span style="color:#fb7185;font-size:10px">空投</span>' : ''}
          </div>
          <div style="color:#fde047">口径 ${w.ammoType} · 伤害 <b>${w.damage}</b>${w.pellets > 1 ? `×${w.pellets}` : ''} · 射速 ${w.rpm}${w.altRpm ? `/${w.altRpm}` : ''} RPM</div>
          <div style="color:#94a3b8">初速 ${w.muzzleVelocity} m/s · 下坠 ${w.gravityScale}× · 弹匣 ${w.magSize} · 换弹 ${w.reloadTime}s</div>
          <div style="color:#cbd5e1;margin-top:3px">${w.description}</div>
        </div>
      `).join('');
    } else if (this.codexCat === 'attachments') {
      cards = [
        ...Object.values(SCOPES).filter(s => s.id !== 'iron').map(s => `<div class="codex-card"><b>${s.name}</b> <span style="color:#38bdf8">重量 ${s.weight}</span><div style="color:#94a3b8">散布×${s.spreadMult} · ${s.electronic ? '电子瞄具(受EMP影响)' : '光学瞄具(免疫EMP)'}</div><div style="color:#cbd5e1;margin-top:3px">${s.description}</div></div>`),
        ...Object.values(MUZZLES).filter(m => m.id !== 'none').map(m => `<div class="codex-card"><b>${m.name}</b> <span style="color:#38bdf8">重量 ${m.weight}</span><div style="color:#cbd5e1;margin-top:3px">${m.description}</div></div>`),
        ...Object.values(GRIPS).filter(g => g.id !== 'none').map(g => `<div class="codex-card" style="border-top:2px solid ${g.color}"><b>[握把] ${g.name}</b> <span style="color:#34d399">重量 ${g.weight}</span><div style="color:#fde047">垂直×${g.vRecoilMult} · 水平×${g.hRecoilMult} · 回正×${g.tapRecoveryMult} · 开镜×${g.adsSpeedMult}</div><div style="color:#cbd5e1;margin-top:3px">${g.description}</div></div>`),
        ...Object.values(MAGS).filter(mg => mg.id !== 'none').map(mg => `<div class="codex-card"><b>[弹匣] ${mg.name}</b> <span style="color:#a3e635">重量 ${mg.weight}</span><div style="color:#cbd5e1;margin-top:3px">${mg.description}</div></div>`)
      ].join('');
    } else if (this.codexCat === 'armor') {
      cards = [
        `<div class="codex-card"><b>1级头盔 / 防弹衣</b><div style="color:#fde047">减伤 30% · 耐久 头80 / 甲200</div><div>基础防护，可抵御部分小口径子弹</div></div>`,
        `<div class="codex-card"><b>2级头盔 / 防弹衣</b><div style="color:#38bdf8">减伤 40% · 耐久 头150 / 甲220</div><div>均衡主力防具，面对重型反器材口径时仍有穿透风险</div></div>`,
        `<div class="codex-card"><b>3级特种盔 / 防弹衣</b><div style="color:#f59e0b">减伤 55% · 耐久 头230 / 甲250</div><div>高阶防护装备，可显著降低躯干命中伤害</div></div>`,
        `<div class="codex-card"><b>1 / 2 / 3级战术背包</b><div style="color:#34d399">容量 210 / 300 / 420</div><div>身上1/2号武器、已装配件与首槽手雷不计入负重</div></div>`
      ].join('');
    } else if (this.codexCat === 'meds') {
      cards = [
        ...Object.values(MEDS).map(m => `<div class="codex-card"><b>${m.name}</b> <span style="color:#38bdf8">重量 ${m.weight} · 读条 ${m.useTime}s</span><div style="color:#cbd5e1;margin-top:3px">${m.healTo ? `恢复生命至 ${m.healTo}` : m.healAdd ? `恢复 +${m.healAdd} 生命` : `能量条 +${m.boostAdd} (持续回血+微加速)`}</div></div>`),
        ...Object.values(UTILITIES).map(u => `<div class="codex-card" style="border-top:2px solid #60a5fa"><b>${u.name} [X]</b> <span style="color:#38bdf8">重量 ${u.weight} · 读条 ${u.useTime}s</span><div style="color:#cbd5e1;margin-top:3px">${u.description}</div></div>`)
      ].join('');
    } else if (this.codexCat === 'throwables') {
      cards = Object.values(THROWABLES).map(t => `<div class="codex-card"><b>${t.name}</b> <span style="color:#38bdf8">重量 ${t.weight} · 半径 ${t.radius}m</span><div style="color:#fde047">引信 ${t.fuseTime > 0 ? `${t.fuseTime.toFixed(1)}s` : '落地即爆'} · ${t.maxDamage > 0 ? `最高伤害 ${t.maxDamage}` : '战术效果'}</div><div style="color:#cbd5e1;margin-top:3px">${t.id === 'frag' ? '按住左键看抛物线，按 R 拉环启动5秒倒计时，右键切高/低抛' : t.id === 'smoke' ? '生成真实遮挡 AI 视线的浓烟球' : t.id === 'flash' ? '致盲范围内玩家与 AI' : '留下持续灼烧的火焰地带'}</div></div>`).join('');
    } else {
      cards = [
        ...Object.values(ACTIVE_CHIPS).filter(c => c.id !== 'none').map(c => `<div class="codex-card" style="border-top:2px solid ${c.color}"><b>[主动 T] ${c.name}</b><div style="color:#fde047">冷却 ${c.cooldown}s · 持续 ${c.duration}s</div><div>${c.description}</div></div>`),
        ...Object.values(PASSIVE_CHIPS).filter(c => c.id !== 'none').map(c => `<div class="codex-card" style="border-top:2px solid ${c.color}"><b>[被动] ${c.name}</b><div>${c.description}</div></div>`),
        ...Object.entries(ANOMALY_META).filter(([k]) => k !== 'NONE').map(([, a]) => `<div class="codex-card" style="border-top:2px solid ${a.color}"><b>[异象] ${a.name}</b><div>${a.description}</div></div>`),
        ...WEATHER_LIST.map(w => { const ws = WEATHER_SPECS[w]; return `<div class="codex-card" style="border-top:2px solid ${ws.color}"><b>[天气] ${ws.icon} ${ws.name}</b><div>${ws.description}</div></div>`; })
      ].join('');
    }
    return `
      <div class="codex-tabs">
        ${cats.map(c => `<button class="btn ${this.codexCat === c.id ? 'active' : ''}" data-ccat="${c.id}">${c.label}</button>`).join('')}
      </div>
      <div class="codex-grid">${cards}</div>
    `;
  }

  private renderPauseSettings(): void {
    const e = this.engine;
    const s = e.keybinds.settings;
    const actions = Object.keys(ACTION_LABELS) as KeyAction[];

    this.modalLayer.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-card">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;gap:8px;flex-wrap:wrap;">
            <div style="display:flex;gap:8px;">
              <button class="btn ${this.pauseTab === 'settings' ? 'active' : ''}" id="tab-settings">⚙️ 设置与按键绑定</button>
              <button class="btn ${this.pauseTab === 'codex' ? 'active' : ''}" id="tab-codex">📖 物品与武器图鉴</button>
            </div>
            <div style="display:flex;gap:8px;">
              <button class="btn" id="btn-set-fs">全屏锁定按键</button>
              <button class="btn active" id="btn-resume">继续游戏</button>
              <button class="btn danger" id="btn-lobby">返回大厅</button>
            </div>
          </div>

          ${this.pauseTab === 'codex' ? this.renderCodexHTML() : `
          <div style="display:grid;grid-template-columns:1fr 1.25fr;gap:18px;">
            <div>
              <h4 style="color:#38bdf8;margin-bottom:8px;">操作与画面</h4>
              <label style="font-size:12px;display:block;margin-bottom:10px;">鼠标灵敏度 (<b id="val-sens">${s.mouseSensitivity.toFixed(2)}</b>)<input type="range" id="s-sens" min="0.2" max="3" step="0.05" value="${s.mouseSensitivity}" style="width:100%" /></label>
              <label style="font-size:12px;display:block;margin-bottom:10px;">开镜灵敏度 (<b id="val-ads">${s.adsSensitivity.toFixed(2)}</b>)<input type="range" id="s-ads" min="0.2" max="1.6" step="0.05" value="${s.adsSensitivity}" style="width:100%" /></label>
              <label style="font-size:12px;display:block;margin-bottom:10px;">视野 FOV (<b id="val-fov">${s.fov}</b>)<input type="range" id="s-fov" min="60" max="105" step="1" value="${s.fov}" style="width:100%" /></label>
              <label style="font-size:12px;display:block;margin-bottom:10px;">音量 (<b id="val-vol">${Math.round(s.volume * 100)}%</b>)<input type="range" id="s-vol" min="0" max="1" step="0.05" value="${s.volume}" style="width:100%" /></label>
              <div style="display:flex;flex-direction:column;gap:8px;margin-bottom:10px;">
                <button class="toggle-btn ${s.sprintToggle ? 'on' : ''}" id="s-sprint-mode" style="width:100%">
                  奔跑模式 (Shift)：${s.sprintToggle ? '切换 (按一次生效)' : '按住 (Hold)'}
                </button>
                <button class="toggle-btn ${s.leanToggle ? 'on' : ''}" id="s-lean-mode" style="width:100%">
                  Q/E 探头模式：${s.leanToggle ? '切换 (Toggle)' : '按住 (Hold)'}
                </button>
              </div>
              <button class="btn" id="s-reset" style="width:100%">恢复全部默认按键</button>
            </div>

            <div>
              <h4 style="color:#fbbf24;margin-bottom:8px;">点击右侧按钮重新绑定按键</h4>
              <div style="max-height:380px;overflow-y:auto;padding-right:6px;">
                ${actions.map(act => `
                  <div class="bind-row">
                    <span>${ACTION_LABELS[act]}</span>
                    <button class="btn ${this.rebindingAction === act ? 'danger' : ''}" style="padding:3px 10px;font-size:11px;min-width:96px;" data-rebind="${act}">
                      ${this.rebindingAction === act ? '请按下新按键...' : formatCodeLabel(e.keybinds.binds[act])}
                    </button>
                  </div>
                `).join('')}
              </div>
            </div>
          </div>`}
        </div>
      </div>
    `;

    this.modalLayer.querySelector('#tab-settings')?.addEventListener('click', () => { this.pauseTab = 'settings'; this.renderModalState(true); });
    this.modalLayer.querySelector('#tab-codex')?.addEventListener('click', () => { this.pauseTab = 'codex'; this.renderModalState(true); });
    this.modalLayer.querySelectorAll('[data-ccat]').forEach(el => {
      el.addEventListener('click', () => { this.codexCat = el.getAttribute('data-ccat') as CodexCat; this.renderModalState(true); });
    });

    this.modalLayer.querySelector('#btn-resume')?.addEventListener('click', () => e.toggleOverlay('pause'));
    this.modalLayer.querySelector('#btn-lobby')?.addEventListener('click', () => e.backToLobby());
    this.modalLayer.querySelector('#btn-set-fs')?.addEventListener('click', () => void e.keybinds.requestFullscreenWithLock());
    this.modalLayer.querySelector('#s-sprint-mode')?.addEventListener('click', () => {
      s.sprintToggle = !s.sprintToggle; e.sprintToggled = false; e.keybinds.save(); this.renderModalState(true);
    });
    this.modalLayer.querySelector('#s-lean-mode')?.addEventListener('click', () => {
      s.leanToggle = !s.leanToggle; e.keybinds.save(); this.renderModalState(true);
    });
    this.modalLayer.querySelector('#s-reset')?.addEventListener('click', () => {
      e.keybinds.resetDefaults(); e.audio.volume = e.keybinds.settings.volume; this.renderModalState(true);
    });
    const wireRange = (id: string, valId: string, fmt: (v: number) => string, cb: (v: number) => void) => {
      const inp = this.modalLayer.querySelector(id) as HTMLInputElement;
      const valEl = this.modalLayer.querySelector(valId);
      inp?.addEventListener('input', () => {
        const v = parseFloat(inp.value);
        cb(v);
        if (valEl) valEl.textContent = fmt(v);
        e.keybinds.save();
      });
    };
    wireRange('#s-sens', '#val-sens', v => v.toFixed(2), v => s.mouseSensitivity = v);
    wireRange('#s-ads', '#val-ads', v => v.toFixed(2), v => s.adsSensitivity = v);
    wireRange('#s-fov', '#val-fov', v => `${Math.round(v)}`, v => s.fov = v);
    wireRange('#s-vol', '#val-vol', v => `${Math.round(v * 100)}%`, v => { s.volume = v; e.audio.volume = v; });

    this.modalLayer.querySelectorAll('[data-rebind]').forEach(el => {
      el.addEventListener('click', () => {
        const act = el.getAttribute('data-rebind') as KeyAction;
        this.rebindingAction = act; e.isRebindingKey = true; this.renderModalState(true);
        const cleanup = () => {
          this.rebindingAction = null; e.isRebindingKey = false;
          window.removeEventListener('keydown', onKey, true);
          window.removeEventListener('mousedown', onMouse, true);
          this.renderModalState(true);
        };
        const onKey = (ev: KeyboardEvent) => {
          ev.preventDefault(); ev.stopPropagation();
          e.keybinds.setBind(act, ev.code);
          cleanup();
        };
        const onMouse = (ev: MouseEvent) => {
          if (ev.button === 1) {
            ev.preventDefault(); ev.stopPropagation();
            e.keybinds.setBind(act, 'Mouse1');
            cleanup();
          }
        };
        window.addEventListener('keydown', onKey, true);
        window.addEventListener('mousedown', onMouse, true);
      });
    });
  }

  private renderEnded(): void {
    const e = this.engine;
    const st = e.stats;
    this.modalLayer.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-card" style="text-align:center;width:min(480px,92vw);">
          <h1 style="font-size:32px;color:${st.won ? '#fbbf24' : '#fb7185'};margin-bottom:8px;">
            ${st.won ? '大吉大利，今晚吃鸡！' : '遗憾淘汰，再战一局！'}
          </h1>
          <div style="font-size:18px;color:#94a3b8;margin-bottom:20px;">最终排名：#${st.rank}</div>
          <div style="display:grid;grid-template-columns:repeat(2,1fr);gap:10px;margin-bottom:22px;">
            <div class="panel">击杀数<div style="font-size:24px;font-weight:800;color:#fb7185">${st.kills}</div></div>
            <div class="panel">总伤害<div style="font-size:24px;font-weight:800;color:#fbbf24">${Math.round(st.damage)}</div></div>
            <div class="panel">爆头击杀<div style="font-size:24px;font-weight:800;color:#38bdf8">${st.headshots}</div></div>
            <div class="panel">生存时长<div style="font-size:24px;font-weight:800;color:#34d399">${Math.floor(st.survivalTime)}s</div></div>
          </div>
          <div style="display:flex;gap:12px;justify-content:center;">
            <button class="btn primary" id="btn-again">再来一局</button>
            <button class="btn" id="btn-end-lobby">返回大厅</button>
          </div>
        </div>
      </div>
    `;
    this.modalLayer.querySelector('#btn-again')?.addEventListener('click', () => e.startMatch(e.selectedMapId, e.difficulty));
    this.modalLayer.querySelector('#btn-end-lobby')?.addEventListener('click', () => e.backToLobby());
  }
}
