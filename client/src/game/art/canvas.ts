/** Tiny pixel-drawing toolkit used by every art generator. */

export type Ctx = CanvasRenderingContext2D;

export function makeCanvas(w: number, h: number): [HTMLCanvasElement, Ctx] {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.ceil(w));
  c.height = Math.max(1, Math.ceil(h));
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.imageSmoothingEnabled = false;
  return [c, g];
}

export function rect(g: Ctx, x: number, y: number, w: number, h: number, color: string) {
  g.fillStyle = color;
  g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

export function px(g: Ctx, x: number, y: number, color: string) {
  g.fillStyle = color;
  g.fillRect(Math.round(x), Math.round(y), 1, 1);
}

/** Pixel-crisp filled ellipse. */
export function ellipse(g: Ctx, cx: number, cy: number, rx: number, ry: number, color: string) {
  g.fillStyle = color;
  for (let y = -ry; y <= ry; y++) {
    const w = Math.round(rx * Math.sqrt(Math.max(0, 1 - (y * y) / (ry * ry + 0.0001))));
    g.fillRect(Math.round(cx - w), Math.round(cy + y), w * 2 + 1, 1);
  }
}

export function hline(g: Ctx, x: number, y: number, w: number, color: string) {
  rect(g, x, y, w, 1, color);
}
export function vline(g: Ctx, x: number, y: number, h: number, color: string) {
  rect(g, x, y, 1, h, color);
}

/** Seeded PRNG. */
export function rng(seed: number) {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hash2(x: number, y: number, s = 0) {
  let h = (x * 374761393 + y * 668265263 + s * 2147483647) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Adjust a hex colour's lightness by `amt` (-1..1). */
export function shade(hex: string, amt: number) {
  const n = parseInt(hex.slice(1), 16);
  let r = (n >> 16) & 255,
    gg = (n >> 8) & 255,
    b = n & 255;
  if (amt >= 0) {
    r += (255 - r) * amt;
    gg += (255 - gg) * amt;
    b += (255 - b) * amt;
  } else {
    r *= 1 + amt;
    gg *= 1 + amt;
    b *= 1 + amt;
  }
  return '#' + [r, gg, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
}

/**
 * Add a 1px outline around every opaque pixel (4-neighbourhood). Gives all
 * sprites the same clean silhouette.
 */
export function outline(c: HTMLCanvasElement, color = '#2a2230', alphaThreshold = 40) {
  const g = c.getContext('2d')!;
  const { width: w, height: h } = c;
  const img = g.getImageData(0, 0, w, h);
  const d = img.data;
  const solid = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && d[(y * w + x) * 4 + 3] > alphaThreshold;
  const n = parseInt(color.slice(1), 16);
  const out: number[] = [];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (solid(x, y)) continue;
      if (solid(x - 1, y) || solid(x + 1, y) || solid(x, y - 1) || solid(x, y + 1)) out.push((y * w + x) * 4);
    }
  for (const i of out) {
    d[i] = (n >> 16) & 255;
    d[i + 1] = (n >> 8) & 255;
    d[i + 2] = n & 255;
    d[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return c;
}

/** Horizontally mirror a canvas region into a new canvas. */
export function mirror(src: HTMLCanvasElement) {
  const [c, g] = makeCanvas(src.width, src.height);
  g.translate(src.width, 0);
  g.scale(-1, 1);
  g.drawImage(src, 0, 0);
  return c;
}

/** Dither-ish noise: sprinkle pixels of a colour over a rect. */
export function speckle(g: Ctx, x: number, y: number, w: number, h: number, color: string, density: number, r: () => number) {
  g.fillStyle = color;
  const n = Math.round(w * h * density);
  for (let i = 0; i < n; i++) g.fillRect(x + Math.floor(r() * w), y + Math.floor(r() * h), 1, 1);
}
