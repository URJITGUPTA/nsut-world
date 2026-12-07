import Phaser from 'phaser';
import { TILE, doorRect, pitchPoint, type AreaMap, type FootballField, type MapObject } from '@nsut/shared';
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
  private litterSources: MapObject[];
  private odor?: Phaser.GameObjects.Graphics;
  private tilemap: Phaser.Tilemaps.Tilemap;

  constructor(
    private scene: Phaser.Scene,
    readonly map: AreaMap,
  ) {
    this.litterSources = map.objects.filter((o) => o.type === 'garbage_bags');
    if (this.litterSources.length) {
      this.odor = scene.add.graphics().setDepth(DEPTH_OVERHEAD - 20);
      this.objects.push(this.odor);
    }
    this.tilemap = scene.make.tilemap({ data: buildTileData(map), tileWidth: TILE, tileHeight: TILE });
    const tiles = this.tilemap.addTilesetImage(TILESET_KEY, TILESET_KEY, TILE, TILE, 0, 0)!;
    const layer = this.tilemap.createLayer(0, tiles, 0, 0)!;
    layer.setDepth(DEPTH_GROUND);
    this.objects.push(layer);

    const shadows = scene.add.graphics().setDepth(DEPTH_SHADOW);
    this.objects.push(shadows);

    if (map.field) this.drawFootballGoals(map.field);
    for (const o of map.objects) {
      if (o.type === 'building') this.addBuilding(o, shadows);
      else this.addProp(o, shadows);
    }
  }

  private drawFootballGoals(field: FootballField) {
    for (const end of [-1, 1]) {
      const line = end * field.halfLength;
      const outer = line + end * 15;
      const half = field.goalHalfWidth;
      const a = pitchPoint(field, line, -half);
      const b = pitchPoint(field, line, half);
      const c = pitchPoint(field, outer, -half);
      const d = pitchPoint(field, outer, half);
      const goal = this.scene.add.graphics().setDepth(Math.max(a.y, b.y, c.y, d.y));
      this.objects.push(goal);

      goal.fillStyle(0x141c23, 0.22).fillPoints([a, b, d, c], true);
      goal.lineStyle(1, 0xe1e9e5, 0.56);
      for (let across = -half; across <= half; across += 5) {
        const front = pitchPoint(field, line, across);
        const back = pitchPoint(field, outer, across);
        goal.lineBetween(front.x, front.y - 12, back.x, back.y);
      }
      for (const t of [0.25, 0.5, 0.75, 1]) {
        goal.lineBetween(a.x + (c.x - a.x) * t, a.y - 12 + (c.y - a.y + 12) * t,
          b.x + (d.x - b.x) * t, b.y - 12 + (d.y - b.y + 12) * t);
      }
      goal.lineStyle(3, 0x354357, 0.85);
      goal.lineBetween(a.x, a.y, a.x, a.y - 12);
      goal.lineBetween(b.x, b.y, b.x, b.y - 12);
      goal.lineBetween(a.x, a.y - 12, b.x, b.y - 12);
      goal.lineStyle(2, 0xf6f4e8, 1);
      goal.lineBetween(a.x, a.y, a.x, a.y - 12);
      goal.lineBetween(b.x, b.y, b.x, b.y - 12);
      goal.lineBetween(a.x, a.y - 12, b.x, b.y - 12);
    }
  }

  private addBuilding(o: MapObject, shadows: Phaser.GameObjects.Graphics) {
    const { key, litKey, art } = ensureBuildingTexture(this.scene, o);
    const x = o.x * TILE - art.ox,
      y = o.y * TILE - art.oy;
    const bottom = (o.y + o.h) * TILE;
    const img = this.scene.add.image(x, y, key).setOrigin(0, 0).setDepth(bottom);
    this.objects.push(img);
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
      const door = doorRect(o);
      this.lights.push({ x: (door.x + 0.5) * TILE, y: (door.y + 1) * TILE - 6, r: 34 });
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

    if (o.type === 'apj_door' && o.name) {
      const label = this.scene.add.text((o.x + o.w / 2) * TILE, y + 3, o.name, {
        fontFamily: 'Silkscreen, monospace', fontSize: '8px', color: '#fff3d8', backgroundColor: '#733b2f', padding: { x: 3, y: 1 }, resolution: 1,
      }).setOrigin(0.5, 0).setDepth(depth + 1);
      this.objects.push(label);
    }

    // Chairs for seats that aren't part of the sprite.
    if (o.seats && o.type !== 'bench' && o.type !== 'sofa') {
      const chair = ensurePropTexture(this.scene, o.type === 'apj_deskrow' ? 'apj_chair_blue' : o.type === 'apj_seatrow' ? 'apj_chair_dark' : 'chair');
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

  updateOdor(view: Phaser.Geom.Rectangle, time: number, reducedMotion: boolean) {
    if (!this.odor) return;
    this.odor.clear();
    for (const o of this.litterSources) {
      const x = (o.x + 0.5) * TILE;
      const y = (o.y + 0.35) * TILE;
      if (x < view.x - 16 || x > view.right + 16 || y < view.y || y > view.bottom + 20) continue;
      for (let i = 0; i < 3; i++) {
        const age = ((time + o.y * 83 + i * 660) % 1980) / 1980;
        const lift = reducedMotion ? i * 5 + 3 : Math.round(age * 15);
        const dx = x + (i - 1) * 5 + Math.round(Math.sin(lift / 4) * 2);
        const alpha = reducedMotion ? 0.34 : 0.62 * Math.sin(age * Math.PI);
        this.odor.fillStyle(0xb3be67, alpha).fillRect(dx, y - lift, 3, 1).fillRect(dx + 1, y - lift - 2, 3, 1);
      }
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
