import { T, TILE, terrainClass, type AreaMap } from '@nsut/shared';
import { P } from './palette';
import { hash2, makeCanvas, rect, rng, shade, speckle, type Ctx } from './canvas';

/**
 * Ground tileset. Each terrain owns one row of 16 tiles in the sheet.
 * - Edge-aware terrains use the column as a 4-bit neighbour mask
 *   (N=1, E=2, S=4, W=8: bit set where the neighbour is a different class).
 * - Organic terrains (grass) use the column as a random variant.
 * - Interior walls use a few hand-picked columns (cap / face / base / side).
 */
const ROWS = [
  T.Void, T.Grass, T.GrassDark, T.Road, T.RoadDashH, T.RoadDashV, T.Path, T.Plaza, T.Water, T.Track, T.Court,
  T.Field, -1 /* field dark stripe */, T.Hedge, T.Flowers, T.Parking, T.Wall, T.FloorWood, T.FloorTile, T.FloorCarpet,
  T.WallInt, T.Dirt, T.Zebra, T.Stage, T.Steps, T.CourtClay, T.ExitMat, T.ApjFloor,
] as number[];
const FIELD_DARK_ROW = ROWS.indexOf(-1);
const rowOf = (t: number) => Math.max(0, ROWS.indexOf(t));

export const TILESET_COLS = 16;
export const TILESET_KEY = 'tileset';

const N = 1,
  E = 2,
  S = 4,
  W = 8;

function edges(g: Ctx, m: number, color: string, width = 1, highlight?: string) {
  if (m & N) rect(g, 0, 0, 16, width, color);
  if (m & S) rect(g, 0, 16 - width, 16, width, color);
  if (m & W) rect(g, 0, 0, width, 16, color);
  if (m & E) rect(g, 16 - width, 0, width, 16, color);
  if (highlight) {
    if (m & N) rect(g, m & W ? width : 0, width, 16 - (m & W ? width : 0) - (m & E ? width : 0), 1, highlight);
    if (m & W) rect(g, width, m & N ? width : 0, 1, 16 - (m & N ? width : 0) - (m & S ? width : 0), highlight);
  }
}

function grass(g: Ctx, v: number, base: string, dark: string, light: string, tuft: string) {
  const r = rng(v * 977 + base.length);
  rect(g, 0, 0, 16, 16, base);
  speckle(g, 0, 0, 16, 16, dark, 0.09, r);
  speckle(g, 0, 0, 16, 16, light, 0.05, r);
  const tufts = 1 + Math.floor(r() * 2);
  for (let i = 0; i < tufts; i++) {
    const x = 1 + Math.floor(r() * 13),
      y = 2 + Math.floor(r() * 12);
    g.fillStyle = tuft;
    g.fillRect(x, y, 1, 2);
    g.fillRect(x + 2, y, 1, 2);
    g.fillRect(x + 1, y + 1, 1, 2);
  }
  if (v % 7 === 3) {
    rect(g, 4 + (v % 5), 6 + (v % 4), 1, 1, '#f4f0e6');
    rect(g, 10, 11, 1, 1, '#f2c14e');
  }
}

function asphalt(g: Ctx, seed: number, base: string = P.asphalt) {
  const r = rng(seed);
  rect(g, 0, 0, 16, 16, base);
  speckle(g, 0, 0, 16, 16, P.asphaltDark, 0.12, r);
  speckle(g, 0, 0, 16, 16, P.asphaltLight, 0.06, r);
}

function curbs(g: Ctx, m: number) {
  // Raised curb: light top, shadow below, toward the road.
  if (m & N) {
    rect(g, 0, 0, 16, 2, P.curb);
    rect(g, 0, 2, 16, 1, P.curbShadow);
  }
  if (m & S) {
    rect(g, 0, 14, 16, 2, P.curb);
    rect(g, 0, 13, 16, 1, P.curbShadow);
  }
  if (m & W) {
    rect(g, 0, 0, 2, 16, P.curb);
    rect(g, 2, 0, 1, 16, P.curbShadow);
  }
  if (m & E) {
    rect(g, 14, 0, 2, 16, P.curb);
    rect(g, 13, 0, 1, 16, P.curbShadow);
  }
}

