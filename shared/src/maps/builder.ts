import { doorApproach } from '../collision';
import { TILE } from '../constants';
import { propDef } from './props';
import { T, isSolidTerrain } from './terrain';
import type { AreaMap, Dir, MapObject, VehicleSpawn } from './types';

/** Small deterministic PRNG so client and server build identical maps. */
export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface BuildingSpec {
  id: string;
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
  style: string;
  /** Door offset along its edge. Omit for buildings without an interior. */
  doorDx?: number;
  doorSide?: MapObject['doorSide'];
  /** Interior area id this door leads to. */
  target?: string;
  /** Interior layout key (see interiors.ts). */
  layout?: string;
  /** Where the footprint comes from. */
  source?: 'osm' | 'osm-point' | 'manual' | 'placeholder';
  osmId?: number;
  /** Show a name plate on the facade. */
  label?: boolean;
  verified?: boolean;
  note?: string;
}

/**
 * Imperative helper used by blueprints. Everything placed through it is
 * recorded as structured data — never baked into one image.
 */
export class AreaBuilder {
  readonly terrain: Uint8Array;
  /** Tiles occupied by objects (used for scatter spacing). */
  readonly occupied: Uint8Array;
  /** Exact building footprints (no margin) — used for path routing. */
  readonly footprint: Uint8Array;
  private pendingDoors: { x: number; y: number; side?: MapObject['doorSide'] }[] = [];
  readonly objects: MapObject[] = [];
  readonly vehicleSpawns: VehicleSpawn[] = [];
  private counter = 0;

  constructor(
    readonly id: string,
    readonly width: number,
    readonly height: number,
    fillWith: number = T.Grass,
  ) {
    this.terrain = new Uint8Array(width * height).fill(fillWith);
    this.occupied = new Uint8Array(width * height);
    this.footprint = new Uint8Array(width * height);
  }

  inBounds(x: number, y: number) {
    return x >= 0 && y >= 0 && x < this.width && y < this.height;
  }

  get(x: number, y: number) {
    return this.inBounds(x, y) ? this.terrain[y * this.width + x] : T.Void;
  }

  set(x: number, y: number, t: number) {
    if (this.inBounds(x, y)) this.terrain[y * this.width + x] = t;
  }

