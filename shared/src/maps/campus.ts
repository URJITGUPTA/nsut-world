import { doorApproach } from '../collision';
import { TILE } from '../constants';
import { AreaBuilder, type BuildingSpec } from './builder';
import { OSM_CAMPUS as O } from './campus.osm.generated';
import { T } from './terrain';
import type { AreaMap } from './types';

/**
 * NSUT DWARKA — CAMPUS BLUEPRINT (from OpenStreetMap)
 * ===================================================
 * Ground layout, roads, footways, pitches, parking, water, the boundary wall
 * and building footprints come from OpenStreetMap (relation 16034563),
 * converted by `npm run import:osm` into campus.osm.generated.ts:
 * 3.5 m per tile, rotated 16° so the campus road grid is axis-aligned.
 * Map data © OpenStreetMap contributors, ODbL.
 *
 * Provenance of every building is recorded in `source`:
 *   'osm'          footprint traced in OSM (verified: true)
 *   'osm-point'    location from an OSM point, footprint size estimated
 *   'manual'       not in OSM; placed by hand from satellite imagery (approximate)
 *   'placeholder'  not in OSM at all — clearly marked, verified: false
 *
 * This file adds the game layer on top: which buildings can be entered,
 * styles, landmarks at their OSM points, gates, vehicles, lamps, benches
 * and trees.
 */
export const CAMPUS_W = O.width;
export const CAMPUS_H = O.height;

function decode(rle: string, n: number) {
  const out = new Uint8Array(n);
  let i = 0;
  for (const tok of rle.split(',')) {
    const [v, c] = tok.split('.');
    out.fill(parseInt(v, 36), i, i + parseInt(c, 36));
    i += parseInt(c, 36);
  }
  return out;
}

const TERRAIN = decode(O.terrain, O.width * O.height);
const WOOD = decode(O.wood, O.width * O.height);
const tAt = (x: number, y: number) => (x < 0 || y < 0 || x >= O.width || y >= O.height ? T.Void : TERRAIN[y * O.width + x]);
const SOFT = new Set<number>([T.Grass, T.GrassDark, T.Flowers, T.Dirt]);
const point = (name: string) => O.points.find((p) => p.name === name)!;

// ------------------------------------------------------------------ hand-added ground
// Two places that are missing from OpenStreetMap, added on top of the import.

/**
 * University Athletic Track — a 3-lane-wide synthetic oval (tiles) around the
 * football pitch, between the grandstands and the east road. Not in OSM; placed
 * from photos of the track (grandstand on the west side, lawn infield).
 */
export const TRACK = (() => {
  const soccer = O.pitches.find((p) => p.sport === 'soccer')!;
  // The OSM pitch is a rotated rectangle: find its long axis from the Field tiles.
  let sx = 0, sy = 0, n = 0;
  const cells: [number, number][] = [];
  for (let y = soccer.y; y < soccer.y + soccer.h; y++)
    for (let x = soccer.x; x < soccer.x + soccer.w; x++)
      if (TERRAIN[y * O.width + x] === T.Field) (cells.push([x + 0.5, y + 0.5]), (sx += x + 0.5), (sy += y + 0.5), n++);
  const cx = sx / n, cy = sy / n;
  let xx = 0, yy = 0, xy = 0;
  for (const [x, y] of cells) (xx += (x - cx) ** 2), (yy += (y - cy) ** 2), (xy += (x - cx) * (y - cy));
  const ang = 0.5 * Math.atan2(2 * xy, xx - yy); // principal axis
  const u = { x: Math.cos(ang), y: Math.sin(ang) };
  const v = { x: -u.y, y: u.x };
  let halfLen = 0, halfWid = 0;
  for (const [x, y] of cells) {
    halfLen = Math.max(halfLen, Math.abs((x - cx) * u.x + (y - cy) * u.y));
    halfWid = Math.max(halfWid, Math.abs((x - cx) * v.x + (y - cy) * v.y));
  }
  // Lane 1 runs 1.5 tiles outside the pitch as a rounded rectangle (corner
  // radius 5), so the pitch corners stay clear and the oval fits between the
  // grandstands and the east road. Lanes are 3 tiles (~10 m) wide.
  const gap = 1.5, corner = 5, lanes = 3;
  return { cx, cy, u, v, A: halfLen + gap, B: halfWid + gap, corner, lanes };
})();

/** Signed distance (tiles) from the track's inner edge: 0..lanes is on the track. */
function trackDist(x: number, y: number) {
  const { cx, cy, u, v, A, B, corner } = TRACK;
  const a = Math.abs((x - cx) * u.x + (y - cy) * u.y) - A + corner,
    b = Math.abs((x - cx) * v.x + (y - cy) * v.y) - B + corner;
  return Math.hypot(Math.max(a, 0), Math.max(b, 0)) + Math.min(Math.max(a, b), 0) - corner;
}

{
  const r = Math.ceil(TRACK.A + TRACK.lanes + 1);
  for (let y = Math.floor(TRACK.cy - r); y <= TRACK.cy + r; y++)
    for (let x = Math.floor(TRACK.cx - r); x <= TRACK.cx + r; x++) {
      const d = trackDist(x + 0.5, y + 0.5);
      const i = y * O.width + x;
      if (d >= 0 && d < TRACK.lanes && [T.Grass, T.GrassDark, T.Flowers, T.Dirt, T.Path].includes(TERRAIN[i] as 1)) {
        TERRAIN[i] = T.Track;
        WOOD[i] = 0;
      }
    }
}

