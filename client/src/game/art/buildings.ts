import { TILE, type MapObject } from '@nsut/shared';
import { P } from './palette';
import { ellipse, hash2, makeCanvas, outline, rect, rng, shade, speckle, type Ctx } from './canvas';

/** Extra canvas space above the footprint for rooftop clutter / towers. */
export const BUILDING_TOP = 30;

interface Style {
  wall: string;
  wallDark: string;
  trim: string;
  brick?: boolean;
  arcadeBand?: string;
  facadeH: number;
  windows: 'grid' | 'tall' | 'glass' | 'balcony' | 'arcade' | 'small' | 'shop';
  roof: 'terrace' | 'sheet' | 'solar' | 'skylight';
  doorColor: string;
  /** Sheet-roof colours [dark, mid, light]; defaults to grey metal. */
  sheet?: [string, string, string];
}

const STYLES: Record<string, Style> = {
  brick: { wall: P.brick, wallDark: P.brickDark, trim: P.cream, brick: true, facadeH: 56, windows: 'grid', roof: 'terrace', doorColor: P.woodDark },
  admin: { wall: P.brick, wallDark: P.brickDark, trim: P.cream, brick: true, facadeH: 72, windows: 'tall', roof: 'terrace', doorColor: P.woodDark },
  library: { wall: P.cream, wallDark: P.creamDark, trim: '#f8f1de', facadeH: 58, windows: 'tall', roof: 'skylight', doorColor: P.woodDark },
  glass: { wall: '#e4e2dc', wallDark: '#c9c6bd', trim: P.brick, facadeH: 60, windows: 'glass', roof: 'solar', doorColor: P.glassDark },
  canteen: { wall: '#e3a95e', wallDark: '#c98f47', trim: P.cream, facadeH: 48, windows: 'shop', roof: 'terrace', doorColor: P.woodDark },
  sports: { wall: '#e8ecef', wallDark: '#c4ccd3', trim: '#2f5e9e', facadeH: 48, windows: 'small', roof: 'sheet', doorColor: '#2f5e9e' },
  academic: { wall: '#b16d57', wallDark: '#8b5243', trim: '#d8b8a1', brick: true, arcadeBand: '#397669', facadeH: 62, windows: 'arcade', roof: 'terrace', doorColor: '#453634' },
  boyshostel: { wall: '#a45b47', wallDark: '#774137', trim: '#d3b6a0', brick: true, facadeH: 64, windows: 'arcade', roof: 'terrace', doorColor: '#483331' },
  hostel: { wall: '#e8d596', wallDark: '#cdb877', trim: P.cream, facadeH: 60, windows: 'balcony', roof: 'terrace', doorColor: P.woodDark },
  hostelg: { wall: '#e6b6a6', wallDark: '#cc9a89', trim: P.cream, facadeH: 60, windows: 'balcony', roof: 'terrace', doorColor: P.woodDark },
  service: { wall: '#c9c4b8', wallDark: '#aba597', trim: '#e6e1d6', facadeH: 28, windows: 'small', roof: 'terrace', doorColor: '#5d6168' },
  quarters: { wall: '#ddd2bc', wallDark: '#c2b69e', trim: P.cream, facadeH: 36, windows: 'small', roof: 'terrace', doorColor: P.woodDark },
  design: { wall: '#f1efe9', wallDark: '#d4d1c9', trim: '#2f5e9e', facadeH: 52, windows: 'glass', roof: 'sheet', doorColor: '#2f5e9e', sheet: ['#3e5f93', '#5b80ba', '#7fa3d6'] },
  health: { wall: '#f1efe9', wallDark: '#d6d3cb', trim: '#c0392b', facadeH: 36, windows: 'small', roof: 'terrace', doorColor: '#c0392b' },
};

export interface BuildingArt {
  canvas: HTMLCanvasElement;
  lit: HTMLCanvasElement;
  /** Canvas pixel that maps to the footprint's top-left. */
  ox: number;
  oy: number;
  /** Y (relative to footprint top) for the name plate. */
  signY: number;
}

function brickTexture(g: Ctx, x: number, y: number, w: number, h: number, s: Style) {
  rect(g, x, y, w, h, s.wall);
  if (!s.brick) return;
  for (let j = 0; j < h; j += 3) {
    rect(g, x, y + j + 2, w, 1, s.wallDark);
    const off = (j / 3) % 2 ? 3 : 0;
    for (let i = off; i < w; i += 6) rect(g, x + i, y + j, 1, 2, s.wallDark);
  }
}

