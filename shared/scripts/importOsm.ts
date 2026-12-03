/**
 * OpenStreetMap → NSUT World tile grid importer.
 *
 *   npm run import:osm
 *
 * Reads data/osm/nsut-campus.json (Overpass extract, © OpenStreetMap
 * contributors, ODbL) and writes shared/src/maps/campus.osm.generated.ts.
 *
 * Overpass query used to fetch the extract:
 *   [out:json][timeout:80];rel(16034563);map_to_area->.a;rel(16034563);out geom;
 *   (way(area.a)["building"];way(area.a)["highway"];way(area.a)["leisure"];
 *    way(area.a)["natural"];way(area.a)["amenity"];way(area.a)["landuse"];
 *    way(area.a)["barrier"];node(area.a)["name"];node(area.a)["entrance"];
 *    node(area.a)["barrier"="gate"];);out geom;
 *
 * Pipeline: project lat/lon to metres → rotate 16° so the campus road grid
 * (which runs at ~74°) aligns with tile axes → scale to 3.5 m per tile →
 * rasterise landuse, pitches, water, parking, footways, roads, boundary wall
 * and an Azad Hind Fauj Marg strip outside the west boundary.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { T } from '../src/maps/terrain';

const here = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(here, '../../data/osm/nsut-campus.json');
const OUT = resolve(here, '../src/maps/campus.osm.generated.ts');

const METRES_PER_TILE = 3.5;
/** Dominant road bearing in the extract is 74° (mod 90); rotate it onto the grid. */
const ROTATION_DEG = 16;
const MARGIN = { left: 14, right: 3, top: 3, bottom: 3 };

type LL = { lat: number; lon: number };
type Pt = [number, number];
interface El {
  type: 'node' | 'way' | 'relation';
  id: number;
  lat?: number;
  lon?: number;
  tags?: Record<string, string>;
  geometry?: LL[];
  members?: { type: string; role: string; geometry?: LL[] }[];
}

const raw = JSON.parse(readFileSync(SRC, 'utf8')) as { elements: El[] };
const els = raw.elements;
const rel = els.find((e) => e.type === 'relation')!;

// ------------------------------------------------------------------ boundary ring
function joinRings(parts: LL[][]): LL[] {
  const segs = parts.map((p) => p.slice());
  const ring = segs.shift()!;
  const same = (a: LL, b: LL) => Math.abs(a.lat - b.lat) < 1e-7 && Math.abs(a.lon - b.lon) < 1e-7;
  while (segs.length) {
    const end = ring[ring.length - 1];
    const i = segs.findIndex((s) => same(s[0], end) || same(s[s.length - 1], end));
    if (i < 0) break;
    const s = segs.splice(i, 1)[0];
    ring.push(...(same(s[0], end) ? s.slice(1) : s.reverse().slice(1)));
  }
  return ring;
}
const boundaryLL = joinRings(rel.members!.filter((m) => m.role === 'outer' && m.geometry).map((m) => m.geometry!));

// ------------------------------------------------------------------ projection
const lat0 = boundaryLL.reduce((s, p) => s + p.lat, 0) / boundaryLL.length;
const lon0 = boundaryLL.reduce((s, p) => s + p.lon, 0) / boundaryLL.length;
const kx = 111320 * Math.cos((lat0 * Math.PI) / 180);
const ky = 110540;
const th = (ROTATION_DEG * Math.PI) / 180;
const rot = (p: LL): Pt => {
  const x = (p.lon - lon0) * kx,
    y = (lat0 - p.lat) * ky;
  return [x * Math.cos(th) - y * Math.sin(th), x * Math.sin(th) + y * Math.cos(th)];
};
const bRot = boundaryLL.map(rot);
const minX = Math.min(...bRot.map((p) => p[0])),
  maxX = Math.max(...bRot.map((p) => p[0]));
const minY = Math.min(...bRot.map((p) => p[1])),
  maxY = Math.max(...bRot.map((p) => p[1]));
const W = Math.ceil((maxX - minX) / METRES_PER_TILE) + MARGIN.left + MARGIN.right;
const H = Math.ceil((maxY - minY) / METRES_PER_TILE) + MARGIN.top + MARGIN.bottom;
/** lat/lon → tile coordinates (float). */
const toTile = (p: LL): Pt => {
  const [x, y] = rot(p);
  return [(x - minX) / METRES_PER_TILE + MARGIN.left, (y - minY) / METRES_PER_TILE + MARGIN.top];
};
const boundary = boundaryLL.map(toTile);

// ------------------------------------------------------------------ raster helpers
const grid = new Uint8Array(W * H).fill(T.Void);
const wood = new Uint8Array(W * H);
const set = (x: number, y: number, t: number) => {
  if (x >= 0 && y >= 0 && x < W && y < H) grid[y * W + x] = t;
};
const get = (x: number, y: number) => (x >= 0 && y >= 0 && x < W && y < H ? grid[y * W + x] : -1);

