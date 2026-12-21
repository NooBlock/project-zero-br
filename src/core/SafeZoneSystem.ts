export interface ZonePhaseSpec {
  phase: number;
  targetRadius: number;
  waitSeconds: number;
  shrinkSeconds: number;
  dps: number;
}

export const BR_ZONE_PHASES: ZonePhaseSpec[] = [
  { phase: 1, targetRadius: 340, waitSeconds: 95, shrinkSeconds: 55, dps: 1 },
  { phase: 2, targetRadius: 190, waitSeconds: 75, shrinkSeconds: 45, dps: 2 },
  { phase: 3, targetRadius: 100, waitSeconds: 60, shrinkSeconds: 40, dps: 4 },
  { phase: 4, targetRadius: 48, waitSeconds: 50, shrinkSeconds: 35, dps: 7 },
  { phase: 5, targetRadius: 18, waitSeconds: 40, shrinkSeconds: 25, dps: 10 },
  { phase: 6, targetRadius: 0, waitSeconds: 25, shrinkSeconds: 20, dps: 14 }
];

export const LARGE_BR_ZONE_PHASES: ZonePhaseSpec[] = [
  { phase: 1, targetRadius: 1050, waitSeconds: 135, shrinkSeconds: 85, dps: 1 },
  { phase: 2, targetRadius: 620, waitSeconds: 110, shrinkSeconds: 70, dps: 2 },
  { phase: 3, targetRadius: 360, waitSeconds: 85, shrinkSeconds: 55, dps: 3 },
  { phase: 4, targetRadius: 190, waitSeconds: 65, shrinkSeconds: 45, dps: 5 },
  { phase: 5, targetRadius: 95, waitSeconds: 50, shrinkSeconds: 35, dps: 8 },
  { phase: 6, targetRadius: 38, waitSeconds: 35, shrinkSeconds: 28, dps: 11 },
  { phase: 7, targetRadius: 0, waitSeconds: 25, shrinkSeconds: 22, dps: 15 }
];

export type ZoneStage = 'waiting' | 'shrinking' | 'finished' | 'disabled';

export interface ZoneStateSnapshot {
  phase: number;
  stage: ZoneStage;
  timer: number;
  blueX: number;
  blueZ: number;
  blueRadius: number;
  safeX: number;
  safeZ: number;
  safeRadius: number;
  dps: number;
  paused: boolean;
}

export class SafeZoneSystem {
  public blueX = 0;
  public blueZ = 0;
  public blueRadius = 600;
  public startBlueX = 0;
  public startBlueZ = 0;
  public startBlueRadius = 600;

  public safeX = 0;
  public safeZ = 0;
  public safeRadius = 340;

  public phaseIndex = 0; // 0..5
  public stage: ZoneStage = 'waiting';
  public timer = 0;
  public paused = false;
  public timeScale = 1.0;

  private rngState: number;
  private halfSize: number;
  public readonly phases: ZonePhaseSpec[];
  public onPhaseEnter?: (phase: number) => void;

  constructor(halfSize: number, enabled: boolean, seed = 42, phases?: ZonePhaseSpec[]) {
    this.halfSize = halfSize;
    this.phases = phases ?? (halfSize >= 1200 ? LARGE_BR_ZONE_PHASES : BR_ZONE_PHASES);
    this.rngState = seed >>> 0 || 1234567;
    this.blueRadius = halfSize * 1.5;
    this.startBlueRadius = this.blueRadius;

    if (!enabled) {
      this.stage = 'disabled';
      this.safeRadius = halfSize * 2;
      this.blueRadius = halfSize * 2;
      return;
    }

    this.setupPhase(0);
  }

  private rand(): number {
    this.rngState = (Math.imul(this.rngState, 1664525) + 1013904223) >>> 0;
    return this.rngState / 4294967296;
  }

