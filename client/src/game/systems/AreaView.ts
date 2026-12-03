import Phaser from 'phaser';
import { TILE, type AreaMap, type MapObject } from '@nsut/shared';
import { BUILDING_TOP } from '../art/buildings';
import { TILESET_KEY, buildTileData } from '../art/tiles';
import { ensureBuildingTexture, ensurePropTexture } from '../textures';

export interface LightSource {
  x: number;
  y: number;
  r: number;
}

export interface LitWindow {
  key: string;
  x: number;
  y: number;
  img: Phaser.GameObjects.Image;
}

const DEPTH_GROUND = -10_000;
const DEPTH_SHADOW = -9_000;
export const DEPTH_OVERHEAD = 90_000;

/**
 * Renders one area (campus or an interior) from its structured map data:
 * a tilemap ground layer, y-sorted buildings/props, static shadows, and
 * the light sources the Lighting system uses at night.
 */
export class AreaView {
  readonly objects: Phaser.GameObjects.GameObject[] = [];
  readonly lights: LightSource[] = [];
  readonly windows: LitWindow[] = [];
  readonly glows: Phaser.GameObjects.Image[] = [];
  private tilemap: Phaser.Tilemaps.Tilemap;

  constructor(
    private scene: Phaser.Scene,
    readonly map: AreaMap,
    private magic = false,
  ) {
    this.tilemap = scene.make.tilemap({ data: buildTileData(map), tileWidth: TILE, tileHeight: TILE });
    const tiles = this.tilemap.addTilesetImage(TILESET_KEY, TILESET_KEY, TILE, TILE, 0, 0)!;
    const layer = this.tilemap.createLayer(0, tiles, 0, 0)!;
    layer.setDepth(DEPTH_GROUND);
    if (magic) layer.setTint(map.indoor ? 0xd9c9ef : 0xb8b3e3);
    this.objects.push(layer);

    const shadows = scene.add.graphics().setDepth(DEPTH_SHADOW);
    this.objects.push(shadows);

    for (const o of map.objects) {
      if (o.type === 'building') this.addBuilding(o, shadows);
      else this.addProp(o, shadows);
    }
  }