function waterTank(g: Ctx, x: number, y: number) {
  rect(g, x, y + 3, 10, 9, P.black);
  rect(g, x + 1, y + 4, 2, 7, '#3a3540');
  ellipse(g, x + 5, y + 3, 5, 2, '#3a3540');
  ellipse(g, x + 5, y + 3, 2, 1, '#55505c');
  rect(g, x - 1, y + 12, 12, 2, P.steelDark);
}

function acUnit(g: Ctx, x: number, y: number) {
  rect(g, x, y, 9, 6, P.steel);
  rect(g, x, y + 5, 9, 1, P.steelDark);
  for (let i = 1; i < 8; i += 2) rect(g, x + i, y + 1, 1, 3, P.steelDark);
}

function stairRoom(g: Ctx, x: number, y: number, s: Style) {
  rect(g, x, y, 22, 6, P.roofLight);
  rect(g, x, y + 6, 22, 10, s.wall);
  rect(g, x + 8, y + 8, 6, 8, s.doorColor);
  rect(g, x, y + 5, 22, 1, P.roofDark);
}

function clothesline(g: Ctx, x: number, y: number, w: number, seed: number) {
  const r = rng(seed);
  rect(g, x, y, 1, 8, P.steelDark);
  rect(g, x + w, y, 1, 8, P.steelDark);
  rect(g, x, y + 1, w, 1, '#8d8a84');
  const cols = ['#c0392b', '#2f5e9e', '#f4f0e6', '#e0a82e', '#2e7d5b', '#e58fb0'];
  for (let i = 3; i < w - 3; i += 5) {
    const c = cols[Math.floor(r() * cols.length)];
    rect(g, x + i, y + 2, 4, 4 + Math.floor(r() * 2), c);
    rect(g, x + i, y + 2, 4, 1, shade(c, -0.25));
  }
}

function drawRoof(g: Ctx, W: number, roofH: number, s: Style, o: MapObject, seed: number) {
  const r = rng(seed);
  if (s.roof === 'sheet') {
    const [dk, md, lt] = s.sheet ?? [P.roofDark, P.roof, P.roofLight];
    for (let x = 0; x < W; x++) rect(g, x, 0, 1, roofH, x % 3 === 0 ? dk : x % 3 === 1 ? lt : md);
    rect(g, 0, Math.floor(roofH / 2) - 1, W, 2, s.sheet ? shade(lt, 0.2) : P.steel);
    rect(g, 0, roofH - 3, W, 3, dk);
    return;
  }
  // Terrace slab with parapet
  rect(g, 0, 0, W, roofH, P.roof);
  speckle(g, 3, 3, W - 6, roofH - 6, P.roofDark, 0.05, r);
  for (let y = 8; y < roofH - 4; y += 12) rect(g, 3, y, W - 6, 1, P.roofDark);
  rect(g, 0, 0, W, 3, s.trim);
  rect(g, 0, 0, 3, roofH, s.trim);
  rect(g, W - 3, 0, 3, roofH, s.trim);
  rect(g, 3, 3, W - 6, 1, P.roofDark);
  rect(g, 3, 3, 1, roofH - 3, P.roofDark);
  rect(g, 0, roofH - 4, W, 4, s.trim);
  rect(g, 0, roofH - 1, W, 1, shade(s.trim, -0.3));

  if (s.roof === 'solar') {
    for (let y = 10; y < roofH - 18; y += 13)
      for (let x = 10; x < W * 0.62; x += 18) {
        rect(g, x, y, 15, 9, '#2c3f6b');
        rect(g, x, y, 15, 1, '#5470a8');
        for (let i = 3; i < 15; i += 4) rect(g, x + i, y + 1, 1, 8, '#3d5590');
        rect(g, x, y + 9, 15, 1, P.roofDark);
      }
  }
  if (s.roof === 'skylight') {
    const cx = W / 2,
      cy = roofH / 2;
    for (let i = 0; i < 14; i++) {
      rect(g, cx - 14 + i, cy - 8 + Math.floor(i / 2), (14 - i) * 2, 1, i % 2 ? P.glassLight : P.glass);
    }
    rect(g, cx - 14, cy, 28, 2, P.glassDark);
  }
  if (s.windows === 'arcade') {
    brickTexture(g, 0, 0, W, 5, s);
    brickTexture(g, 0, 0, 4, roofH, s);
    brickTexture(g, W - 4, 0, 4, roofH, s);
    rect(g, 0, roofH - 5, W, 5, s.arcadeBand ?? s.wallDark);
    if (o.style === 'boyshostel' && roofH >= 45) {
      // Recessed court framed by red-brick parapets on the terrace.
      const cw = Math.floor(W * 0.37), ch = Math.floor(roofH * 0.43);
      const cx = Math.floor((W - cw) / 2), cy = Math.floor((roofH - ch) / 2);
      brickTexture(g, cx - 3, cy - 3, cw + 6, ch + 6, s);
      rect(g, cx, cy, cw, ch, '#49413a');
      rect(g, cx + 4, cy + 3, cw - 6, ch - 7, '#817b67');
      rect(g, cx + 8, cy + 6, cw - 14, ch - 13, '#7d8d5d');
    }
  }

  // Rooftop clutter — water tanks are a signature of Delhi skylines.
  const tanks = Math.max(1, Math.floor(W / 70));
  for (let i = 0; i < tanks; i++) waterTank(g, W - 18 - i * 16, -6);
  if (W > 120 && s.roof !== 'solar') stairRoom(g, 10, -4, s);
  if (s.roof === 'solar') {
    stairRoom(g, Math.floor(W * 0.7), Math.floor(roofH / 2) - 14, s);
    for (let x = Math.floor(W * 0.68); x < W - 20; x += 22) acUnit(g, x, roofH - 16);
  }
  if (s.roof !== 'solar') for (let x = 30; x < W - 40; x += 34 + Math.floor(r() * 20)) acUnit(g, x, roofH - 14);
  if (o.style === 'hostel' || o.style === 'hostelg' || o.style === 'boyshostel') clothesline(g, 26, 6, Math.min(60, W - 50), seed + 3);
}

