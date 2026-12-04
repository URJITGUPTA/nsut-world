import { TILE } from '../constants';
import type { AreaMap } from './types';

/**
 * Export an area as a Tiled-compatible JSON map (orthogonal, 16px).
 * Layer "terrain" stores terrain ids (gid = terrain + 1 into a 1-tile-per-
 * terrain palette tileset), layer "collision" stores solidity, and object
 * group "objects" carries every placed object with its properties — so the
 * map can be inspected or edited in Tiled and re-imported.
 */
export function toTiledJSON(map: AreaMap) {
  return {
    type: 'map',
    version: '1.10',
    tiledversion: '1.10.2',
    orientation: 'orthogonal',
    renderorder: 'right-down',
    width: map.width,
    height: map.height,
    tilewidth: TILE,
    tileheight: TILE,
    infinite: false,
    properties: [
      { name: 'areaId', type: 'string', value: map.id },
      { name: 'indoor', type: 'bool', value: map.indoor },
    ],
    tilesets: [{ firstgid: 1, name: 'terrain', tilewidth: TILE, tileheight: TILE, tilecount: 32, columns: 8, image: '../assets/terrain-palette.png', imagewidth: 128, imageheight: 64 }],
    layers: [
      { id: 1, name: 'terrain', type: 'tilelayer', width: map.width, height: map.height, x: 0, y: 0, opacity: 1, visible: true, data: Array.from(map.terrain, (t) => t + 1) },
      { id: 2, name: 'collision', type: 'tilelayer', width: map.width, height: map.height, x: 0, y: 0, opacity: 0.4, visible: false, data: Array.from(map.solid) },
      {
        id: 3,
        name: 'objects',
        type: 'objectgroup',
        x: 0,
        y: 0,
        opacity: 1,
        visible: true,
        objects: map.objects.map((o, i) => ({
          id: i + 1,
          name: o.name ?? o.id,
          type: o.type,
          x: o.x * TILE,
          y: o.y * TILE,
          width: o.w * TILE,
          height: o.h * TILE,
          rotation: 0,
          visible: true,
          properties: Object.entries({ objectId: o.id, solid: o.solid, interact: o.interact, target: o.target, style: o.style, doorDx: o.doorDx, doorSide: o.doorSide, text: o.text, verified: o.verified })
            .filter(([, v]) => v !== undefined)
            .map(([name, value]) => ({ name, type: typeof value === 'boolean' ? 'bool' : typeof value === 'number' ? 'int' : 'string', value })),
        })),
      },
    ],
    nextlayerid: 4,
    nextobjectid: map.objects.length + 1,
  };
}