function paver(g: Ctx, m: number) {
  // Interlocking red pavers (typical Delhi campus footpath), low contrast.
  rect(g, 0, 0, 16, 16, P.paver);
  for (let row = 0; row < 4; row++) {
    const y = row * 4;
    rect(g, 0, y + 3, 16, 1, '#b8775a');
    const off = row % 2 ? 4 : 0;
    for (let x = off; x < 16; x += 8) rect(g, x, y, 1, 3, '#b8775a');
  }
  rect(g, 2, 1, 2, 1, P.paverLight);
  rect(g, 10, 9, 2, 1, P.paverLight);
  // Kerb stones on edges
  if (m & N) rect(g, 0, 0, 16, 2, P.curb), rect(g, 0, 2, 16, 1, P.curbShadow);
  if (m & S) rect(g, 0, 14, 16, 2, P.curb), rect(g, 0, 13, 16, 1, P.curbShadow);
  if (m & W) rect(g, 0, 0, 2, 16, P.curb), rect(g, 2, 0, 1, 16, P.curbShadow);
  if (m & E) rect(g, 14, 0, 2, 16, P.curb), rect(g, 13, 0, 1, 16, P.curbShadow);
}

function plaza(g: Ctx, m: number, seed: number) {
  const r = rng(seed);
  rect(g, 0, 0, 16, 16, P.sandstone);
  for (const [x, y] of [[0, 0], [8, 0], [0, 8], [8, 8]]) {
    if (r() < 0.4) rect(g, x, y, 8, 8, P.sandstoneLight);
    rect(g, x, y + 7, 8, 1, P.sandstoneDark);
    rect(g, x + 7, y, 1, 8, P.sandstoneDark);
  }
  speckle(g, 0, 0, 16, 16, P.sandstoneDark, 0.04, r);
  edges(g, m, '#a8966f', 1);
}

function water(g: Ctx, m: number, seed: number) {
  const r = rng(seed);
  rect(g, 0, 0, 16, 16, P.water);
  for (let i = 0; i < 3; i++) {
    const x = Math.floor(r() * 11),
      y = 2 + Math.floor(r() * 12);
    rect(g, x, y, 4, 1, P.waterLight);
    rect(g, x + 1, y + 1, 2, 1, P.waterDark);
  }
  // Grass-bank edge with foam
  if (m & N) rect(g, 0, 0, 16, 2, P.waterDark), rect(g, 0, 2, 16, 1, P.foam);
  if (m & S) rect(g, 0, 15, 16, 1, P.foam);
  if (m & W) rect(g, 0, 0, 2, 16, P.waterDark), rect(g, 2, 0, 1, 16, P.foam);
  if (m & E) rect(g, 15, 0, 1, 16, P.foam);
}

function hedge(g: Ctx, m: number, seed: number) {
  const r = rng(seed);
  rect(g, 0, 0, 16, 16, P.hedge);
  for (let i = 0; i < 10; i++) {
    const x = Math.floor(r() * 14),
      y = Math.floor(r() * 13);
    rect(g, x, y, 2, 2, P.hedgeLight);
    rect(g, x + 1, y + 2, 2, 1, P.hedgeDark);
  }
  // Rounded ends where it doesn't connect
  if (m & N) rect(g, 0, 0, 16, 2, P.hedgeLight), rect(g, 0, 0, 16, 1, P.hedgeDark);
  if (m & S) rect(g, 0, 13, 16, 3, P.hedgeDark);
  if (m & W) rect(g, 0, 0, 1, 16, P.hedgeDark);
  if (m & E) rect(g, 15, 0, 1, 16, P.hedgeDark);
  if ((m & N) && (m & W)) g.clearRect(0, 0, 2, 2);
  if ((m & N) && (m & E)) g.clearRect(14, 0, 2, 2);
}

