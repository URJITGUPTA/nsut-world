import Phaser from 'phaser';
import type { Weather } from '@nsut/shared';
import { DEPTH_OVERHEAD } from './AreaView';

interface Drop {
  bob: Phaser.GameObjects.Bob;
  x: number;
  y: number;
  vy: number;
  life: number;
}

interface SplashP {
  bob: Phaser.GameObjects.Bob;
  t: number;
}

const INTENSITY: Record<Weather, number> = { sunny: 0, cloudy: 0, rain: 170, storm: 380 };

/**
 * Weather is an independent visual layer over the world: rain (pooled
 * blitter bobs in view space), splashes, drifting cloud shadows and
 * lightning — no separate map required.
 */
export class WeatherFX {
  private rain: Phaser.GameObjects.Blitter;
  private splashes: Phaser.GameObjects.Blitter;
  private drops: Drop[] = [];
  private splashPool: SplashP[] = [];
  private clouds: Phaser.GameObjects.Image[] = [];
  private cloudAlpha = 0;
  private nextBolt = 0;
  onThunder: (() => void) | null = null;
  current: Weather = 'sunny';
  private lastView = new Phaser.Geom.Rectangle();

  constructor(
    private scene: Phaser.Scene,
    private flash: () => void,
  ) {
    this.splashes = scene.add.blitter(0, 0, 'fx_splash').setDepth(DEPTH_OVERHEAD + 4000);
    this.rain = scene.add.blitter(0, 0, 'fx_rain').setDepth(DEPTH_OVERHEAD + 4001);
    for (let i = 0; i < 6; i++) {
      const c = scene.add.image(0, 0, 'fx_cloud').setDepth(DEPTH_OVERHEAD - 100).setAlpha(0).setScale(1.6);
      c.setData('vx', 6 + Math.random() * 6);
      this.clouds.push(c);
    }
  }

  setWorldSize(w: number, h: number) {
    for (const c of this.clouds) c.setPosition(Math.random() * w, Math.random() * h);
  }

  update(view: Phaser.Geom.Rectangle, weather: Weather, indoor: boolean, dt: number, time: number) {
    this.current = weather;
    this.lastView.setTo(view.x, view.y, view.width, view.height);
    const s = dt / 1000;
    const target = indoor ? 0 : INTENSITY[weather];

    this.rain.setPosition(Math.floor(view.x), Math.floor(view.y));
    this.splashes.setPosition(Math.floor(view.x), Math.floor(view.y));

    // Grow / shrink the drop pool toward target intensity.
    while (this.drops.length < target) {
      const bob = this.rain.create(0, 0);
      this.drops.push({ bob, x: Math.random() * view.width, y: Math.random() * view.height, vy: 380 + Math.random() * 160, life: 0 });
    }
    while (this.drops.length > target) this.drops.pop()!.bob.destroy();

    const wind = weather === 'storm' ? -90 : -35;
    for (const d of this.drops) {
      d.x += wind * s;
      d.y += d.vy * s;
      d.life -= s;
      if (d.y > view.height || d.life < -2 || d.x < -4) {
        if (d.y > 0 && Math.random() < 0.35) this.spawnSplash(d.x, Math.min(d.y, view.height - 2));
        d.x = Math.random() * (view.width + 40);
        d.y = -8 - Math.random() * 40;
        d.life = (view.height / d.vy) * (0.5 + Math.random() * 0.6);
      } else if (d.life < 0 && Math.random() < 0.08) {
        this.spawnSplash(d.x, d.y);
        d.y = -8;
        d.x = Math.random() * (view.width + 40);
        d.life = (view.height / d.vy) * (0.5 + Math.random() * 0.6);
      }
      d.bob.x = Math.round(d.x);
      d.bob.y = Math.round(d.y);
    }
    for (let i = this.splashPool.length - 1; i >= 0; i--) {
      const p = this.splashPool[i];
      p.t += s;
      p.bob.alpha = Math.max(0, 1 - p.t / 0.25);
      if (p.t > 0.25) {
        p.bob.destroy();
        this.splashPool.splice(i, 1);
      }
    }

    // Cloud shadows
    const cloudTarget = indoor ? 0 : weather === 'sunny' ? 0.25 : weather === 'cloudy' ? 0.85 : 1;
    this.cloudAlpha += (cloudTarget - this.cloudAlpha) * Math.min(1, s * 0.8);
    for (const c of this.clouds) {
      c.x += c.getData('vx') * s;
      if (c.x - 200 > view.right + 200) c.x = view.x - 300;
      if (c.x + 400 < view.x - 400) c.x = view.right + 200;
      if (c.y < view.y - 400 || c.y > view.bottom + 400) c.y = view.y + Math.random() * view.height;
      c.setAlpha(this.cloudAlpha);
    }

    // Lightning
    if (!indoor && weather === 'storm' && time > this.nextBolt) {
      this.nextBolt = time + 5000 + Math.random() * 9000;
      this.flash();
      this.scene.time.delayedCall(400 + Math.random() * 1200, () => this.onThunder?.());
    }
  }

  private spawnSplash(x: number, y: number) {
    if (this.splashPool.length > 60) return;
    const bob = this.splashes.create(Math.round(x), Math.round(y));
    this.splashPool.push({ bob, t: 0 });
  }
}