/**
 * Department of Design — its own walled compound just north of J. C. Bose
 * Hostel, near the North Gate. OSM's campus boundary stops short of it, so the
 * compound is cut out of the empty ground beyond the old boundary wall.
 * Position from Google Maps satellite imagery (approximate): a long hall with a
 * blue metal roof, a brick block beside it, trees to the north and an open yard
 * to the south. Reached through a gate in the old boundary wall.
 */
export const DESIGN = { x0: 24, y0: 7, x1: 42, y1: 52, hall: { x: 27, y: 14, w: 7, h: 18 }, block: { x: 35, y: 12, w: 6, h: 15 }, gate: { x: 29, y: 48, w: 3 } };
{
  const { x0, y0, x1, y1 } = DESIGN;
  const at = (x: number, y: number) => y * O.width + x;
  const inBox = (x: number, y: number) => x >= x0 && x <= x1 && y >= y0 && y <= y1;
  // Flood the empty ground beyond the old wall.
  const region = new Uint8Array(O.width * O.height);
  const q: [number, number][] = [[33, 25]];
  region[at(33, 25)] = 1;
  while (q.length) {
    const [x, y] = q.pop()!;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (!inBox(nx, ny) || region[at(nx, ny)] || TERRAIN[at(nx, ny)] !== T.Void) continue;
      region[at(nx, ny)] = 1;
      q.push([nx, ny]);
    }
  }
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      if (!region[at(x, y)]) continue;
      // New compound wall wherever the region meets the outside.
      const edge = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]].some(([dx, dy]) => {
        const nx = x + dx, ny = y + dy;
        return !inBox(nx, ny) ? TERRAIN[at(nx, ny)] === T.Void : !region[at(nx, ny)] && TERRAIN[at(nx, ny)] === T.Void;
      });
      TERRAIN[at(x, y)] = edge ? T.Wall : y < 13 ? T.GrassDark : T.Grass;
      WOOD[at(x, y)] = !edge && (y < 13 || (x > 36 && y > 30)) ? 1 : 0;
    }
  // The old boundary wall between the campus strip and the compound goes: the
  // compound opens straight onto the strip beside the north road.
  for (let y = 24; y <= 45; y++) for (let x = 25; x <= 30; x++) if (TERRAIN[at(x, y)] === T.Wall && !region[at(x, y)]) TERRAIN[at(x, y)] = T.Grass;
  // Yard in front of the hall, a path to the gate, and the gate itself.
  const { hall, gate } = DESIGN;
  const set = (x: number, y: number, t: number) => ((TERRAIN[at(x, y)] = t), (WOOD[at(x, y)] = 0));
  for (let y = hall.y + hall.h; y < hall.y + hall.h + 4; y++) for (let x = hall.x - 1; x <= hall.x + hall.w; x++) if (TERRAIN[at(x, y)] !== T.Wall) set(x, y, T.Plaza);
  const px = gate.x + 1;
  for (let y = hall.y + hall.h + 4; y < gate.y; y++) if (TERRAIN[at(px, y)] !== T.Wall) set(px, y, T.Path);
  // Cut through the old boundary wall (it may be two tiles thick on the diagonal).
  for (let y = gate.y - 2; y <= gate.y + 1; y++) for (let x = gate.x; x < gate.x + gate.w; x++) if (TERRAIN[at(x, y)] === T.Wall || y === gate.y) set(x, y, T.Path);
  // Campus side: a footpath over to the road beside J. C. Bose Hostel.
  for (let y = gate.y + 1; y <= gate.y + 2; y++) set(px, y, T.Path);
  for (let x = 21; x <= px; x++) if (TERRAIN[at(x, gate.y + 2)] !== T.Road) set(x, gate.y + 2, T.Path);
}

/** Main road (Azad Hind Fauj Marg) test, in tiles. */
export function onMainRoad(tx: number, ty: number) {
  const e = O.mainRoad.a + O.mainRoad.b * ty;
  return tx < e && tx > e - O.mainRoad.width - 1;
}

// ------------------------------------------------------------------ building plan

interface InteriorDef {
  match: string;
  id: string;
  layout: string;
  style: string;
  name?: string;
  minW: number;
  minH: number;
  doorSide?: BuildingSpec['doorSide'];
}