function boundaryWall(g: Ctx, m: number) {
  // Brick boundary wall with cream coping. Orientation follows its run.
  const vertical = (m & (E | W)) !== 0 && (m & (N | S)) === 0;
  rect(g, 0, 0, 16, 16, P.brick);
  for (let row = 0; row < 4; row++) {
    rect(g, 0, row * 4 + 3, 16, 1, P.brickDark);
    const off = row % 2 ? 4 : 0;
    for (let x = off; x < 16; x += 8) rect(g, x, row * 4, 1, 3, P.brickDark);
  }
  if (vertical) {
    rect(g, 4, 0, 8, 16, P.cream);
    rect(g, 11, 0, 1, 16, P.creamDark);
    rect(g, 4, 0, 1, 16, '#fff6dc');
  } else {
    rect(g, 0, 0, 16, 5, P.cream);
    rect(g, 0, 5, 16, 1, P.creamDark);
    if (m & S) rect(g, 0, 15, 16, 1, '#6e2c20');
  }
}

function floorWood(g: Ctx, seed: number) {
  const r = rng(seed);
  rect(g, 0, 0, 16, 16, P.wood);
  for (let y = 0; y < 16; y += 4) {
    rect(g, 0, y + 3, 16, 1, P.woodDark);
    const seam = Math.floor(r() * 16);
    rect(g, seam, y, 1, 3, P.woodDark);
    rect(g, 0, y, 16, 1, P.woodLight);
  }
  speckle(g, 0, 0, 16, 16, P.woodDark, 0.03, r);
}

function floorTile(g: Ctx) {
  rect(g, 0, 0, 16, 16, P.floorTile);
  rect(g, 0, 7, 16, 1, P.floorTileDark);
  rect(g, 0, 15, 16, 1, P.floorTileDark);
  rect(g, 7, 0, 1, 16, P.floorTileDark);
  rect(g, 15, 0, 1, 16, P.floorTileDark);
  rect(g, 1, 1, 2, 1, '#f3eee4');
  rect(g, 9, 9, 2, 1, '#f3eee4');
}

function carpet(g: Ctx, seed: number) {
  const r = rng(seed);
  rect(g, 0, 0, 16, 16, P.carpet);
  speckle(g, 0, 0, 16, 16, P.carpetDark, 0.15, r);
  for (const [x, y] of [[3, 3], [11, 11]]) {
    rect(g, x, y, 2, 2, P.carpetLight);
    rect(g, x - 1, y + 0.5, 1, 1, P.carpetDark);
  }
}

/** Interior wall columns: 0 cap, 1 upper face, 2 lower face (baseboard), 3 side, 4 front. */
function wallInt(g: Ctx, col: number) {
  if (col === 0) {
    rect(g, 0, 0, 16, 16, '#6b5a4a');
    rect(g, 0, 13, 16, 3, '#57483b');
    return;
  }
  if (col === 1 || col === 2) {
    rect(g, 0, 0, 16, 16, P.wallInt);
    for (let x = 1; x < 16; x += 4) rect(g, x, 0, 1, 16, '#e6dac1');
    if (col === 1) rect(g, 0, 0, 16, 2, '#cbbd9f');
    if (col === 2) {
      rect(g, 0, 9, 16, 7, P.wainscot);
      rect(g, 0, 9, 16, 1, '#a68363');
      rect(g, 0, 15, 16, 1, '#5e4634');
      for (let x = 3; x < 16; x += 8) rect(g, x, 10, 1, 5, '#76583f');
    }
    return;
  }
  // Side and front walls: thick top-down wall.
  rect(g, 0, 0, 16, 16, '#6b5a4a');
  rect(g, 1, 1, 14, 14, '#7c6a58');
  if (col === 4) rect(g, 0, 0, 16, 3, P.wainscot);
}

function track(g: Ctx, m: number, seed: number) {
  const r = rng(seed);
  rect(g, 0, 0, 16, 16, P.track);
  speckle(g, 0, 0, 16, 16, P.trackDark, 0.15, r);
  edges(g, m, P.white, 1);
}

function field(g: Ctx, m: number, dark: boolean, seed: number) {
  const r = rng(seed);
  rect(g, 0, 0, 16, 16, dark ? P.fieldDark : P.field);
  speckle(g, 0, 0, 16, 16, dark ? '#619a3f' : '#6fa84a', 0.08, r);
  edges(g, m, P.white, 1);
}

