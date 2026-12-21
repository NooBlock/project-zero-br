import * as THREE from 'three';
import { WEAPONS } from '../data/weapons';
import { AIAgent } from '../ai/AISystem';
import { LootItem, Vec3 } from '../core/types';
import { Vehicle } from '../world/VehicleSystem';
import { AirdropCrate } from '../innovation/InnovationSystem';

export class ESPRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private v = new THREE.Vector3();

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
  }

  public resize(width: number, height: number): void {
    this.canvas.width = width;
    this.canvas.height = height;
  }

  private project(x: number, y: number, z: number, camera: THREE.PerspectiveCamera): { sx: number; sy: number; visible: boolean } {
    this.v.set(x, y, z).project(camera);
    if (this.v.z < -1 || this.v.z > 1) return { sx: 0, sy: 0, visible: false };
    return {
      sx: (this.v.x * 0.5 + 0.5) * this.canvas.width,
      sy: (-this.v.y * 0.5 + 0.5) * this.canvas.height,
      visible: true
    };
  }

  public render(params: {
    camera: THREE.PerspectiveCamera;
    playerPos: Vec3;
    agents: AIAgent[];
    loot: LootItem[];
    vehicles: Vehicle[];
    airdrops: AirdropCrate[];
    espEnemies: boolean;
    espLootAndVehicles: boolean;
    radarActive: boolean;
  }): void {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);

    const drawEnemies = params.espEnemies || params.radarActive;
    if (!drawEnemies && !params.espLootAndVehicles) return;

    ctx.font = 'bold 11px system-ui, sans-serif';
    ctx.textAlign = 'center';

    if (drawEnemies) {
      for (const a of params.agents) {
        if (!a.alive) continue;
        const dist = Math.hypot(a.position.x - params.playerPos.x, a.position.z - params.playerPos.z);
        if (!params.espEnemies && dist > 95) continue; // Pulse radar range 95m

        const pFeet = this.project(a.position.x, a.position.y, a.position.z, params.camera);
        const pHead = this.project(a.position.x, a.position.y + 1.85, a.position.z, params.camera);
        if (!pFeet.visible || !pHead.visible) continue;

        const h = Math.max(16, Math.abs(pFeet.sy - pHead.sy));
        const w = h * 0.52;
        const x = pHead.sx - w / 2;
        const y = pHead.sy;

        if (params.espEnemies) {
          ctx.strokeStyle = '#ff3b5c';
          ctx.lineWidth = 1.5;
          ctx.strokeRect(x, y, w, h);

          // HP bar
          const hpFrac = Math.max(0, a.hp / a.maxHp);
          ctx.fillStyle = 'rgba(0,0,0,0.65)';
          ctx.fillRect(x - 6, y, 4, h);
          ctx.fillStyle = hpFrac > 0.5 ? '#22c55e' : hpFrac > 0.25 ? '#f59e0b' : '#ef4444';
          ctx.fillRect(x - 6, y + h * (1 - hpFrac), 4, h * hpFrac);

          const wName = a.weaponId ? (WEAPONS[a.weaponId]?.shortName ?? '') : '空手';
          ctx.fillStyle = '#fff';
          ctx.fillText(`${a.name} [${Math.round(dist)}m]`, pHead.sx, y - 5);
          ctx.fillStyle = '#fde047';
          ctx.fillText(wName, pHead.sx, y + h + 12);
        } else {
          // Pulse Radar diamond ping
          ctx.strokeStyle = '#38bdf8';
          ctx.lineWidth = 2;
          ctx.beginPath();
          const cx = pHead.sx;
          const cy = (pHead.sy + pFeet.sy) / 2;
          ctx.moveTo(cx, cy - 10);
          ctx.lineTo(cx + 10, cy);
          ctx.lineTo(cx, cy + 10);
          ctx.lineTo(cx - 10, cy);
          ctx.closePath();
          ctx.stroke();
          ctx.fillStyle = '#38bdf8';
          ctx.fillText(`${Math.round(dist)}m`, cx, cy - 14);
        }
      }
    }

    if (params.espLootAndVehicles) {
      for (const drop of params.airdrops) {
        const p = this.project(drop.x, drop.y + 1.8, drop.z, params.camera);
        if (!p.visible) continue;
        const d = Math.hypot(drop.x - params.playerPos.x, drop.z - params.playerPos.z);
        ctx.fillStyle = '#fb7185';
        ctx.fillText(`★ 空投 [${Math.round(d)}m]`, p.sx, p.sy);
      }

      for (const v of params.vehicles) {
        if (!v.alive) continue;
        const d = Math.hypot(v.x - params.playerPos.x, v.z - params.playerPos.z);
        if (d > 260) continue;
        const p = this.project(v.x, v.y + 2.2, v.z, params.camera);
        if (!p.visible) continue;
        ctx.fillStyle = '#38bdf8';
        ctx.fillText(`${v.type === 'jeep' ? '吉普' : '摩托'} [${Math.round(d)}m]`, p.sx, p.sy);
      }

      for (const item of params.loot) {
        if (item.rarity !== 'mythic' && item.rarity !== 'epic') continue;
        const d = Math.hypot(item.position.x - params.playerPos.x, item.position.z - params.playerPos.z);
        if (d > 140) continue;
        const p = this.project(item.position.x, item.position.y + 0.9, item.position.z, params.camera);
        if (!p.visible) continue;
        ctx.fillStyle = item.rarity === 'mythic' ? '#f43f5e' : '#c084fc';
        ctx.fillText(`${item.label} [${Math.round(d)}m]`, p.sx, p.sy);
      }
    }
  }
}