function windowAt(g: Ctx, lit: Ctx, x: number, y: number, w: number, h: number, s: Style, isLit: boolean) {
  rect(g, x - 1, y - 1, w + 2, h + 2, s.trim);
  rect(g, x, y, w, h, P.glass);
  rect(g, x, y, w, 2, P.glassLight);
  rect(g, x + w - 2, y + 2, 1, h - 2, P.glassDark);
  if (w >= 7) rect(g, x + Math.floor(w / 2), y, 1, h, s.trim);
  rect(g, x - 1, y + h + 1, w + 2, 1, shade(s.trim, -0.25));
  if (isLit) rect(lit, x, y, w, h, P.windowLit);
}

function drawFacade(g: Ctx, lit: Ctx, W: number, y0: number, s: Style, o: MapObject, seed: number) {
  const H = s.facadeH;
  brickTexture(g, 0, y0, W, H, s);
  // Shadow under the roof lip
  rect(g, 0, y0, W, 2, shade(s.wall, -0.35));
  // Floor band + plinth
  rect(g, 0, y0 + Math.floor(H / 2) - 1, W, 2, s.trim);
  rect(g, 0, y0 + H - 4, W, 4, shade(s.wallDark, -0.2));
  rect(g, 0, y0 + H - 4, W, 1, shade(s.wallDark, -0.35));

  const doorX = o.doorDx !== undefined ? o.doorDx * TILE : -999;
  const avoidDoor = (x: number, w: number) => x + w > doorX - 6 && x < doorX + TILE + 6;
  const rows = [y0 + 5, y0 + Math.floor(H / 2) + 4];

  if (s.windows === 'arcade') {
    const floors = H >= 53 ? 3 : 2;
    const spacing = Math.floor((H - 19) / floors);
    const bays = Math.max(3, Math.round(W / 38));
    const bayW = (W - 10) / bays;
    for (let floor = 0; floor < floors; floor++) {
      const y = y0 + 2 + spacing * floor;
      rect(g, 0, y, W, 2, s.arcadeBand ?? '#363039');
      for (let bay = 0; bay < bays; bay++) {
        const x = Math.round(8 + bay * bayW);
        const w = Math.floor(bayW) - 6;
        rect(g, x - 1, y + 4, w + 2, 2, s.trim);
        rect(g, x, y + 6, w, spacing - 8, '#362b2a');
        rect(g, x + 1, y + 6, w - 2, 2, '#252022');
        rect(g, x - 1, y + spacing - 2, w + 2, 1, '#c7a690');
        if (s.arcadeBand) rect(g, x + 1, y + spacing - 4, w - 2, 1, '#bcb0a0');
      }
    }
    const base = y0 + H - 15;
    rect(g, 0, base - 3, W, 2, s.arcadeBand ?? '#363039');
    rect(g, 0, base + 9, W, 6, '#bbab97');
    for (let bay = 0; bay < bays; bay++) {
      const x = Math.round(8 + bay * bayW), w = Math.floor(bayW) - 6;
      if (avoidDoor(x, w)) continue;
      rect(g, x, base, w, 10, '#392e2b');
      for (let i = 3; i < w - 1; i += 4) rect(g, x + i, base, 1, 10, '#756056');
      if (hash2(bay, 0, seed) > 0.7) rect(lit, x + 2, base + 1, w - 4, 7, '#dfb77d');
    }
  } else if (s.windows === 'glass') {
    // Curtain wall glazing with brick fins (APJ block)
    for (const [ri, ry] of rows.entries()) {
      const h = Math.floor(H / 2) - 10;
      rect(g, 4, ry, W - 8, h, P.glass);
      rect(g, 4, ry, W - 8, 2, P.glassLight);
      for (let x = 4; x < W - 4; x += 8) {
        rect(g, x, ry, 1, h, P.glassDark);
        if (hash2(x, ri, seed) < 0.55) rect(lit, x + 1, ry + 1, 7, h - 2, P.windowLit);
      }
      for (let x = 10; x < W - 10; x += 22) rect(g, x, ry + 3 + (x % 3), 4, 2, P.glassLight);
    }
    for (let x = 0; x < W; x += 40) rect(g, x, y0 + 2, 5, H - 6, P.brick), rect(g, x + 4, y0 + 2, 1, H - 6, P.brickDark);
  } else {
    const ww = s.windows === 'tall' ? 8 : s.windows === 'small' ? 6 : s.windows === 'shop' ? 14 : 8;
    const wh = s.windows === 'tall' ? Math.floor(H / 2) - 9 : s.windows === 'small' ? 7 : s.windows === 'shop' ? Math.floor(H / 2) - 8 : 9;
    const step = s.windows === 'shop' ? 22 : s.windows === 'tall' ? 14 : 13;
    for (const [ri, ry] of rows.entries()) {
      if (s.windows === 'shop' && ri === 0) continue;
      for (let x = 7; x + ww < W - 5; x += step) {
        if (ri === 1 && avoidDoor(x, ww)) continue;
        windowAt(g, lit, x, ry, ww, wh, s, hash2(x, ri, seed) < 0.6);
        if (s.windows === 'balcony') {
          rect(g, x - 3, ry + wh + 2, ww + 6, 1, P.steelDark);
          for (let i = -3; i < ww + 3; i += 2) rect(g, x + i, ry + wh - 1, 1, 3, P.steelDark);
          rect(g, x - 3, ry + wh - 2, ww + 6, 1, P.steel);
        }
      }
    }
    if (s.windows === 'tall' && o.style === 'library') {
      // Pilasters
      for (let x = 2; x < W - 2; x += 14) {
        if (avoidDoor(x, 4)) continue;
        rect(g, x, y0 + 2, 3, H - 6, '#fbf6e8');
        rect(g, x + 3, y0 + 2, 1, H - 6, P.creamDark);
      }
    }
    if (s.windows === 'shop') {
      // Striped awning across the upper facade
      for (let x = 0; x < W; x++) rect(g, x, y0 + 4, 1, 8, Math.floor(x / 4) % 2 ? P.white : '#c0392b');
      for (let x = 0; x < W; x += 4) rect(g, x + 1, y0 + 12, 2, 1, Math.floor(x / 4) % 2 ? P.white : '#c0392b');
      rect(g, 0, y0 + 12, W, 1, 'rgba(0,0,0,0.0)');
    }
  }

  if (o.style === 'health') {
    const cx = W - 22;
    rect(g, cx, y0 + 8, 4, 12, '#c0392b');
    rect(g, cx - 4, y0 + 12, 12, 4, '#c0392b');
  }

  // Door with porch
  if (o.doorDx !== undefined) {
    const dx = doorX + 1,
      dy = y0 + H - 22;
    rect(g, dx - 4, dy - 4, TILE + 6, 3, s.trim);
    rect(g, dx - 4, dy - 1, TILE + 6, 1, shade(s.trim, -0.35));
    rect(g, dx - 1, dy, TILE, 22, s.trim);
    rect(g, dx, dy + 1, TILE - 2, 21, s.doorColor);
    rect(g, dx + 1, dy + 2, 5, 12, P.glassDark);
    rect(g, dx + 8, dy + 2, 5, 12, P.glassDark);
    rect(g, dx + 1, dy + 2, 5, 1, P.glassLight);
    rect(g, dx + 8, dy + 2, 5, 1, P.glassLight);
    rect(g, dx + 6, dy + 1, 1, 21, shade(s.doorColor, -0.4));
    rect(lit, dx + 1, dy + 2, 12, 12, P.windowLit);
    rect(g, dx - 3, y0 + H - 2, TILE + 4, 2, P.sandstoneLight);
  }
}

