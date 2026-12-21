import { LootItem } from '../core/types';

/**
 * O(1) 2D Spatial Hash Index for 2,000+ ground loot items across 3600m x 3600m maps.
 */
export class LootSpatialIndex {
  private readonly cellSize = 32;
  private grid = new Map<string, Set<LootItem>>();
  private byId = new Map<string, LootItem>();
  private keyById = new Map<string, string>();
  public readonly specialItems = new Set<LootItem>(); // deathboxes & airdrops always visible

  private key(x: number, z: number): string {
    return `${Math.floor(x / this.cellSize)},${Math.floor(z / this.cellSize)}`;
  }

  public clear(): void {
    this.grid.clear();
    this.byId.clear();
    this.keyById.clear();
    this.specialItems.clear();
  }

  public loadAll(items: LootItem[]): void {
    this.clear();
    for (let i = 0; i < items.length; i++) {
      this.add(items[i]);
    }
  }

  public add(item: LootItem): void {
    if (this.byId.has(item.id)) {
      this.remove(item.id);
    }
    this.byId.set(item.id, item);
    const k = this.key(item.position.x, item.position.z);
    this.keyById.set(item.id, k);
    let set = this.grid.get(k);
    if (!set) {
      set = new Set();
      this.grid.set(k, set);
    }
    set.add(item);
    if (item.kind === 'airdrop' || item.kind === 'deathbox') {
      this.specialItems.add(item);
    }
  }

  public remove(id: string): LootItem | null {
    const item = this.byId.get(id);
    if (!item) return null;
    this.byId.delete(id);
    const k = this.keyById.get(id);
    this.keyById.delete(id);
    if (k) {
      const set = this.grid.get(k);
      if (set) {
        set.delete(item);
        if (set.size === 0) this.grid.delete(k);
      }
    }
    this.specialItems.delete(item);
    return item;
  }

  public get(id: string): LootItem | undefined {
    return this.byId.get(id);
  }

  public size(): number {
    return this.byId.size;
  }

  public queryRadius(x: number, z: number, radius: number, includeSpecial = false): LootItem[] {
    const res: LootItem[] = [];
    const seen = new Set<string>();
    const minCX = Math.floor((x - radius) / this.cellSize);
    const maxCX = Math.floor((x + radius) / this.cellSize);
    const minCZ = Math.floor((z - radius) / this.cellSize);
    const maxCZ = Math.floor((z + radius) / this.cellSize);
    const rSq = radius * radius;

    for (let cx = minCX; cx <= maxCX; cx++) {
      for (let cz = minCZ; cz <= maxCZ; cz++) {
        const set = this.grid.get(`${cx},${cz}`);
        if (!set) continue;
        for (const item of set) {
          const dx = item.position.x - x;
          const dz = item.position.z - z;
          if (dx * dx + dz * dz <= rSq) {
            res.push(item);
            seen.add(item.id);
          }
        }
      }
    }
    if (includeSpecial) {
      for (const sp of this.specialItems) {
        if (!seen.has(sp.id)) res.push(sp);
      }
    }
    return res;
  }
}