function court(g: Ctx, m: number, base: string, dark: string) {
  rect(g, 0, 0, 16, 16, base);
  rect(g, 0, 0, 16, 1, dark);
  if (m) edges(g, m, P.white, 1);
}

function stage(g: Ctx, m: number) {
  rect(g, 0, 0, 16, 16, '#7a5236');
  for (let y = 0; y < 16; y += 4) rect(g, 0, y + 3, 16, 1, '#5e3e28');
  rect(g, 0, 0, 16, 1, '#946644');
  if (m & S) rect(g, 0, 12, 16, 4, '#4a3020');
}

function steps(g: Ctx) {
  rect(g, 0, 0, 16, 16, '#c2bcb0');
  for (let y = 0; y < 16; y += 8) {
    rect(g, 0, y, 16, 2, '#d8d3c8');
    rect(g, 0, y + 6, 16, 2, '#9c968a');
  }
}

function dirt(g: Ctx, seed: number) {
  const r = rng(seed);
  rect(g, 0, 0, 16, 16, '#9a7a52');
  speckle(g, 0, 0, 16, 16, '#866843', 0.15, r);
  speckle(g, 0, 0, 16, 16, '#b08f63', 0.06, r);
}

function exitMat(g: Ctx) {
  rect(g, 0, 0, 16, 16, P.floorTile);
  rect(g, 1, 2, 14, 12, P.maroon);
  rect(g, 2, 3, 12, 10, P.maroonLight);
  // arrow pointing down
  rect(g, 7, 5, 2, 4, P.cream);
  rect(g, 5, 8, 6, 1, P.cream);
  rect(g, 6, 9, 4, 1, P.cream);
  rect(g, 7, 10, 2, 1, P.cream);
}

function drawTile(g: Ctx, terrainRow: number, col: number) {
  const t = ROWS[terrainRow];
  const seed = terrainRow * 101 + col * 7 + 3;
  if (terrainRow === FIELD_DARK_ROW) return field(g, col, true, seed);
  switch (t) {
    case T.Void: {
      // Off-campus: dense, dark tree canopy (solid, but reads as scenery).
      const r = rng(col * 31 + 9);
      rect(g, 0, 0, 16, 16, '#2c4a2a');
      for (let i = 0; i < 7; i++) {
        const x = Math.floor(r() * 14),
          y = Math.floor(r() * 14);
        rect(g, x, y, 3, 3, i % 2 ? '#365a32' : '#24402a');
        rect(g, x, y, 2, 1, '#41683a');
      }
      return;
    }
    case T.Grass:
      return grass(g, col, P.grass, P.grassDark, P.grassLight, P.grassTuft);
    case T.GrassDark:
      return grass(g, col + 30, P.grass2, P.grass2Dark, P.grass, P.grass2Dark);
    case T.Flowers: {
      grass(g, col, P.grass, P.grassDark, P.grassLight, P.grassTuft);
      const r = rng(col * 13 + 5);
      const cols = ['#e2574c', '#f2c14e', '#f39ac0', '#f4f0e6', '#e07a2e'];
      for (let i = 0; i < 6; i++) {
        const x = 1 + Math.floor(r() * 13),
          y = 1 + Math.floor(r() * 13);
        const c = cols[Math.floor(r() * cols.length)];
        rect(g, x, y, 2, 2, c);
        rect(g, x, y + 2, 2, 1, P.grassTuft);
        rect(g, x, y, 1, 1, shade(c, 0.4));
      }
      return;
    }
    case T.Road:
      asphalt(g, seed);
      return curbs(g, col);
    case T.RoadDashH:
      asphalt(g, seed);
      rect(g, 3, 14, 8, 2, P.roadLine);
      return curbs(g, col);
    case T.RoadDashV:
      asphalt(g, seed);
      rect(g, 14, 3, 2, 8, P.roadLine);
      return curbs(g, col);
    case T.Zebra:
      asphalt(g, seed);
      for (let x = 1; x < 16; x += 5) rect(g, x, 0, 3, 16, P.white);
      return curbs(g, col);
    case T.Parking:
      asphalt(g, seed, '#64666f');
      rect(g, 0, 2, 1, 12, P.white);
      return curbs(g, col);
    case T.Path:
      return paver(g, col);
    case T.Plaza:
      return plaza(g, col, seed);
    case T.Water:
      return water(g, col, seed);
    case T.Track:
      return track(g, col, seed);
    case T.Court:
      return court(g, col, P.court, P.courtDark);
    case T.CourtClay:
      return court(g, col, P.clay, P.clayDark);
    case T.Field:
      return field(g, col, false, seed);
    case T.Hedge:
      return hedge(g, col, seed);
    case T.Wall:
      return boundaryWall(g, col);
    case T.FloorWood:
      return floorWood(g, seed);
    case T.FloorTile:
      return floorTile(g);
    case T.FloorCarpet:
      return carpet(g, seed);
    case T.WallInt:
      return wallInt(g, col);
    case T.Dirt:
      return dirt(g, seed);
    case T.Stage:
      return stage(g, col);
    case T.Steps:
      return steps(g);
    case T.ApjFloor:
      rect(g, 0, 0, 16, 16, '#727079');
      speckle(g, 0, 0, 16, 16, '#65636c', 0.07, rng(seed));
      rect(g, 0, 15, 16, 1, '#625f69');
      return;
    case T.ExitMat:
      return exitMat(g);
  }
}