/** OSM buildings that can be entered, matched by their OSM name. */
const ENTERABLE: InteriorDef[] = [
  { match: 'Admin Block', id: 'admin', layout: 'admin', style: 'admin', name: 'Administrative Block', minW: 10, minH: 9, doorSide: 'left' },
  { match: 'Dr AP.J Abdul Kalam Lecture Theatre Complex', id: 'apj', layout: 'lab', style: 'glass', name: 'APJ Abdul Kalam LT Complex', minW: 12, minH: 9 },
  { match: 'Smart Class', id: 'smartclass', layout: 'classroom', style: 'brick', minW: 8, minH: 7 },
  { match: "Students' Centre", id: 'canteen', layout: 'canteen', style: 'canteen', minW: 9, minH: 6 },
  { match: 'Shopping Complex', id: 'shops', layout: 'canteen', style: 'canteen', minW: 7, minH: 5 },
  { match: 'Fashion Technology Block', id: 'fashion', layout: 'classroom', style: 'brick', minW: 8, minH: 7 },
  { match: 'Training and Placement Building', id: 'tnp', layout: 'lab', style: 'brick', name: 'Training & Placement', minW: 8, minH: 7 },
  { match: 'Medical Centre', id: 'medical', layout: 'admin', style: 'health', minW: 7, minH: 6 },
  { match: 'Guest House', id: 'guesthouse', layout: 'guesthouse', style: 'quarters', minW: 9, minH: 6 },
  { match: 'J. C. Bose Hostel', id: 'jcbose', layout: 'hostel', style: 'boyshostel', minW: 9, minH: 7 },
  { match: 'Kaveri Hostel', id: 'kaveri', layout: 'hostel', style: 'hostel', minW: 9, minH: 7 },
  { match: 'Alaknanda Hostel', id: 'alaknanda', layout: 'hostel', style: 'hostel', minW: 9, minH: 7 },
];

// Footprints simplified to two rectangular wings on the campus tile grid.
const BOYS_HOSTELS = [
  { id: 'raman', name: 'Raman Hostel', doorSide: 'up', main: { x: 33, y: 80, w: 17, h: 7 }, wing: { x: 41, y: 70, w: 9, h: 10 } },
  { id: 'ramanujan', name: 'Ramanujan Hostel', doorSide: 'up', main: { x: 57, y: 75, w: 18, h: 9 }, wing: { x: 56, y: 67, w: 11, h: 8 } },
  { id: 'aryabhata', name: 'Aryabhata Hostel', main: { x: 46, y: 101, w: 10, h: 10 }, wing: { x: 39, y: 93, w: 15, h: 8 } },
  { id: 'bhaskara', name: 'Bhaskara Hostel', main: { x: 62, y: 99, w: 8, h: 8 }, wing: { x: 62, y: 90, w: 15, h: 9 } },
] satisfies { id: string; name: string; main: Rect; wing: Rect; doorSide?: BuildingSpec['doorSide'] }[];

// The small mapped kiosk north of the Admin Block matches the café in the reference.
const NESCAFE = { osmId: 370679007, x: 69, y: 177 };

const SERVICE = /Substation|Pump House|PWD|Water Treatment|CCTV/;

type Rect = { x: number; y: number; w: number; h: number };
type OsmPart = (typeof O.buildings)[number];

function bbox(ps: readonly Rect[]): Rect {
  const x = Math.min(...ps.map((p) => p.x)),
    y = Math.min(...ps.map((p) => p.y));
  return { x, y, w: Math.max(...ps.map((p) => p.x + p.w)) - x, h: Math.max(...ps.map((p) => p.y + p.h)) - y };
}