function drawAdminTower(g: Ctx, lit: Ctx, W: number, roofH: number, s: Style) {
  const tw = 64,
    tx = Math.floor(W / 2 - tw / 2),
    ty = roofH - 34;
  // Tower roof
  rect(g, tx - 2, ty - 10, tw + 4, 10, P.roofLight);
  rect(g, tx - 2, ty - 10, tw + 4, 2, s.trim);
  rect(g, tx - 2, ty - 1, tw + 4, 1, P.roofDark);
  // Tower facade
  brickTexture(g, tx, ty, tw, 34, s);
  rect(g, tx, ty, tw, 2, shade(s.wall, -0.35));
  rect(g, tx, ty + 30, tw, 4, s.trim);
  // Clock
  const cx = tx + tw / 2,
    cy = ty + 14;
  ellipse(g, cx, cy, 9, 9, s.trim);
  ellipse(g, cx, cy, 7, 7, '#fbf6e8');
  rect(g, cx, cy - 5, 1, 5, P.black);
  rect(g, cx, cy, 4, 1, P.black);
  ellipse(lit, cx, cy, 7, 7, '#fff1c4');
  // Side windows on the tower
  for (const x of [tx + 6, tx + tw - 14]) windowAt(g, lit, x, ty + 8, 8, 14, s, true);
}

