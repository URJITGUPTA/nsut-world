import Phaser from 'phaser';

/**
 * Manual camera follow. Computing scroll ourselves (instead of
 * startFollow) means the exact view rectangle is known during update(), so
 * screen-space layers (darkness, rain) can be positioned with zero lag.
 */
export class CameraRig {
  zoom = 3;
  view = new Phaser.Geom.Rectangle();
  private sx = 0;
  private sy = 0;
  private bw = 0;
  private bh = 0;

  constructor(private cam: Phaser.Cameras.Scene2D.Camera) {
    cam.setRoundPixels(true);
  }

  setBounds(w: number, h: number) {
    this.bw = w;
    this.bh = h;
  }

  autoZoom(preferred: number) {
    const { width, height } = this.cam.scene.scale;
    let z = preferred;
    if (!z) z = Math.min(width, height) < 560 ? 2 : width > 2200 ? 4 : 3;
    this.zoom = z;
    this.cam.setZoom(z);
  }

  /** Snap immediately to a target (area change / teleport). */
  snap(x: number, y: number) {
    const t = this.target(x, y);
    this.sx = t.x;
    this.sy = t.y;
    this.apply();
  }

  private target(x: number, y: number) {
    const vw = this.cam.width / this.zoom,
      vh = this.cam.height / this.zoom;
    let tx = x - vw / 2,
      ty = y - 12 - vh / 2;
    // Clamp to world, or centre if the world is smaller than the view.
    tx = this.bw <= vw ? (this.bw - vw) / 2 : Phaser.Math.Clamp(tx, 0, this.bw - vw);
    ty = this.bh <= vh ? (this.bh - vh) / 2 : Phaser.Math.Clamp(ty, 0, this.bh - vh);
    return { x: tx, y: ty };
  }

  follow(x: number, y: number, dt: number) {
    const t = this.target(x, y);
    const k = 1 - Math.pow(0.0008, dt / 1000); // frame-rate independent smoothing
    this.sx += (t.x - this.sx) * k;
    this.sy += (t.y - this.sy) * k;
    if (Math.abs(t.x - this.sx) < 0.05) this.sx = t.x;
    if (Math.abs(t.y - this.sy) < 0.05) this.sy = t.y;
    this.apply();
  }

  private apply() {
    const z = this.zoom;
    const vw = this.cam.width / z,
      vh = this.cam.height / z;
    // Round to whole device pixels for pixel-perfect rendering.
    const vx = Math.round(this.sx * z) / z,
      vy = Math.round(this.sy * z) / z;
    // Phaser cameras zoom around their centre; convert view-left to scroll.
    this.cam.setScroll(vx - (this.cam.width - vw) / 2, vy - (this.cam.height - vh) / 2);
    this.view.setTo(vx, vy, vw, vh);
  }
}
