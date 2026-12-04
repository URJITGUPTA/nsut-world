import { FEET_H, FEET_W, TILE } from './constants';
import type { AreaMap, MapObject } from './maps/types';

export function tileSolid(map: AreaMap, tx: number, ty: number) {
  if (tx < 0 || ty < 0 || tx >= map.width || ty >= map.height) return true;
  return map.solid[ty * map.width + tx] === 1;
}

/** True when the feet box at (x, y) overlaps any blocked tile. */
export function isBlocked(map: AreaMap, x: number, y: number, w = FEET_W, h = FEET_H) {
  const x0 = Math.floor((x - w / 2) / TILE);
  const x1 = Math.floor((x + w / 2 - 0.01) / TILE);
  const y0 = Math.floor((y - h) / TILE);
  const y1 = Math.floor((y - 0.01) / TILE);
  for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) if (tileSolid(map, tx, ty)) return true;
  return false;
}

/**
 * Move with per-axis collision resolution so the player slides along walls.
 * Returns the resolved position.
 */
export function moveWithCollision(map: AreaMap, x: number, y: number, dx: number, dy: number) {
  let nx = x + dx;
  if (isBlocked(map, nx, y)) nx = x;
  let ny = y + dy;
  if (isBlocked(map, nx, ny)) ny = y;
  return { x: nx, y: ny };
}

/** Distance (px) from a point to an object's footprint rectangle. */
export function distToObject(o: Pick<MapObject, 'x' | 'y' | 'w' | 'h'>, px: number, py: number) {
  const rx = o.x * TILE,
    ry = o.y * TILE,
    rw = o.w * TILE,
    rh = o.h * TILE;
  const cx = Math.max(rx, Math.min(px, rx + rw));
  const cy = Math.max(ry, Math.min(py, ry + rh));
  return Math.hypot(px - cx, py - cy);
}

/** Door tile on the building edge. */
export function doorRect(o: Pick<MapObject, 'x' | 'y' | 'w' | 'h' | 'doorDx' | 'doorSide'>) {
  const offset = o.doorDx ?? 0;
  if (o.doorSide === 'left' || o.doorSide === 'right') {
    return { x: o.doorSide === 'left' ? o.x : o.x + o.w - 1, y: o.y + offset, w: 1, h: 1 };
  }
  return { x: o.x + offset, y: o.doorSide === 'up' ? o.y : o.y + o.h - 1, w: 1, h: 1 };
}

/** Walkable tile directly outside a building door. */
export function doorApproach(o: Parameters<typeof doorRect>[0]) {
  const { x, y } = doorRect(o);
  if (o.doorSide === 'left' || o.doorSide === 'right') return { x: x + (o.doorSide === 'left' ? -1 : 1), y };
  return { x, y: y + (o.doorSide === 'up' ? -1 : 1) };
}

/** Find the nearest walkable position to (x, y), spiralling outward. */
export function nearestFree(map: AreaMap, x: number, y: number) {
  if (!isBlocked(map, x, y)) return { x, y };
  for (let r = 4; r < 160; r += 4) {
    for (let a = 0; a < 16; a++) {
      const nx = x + Math.cos((a / 16) * Math.PI * 2) * r;
      const ny = y + Math.sin((a / 16) * Math.PI * 2) * r;
      if (!isBlocked(map, nx, ny)) return { x: nx, y: ny };
    }
  }
  return { ...map.spawn };
}