  private setupPhase(index: number): void {
    if (index >= this.phases.length) {
      this.stage = 'finished';
      this.timer = 0;
      return;
    }
    this.phaseIndex = index;
    const spec = this.phases[index];

    this.startBlueX = this.blueX;
    this.startBlueZ = this.blueZ;
    this.startBlueRadius = this.blueRadius;

    const targetR = spec.targetRadius;
    if (index === 0) {
      // First circle biased away from extreme map edge
      const maxOffset = Math.max(0, this.halfSize - targetR - 45);
      const angle = this.rand() * Math.PI * 2;
      const dist = Math.sqrt(this.rand()) * maxOffset * 0.85;
      this.safeX = Math.cos(angle) * dist;
      this.safeZ = Math.sin(angle) * dist;
    } else {
      // Strictly inside current blue circle
      const maxShift = Math.max(0, this.blueRadius - targetR);
      const angle = this.rand() * Math.PI * 2;
      const dist = Math.sqrt(this.rand()) * maxShift * 0.88;
      this.safeX = this.blueX + Math.cos(angle) * dist;
      this.safeZ = this.blueZ + Math.sin(angle) * dist;
      // Keep playable inside border
      const clamp = Math.max(0, this.halfSize - 35);
      this.safeX = Math.max(-clamp, Math.min(clamp, this.safeX));
      this.safeZ = Math.max(-clamp, Math.min(clamp, this.safeZ));
    }
    this.safeRadius = targetR;
    this.stage = 'waiting';
    this.timer = spec.waitSeconds;
    this.onPhaseEnter?.(spec.phase);
  }

  public update(dt: number): void {
    if (this.stage === 'disabled' || this.stage === 'finished' || this.paused) return;
    const scaledDt = dt * this.timeScale;
    const spec = this.phases[this.phaseIndex];
    this.timer -= scaledDt;

    if (this.stage === 'waiting') {
      if (this.timer <= 0) {
        this.stage = 'shrinking';
        this.startBlueX = this.blueX;
        this.startBlueZ = this.blueZ;
        this.startBlueRadius = this.blueRadius;
        this.timer = spec.shrinkSeconds;
      }
    } else if (this.stage === 'shrinking') {
      const progress = Math.max(0, Math.min(1, 1 - this.timer / Math.max(0.001, spec.shrinkSeconds)));
      this.blueX = this.startBlueX + (this.safeX - this.startBlueX) * progress;
      this.blueZ = this.startBlueZ + (this.safeZ - this.startBlueZ) * progress;
      this.blueRadius = this.startBlueRadius + (this.safeRadius - this.startBlueRadius) * progress;

      if (this.timer <= 0) {
        this.blueX = this.safeX;
        this.blueZ = this.safeZ;
        this.blueRadius = this.safeRadius;
        this.setupPhase(this.phaseIndex + 1);
      }
    }
  }

  public forceNextPhase(): void {
    if (this.stage === 'disabled' || this.stage === 'finished') return;
    if (this.stage === 'waiting') {
      this.stage = 'shrinking';
      this.startBlueX = this.blueX;
      this.startBlueZ = this.blueZ;
      this.startBlueRadius = this.blueRadius;
      this.timer = this.phases[this.phaseIndex].shrinkSeconds;
    } else {
      this.blueX = this.safeX;
      this.blueZ = this.safeZ;
      this.blueRadius = this.safeRadius;
      this.setupPhase(this.phaseIndex + 1);
    }
  }

  public isOutsideBlue(x: number, z: number): boolean {
    if (this.stage === 'disabled') return false;
    if (this.phaseIndex === 0 && this.stage === 'waiting') return false;
    return Math.hypot(x - this.blueX, z - this.blueZ) > this.blueRadius;
  }

  public isOutsideSafe(x: number, z: number): boolean {
    if (this.stage === 'disabled') return false;
    return Math.hypot(x - this.safeX, z - this.safeZ) > this.safeRadius;
  }

  public getCurrentDps(): number {
    if (this.stage === 'disabled') return 0;
    const idx = Math.min(this.phaseIndex, this.phases.length - 1);
    return this.phases[idx].dps;
  }

  public getTotalPlannedSeconds(): number {
    return this.phases.reduce((acc, p) => acc + p.waitSeconds + p.shrinkSeconds, 0);
  }

  public getSnapshot(): ZoneStateSnapshot {
    return {
      phase: Math.min(this.phases.length, this.phaseIndex + 1),
      stage: this.stage,
      timer: Math.max(0, this.timer),
      blueX: this.blueX,
      blueZ: this.blueZ,
      blueRadius: this.blueRadius,
      safeX: this.safeX,
      safeZ: this.safeZ,
      safeRadius: this.safeRadius,
      dps: this.getCurrentDps(),
      paused: this.paused
    };
  }
}
