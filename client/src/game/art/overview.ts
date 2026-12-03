import { TILE, type AreaMap } from '@nsut/shared';
import { drawBuilding } from './buildings';
import { makeCanvas } from './canvas';
import { propArt } from './props';
import { TILESET_COLS, buildTileset, tileIndexAt } from './tiles';

/**
 * Render a whole area to a single canvas using the same tiles/sprites as the
 * game (used for the animated main-menu backdrop — the game itself renders
 * modularly via the tilemap + sprites).
 */
export function renderOverview(map: AreaMap, region = { x: 0, y: 0, w: map.width, h: map.height }) {
  const [c, g] = makeCanvas(region.w * TILE, region.h * TILE);
  g.translate(-region.x * TILE, -region.y * TILE);
  const ts = buildTileset();
  for (let y = region.y; y < Math.min(map.height, region.y + region.h); y++)
    for (let x = region.x; x < Math.min(map.width, region.x + region.w); x++) {
      const i = tileIndexAt(map, x, y);
      g.drawImage(ts, (i % TILESET_COLS) * TILE, Math.floor(i / TILESET_COLS) * TILE, TILE, TILE, x * TILE, y * TILE, TILE, TILE);
    }
  const sprites: { depth: number; draw: () => void }[] = [];
  for (const o of map.objects) {
    if (o.x + o.w < region.x - 4 || o.y + o.h < region.y - 4 || o.x > region.x + region.w + 4 || o.y > region.y + region.h + 6) continue;
    if (o.type === 'building') {
      const art = drawBuilding(o);
      g.fillStyle = 'rgba(30,20,40,0.2)';
      g.fillRect((o.x + o.w) * TILE, o.y * TILE + 10, 7, o.h * TILE - 6);
      sprites.push({ depth: (o.y + o.h) * TILE, draw: () => g.drawImage(art.canvas, o.x * TILE - art.ox, o.y * TILE - art.oy) });
    } else {
      const art = propArt(o.type, o.style);
      if (!art) continue;
      const depth = art.layer === 'ground' ? -1 : art.layer === 'overhead' ? 1e6 : (o.y + o.h) * TILE;
      if (o.type.startsWith('tree')) {
        g.fillStyle = 'rgba(30,20,40,0.18)';
        g.beginPath();
        g.ellipse((o.x + 0.5) * TILE + 4, (o.y + 1) * TILE - 2, 15, 4, 0, 0, Math.PI * 2);
        g.fill();
      }
      sprites.push({ depth, draw: () => g.drawImage(art.canvas, o.x * TILE - art.ox, o.y * TILE - art.oy) });
    }
  }
  sprites.sort((a, b) => a.depth - b.depth).forEach((s) => s.draw());
  return c;
}