function planBuildings() {
  const taken = new Uint8Array(O.width * O.height);
  const mark = (r: Rect) => {
    for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) taken[y * O.width + x] = 1;
  };
  const free = (r: Rect) => {
    for (let y = r.y - 1; y < r.y + r.h + 1; y++)
      for (let x = r.x - 1; x < r.x + r.w + 1; x++) {
        const inner = x >= r.x && y >= r.y && x < r.x + r.w && y < r.y + r.h;
        if (taken[y * O.width + x]) return false;
        const t = tAt(x, y);
        if (inner ? !SOFT.has(t) && t !== T.Path : t === T.Void || t === T.Wall || t === T.Water) return false;
      }
    return true;
  };
  /** Nearest free spot to a centre point (square spiral search). */
  const spotNear = (cx: number, cy: number, w: number, h: number, radius = 14): Rect | null => {
    for (let r = 0; r <= radius; r++)
      for (let dy = -r; dy <= r; dy++)
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          const rect = { x: Math.round(cx - w / 2) + dx, y: Math.round(cy - h / 2) + dy, w, h };
          if (free(rect)) return rect;
        }
    return null;
  };

  const groups = new Map<number, OsmPart[]>();
  for (const b of O.buildings) {
    if (!groups.has(b.osmId)) groups.set(b.osmId, []);
    groups.get(b.osmId)!.push(b);
  }
  for (const parts of groups.values()) for (const p of parts) mark(p);

  const specs: BuildingSpec[] = [];
  const guardHuts: Rect[] = [];
  const used = new Set<number>();

  // 1. Enterable OSM buildings: merge parts into one block, grow to a playable size.
  for (const def of ENTERABLE) {
    const entry = [...groups.entries()].find(([, ps]) => ps[0].name === def.match);
    if (!entry) continue;
    const [osmId, ps] = entry;
    used.add(osmId);
    const own = new Set<number>();
    for (const p of ps) for (let y = p.y; y < p.y + p.h; y++) for (let x = p.x; x < p.x + p.w; x++) own.add(y * O.width + x);
    // Merge L/U-shaped parts into one block unless that would swallow a neighbour.
    let r = bbox(ps);
    const overlapsOther = (q: Rect) => {
      for (let y = q.y; y < q.y + q.h; y++) for (let x = q.x; x < q.x + q.w; x++) if (taken[y * O.width + x] && !own.has(y * O.width + x)) return true;
      return false;
    };
    let extraParts: OsmPart[] = [];
    if (overlapsOther(r)) {
      r = { x: ps[0].x, y: ps[0].y, w: ps[0].w, h: ps[0].h };
      extraParts = ps.slice(1);
    }
    for (const i of own) taken[i] = 0;
    const canTake = (x: number, y: number) => own.has(y * O.width + x) || (SOFT.has(tAt(x, y)) && !taken[y * O.width + x]);
    const colOk = (x: number) => Array.from({ length: r.h }, (_, i) => r.y + i).every((y) => canTake(x, y));
    const rowOk = (y: number) => Array.from({ length: r.w }, (_, i) => r.x + i).every((x) => canTake(x, y));
    for (let g = 0; g < 24 && r.w < def.minW; g++) {
      if (colOk(r.x + r.w)) r.w++;
      else if (colOk(r.x - 1)) (r.x--, r.w++);
      else break;
    }
    for (let g = 0; g < 24 && r.h < def.minH; g++) {
      if (rowOk(r.y - 1)) (r.y--, r.h++);
      else if (rowOk(r.y + r.h)) r.h++;
      else break;
    }
    if (r.w < def.minW - 1 || r.h < def.minH - 1) {
      // Too cramped to play inside: use the nearest open spot at playable size.
      const c = bbox(ps);
      const spot = spotNear(c.x + c.w / 2, c.y + c.h / 2, def.minW, def.minH, 10);
      if (spot) r = spot;
    }
    mark(r);
    specs.push({ id: def.id, name: def.name ?? def.match, x: r.x, y: r.y, w: r.w, h: r.h, style: def.style, doorDx: Math.floor((def.doorSide ? r.h : r.w) / 2), doorSide: def.doorSide, target: def.id, layout: def.layout, source: 'osm', osmId, verified: true });
    // Other wings of the same building stay as solid, unlabelled parts.
    for (const p of extraParts) {
      if (p.w < 2 || p.h < 2) continue;
      const pr = { x: p.x, y: p.y, w: p.w, h: p.h };
      const clear = Array.from({ length: pr.h }, (_, j) => Array.from({ length: pr.w }, (_, i) => !taken[(pr.y + j) * O.width + pr.x + i])).flat().every(Boolean);
      if (!clear) continue;
      mark(pr);
      specs.push({ id: `${def.id}_wing${p.part}`, name: def.name ?? def.match, ...pr, style: def.style, label: false, source: 'osm', osmId, verified: true });
    }
  }

  // 2. Girls' Hostel 3 is an OSM point among the faculty-housing blocks:
  //    adopt the nearest unnamed OSM footprint.
  const gh = point("Girl's Hostel 3");
  let ghBest: { id: number; d: number } | null = null;
  for (const [id, ps] of groups) {
    if (used.has(id) || ps[0].name) continue;
    const r = bbox(ps);
    const d = Math.hypot(r.x + r.w / 2 - gh.x, r.y + r.h / 2 - gh.y);
    if (d < 8 && (!ghBest || d < ghBest.d)) ghBest = { id, d };
  }
  if (ghBest) {
    used.add(ghBest.id);
    const ghParts = groups.get(ghBest.id)!;
    for (const p of ghParts) for (let y = p.y; y < p.y + p.h; y++) for (let x = p.x; x < p.x + p.w; x++) taken[y * O.width + x] = 0;
    let r = bbox(ghParts);
    if (r.w < 8 || r.h < 6) r = spotNear(r.x + r.w / 2, r.y + r.h / 2, 9, 7, 10) ?? r;
    mark(r);
    specs.push({ id: 'gh3', name: "Girls' Hostel 3", ...r, style: 'hostelg', doorDx: Math.floor(r.w / 2), target: 'gh3', layout: 'hostel', source: 'osm', osmId: ghBest.id, verified: true, note: 'OSM point "GH 3" matched to the nearest unnamed OSM footprint' });
  }

  // 3. Everything else from OSM: rendered as-is, not enterable.
  for (const [osmId, ps] of groups) {
    if (used.has(osmId) || osmId === NESCAFE.osmId) continue;
    for (const p of ps) {
      if (p.name === 'Guard House') {
        guardHuts.push(p);
        continue;
      }
      if (p.w < 2 || p.h < 2) continue;
      const temple = osmId === 1040173019;
      const style = temple ? 'temple' : p.kind === 'grandstand' || p.kind === 'greenhouse' ? 'sports' : p.name && SERVICE.test(p.name) ? 'service' : 'quarters';
      specs.push({
        id: temple ? 'temple' : `osm${osmId}_${p.part}`,
        name: temple ? 'Campus Temple' : p.name ?? (p.kind === 'apartments' ? 'Residential block' : p.kind === 'grandstand' ? 'Grandstand' : 'Building'),
        x: p.x,
        y: p.y,
        w: p.w,
        h: p.h,
        style,
        label: temple,
        ...(temple ? { doorDx: Math.floor(p.w / 2), target: 'temple', layout: 'temple' } : {}),
        source: 'osm',
        osmId,
        verified: true,
      });
    }
  }

  // Core campus blocks drawn from the reference map and fitted to the tile grid.
  const referenceNote = 'Approximate tile footprint based on the supplied campus map reference.';
  const coreBuildings: BuildingSpec[] = [
    { id: 'acad1', name: 'Mechanical, Electrical & ICE Block', x: 94, y: 184, w: 19, h: 4, doorDx: 9, target: 'acad1', layout: 'lab', style: 'academic' },
    { id: 'acad1_north', name: 'Mechanical, Electrical & ICE Block', x: 97, y: 170, w: 13, h: 5, label: false, style: 'academic' },
    { id: 'acad1_west', name: 'Mechanical, Electrical & ICE Block', x: 93, y: 175, w: 5, h: 9, label: false, style: 'academic' },
    { id: 'acad1_east', name: 'Mechanical, Electrical & ICE Block', x: 109, y: 175, w: 5, h: 9, label: false, style: 'academic' },
    { id: 'acad2', name: 'Lecture Theatre Block', x: 82, y: 201, w: 15, h: 5, doorDx: 7, doorSide: 'up', target: 'acad2', layout: 'classroom', style: 'academic' },
    { id: 'acad2_west', name: 'Lecture Theatre Block', x: 78, y: 206, w: 6, h: 8, label: false, style: 'academic' },
    { id: 'acad2_south', name: 'Lecture Theatre Block', x: 85, y: 214, w: 13, h: 5, label: false, style: 'academic' },
    { id: 'acad2_east', name: 'Lecture Theatre Block', x: 98, y: 211, w: 5, h: 6, label: false, style: 'academic' },
    { id: 'miniaud', name: 'Mini Auditorium', x: 97, y: 203, w: 11, h: 8, doorDx: 6, target: 'miniaud', layout: 'auditorium', style: 'academic' },
    { id: 'acad3', name: 'COE Faculty Block', x: 110, y: 214, w: 13, h: 6, doorDx: 6, doorSide: 'up', target: 'acad3', layout: 'classroom', style: 'academic' },
    { id: 'acad3_west', name: 'COE Faculty Block', x: 108, y: 209, w: 5, h: 5, label: false, style: 'academic' },
    { id: 'acad3_east', name: 'COE Faculty Block', x: 121, y: 208, w: 5, h: 6, label: false, style: 'academic' },
    { id: 'library', name: 'Central Library', x: 128, y: 185, w: 10, h: 7, doorDx: 3, doorSide: 'left', target: 'library', layout: 'library', style: 'library' },
    { id: 'sac', name: 'Student Activity Centre', x: 128, y: 194, w: 10, h: 6, doorDx: 3, doorSide: 'left', target: 'sac', layout: 'sports', style: 'sports' },
  ];
  for (const building of coreBuildings) {
    mark(building);
    specs.push({ ...building, source: 'manual', verified: false, note: referenceNote });
  }

  // 4b. Department of Design: its own compound north of J. C. Bose (see DESIGN above).
  {
    const note = 'Not in OSM: placed by hand from Google Maps satellite imagery (approximate)';
    const { hall, block } = DESIGN;
    mark(hall);
    mark(block);
    specs.push({ id: 'design', name: 'Department of Design', ...hall, style: 'design', doorDx: Math.floor(hall.w / 2), target: 'design', layout: 'studio', source: 'manual', verified: false, note });
    specs.push({ id: 'design_block', name: 'Department of Design', ...block, style: 'brick', label: false, source: 'manual', verified: false, note });
  }

  // Boys' hostels south of J. C. Bose, aligned to the roads in the reference maps.
  for (const { id, name, main, wing, doorSide } of BOYS_HOSTELS) {
    const note = 'Position and wing layout based on the supplied campus map references, simplified to tiles.';
    mark(main);
    mark(wing);
    const front = doorSide === 'up' ? wing : main;
    const rear = doorSide === 'up' ? main : wing;
    specs.push({ id, name, ...front, style: 'boyshostel', doorDx: Math.floor(front.w / 2), doorSide, target: id, layout: 'hostel', source: 'manual', verified: false, note });
    specs.push({ id: `${id}_wing`, name, ...rear, style: 'boyshostel', doorSide, label: false, source: 'manual', verified: false, note });
  }

  // Doors: pick the bottom-row column closest to the centre that opens onto
  //    open ground (not into a neighbouring building).
  const blockedBy = new Uint8Array(O.width * O.height);
  for (const s of specs) for (let y = s.y; y < s.y + s.h; y++) for (let x = s.x; x < s.x + s.w; x++) blockedBy[y * O.width + x] = 1;
  for (const s of specs) {
    if (s.doorDx === undefined || s.doorSide) continue;
    const below = s.y + s.h;
    const order = Array.from({ length: s.w - 2 }, (_, i) => i + 1).sort((a, b) => Math.abs(a - s.w / 2) - Math.abs(b - s.w / 2));
    const opensOnto = (dx: number, span: number[]) => span.every((k) => !blockedBy[below * O.width + s.x + dx + k]) && tAt(s.x + dx, below) !== T.Wall && tAt(s.x + dx, below) !== T.Water;
    const ok = order.find((dx) => opensOnto(dx, [-1, 0, 1])) ?? order.find((dx) => opensOnto(dx, [0]));
    if (ok !== undefined) s.doorDx = ok;
  }
  return { specs, guardHuts };
}