function inside(poly: Pt[], x: number, y: number) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i],
      [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

function polyTiles(poly: Pt[]) {
  const out: Pt[] = [];
  const xs = poly.map((p) => p[0]),
    ys = poly.map((p) => p[1]);
  for (let y = Math.max(0, Math.floor(Math.min(...ys))); y <= Math.min(H - 1, Math.ceil(Math.max(...ys))); y++)
    for (let x = Math.max(0, Math.floor(Math.min(...xs))); x <= Math.min(W - 1, Math.ceil(Math.max(...xs))); x++) if (inside(poly, x + 0.5, y + 0.5)) out.push([x, y]);
  return out;
}

function fillPoly(poly: Pt[], t: number, onlyIf?: (cur: number) => boolean) {
  for (const [x, y] of polyTiles(poly)) if (!onlyIf || onlyIf(get(x, y))) set(x, y, t);
}

function segDist(px: number, py: number, a: Pt, b: Pt) {
  const dx = b[0] - a[0],
    dy = b[1] - a[1];
  const l2 = dx * dx + dy * dy || 1e-9;
  const t = Math.max(0, Math.min(1, ((px - a[0]) * dx + (py - a[1]) * dy) / l2));
  return Math.hypot(px - (a[0] + t * dx), py - (a[1] + t * dy));
}

function stroke(line: Pt[], r: number, t: number, onlyIf?: (cur: number) => boolean) {
  for (let i = 0; i < line.length - 1; i++) {
    const a = line[i],
      b = line[i + 1];
    for (let y = Math.floor(Math.min(a[1], b[1]) - r - 1); y <= Math.ceil(Math.max(a[1], b[1]) + r + 1); y++)
      for (let x = Math.floor(Math.min(a[0], b[0]) - r - 1); x <= Math.ceil(Math.max(a[0], b[0]) + r + 1); x++) {
        if (segDist(x + 0.5, y + 0.5, a, b) <= r && (!onlyIf || onlyIf(get(x, y)))) set(x, y, t);
      }
  }
}

const ways = els.filter((e) => e.type === 'way' && e.geometry && e.geometry.length > 1);
const tagsOf = (e: El) => e.tags ?? {};
const geo = (e: El) => e.geometry!.map(toTile);
const closed = (e: El) => e.geometry!.length > 3;

// ------------------------------------------------------------------ 1. campus ground
fillPoly(boundary, T.Grass);
const isInside = new Uint8Array(W * H);
for (const [x, y] of polyTiles(boundary)) isInside[y * W + x] = 1;

// 2. landuse / natural / leisure areas (largest first so small areas sit on top)
const areas = ways
  .filter((e) => closed(e) && !tagsOf(e).building && !tagsOf(e).highway)
  .map((e) => ({ e, poly: geo(e), size: polyTiles(geo(e)).length }))
  .sort((a, b) => b.size - a.size);
const sportsCentre = areas.find((a) => tagsOf(a.e).leisure === 'sports_centre')?.poly;
for (const { e, poly } of areas) {
  const t = tagsOf(e);
  if (t.landuse === 'residential') fillPoly(poly, T.GrassDark);
  else if (t.natural === 'wood') {
    fillPoly(poly, T.GrassDark);
    for (const [x, y] of polyTiles(poly)) wood[y * W + x] = 1;
  } else if (t.landuse === 'grass' || t.leisure === 'park' || t.leisure === 'garden' || t.leisure === 'sports_centre') fillPoly(poly, T.Grass);
}
for (const { e, poly } of areas) {
  const t = tagsOf(e);
  if (t.leisure === 'pitch') {
    const s = t.sport ?? '';
    const terrain = s === 'cricket' || s === 'soccer' ? T.Field : s === 'kabaddi' ? T.Dirt : s === 'tennis' ? T.CourtClay : T.Court;
    fillPoly(poly, terrain);
  }
  if (t.amenity === 'parking') fillPoly(poly, T.Parking);
  if (t.natural === 'water' || t.amenity === 'fountain' || /pond/i.test(t.name ?? '')) fillPoly(poly, T.Water);
}

// 3. footways and steps
for (const e of ways) {
  const t = tagsOf(e);
  if (t.highway === 'footway' || t.highway === 'path' || t.highway === 'pedestrian') stroke(geo(e), 0.75, T.Path, (c) => c !== T.Water);
  if (t.highway === 'steps') stroke(geo(e), 0.8, T.Steps);
}

// 4. roads — the loop inside the Sports Complex is the running track
for (const e of ways) {
  const t = tagsOf(e);
  if (!t.highway || ['footway', 'path', 'steps', 'pedestrian'].includes(t.highway)) continue;
  const line = geo(e);
  const mid = line[Math.floor(line.length / 2)];
  const onTrack = sportsCentre && inside(sportsCentre, mid[0], mid[1]) && line.every((p) => inside(sportsCentre, p[0], p[1]));
  stroke(line, onTrack ? 1.1 : 1.55, onTrack ? T.Track : T.Road);
}

// 5. buildings (footprints resolved into rectangles below)
interface BRect {
  osmId: number;
  name: string | null;
  kind: string;
  levels: number | null;
  x: number;
  y: number;
  w: number;
  h: number;
  part: number;
}
const buildings: BRect[] = [];
const occupied = new Uint8Array(W * H);
for (const e of ways) {
  const t = tagsOf(e);
  if (!t.building || !closed(e)) continue;
  const tiles = polyTiles(geo(e));
  if (!tiles.length) {
    // Very small structure: one tile at its centroid
    const c = geo(e).reduce((s, p) => [s[0] + p[0], s[1] + p[1]], [0, 0]).map((v) => Math.floor(v / e.geometry!.length));
    tiles.push([c[0], c[1]]);
  }
  // Greedy rectangle decomposition so L/U-shaped blocks keep their shape.
  const left = new Set(tiles.map(([x, y]) => `${x},${y}`));
  let part = 0;
  while (left.size && part < 4) {
    let best: { x: number; y: number; w: number; h: number } | null = null;
    for (const k of left) {
      const [x0, y0] = k.split(',').map(Number);
      let maxW = 0;
      while (left.has(`${x0 + maxW},${y0}`)) maxW++;
      for (let h = 1, w = maxW; w > 0; h++) {
        let rowW = 0;
        while (rowW < w && left.has(`${x0 + rowW},${y0 + h - 1}`)) rowW++;
        w = Math.min(w, rowW);
        if (!w) break;
        if (!best || w * h > best.w * best.h) best = { x: x0, y: y0, w, h };
      }
    }
    if (!best) break;
    if (part > 0 && best.w * best.h < 6) break;
    for (let y = best.y; y < best.y + best.h; y++) for (let x = best.x; x < best.x + best.w; x++) left.delete(`${x},${y}`);
    buildings.push({ osmId: e.id, name: t.name ?? null, kind: t.building, levels: t['building:levels'] ? Number(t['building:levels']) : null, ...best, part });
    part++;
  }
  for (const [x, y] of tiles) {
    occupied[y * W + x] = 1;
    set(x, y, T.Plaza);
  }
}

// 6. boundary wall, then roads that leave campus are carved back through it
stroke([...boundary, boundary[0]], 0.55, T.Wall, (c) => c !== T.Road);
for (let i = 0; i < grid.length; i++) if (!isInside[i] && grid[i] === T.Grass) grid[i] = T.Void;

// 7. Azad Hind Fauj Marg along the west boundary (straight line fitted to the wall)
const westRows: Pt[] = [];
for (let y = 0; y < H; y++) {
  let x = 0;
  while (x < W && !isInside[y * W + x]) x++;
  if (x < W) westRows.push([y, x]);
}
// Use the long straight western edge only (between the two gates).
const gateNodes = els.filter((e) => e.type === 'node' && e.tags?.barrier === 'gate' && /Gate/.test(e.tags?.name ?? ''));
const gateTiles = gateNodes.map((g) => ({ name: g.tags!.name!, main: g.tags!.entrance === 'main', p: toTile({ lat: g.lat!, lon: g.lon! }) }));
const gy0 = Math.min(...gateTiles.map((g) => g.p[1])) - 10,
  gy1 = Math.max(...gateTiles.map((g) => g.p[1])) + 40;
const fit = westRows.filter(([y]) => y >= gy0 && y <= gy1);
const n = fit.length,
  sy = fit.reduce((s, [y]) => s + y, 0),
  sx = fit.reduce((s, [, x]) => s + x, 0);
const syy = fit.reduce((s, [y]) => s + y * y, 0),
  sxy = fit.reduce((s, [y, x]) => s + x * y, 0);
const b = (n * sxy - sy * sx) / (n * syy - sy * sy || 1);
const a = (sx - b * sy) / n;
const roadX = (y: number) => a + b * y - 2.5; // road's east edge sits ~2.5 tiles west of the wall
for (let y = 0; y < H; y++) {
  const e = Math.round(roadX(y));
  for (let x = e - 6; x < e; x++) if (x >= 0 && !isInside[y * W + x]) set(x, y, x === e - 3 ? T.RoadDashV : T.Road);
  // Footpath between road and wall (max 3 tiles), verge on the far side.
  for (let x = e; x < Math.min(W, e + 3) && !isInside[y * W + x] && get(x, y) !== T.Wall; x++) if (get(x, y) === T.Void) set(x, y, T.Plaza);
  for (let x = Math.max(0, e - 9); x < e - 6; x++) if (get(x, y) === T.Void) set(x, y, x === e - 7 ? T.Plaza : T.GrassDark);
}
// Roads exiting through gates: make sure the gap reaches the main road.
for (const g of gateTiles) {
  const gy = Math.round(g.p[1]);
  for (let x = Math.round(roadX(gy)); x <= Math.round(g.p[0]) + 3; x++) for (let dy = -1; dy <= 1; dy++) set(x, gy + dy, T.Road);
}

// ------------------------------------------------------------------ points of interest
const points = els
  .filter((e) => e.type === 'node' && e.tags?.name)
  .map((e) => {
    const [x, y] = toTile({ lat: e.lat!, lon: e.lon! });
    const t = e.tags!;
    const kind = t.amenity ?? t.leisure ?? t.man_made ?? t.tourism ?? t.historic ?? t.shop ?? t.healthcare ?? t.place ?? (t.barrier === 'gate' ? 'gate' : 'poi');
    return { osmId: e.id, name: t.name, kind, x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, main: t.entrance === 'main' };
  });

const pitches = areas
  .filter((a) => tagsOf(a.e).leisure === 'pitch')
  .map(({ e, poly }) => {
    const xs = poly.map((p) => p[0]),
      ys = poly.map((p) => p[1]);
    return { osmId: e.id, sport: tagsOf(e).sport ?? 'pitch', name: tagsOf(e).name ?? null, x: Math.round(Math.min(...xs)), y: Math.round(Math.min(...ys)), w: Math.round(Math.max(...xs) - Math.min(...xs)), h: Math.round(Math.max(...ys) - Math.min(...ys)) };
  });

const parking: { x: number; y: number; w: number; h: number; name: string | null }[] = [];
for (const { e, poly } of areas.filter((a) => tagsOf(a.e).amenity === 'parking')) {
  const xs = poly.map((p) => p[0]),
    ys = poly.map((p) => p[1]);
  parking.push({ x: Math.round(Math.min(...xs)), y: Math.round(Math.min(...ys)), w: Math.round(Math.max(...xs) - Math.min(...xs)), h: Math.round(Math.max(...ys) - Math.min(...ys)), name: tagsOf(e).name ?? null });
}

const named = ways.filter((e) => tagsOf(e).name && closed(e) && !tagsOf(e).building);
const areasOut = named.map((e) => {
  const poly = geo(e);
  const xs = poly.map((p) => p[0]),
    ys = poly.map((p) => p[1]);
  return { osmId: e.id, name: tagsOf(e).name!, x: Math.round(Math.min(...xs)), y: Math.round(Math.min(...ys)), w: Math.round(Math.max(...xs) - Math.min(...xs)), h: Math.round(Math.max(...ys) - Math.min(...ys)) };
});

// ------------------------------------------------------------------ write
function rle(arr: Uint8Array) {
  const out: string[] = [];
  for (let i = 0; i < arr.length; ) {
    let j = i;
    while (j < arr.length && arr[j] === arr[i]) j++;
    out.push(`${arr[i].toString(36)}.${(j - i).toString(36)}`);
    i = j;
  }
  return out.join(',');
}

const file = `/* eslint-disable */
// GENERATED by shared/scripts/importOsm.ts — do not edit by hand.
// Source: OpenStreetMap relation 16034563 (NSUT), fetched 2026-11-13.
// Map data © OpenStreetMap contributors, ODbL 1.0 — https://www.openstreetmap.org/copyright
export const OSM_CAMPUS = {
  width: ${W},
  height: ${H},
  metresPerTile: ${METRES_PER_TILE},
  rotationDeg: ${ROTATION_DEG},
  /** Azad Hind Fauj Marg east edge: x = a + b*y (tiles). */
  mainRoad: { a: ${(a - 2.5).toFixed(3)}, b: ${b.toFixed(5)}, width: 6 },
  terrain: ${JSON.stringify(rle(grid))},
  wood: ${JSON.stringify(rle(wood))},
  buildings: ${JSON.stringify(buildings)},
  points: ${JSON.stringify(points)},
  gates: ${JSON.stringify(gateTiles.map((g) => ({ name: g.name, main: g.main, x: Math.round(g.p[0] * 10) / 10, y: Math.round(g.p[1] * 10) / 10 })))},
  pitches: ${JSON.stringify(pitches)},
  parking: ${JSON.stringify(parking)},
  areas: ${JSON.stringify(areasOut)},
} as const;
`;
writeFileSync(OUT, file);
console.log(`campus ${W}x${H} tiles (${METRES_PER_TILE} m/tile) · ${buildings.length} building rects · ${points.length} named points · ${pitches.length} pitches · ${parking.length} parking`);
