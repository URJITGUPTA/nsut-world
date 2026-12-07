import Phaser from 'phaser';
import type { Weather } from '@nsut/shared';
import type { AreaView, LightSource } from './AreaView';
import { DEPTH_OVERHEAD } from './AreaView';

interface Key {
  h: number;
  c: [number, number, number];
  a: number;
}

/** Ambient darkness keyframes over the 24h day. */
const KEYS: Key[] = [
  { h: 0, c: [10, 16, 48], a: 0.58 },
  { h: 4.5, c: [14, 18, 56], a: 0.6 },
  { h: 6, c: [92, 48, 88], a: 0.32 },
  { h: 7.2, c: [255, 190, 140], a: 0.06 },
  { h: 8, c: [0, 0, 0], a: 0 },
  { h: 16.5, c: [0, 0, 0], a: 0 },
  { h: 17.6, c: [230, 120, 60], a: 0.14 },
  { h: 18.6, c: [110, 40, 80], a: 0.34 },
  { h: 19.6, c: [24, 22, 70], a: 0.55 },
  { h: 21, c: [10, 16, 48], a: 0.58 },
  { h: 24, c: [10, 16, 48], a: 0.58 },
];

const WEATHER_DIM: Record<Weather, number> = { sunny: 0, cloudy: 0.1, rain: 0.2, storm: 0.3 };

export function ambient(hour: number) {
  let i = 0;
  while (i < KEYS.length - 2 && KEYS[i + 1].h <= hour) i++;
  const a = KEYS[i],
    b = KEYS[i + 1];
  const t = (hour - a.h) / (b.h - a.h || 1);
  const lerp = (x: number, y: number) => x + (y - x) * t;
  return { r: lerp(a.c[0], b.c[0]), g: lerp(a.c[1], b.c[1]), b: lerp(a.c[2], b.c[2]), a: lerp(a.a, b.a) };
}

/**
 * Day/night + weather lighting. A view-sized render texture is filled with
 * the ambient colour each frame, then light sources (lamps, doors, lit
 * windows) are erased out of it. Additive glows sit on top.
 */
export class Lighting {
  private rt: Phaser.GameObjects.RenderTexture;
  private flash: Phaser.GameObjects.Rectangle;
  private glowArea?: AreaView;
  private glowLevel = -1;
  nightness = 0;

  constructor(private scene: Phaser.Scene) {
    this.rt = scene.add.renderTexture(0, 0, 8, 8).setOrigin(0, 0).setDepth(DEPTH_OVERHEAD + 5000);
    this.flash = scene.add.rectangle(0, 0, 8, 8, 0xffffff, 0).setOrigin(0, 0).setDepth(DEPTH_OVERHEAD + 5100);
  }

  lightning() {
    this.flash.setAlpha(0.55);
    this.scene.tweens.add({ targets: this.flash, alpha: 0, duration: 320, ease: 'Quad.Out' });
  }

  update(view: Phaser.Geom.Rectangle, area: AreaView, hour: number, weather: Weather, dynamic: LightSource[] = []) {
    const w = Math.ceil(view.width) + 2,
      h = Math.ceil(view.height) + 2;
    if (this.rt.width !== w || this.rt.height !== h) this.rt.resize(w, h);
    this.rt.setPosition(Math.floor(view.x), Math.floor(view.y));
    this.flash.setPosition(view.x, view.y).setSize(w, h);

    const indoor = area.map.indoor;
    const amb = ambient(hour);
    const dim = indoor ? 0 : WEATHER_DIM[weather];
    const nightA = indoor ? amb.a * 0.15 : amb.a;
    this.nightness = Phaser.Math.Clamp((amb.a - 0.12) / 0.42, 0, 1);

    const glowLevel = indoor ? 0 : Math.round(this.nightness * 100) / 100;
    if (this.glowArea !== area || this.glowLevel !== glowLevel) {
      this.glowArea = area;
      this.glowLevel = glowLevel;
      for (const g of area.glows) g.setAlpha(glowLevel * 0.9);
      for (const win of area.windows) win.img.setAlpha(glowLevel * 0.85);
    }

    if (nightA + dim < 0.015) {
      this.rt.setVisible(false);
      return;
    }
    this.rt.setVisible(true);
    this.rt.clear();
    const color = Phaser.Display.Color.GetColor(amb.r, amb.g, amb.b);
    if (nightA > 0.01) this.rt.fill(color, nightA);
    if (dim > 0) this.rt.fill(0x2a3040, dim);

    if (this.nightness > 0.05 && !indoor) {
      const ox = Math.floor(view.x),
        oy = Math.floor(view.y);
      for (const l of [...area.lights, ...dynamic]) {
        if (l.x < view.x - l.r || l.x > view.right + l.r || l.y < view.y - l.r || l.y > view.bottom + l.r) continue;
        this.rt.stamp('fx_lightbrush', undefined, l.x - ox, l.y - oy, { scale: l.r / 64, alpha: this.nightness, erase: true } as Phaser.Types.Textures.StampConfig);
      }
      for (const win of area.windows) {
        const img = win.img;
        if (img.x > view.right || img.x + img.width < view.x || img.y > view.bottom || img.y + img.height < view.y) continue;
        this.rt.erase(win.key, img.x - ox, img.y - oy);
      }
    }
  }
}