  private addBuilding(o: MapObject, shadows: Phaser.GameObjects.Graphics) {
    const { key, litKey, art } = ensureBuildingTexture(this.scene, o);
    const x = o.x * TILE - art.ox,
      y = o.y * TILE - art.oy;
    const bottom = (o.y + o.h) * TILE;
    const img = this.scene.add.image(x, y, key).setOrigin(0, 0).setDepth(bottom);
    this.objects.push(img);
    if (this.magic) {
      img.setTint(0xc3b3ed);
      const lanterns=this.scene.add.graphics().setDepth(bottom+2);
      this.objects.push(lanterns);
      for (const dx of [9, o.w*TILE-9]) {
        const lx=o.x*TILE+dx, ly=bottom-12;
        lanterns.fillStyle(0x9b7bf2,0.25).fillCircle(lx,ly,12);
        lanterns.fillStyle(0xffd7a7).fillRect(lx-2,ly-4,4,7);
        lanterns.fillStyle(0xf0ddff).fillCircle(lx,ly-1,2);
        this.lights.push({x:lx,y:ly,r:44});
      }
    }
    // Shadow cast to the lower-right
    shadows.fillStyle(0x1e1428, 0.2).fillRect((o.x + o.w) * TILE, o.y * TILE + 10, 7, o.h * TILE - 6);
    shadows.fillStyle(0x1e1428, 0.2).fillRect(o.x * TILE + 8, bottom, o.w * TILE - 1, 4);
    // Lit windows (night)
    const lit = this.scene.add.image(x, y, litKey).setOrigin(0, 0).setDepth(bottom + 0.5).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0);
    this.objects.push(lit);
    this.windows.push({ key: litKey, x, y, img: lit });
    // Name plate. Placeholders (not in OpenStreetMap) get a grey "?" plate.
    if (o.label !== false && o.name) {
      const placeholder = o.source === 'placeholder';
      const text = (placeholder ? o.name.replace(/\s*\(unmapped\)/i, '') + ' ?' : o.name).toUpperCase();
      const label = this.scene.add
        .text((o.x + o.w / 2) * TILE, o.y * TILE + art.signY - 1, text, {
          fontFamily: 'Silkscreen, monospace',
          fontSize: '8px',
          color: '#fbf6e8',
          backgroundColor: placeholder ? '#5d6168' : '#7a1f2e',
          padding: { x: 3, y: 1 },
          resolution: 1,
        })
        .setOrigin(0.5, 0)
        .setDepth(bottom + 1);
      if (label.width > o.w * TILE - 4) label.setScale((o.w * TILE - 4) / label.width, 1);
      this.objects.push(label);
    }
    if (o.doorDx !== undefined) {
      this.lights.push({ x: (o.x + o.doorDx) * TILE + 8, y: bottom - 6, r: 34 });
      void BUILDING_TOP;
    }
  }

  private addProp(o: MapObject, shadows: Phaser.GameObjects.Graphics) {
    const tex = ensurePropTexture(this.scene, o.type, o.style);
    if (!tex) return;
    const { key, art } = tex;
    const x = o.x * TILE - art.ox,
      y = o.y * TILE - art.oy;
    const bottom = (o.y + o.h) * TILE;
    const depth = art.layer === 'ground' ? DEPTH_SHADOW + 1 : art.layer === 'overhead' ? DEPTH_OVERHEAD + o.y : bottom;
    const img = this.scene.add.image(x, y, key).setOrigin(0, 0).setDepth(depth);
    this.objects.push(img);

    if (o.type.startsWith('tree') || o.type === 'bush') {
      const cx = (o.x + 0.5) * TILE;
      shadows.fillStyle(0x1e1428, 0.18).fillEllipse(cx + 4, bottom - 2, o.type === 'bush' ? 16 : o.type === 'tree_ashoka' ? 14 : 30, o.type === 'bush' ? 5 : 8);
    } else if (art.layer !== 'ground' && art.layer !== 'overhead') {
      shadows.fillStyle(0x1e1428, 0.16).fillRect(o.x * TILE + 3, bottom - 2, o.w * TILE, 3);
    }

    if (o.type === 'gatearch' && o.text) {
      const t = this.scene.add
        .text((o.x + o.w / 2) * TILE, y + 7, o.text, { fontFamily: 'Silkscreen, monospace', fontSize: '8px', color: '#7a1f2e', resolution: 1 })
        .setOrigin(0.5, 0)
        .setDepth(depth + 1);
      if (t.width > 164) t.setScale(164 / t.width, 1);
      this.objects.push(t);
    }

    // Chairs for seats that aren't part of the sprite.
    if (o.seats && o.type !== 'bench' && o.type !== 'sofa') {
      const chair = ensurePropTexture(this.scene, 'chair');
      if (chair) {
        for (const s of o.seats) {
          const c = this.scene.add.image(s.x, s.y + 2, chair.key).setOrigin(0.5, 1).setDepth(s.y - 3);
          this.objects.push(c);
        }
      }
    }

    if (art.light) {
      const lx = o.x * TILE + art.light.x,
        ly = o.y * TILE + art.light.y;
      this.lights.push({ x: lx, y: ly + 18, r: art.light.r });
      const glow = this.scene.add.image(lx, ly, 'fx_glow').setDepth(DEPTH_OVERHEAD - 10).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0);
      this.glows.push(glow);
      this.objects.push(glow);
    }
  }

  get widthPx() {
    return this.map.width * TILE;
  }
  get heightPx() {
    return this.map.height * TILE;
  }

  destroy() {
    for (const o of this.objects) o.destroy();
    this.tilemap.destroy();
  }
}
