import { TILE } from './constants';
import { T, terrainClass } from './maps/terrain';
import type { AreaMap } from './maps/types';

const shoulders = new WeakMap<AreaMap, Uint8Array>();

export function roadTileAt(map: AreaMap, x: number, y: number) {
  return x >= 0 && y >= 0 && x < map.width && y < map.height &&
    terrainClass(map.terrain[y * map.width + x]) === T.Road;
}

export function roadShoulders(map: AreaMap) {
  let mask = shoulders.get(map);
  if (mask) return mask;

  mask = new Uint8Array(map.width * map.height);
  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) {
      const i = y * map.width + x;
      const t = map.terrain[i];
      // Ease the inside of a bend into soft ground, keeping paths, plazas and buildings clear.
      if (map.solid[i] || (t !== T.Grass && t !== T.GrassDark && t !== T.Dirt)) continue;
      const n = roadTileAt(map, x, y - 1), s = roadTileAt(map, x, y + 1);
      const w = roadTileAt(map, x - 1, y), e = roadTileAt(map, x + 1, y);
      mask[i] = (n && w ? 1 : 0) | (n && e ? 2 : 0) | (s && w ? 4 : 0) | (s && e ? 8 : 0);
    }
  }
  shoulders.set(map, mask);
  return mask;
}

/** True inside the original road or a rounded apron at an inside corner. */
export function roadPixelAt(map: AreaMap, x: number, y: number, mask = roadShoulders(map)) {
  const tx = Math.floor(x / TILE), ty = Math.floor(y / TILE);
  if (tx < 0 || ty < 0 || tx >= map.width || ty >= map.height) return false;
  if (roadTileAt(map, tx, ty)) return true;
  const bits = mask[ty * map.width + tx];
  if (!bits) return false;
  const u = x - tx * TILE, v = y - ty * TILE;
  const west = TILE - u, north = TILE - v;
  const radius = TILE * TILE;
  return !!(
    ((bits & 1) && west * west + north * north >= radius) ||
    ((bits & 2) && u * u + north * north >= radius) ||
    ((bits & 4) && west * west + v * v >= radius) ||
    ((bits & 8) && u * u + v * v >= radius)
  );
}