function drawTemple(w: number, h: number): BuildingArt {
  const ox = 1;
  const oy = Math.max(BUILDING_TOP + 1, 112 - h);
  const [canvas, g] = makeCanvas(w + 2, h + oy + 1);
  const [lit, light] = makeCanvas(canvas.width, canvas.height);
  const cx = ox + Math.floor(w / 2);
  const base = oy + h;
  const sandstone = '#dfb58c';
  const shade = '#90614b';
  const trim = '#f6d69f';

  // Raised stone plinth and a pillared porch around the shrine door.
  rect(g, ox, base - 12, w, 12, shade);
  rect(g, ox + 2, base - 12, w - 4, 4, trim);
  rect(g, ox + 4, base - 33, w - 8, 22, sandstone);
  rect(g, cx - 9, base - 32, 18, 22, '#53342f');
  rect(g, cx - 6, base - 26, 12, 16, '#864c37');
  for (const x of [ox + 6, ox + w - 11]) {
    rect(g, x, base - 34, 5, 23, shade);
    rect(g, x, base - 34, 2, 23, trim);
  }
  for (let step = 0; step < 3; step++) {
    rect(g, cx - 11 - step, base - 9 + step * 3, 22 + step * 2, 3, sandstone);
    rect(g, cx - 11 - step, base - 9 + step * 3, 22 + step * 2, 1, trim);
  }

  // Tapered shikhara with carved bands, a gold finial and saffron flag.
  for (let tier = 0; tier < 8; tier++) {
    const y = base - 43 - tier * 6;
    const width = w - 4 - tier * 5;
    const x = cx - Math.floor(width / 2);
    rect(g, x, y, width, 7, tier % 2 ? '#c06946' : '#ce7b50');
    rect(g, x + 1, y, width - 2, 1, trim);
    rect(g, x + 2, y + 5, width - 4, 1, shade);
    rect(g, cx - 2, y + 1, 4, 4, sandstone);
  }
  rect(g, cx - 5, base - 90, 10, 5, '#d79b42');
  rect(g, cx - 3, base - 93, 6, 4, '#f4ca69');
  rect(g, cx, base - 108, 1, 16, '#d6bd88');
  for (let row = 0; row < 5; row++) rect(g, cx + 1, base - 108 + row, 12 - row * 2, 1, '#ef8b35');
  for (const x of [cx - 15, cx + 13]) {
    rect(g, x, base - 14, 3, 2, '#a9593d');
    rect(g, x + 1, base - 16, 1, 2, '#ffe29a');
    rect(light, x + 1, base - 16, 1, 2, '#ffe29a');
  }
  outline(canvas);
  return { canvas, lit, ox, oy, signY: h - 43 };
}

