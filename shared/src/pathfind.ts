import { T } from './maps/terrain';
import type { AreaMap } from './maps/types';

/** Walking cost per terrain: NPCs prefer footpaths, tolerate lawns, avoid roads. */
function cost(t: number) {
  switch (t) {
    case T.Path:
    case T.Plaza:
    case T.Steps:
    case T.ExitMat:
    case T.FloorWood:
    case T.FloorTile:
    case T.FloorCarpet:
      return 1;
    case T.Track:
    case T.Zebra:
      return 1.5;
    case T.Road:
    case T.RoadDashH:
    case T.RoadDashV:
    case T.Parking:
      return 3;
    default:
      return 2.5;
  }
}

/** Minimal binary heap keyed by f-score. */
class Heap {
  private a: number[] = [];
  private f: Float32Array;
  constructor(size: number) {
    this.f = new Float32Array(size);
  }
  get size() {
    return this.a.length;
  }
  push(i: number, f: number) {
    this.f[i] = f;
    const a = this.a;
    a.push(i);
    let k = a.length - 1;
    while (k > 0) {
      const p = (k - 1) >> 1;
      if (this.f[a[p]] <= this.f[a[k]]) break;
      [a[p], a[k]] = [a[k], a[p]];
      k = p;
    }
  }
  pop() {
    const a = this.a;
    const top = a[0];
    const last = a.pop()!;
    if (a.length) {
      a[0] = last;
      let k = 0;
      for (;;) {
        const l = 2 * k + 1,
          r = l + 1;
        let m = k;
        if (l < a.length && this.f[a[l]] < this.f[a[m]]) m = l;
        if (r < a.length && this.f[a[r]] < this.f[a[m]]) m = r;
        if (m === k) break;
        [a[m], a[k]] = [a[k], a[m]];
        k = m;
      }
    }
    return top;
  }
}

/**
 * 4-directional A* over an area's collision grid. `extraBlocked` marks
 * dynamic obstacles (e.g. parked cars). Returns tile waypoints (excluding the
 * start) or null if unreachable within `maxExpand` nodes.
 */
export function findPath(map: AreaMap, sx: number, sy: number, tx: number, ty: number, extraBlocked?: Uint8Array, maxExpand = 25_000): [number, number][] | null {
  const W = map.width,
    H = map.height;
  const ok = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H && !map.solid[y * W + x] && !(extraBlocked && extraBlocked[y * W + x]);
  if (!ok(tx, ty)) return null;
  const start = sy * W + sx,
    goal = ty * W + tx;
  const g = new Float32Array(W * H).fill(Infinity);
  const from = new Int32Array(W * H).fill(-1);
  const heap = new Heap(W * H);
  g[start] = 0;
  heap.push(start, 0);
  let expanded = 0;
  while (heap.size && expanded++ < maxExpand) {
    const i = heap.pop();
    if (i === goal) {
      const path: [number, number][] = [];
      for (let k = goal; k !== start; k = from[k]) path.push([k % W, (k / W) | 0]);
      return path.reverse();
    }
    const x = i % W,
      y = (i / W) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx,
        ny = y + dy;
      if (!ok(nx, ny)) continue;
      const ni = ny * W + nx;
      const ng = g[i] + cost(map.terrain[ni]);
      if (ng < g[ni]) {
        g[ni] = ng;
        from[ni] = i;
        heap.push(ni, ng + Math.abs(nx - tx) + Math.abs(ny - ty));
      }
    }
  }
  return null;
}
