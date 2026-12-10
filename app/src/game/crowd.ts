/** Neighbor grid for positional separation; rebuilt twice after steering each tick. */
export interface CrowdBody {
  alive: boolean;
  x: number;
  y: number;
  spawnT: number;
  def: { radius: number };
  boss: object | null;
}

const CELL = 104;

export class CrowdGrid {
  private readonly cols: number;
  private readonly rows: number;
  private readonly heads: Int16Array;
  private readonly next: Int16Array;

  constructor(width: number, height: number, capacity: number) {
    this.cols = Math.ceil(width / CELL);
    this.rows = Math.ceil(height / CELL);
    this.heads = new Int16Array(this.cols * this.rows);
    this.next = new Int16Array(capacity);
  }

  private column(x: number): number { return Math.max(0, Math.min(this.cols - 1, (x / CELL) | 0)); }
  private row(y: number): number { return Math.max(0, Math.min(this.rows - 1, (y / CELL) | 0)); }

  separate(list: readonly CrowdBody[]): void {
    this.heads.fill(-1);
    for (let i = 0; i < list.length; i++) {
      const z = list[i];
      if (!z.alive) continue;
      const slot = this.row(z.y) * this.cols + this.column(z.x);
      this.next[i] = this.heads[slot];
      this.heads[slot] = i;
    }
    for (let i = 0; i < list.length; i++) {
      const z = list[i];
      if (!z.alive || z.spawnT > 0) continue;
      const row = this.row(z.y), col = this.column(z.x);
      for (let r = Math.max(0, row - 1); r <= Math.min(this.rows - 1, row + 1); r++) {
        for (let c = Math.max(0, col - 1); c <= Math.min(this.cols - 1, col + 1); c++) {
          for (let j = this.heads[r * this.cols + c]; j >= 0; j = this.next[j]) {
            if (j <= i) continue;
            const other = list[j];
            if (other.spawnT > 0) continue;
            const min = (z.def.radius + other.def.radius) * 0.94 + 3;
            let dx = z.x - other.x, dy = z.y - other.y;
            const d2 = dx * dx + dy * dy;
            if (d2 >= min * min) continue;
            const d = Math.sqrt(d2);
            if (d > 1e-4) { dx /= d; dy /= d; }
            else {
              // Coincident enemies must still split, with no mutable RNG or NaNs.
              const a = (i * 3.883 + j * 2.399963) % (2 * Math.PI);
              dx = Math.cos(a); dy = Math.sin(a);
            }
            const push = Math.min(20, (min - d) * 0.82);
            const share = z.boss ? 0.12 : other.boss ? 0.88 : 0.5;
            z.x += dx * push * share; z.y += dy * push * share;
            other.x -= dx * push * (1 - share); other.y -= dy * push * (1 - share);
          }
        }
      }
    }
  }
}