const artCache = new Map<string, BuildingArt>();

export function drawBuilding(o: MapObject): BuildingArt {
  const key = `${o.id}`;
  if (artCache.has(key)) return artCache.get(key)!;
  const s = STYLES[o.style ?? 'brick'] ?? STYLES.brick;
  const footprintW = o.w * TILE,
    footprintH = o.h * TILE;
  if (o.style === 'temple') {
    const art = drawTemple(footprintW, footprintH);
    artCache.set(key, art);
    return art;
  }
  const pad = 1;
  if (o.doorSide) {
    // Draw the roof and facade in local coordinates with the door at the front.
    const north = o.doorSide === 'up';
    const right = o.doorSide === 'right';
    const W = north ? footprintW : footprintH;
    const H = north ? footprintH : footprintW;
    const [canvas, g] = makeCanvas(footprintW + (north ? 0 : BUILDING_TOP) + pad * 2, footprintH + (north ? BUILDING_TOP : 0) + pad * 2);
    const [lit, lg] = makeCanvas(canvas.width, canvas.height);
    const ox = pad + (right ? BUILDING_TOP : 0);
    for (const context of [g, lg]) {
      context.translate(ox + (right ? 0 : footprintW), pad + (north || right ? footprintH : 0));
      context.rotate(north ? Math.PI : right ? -Math.PI / 2 : Math.PI / 2);
    }
    const sideStyle = { ...s, facadeH: Math.min(s.facadeH, H - 24) };
    const roofH = H - sideStyle.facadeH;
    const seed = Math.floor(hash2(o.x, o.y) * 1e6);
    const side = (right || north) && o.doorDx !== undefined ? { ...o, doorDx: W / TILE - 1 - o.doorDx } : o;
    drawRoof(g, W, roofH, sideStyle, side, seed);
    drawFacade(g, lg, W, roofH, sideStyle, side, seed);
    if (o.style === 'admin') drawAdminTower(g, lg, W, roofH, sideStyle);
    outline(canvas);
    const art = { canvas, lit, ox, oy: pad, signY: Math.floor(footprintH / 2) - 5 };
    artCache.set(key, art);
    return art;
  }
  const W = footprintW, H = footprintH;
  const [c, g] = makeCanvas(W + pad * 2, H + BUILDING_TOP + pad * 2);
  const [lc, lg] = makeCanvas(W + pad * 2, H + BUILDING_TOP + pad * 2);
  const seed = Math.floor(hash2(o.x, o.y) * 1e6);
  const facadeH = Math.min(s.facadeH, H - 24);
  const sAdj = { ...s, facadeH };
  const roofH = H - facadeH;
  g.save();
  lg.save();
  g.translate(pad, BUILDING_TOP + pad);
  lg.translate(pad, BUILDING_TOP + pad);
  drawRoof(g, W, roofH, sAdj, o, seed);
  drawFacade(g, lg, W, roofH, sAdj, o, seed);
  if (o.style === 'admin') drawAdminTower(g, lg, W, roofH, sAdj);
  g.restore();
  lg.restore();
  outline(c);
  const art = { canvas: c, lit: lc, ox: pad, oy: BUILDING_TOP + pad, signY: roofH + (o.style === 'boyshostel' ? -8 : 3) };
  artCache.set(key, art);
  return art;
}