let tilesetCanvas: HTMLCanvasElement | null = null;

export function buildTileset() {
  if (tilesetCanvas) return tilesetCanvas;
  const [c, g] = makeCanvas(TILESET_COLS * TILE, ROWS.length * TILE);
  for (let row = 0; row < ROWS.length; row++)
    for (let col = 0; col < TILESET_COLS; col++) {
      g.save();
      g.translate(col * TILE, row * TILE);
      g.beginPath();
      g.rect(0, 0, TILE, TILE);
      g.clip();
      drawTile(g, row, col);
      g.restore();
    }
  tilesetCanvas = c;
  return c;
}

const ORGANIC = new Set<number>([T.Grass, T.GrassDark, T.Flowers, T.FloorWood, T.FloorTile, T.FloorCarpet, T.Dirt, T.Steps, T.ExitMat, T.ApjFloor, T.Void]);

/** Resolve the tileset index for a map cell. */
export function tileIndexAt(map: AreaMap, x: number, y: number) {
  const MW = map.width,
    MH = map.height;
  const at = (i: number, j: number) => (i < 0 || j < 0 || i >= MW || j >= MH ? -1 : map.terrain[j * MW + i]);
  const t = at(x, y);
  const row = rowOf(t);
  if (ORGANIC.has(t)) return row * TILESET_COLS + Math.floor(hash2(x, y) * 16);
  if (t === T.WallInt) {
    const floorish = (v: number) => v !== T.WallInt && v !== -1;
    let col = 0;
    if (y === MH - 1) col = 4;
    else if (x === 0 || x === MW - 1) col = y <= 2 ? 0 : 3;
    else if (floorish(at(x, y + 1))) col = 2;
    else if (floorish(at(x, y + 2))) col = 1;
    return row * TILESET_COLS + col;
  }
  const cls = terrainClass(t);
  const diff = (i: number, j: number) => {
    const v = at(i, j);
    return v !== -1 && terrainClass(v) !== cls;
  };
  const mask = (diff(x, y - 1) ? N : 0) | (diff(x + 1, y) ? E : 0) | (diff(x, y + 1) ? S : 0) | (diff(x - 1, y) ? W : 0);
  if (t === T.Field && x % 2 === 1) return FIELD_DARK_ROW * TILESET_COLS + mask;
  return row * TILESET_COLS + mask;
}

/** 2D array of tileset indices for Phaser's tilemap. */
export function buildTileData(map: AreaMap) {
  const out: number[][] = [];
  for (let y = 0; y < map.height; y++) {
    const r: number[] = [];
    for (let x = 0; x < map.width; x++) r.push(tileIndexAt(map, x, y));
    out.push(r);
  }
  return out;
}