  fill(t: number, x: number, y: number, w: number, h: number) {
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) this.set(i, j, t);
    return this;
  }

  /** Outline of a rectangle. */
  frame(t: number, x: number, y: number, w: number, h: number) {
    this.fill(t, x, y, w, 1).fill(t, x, y + h - 1, w, 1).fill(t, x, y, 1, h).fill(t, x + w - 1, y, 1, h);
    return this;
  }

  private occupy(x: number, y: number, w: number, h: number, margin = 0) {
    for (let j = y - margin; j < y + h + margin; j++)
      for (let i = x - margin; i < x + w + margin; i++) if (this.inBounds(i, j)) this.occupied[j * this.width + i] = 1;
  }

  isFree(x: number, y: number, w = 1, h = 1) {
    for (let j = y; j < y + h; j++)
      for (let i = x; i < x + w; i++) {
        if (!this.inBounds(i, j) || this.occupied[j * this.width + i]) return false;
      }
    return true;
  }

  /** Place a catalogue prop. */
  prop(type: string, x: number, y: number, extra: Partial<MapObject> = {}): MapObject {
    const def = propDef(type);
    const o: MapObject = {
      id: `${this.id}:${type}:${this.counter++}`,
      type,
      x,
      y,
      w: def.w,
      h: def.h,
      solid: def.solid,
      interact: def.interact,
      light: def.light,
      name: def.name,
      ...extra,
    };
    if (def.seats) {
      o.seats = def.seats(o);
      // Keep the stand-up spots clear of later props.
      for (const s of o.seats) this.occupy(Math.floor(s.standX / TILE), Math.floor((s.standY - 1) / TILE), 1, 1);
    }
    this.objects.push(o);
    this.occupy(x, y, o.w, o.h, type.startsWith('tree') ? 1 : 0);
    if (type === 'cyclestand') {
      const colors = ['#2f5e9e', '#c0392b', '#2e7d5b', '#e0a82e'];
      for (let i = 0; i < o.w; i++) this.vehicleSpawns.push({ kind: 'cycle', x: (x + i) * TILE + 8, y: (y + 1) * TILE - 2, dir: 'down', style: colors[(x + i) % colors.length] });
    }
    return o;
  }

  /**
   * A drivable vehicle spawn. (tx, ty) is the tile under the vehicle's
   * rear/feet point; cars occupy roughly 3x2 tiles around it.
   */
  vehicle(kind: VehicleSpawn['kind'], tx: number, ty: number, dir: Dir, style: string) {
    this.vehicleSpawns.push({ kind, x: tx * TILE + 8, y: (ty + 1) * TILE - 2, dir, style });
    // Reserve the spot so later props (lamps, trees, benches) never land on it.
    if (kind === 'car') this.occupy(tx - 1, ty - (dir === 'up' || dir === 'down' ? 1 : 0), dir === 'up' || dir === 'down' ? 1 : 3, dir === 'up' || dir === 'down' ? 2 : 1, 1);
    else this.occupy(tx, ty, 1, 1, 1);
  }

  /** Place a row of props stepping along x or y. */
  /** True if a footprint can host a decorative prop (not on a walkway, unless it is seating). */
  canDecorate(type: string, x: number, y: number) {
    const d = propDef(type);
    if (!this.isFree(x, y, d.w, d.h)) return false;
    if (type === 'bench') return true;
    for (let j = y; j < y + d.h; j++)
      for (let i = x; i < x + d.w; i++) {
        const t = this.get(i, j);
        if (t === T.Path || t === T.Road || t === T.RoadDashH || t === T.RoadDashV || t === T.Zebra || t === T.Parking || t === T.Void || t === T.Water || t === T.Wall) return false;
      }
    return true;
  }

  row(type: string, x1: number, x2: number, y: number, step: number, extra: Partial<MapObject> = {}) {
    for (let x = x1; x <= x2; x += step) if (this.canDecorate(type, x, y)) this.prop(type, x, y, extra);
  }

  col(type: string, x: number, y1: number, y2: number, step: number, extra: Partial<MapObject> = {}) {
    for (let y = y1; y <= y2; y += step) if (this.canDecorate(type, x, y)) this.prop(type, x, y, extra);
  }

  /**
   * A building footprint. The door tile sits on the bottom row; a footpath
   * stub is painted from the door down to the nearest walkway so every
   * entrance is reachable.
   */
  building(b: BuildingSpec): MapObject {
    const o: MapObject = {
      id: b.id,
      type: 'building',
      x: b.x,
      y: b.y,
      w: b.w,
      h: b.h,
      solid: true,
      name: b.name,
      style: b.style,
      doorDx: b.doorDx,
      doorSide: b.doorSide,
      target: b.target,
      interact: b.doorDx !== undefined && b.target ? 'door' : undefined,
      verified: b.verified ?? false,
      note: b.note,
      label: b.label ?? true,
      source: b.source,
    };
    this.objects.push(o);
    this.occupy(b.x, b.y, b.w, b.h, 1);
    for (let j = b.y; j < b.y + b.h; j++) for (let i = b.x; i < b.x + b.w; i++) if (this.inBounds(i, j)) this.footprint[j * this.width + i] = 1;
    // Clear terrain under the footprint to plaza so edges render cleanly.
    this.fill(T.Plaza, b.x, b.y, b.w, b.h);
    if (b.doorDx !== undefined) {
      const approach = doorApproach(b);
      this.pendingDoors.push({ ...approach, side: b.doorSide });
      if (b.doorSide) this.occupy(approach.x, approach.y, 1, 1);
    }
    return o;
  }

  /**
   * Route a footpath from every door to the nearest walkway (BFS over open
   * ground, never through buildings or water) so each entrance is reachable.
   * Call once after all buildings are placed.
   */
  connectDoors(maxDist = 60) {
    const hard = new Set<number>([T.Path, T.Plaza, T.Road, T.RoadDashH, T.RoadDashV, T.Parking, T.Zebra, T.Steps, T.Track]);
    const soft = new Set<number>([T.Grass, T.GrassDark, T.Flowers, T.Dirt, T.Field, T.Court, T.CourtClay]);
    const W = this.width;
    for (const d of this.pendingDoors) {
      const start = d.y * W + d.x;
      if (!this.inBounds(d.x, d.y) || this.footprint[start]) continue;
      const prev = new Int32Array(W * this.height).fill(-1);
      const q = [start];
      prev[start] = start;
      let found = -1;
      const horizontal = d.side === 'left' || d.side === 'right';
      const outward = d.side === 'left' || d.side === 'up' ? -1 : 1;
      const directions = horizontal
        ? [[outward, 0], [0, 1], [0, -1], [-outward, 0]]
        : [[0, outward], [-1, 0], [1, 0], [0, -outward]];
      for (let qi = 0; qi < q.length; qi++) {
        const i = q[qi];
        const x = i % W,
          y = (i / W) | 0;
        if (i !== start && hard.has(this.terrain[i]) && !this.footprint[i]) {
          found = i;
          break;
        }
        if (Math.abs(x - d.x) + Math.abs(y - d.y) > maxDist) continue;
        for (const [dx, dy] of directions) {
          const nx = x + dx,
            ny = y + dy;
          if (!this.inBounds(nx, ny)) continue;
          const ni = ny * W + nx;
          if (prev[ni] !== -1 || this.footprint[ni]) continue;
          const t = this.terrain[ni];
          if (!soft.has(t) && !hard.has(t)) continue;
          prev[ni] = i;
          q.push(ni);
        }
      }
      if (found < 0) continue;
      for (let i = prev[found]; i !== start; i = prev[i]) {
        const x = i % W,
          y = (i / W) | 0;
        if (soft.has(this.terrain[i])) this.set(x, y, T.Path);
      }
      if (soft.has(this.terrain[start])) this.set(d.x, d.y, T.Path);
      // Widen the doorstep.
      for (const offset of [-1, 1]) {
        const x = d.x + (horizontal ? 0 : offset), y = d.y + (horizontal ? offset : 0);
        if (soft.has(this.get(x, y)) && !this.footprint[y * W + x]) this.set(x, y, T.Path);
      }
    }
    this.pendingDoors = [];
  }

  /** Scatter props on matching terrain with spacing, deterministic per seed. */
  scatter(types: string[], density: number, seed: number, allowed: number[], zone?: { x: number; y: number; w: number; h: number }, where?: (x: number, y: number) => boolean) {
    const rand = mulberry32(seed);
    const ok = new Set(allowed);
    const x0 = zone?.x ?? 0,
      y0 = zone?.y ?? 0,
      x1 = zone ? zone.x + zone.w : this.width,
      y1 = zone ? zone.y + zone.h : this.height;
    for (let y = y0 + 1; y < y1 - 1; y++)
      for (let x = x0 + 1; x < x1 - 1; x++) {
        if (rand() > density) continue;
        if (where && !where(x, y)) continue;
        let clear = true;
        for (let j = -1; j <= 1 && clear; j++)
          for (let i = -1; i <= 1 && clear; i++) {
            if (!ok.has(this.get(x + i, y + j)) || !this.isFree(x + i, y + j)) clear = false;
          }
        if (!clear) continue;
        this.prop(types[Math.floor(rand() * types.length)], x, y);
      }
  }

  finalize(opts: {
    name: string;
    spawn: { x: number; y: number };
    indoor: boolean;
    exit?: AreaMap['exit'];
    field?: AreaMap['field'];
  }): AreaMap {
    const solid = new Uint8Array(this.width * this.height);
    for (let i = 0; i < solid.length; i++) solid[i] = isSolidTerrain(this.terrain[i]) ? 1 : 0;
    for (const o of this.objects) {
      if (!o.solid) continue;
      for (let j = o.y; j < o.y + o.h; j++)
        for (let i = o.x; i < o.x + o.w; i++) if (this.inBounds(i, j)) solid[j * this.width + i] = 1;
    }
    return {
      id: this.id,
      name: opts.name,
      width: this.width,
      height: this.height,
      terrain: this.terrain,
      solid,
      objects: this.objects,
      spawn: opts.spawn,
      indoor: opts.indoor,
      exit: opts.exit,
      field: opts.field,
      vehicleSpawns: this.vehicleSpawns,
    };
  }
}