const PLAN = planBuildings();
export const BUILDINGS: BuildingSpec[] = PLAN.specs;

/** Notable places (tile coords) — used for campus events and the big map. */
export const LANDMARKS: Record<string, { x: number; y: number }> = {};

const doorOf = (id: string) => {
  const b = BUILDINGS.find((s) => s.id === id);
  return b && b.doorDx !== undefined ? doorApproach(b) : null;
};

const adminYard = () => {
  const block = BUILDINGS.find((s) => s.id === 'admin');
  return block ? { x: block.x + Math.floor(block.w / 2), y: block.y + block.h } : null;
};

function place(b: AreaBuilder) {
  for (const spec of BUILDINGS) b.building(spec);
  b.connectDoors();
  // Roadside shop outside the campus wall, north-west of the Design block.
  b.fill(T.Plaza, 15, 2, 6, 11);
  b.fill(T.Dirt, 20, 10, 1, 3);
  b.prop('chillpoint', 15, 3, { id: 'chillpoint', target: 'chillpoint', source: 'manual' });
  for (const [x, y] of [[14, 2], [13, 6], [19, 7], [15, 9], [14, 11], [18, 12], [6, 13], [14, 18], [13, 23]]) {
    b.prop('street_litter', x, y);
  }
  b.prop('garbage_bags', 20, 9);
  b.prop('garbage_bags', 15, 12);
  for (const [x, y] of [[11, 4], [11, 9], [7, 12], [10, 18], [11, 22]]) {
    b.prop('cracked_asphalt', x, y);
  }
  const cafe = b.prop('nescafe', NESCAFE.x, NESCAFE.y, {
    id: 'nescafe',
    target: 'nescafe',
    source: 'manual',
    note: 'Kiosk location identified from the supplied campus references.',
  });
  for (let x = cafe.x; x < cafe.x + cafe.w; x++) {
    const y = cafe.y + cafe.h;
    if (SOFT.has(b.get(x, y))) b.set(x, y, T.Path);
  }
  LANDMARKS.nescafe = { x: cafe.x + cafe.w / 2, y: cafe.y + cafe.h };

  /** Place a prop at the nearest valid spot to (cx, cy). */
  const near = (type: string, cx: number, cy: number, extra = {}, radius = 6) => {
    for (let r = 0; r <= radius; r++)
      for (let dy = -r; dy <= r; dy++)
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          const x = Math.round(cx) + dx,
            y = Math.round(cy) + dy;
          if (!b.canDecorate(type, x, y)) continue;
          // Seating needs a free, walkable row in front to stand up into.
          if (type === 'bench' && !(b.isFree(x, y + 1, 2, 1) && [0, 1].every((i) => SOFT.has(b.get(x + i, y + 1)) || [T.Path, T.Plaza].includes(b.get(x + i, y + 1) as 6 | 7)))) continue;
          return b.prop(type, x, y, extra);
        }
    return null;
  };

  // --- OSM landmarks at their real positions
  const f = point('Central Fountain');
  const fx = Math.round(f.x),
    fy = Math.round(f.y);
  b.fill(T.Plaza, fx - 3, fy - 3, 7, 7);
  b.prop('fountain', fx - 2, fy - 2, { name: 'Central Fountain' });
  LANDMARKS.fountain = { x: fx, y: fy + 4 };

  const flag = point('National Flag');
  near('flag', flag.x, flag.y, { name: 'National Flag (Tiranga)' });
  const statue = point('Netaji Subhas Chandra Bose Statue');
  near('statue', statue.x - 1, statue.y - 1, { name: 'Netaji Subhas Chandra Bose Statue', text: 'Netaji Subhas Chandra Bose — the university is named in his honour.', verified: true });
  const ash = point('Ashfaq Ullah Khan');
  near('sign', ash.x, ash.y, { name: 'Ashfaq Ullah Khan Memorial', text: 'Memorial plaque for Shaheed Ashfaqulla Khan, freedom fighter. The fitness park here is named after him.' });
  const dairy = point('Mother Dairy');
  const dairyProp = near('dairy', dairy.x - 1, dairy.y, { target: 'dairy' });
  if (dairyProp) LANDMARKS.dairy = { x: dairyProp.x + 1, y: dairyProp.y + 3 };
  const safal = point('Safal');
  // Safal is in the grass verge south of Mother Dairy, beside the APJ road.
  near('safal', dairyProp?.x ?? safal.x - 1, dairyProp ? dairyProp.y + dairyProp.h + 3 : safal.y, { target: 'safal' });
  const physio = point('Physiotherapy Centre');
  near('sign', physio.x, physio.y, { name: 'Physiotherapy Centre', text: 'NSUT Physiotherapy Centre.' });

  // Keep the ATM, notice board and parking in the south yard, clear of the flag-side approach.
  const admin = adminYard();
  if (admin) {
    near('atm', admin.x + 3, admin.y + 1, { name: 'SBI ATM' });
    near('notice', admin.x - 4, admin.y + 1, { name: 'Main Notice Board' });
  }

  // Gates on Azad Hind Fauj Marg: pillars either side of the gate road + sign.
  for (const g of O.gates) {
    const gy = Math.round(g.y);
    let wx = Math.round(g.x);
    for (let x = wx - 4; x <= wx + 4; x++) if (b.get(x, gy - 3) === T.Wall && b.get(x, gy + 3) === T.Wall) wx = x;
    let top = gy;
    while (b.get(wx, top - 1) === T.Road) top--;
    let bot = gy;
    while (b.get(wx, bot + 1) === T.Road) bot++;
    if (b.isFree(wx - 1, top - 2, 2, 2)) b.prop('gatepillar', wx - 1, top - 2, { name: g.name });
    if (b.isFree(wx - 1, bot + 1, 2, 2)) b.prop('gatepillar', wx - 1, bot + 1, { name: g.name });
    near('sign', wx + 3, top - 2, { name: g.name, text: `${g.name} — Netaji Subhas University of Technology, Sector 3, Dwarka. Opens onto Azad Hind Fauj Marg.` });
    if (g.main) LANDMARKS.mainGate = { x: wx + 4, y: gy };
  }
  for (const r of PLAN.guardHuts) near('guardhut', r.x, r.y, { text: 'Guard: "ID card dikhao!" ... "Okay, go ahead."' }, 3);

  // --- Sports: football pitch with goals, basketball hoops
  for (const p of O.pitches) {
    if (p.sport === 'soccer') {
      LANDMARKS.field = { x: p.x + p.w / 2, y: p.y + p.h / 2 };
      if (p.w >= p.h) {
        const gy = Math.round(p.y + p.h / 2 - 3);
        b.prop('goal', p.x, gy);
        b.prop('goal', p.x + p.w - 1, gy);
      }
    }
    if (p.sport === 'basketball') near('hoop', p.x + p.w / 2, p.y - 1, {}, 2);
  }

  // --- University Athletic Track: sign at the grandstand side, start line landmark
  {
    const { cx, cy, v, B, lanes } = TRACK;
    const mid = B + lanes / 2,
      outer = B + lanes;
    LANDMARKS.track = { x: cx - v.x * mid, y: cy - v.y * mid };
    near('sign', cx - v.x * (outer + 1.5), cy - v.y * (outer + 1.5), { name: 'University Athletic Track', text: 'University Athletic Track — synthetic 400 m track around the football ground. Morning practice 6–8 AM. No cycles on the track!' }, 6);
    for (let i = -1; i <= 1; i++) near('bench', cx - v.x * (outer + 1.5) + i * 4 * TRACK.u.x, cy - v.y * (outer + 1.5) + i * 4 * TRACK.u.y, {}, 3);
  }
  // --- Department of Design: gate pillars, sign and a few trees in the yard
  {
    const { gate, hall } = DESIGN;
    if (b.isFree(gate.x - 2, gate.y, 2, 2)) b.prop('gatepillar', gate.x - 2, gate.y, { name: 'Department of Design' });
    if (b.isFree(gate.x + gate.w, gate.y, 2, 2)) b.prop('gatepillar', gate.x + gate.w, gate.y, { name: 'Department of Design' });
    near('sign', gate.x + gate.w + 2, gate.y + 3, { name: 'Department of Design', text: 'Department of Design, NSUT — B.Des & M.Des. Studios, workshop and exhibition hall inside.' }, 4);
    near('bench', hall.x + hall.w + 1, hall.y + hall.h + 2, {}, 3);
  }

  // --- Named open spaces
  for (const a of O.areas) {
    if (a.name === 'Moksha Ground') LANDMARKS.moksha = { x: a.x + a.w / 2, y: a.y + a.h / 2 };
    if (a.name === 'Shaheed Vatika' || a.name === 'Moksha Ground' || a.name.startsWith('Shaheed Ashfaq')) {
      near('sign', a.x + a.w / 2, a.y + 1, { name: a.name, text: a.name === 'Moksha Ground' ? 'Moksha Ground — named after NSUT’s cultural fest, Moksha.' : `${a.name}.` }, 8);
      for (let i = 0; i < 3; i++) near('bench', a.x + 3 + i * 6, a.y + a.h - 3, {}, 4);
    }
  }

  // Courtyard trees shown in the academic block reference.
  near('tree_neem', 88, 209, {}, 1);
  near('tree_gulmohar', 93, 210, {}, 1);

  // --- Building-side furniture
  for (const s of BUILDINGS) {
    const d = doorOf(s.id);
    if (!d) continue;
    LANDMARKS[s.id] = { x: d.x, y: d.y + 1 };
    if (s.layout === 'hostel' || s.layout === 'guesthouse') {
      const rear = s.doorSide === 'up' ? BOYS_HOSTELS.find((hostel) => hostel.id === s.id)?.main : undefined;
      const yard = rear ? { x: rear.x + Math.floor(rear.w / 2), y: rear.y + rear.h } : d;
      near('notice', yard.x - 4, yard.y + 1, { name: `${s.name} Notice Board` });
      near('cyclestand', yard.x + 3, yard.y + 2);
      near('cooler', yard.x + 3, yard.y);
    }
    if (['apj', 'smartclass', 'fashion', 'tnp', 'library', 'canteen', 'admin', 'acad1', 'acad2', 'acad3', 'design'].includes(s.id)) {
      const yard = s.id === 'admin' ? adminYard() ?? d : d;
      near('cyclestand', yard.x + 3, yard.y + 2);
      near('bench', yard.x - 4, yard.y + 2);
      near('bin', yard.x - 2, yard.y + 1);
    }
    if (s.id === 'apj' || s.id === 'library') near('vending', d.x + 2, d.y, { target: 'vending' });
    if (s.id === 'sac') near('cooler', d.x + 2, d.y);
  }

  // --- Vehicles: cars in the OSM parking lots, scooters at hostels / Students' Centre
  const carColors = ['red', 'white', 'blue', 'silver', 'yellow', 'green'];
  let ci = 0;
  const parkable = (tx: number, ty: number) => [-1, 0, 1].every((dx) => b.get(tx + dx, ty) === T.Parking) && b.isFree(tx - 1, ty, 3, 1);
  for (const lot of O.parking) {
    let placed = 0;
    for (let ty = lot.y + 1; ty < lot.y + lot.h && placed < 3; ty += 3)
      for (let tx = lot.x + 2; tx < lot.x + lot.w - 1 && placed < 3; tx += 4)
        if (parkable(tx, ty)) {
          b.vehicle('car', tx, ty, 'right', carColors[ci++ % carColors.length]);
          placed++;
        }
  }
  const scooterColors = ['#2f5e9e', '#c0392b', '#e0a82e', '#2e7d5b', '#e58fb0', '#7a1f2e'];
  let si = 0;
  for (const id of ['jcbose', 'kaveri', 'alaknanda', 'gh3', 'canteen', 'apj', 'admin']) {
    const d = id === 'admin' ? adminYard() : doorOf(id);
    if (!d) continue;
    for (const [dx, dy] of [[-3, 2], [3, 3], [-4, 3], [4, 1], [0, 4]]) {
      const x = d.x + dx,
        y = d.y + dy;
      const t = b.get(x, y);
      if ((SOFT.has(t) || t === T.Path || t === T.Plaza) && b.isFree(x, y)) {
        b.vehicle('scooter', x, y, 'down', scooterColors[si++ % scooterColors.length]);
        break;
      }
    }
  }

  // --- Street lamps along campus road edges
  for (let y = 1; y < b.height - 1; y++)
    for (let x = 1; x < b.width - 1; x++) {
      if (b.get(x, y) !== T.Road || onMainRoad(x, y)) continue;
      if (x % 10 === 0 && SOFT.has(b.get(x, y - 1)) && b.canDecorate('lamp', x, y - 1)) b.prop('lamp', x, y - 1);
      else if (x % 10 === 5 && SOFT.has(b.get(x, y + 1)) && b.canDecorate('lamp', x, y + 1)) b.prop('lamp', x, y + 1);
      else if (y % 10 === 0 && SOFT.has(b.get(x - 1, y)) && b.canDecorate('lamp', x - 1, y)) b.prop('lamp', x - 1, y);
      else if (y % 10 === 5 && SOFT.has(b.get(x + 1, y)) && b.canDecorate('lamp', x + 1, y)) b.prop('lamp', x + 1, y);
    }

  // --- Benches along footpaths (seat faces the path below)
  for (let y = 2; y < b.height - 2; y++)
    for (let x = 2; x < b.width - 3; x++) {
      if ((x * 7 + y * 13) % 41 !== 0) continue;
      if (b.get(x, y + 1) === T.Path && b.get(x + 1, y + 1) === T.Path && SOFT.has(b.get(x, y)) && SOFT.has(b.get(x + 1, y)) && b.isFree(x, y - 1, 2, 2)) {
        b.prop('bench', x, y);
        if (b.canDecorate('bin', x + 2, y)) b.prop('bin', x + 2, y);
      }
    }

  // --- Trees: dense in OSM woods, scattered on lawns
  const wood = (x: number, y: number) => WOOD[y * O.width + x] === 1;
  b.scatter(['tree_neem', 'tree_neem', 'tree_ashoka', 'tree_gulmohar', 'bush'], 0.3, 7, [T.GrassDark, T.Grass], undefined, wood);
  b.scatter(['tree_neem', 'tree_neem', 'tree_gulmohar', 'tree_ashoka', 'bush', 'tree_palm'], 0.03, 1983, [T.Grass, T.GrassDark], undefined, (x, y) => !wood(x, y));
}

let cached: AreaMap | null = null;

export function buildCampus(): AreaMap {
  if (cached) return cached;
  const b = new AreaBuilder('campus', CAMPUS_W, CAMPUS_H, T.Grass);
  b.terrain.set(TERRAIN);
  place(b);
  const soccer = O.pitches.find((p) => p.sport === 'soccer')!;
  const horizontal = soccer.w >= soccer.h;
  const field = {
    x: soccer.x * TILE,
    y: soccer.y * TILE,
    w: soccer.w * TILE,
    h: soccer.h * TILE,
    goals: horizontal
      ? [
          { x: soccer.x * TILE - 4, y: (soccer.y + soccer.h / 2 - 3) * TILE, w: 14, h: 6 * TILE },
          { x: (soccer.x + soccer.w) * TILE - 10, y: (soccer.y + soccer.h / 2 - 3) * TILE, w: 14, h: 6 * TILE },
        ]
      : [],
  };
  const gate = LANDMARKS.mainGate ?? { x: 24, y: 218 };
  cached = b.finalize({ name: 'NSUT Campus', spawn: { x: gate.x * TILE + 8, y: gate.y * TILE + 12 }, indoor: false, field });
  return cached;
}
