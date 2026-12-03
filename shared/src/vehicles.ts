import { FEET_H, FEET_W, TILE } from './constants';
import { isBlocked } from './collision';
import { T } from './maps/terrain';
import type { AreaMap, Dir } from './maps/types';

export type VehicleKind = 'cycle' | 'scooter' | 'car';

export interface VehicleDef {
  name: string;
  /** Top speed, px/s. */
  speed: number;
  /** Acceleration smoothing rate (1/s). 0 = instant. */
  accel: number;
  /** Cars must keep their whole footprint on road surfaces. */
  roadOnly: boolean;
  /** Parked vehicles of this kind block people walking. */
  blocksWhenParked: boolean;
  /** The rider's sprite is hidden (they're inside). */
  enclosed: boolean;
}

export const VEHICLES: Record<VehicleKind, VehicleDef> = {
  cycle: { name: 'cycle', speed: 150, accel: 0, roadOnly: false, blocksWhenParked: false, enclosed: false },
  scooter: { name: 'scooter', speed: 185, accel: 5, roadOnly: false, blocksWhenParked: false, enclosed: false },
  car: { name: 'car', speed: 220, accel: 2.6, roadOnly: true, blocksWhenParked: true, enclosed: true },
};

export const PASSENGER_CAPACITY: Record<VehicleKind, number> = { cycle: 0, scooter: 1, car: 2 };

export function passengerOffset(kind: VehicleKind, dir: Dir, seat: number) {
  if (kind === 'car') return { x: seat === 0 ? -13 : 13, y: 0 };
  return { x: dir === 'left' ? 9 : dir === 'right' ? -9 : 0, y: dir === 'up' ? 7 : dir === 'down' ? -7 : 0 };
}

/** Collision box (centred on x, bottom on y) for a vehicle facing `dir`. */
export function vehicleBox(kind: VehicleKind, dir: Dir) {
  if (kind !== 'car') return { w: FEET_W, h: FEET_H };
  return dir === 'left' || dir === 'right' ? { w: 36, h: 12 } : { w: 16, h: 26 };
}

const ROAD = new Set<number>([T.Road, T.RoadDashH, T.RoadDashV, T.Zebra, T.Parking]);

/** True when every tile under the box is drivable road. */
export function onRoad(map: AreaMap, x: number, y: number, w: number, h: number) {
  const x0 = Math.floor((x - w / 2) / TILE),
    x1 = Math.floor((x + w / 2 - 0.01) / TILE);
  const y0 = Math.floor((y - h) / TILE),
    y1 = Math.floor((y - 0.01) / TILE);
  for (let ty = y0; ty <= y1; ty++)
    for (let tx = x0; tx <= x1; tx++) {
      if (tx < 0 || ty < 0 || tx >= map.width || ty >= map.height) return false;
      if (!ROAD.has(map.terrain[ty * map.width + tx])) return false;
    }
  return true;
}

export interface VehicleLike {
  id: string;
  kind: VehicleKind;
  x: number;
  y: number;
  dir: Dir;
  rider: string | null;
}

function overlaps(ax: number, ay: number, aw: number, ah: number, bx: number, by: number, bw: number, bh: number) {
  return Math.abs(ax - bx) * 2 < aw + bw && Math.abs(ay - ah / 2 - (by - bh / 2)) * 2 < ah + bh;
}

/** Does a box at (x, y) hit a parked vehicle that blocks movement? */
export function hitsParked(vehicles: VehicleLike[], x: number, y: number, w: number, h: number, ignoreId?: string | null) {
  for (const v of vehicles) {
    if (v.rider || v.id === ignoreId || !VEHICLES[v.kind].blocksWhenParked) continue;
    const b = vehicleBox(v.kind, v.dir);
    if (overlaps(x, y, w, h, v.x, v.y, b.w, b.h)) return true;
  }
  return false;
}

/** Blocked test for a moving body: walker (kind null) or a vehicle. */
export function bodyBlocked(map: AreaMap, vehicles: VehicleLike[], kind: VehicleKind | null, dir: Dir, x: number, y: number, selfVehicle?: string | null) {
  const box = kind ? vehicleBox(kind, dir) : { w: FEET_W, h: FEET_H };
  if (isBlocked(map, x, y, box.w, box.h)) return true;
  if (kind && VEHICLES[kind].roadOnly && !onRoad(map, x, y, box.w, box.h)) return true;
  return hitsParked(vehicles, x, y, box.w, box.h, selfVehicle);
}

/**
 * Per-axis move for any body. Cars keep their previous orientation if the
 * turned box wouldn't fit, so they never get wedged while steering.
 */
export function moveBody(map: AreaMap, vehicles: VehicleLike[], kind: VehicleKind | null, dir: Dir, prevDir: Dir, x: number, y: number, dx: number, dy: number, selfVehicle?: string | null) {
  // A walker already overlapping a parked car (it parked on them) can step out freely.
  if (!kind && hitsParked(vehicles, x, y, FEET_W, FEET_H)) vehicles = [];
  let d = dir;
  if (kind === 'car' && d !== prevDir && bodyBlocked(map, vehicles, kind, d, x, y, selfVehicle)) d = prevDir;
  let nx = x + dx;
  if (bodyBlocked(map, vehicles, kind, d, nx, y, selfVehicle)) nx = x;
  let ny = y + dy;
  if (bodyBlocked(map, vehicles, kind, d, nx, ny, selfVehicle)) ny = y;
  return { x: nx, y: ny, dir: d };
}

/** Where a driver steps out: beside the vehicle, on a free walkable spot. */
export function exitSpot(map: AreaMap, vehicles: VehicleLike[], v: VehicleLike) {
  const b = vehicleBox(v.kind, v.dir);
  const horizontal = v.dir === 'left' || v.dir === 'right';
  // Prefer the driver's side: in front (south) for side-on cars, left for others.
  const candidates = horizontal
    ? [[0, 16], [0, -b.h - 4], [-b.w / 2 - 8, 0], [b.w / 2 + 8, 0], [0, 26], [0, -b.h - 14]]
    : [[-b.w / 2 - 8, -6], [b.w / 2 + 8, -6], [0, 12], [0, -b.h - 4], [-b.w / 2 - 8, 8], [b.w / 2 + 8, 8]];
  for (const [dx, dy] of candidates) {
    const x = v.x + dx,
      y = v.y + dy;
    if (!bodyBlocked(map, vehicles, null, 'down', x, y)) return { x, y };
  }
  return null;
}
