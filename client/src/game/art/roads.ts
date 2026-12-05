import { TILE, roadPixelAt, roadShoulders, roadTileAt, type AreaMap } from '@nsut/shared';
import { hash2, makeCanvas, rect } from './canvas';
import { P } from './palette';
import { TILESET_COLS, buildTileset, tileIndexAt } from './tiles';

const CHUNK = 8;
const cache = new WeakMap<AreaMap, { x: number; y: number; canvas: HTMLCanvasElement }[]>();

export function renderRoadCurves(map: AreaMap, add: (x: number, y: number, canvas: HTMLCanvasElement) => void) {
  const cached = cache.get(map);
  if (cached) {
    for (const chunk of cached) add(chunk.x, chunk.y, chunk.canvas);
    return;
  }
  const mask = roadShoulders(map);
  const patches = new Set<number>();
  const near = [[0, -1], [1, 0], [0, 1], [-1, 0]];

  for (let i = 0; i < mask.length; i++) {
    if (!mask[i]) continue;
    const x = i % map.width, y = Math.floor(i / map.width);
    patches.add(i);
    for (const [dx, dy] of near) {
      if (roadTileAt(map, x + dx, y + dy)) patches.add((y + dy) * map.width + x + dx);
    }
  }

  const chunks = new Map<string, { x: number; y: number; canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D }>();
  const tileset = buildTileset();
  for (const index of patches) {
    const tx = index % map.width, ty = Math.floor(index / map.width);
    const cx = Math.floor(tx / CHUNK) * CHUNK, cy = Math.floor(ty / CHUNK) * CHUNK;
    const key = `${cx}:${cy}`;
    let chunk = chunks.get(key);
    if (!chunk) {
      const [canvas, ctx] = makeCanvas(CHUNK * TILE, CHUNK * TILE);
      chunk = { x: cx * TILE, y: cy * TILE, canvas, ctx };
      chunks.set(key, chunk);
    }
    const gx = (tx - cx) * TILE, gy = (ty - cy) * TILE;
    const base = roadTileAt(map, tx, ty);
    if (base) {
      const row = Math.floor(tileIndexAt(map, tx, ty) / TILESET_COLS);
      // Redraw the tile without its original straight curbs, keeping lane markings.
      chunk.ctx.drawImage(tileset, 0, row * TILE, TILE, TILE, gx, gy, TILE, TILE);
    }
    const road = (x: number, y: number) => roadPixelAt(map, x, y, mask);
    for (let y = 0; y < TILE; y++) {
      for (let x = 0; x < TILE; x++) {
        const px = tx * TILE + x + 0.5, py = ty * TILE + y + 0.5;
        if (!base && !road(px, py)) continue;
        const edge = near.some(([dx, dy]) => !road(px + dx * 2, py + dy * 2));
        const shadow = !edge && near.some(([dx, dy]) => !road(px + dx * 3, py + dy * 3));
        if (edge) rect(chunk.ctx, gx + x, gy + y, 1, 1, P.curb);
        else if (shadow) rect(chunk.ctx, gx + x, gy + y, 1, 1, P.curbShadow);
        else if (!base) {
          const noise = hash2(tx * TILE + x, ty * TILE + y);
          rect(chunk.ctx, gx + x, gy + y, 1, 1, noise < 0.12 ? P.asphaltDark : noise > 0.94 ? P.asphaltLight : P.asphalt);
        }
      }
    }
  }
  const result = [...chunks.values()];
  cache.set(map, result);
  for (const chunk of result) add(chunk.x, chunk.y, chunk.canvas);
}
