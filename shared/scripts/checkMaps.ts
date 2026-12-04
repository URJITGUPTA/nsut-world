// Sanity checks: every door/seat/spawn/exit is reachable from the spawn.
import { TILE } from '../src/constants';
import { doorApproach, isBlocked } from '../src/collision';
import { AREA_IDS, getArea } from '../src/maps/registry';
let bad = 0;
for (const id of AREA_IDS) {
  const m = getArea(id)!;
  // flood fill walkable tiles from spawn
  const seen = new Uint8Array(m.width * m.height);
  const sx = Math.floor(m.spawn.x / TILE), sy = Math.floor((m.spawn.y - 1) / TILE);
  if (m.solid[sy * m.width + sx]) { console.log(id, 'spawn blocked'); bad++; }
  const q = [[sx, sy]]; seen[sy * m.width + sx] = 1;
  while (q.length) { const [x, y] = q.pop()!; for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1]]) { const nx=x+dx, ny=y+dy; if (nx<0||ny<0||nx>=m.width||ny>=m.height) continue; const i=ny*m.width+nx; if (seen[i]||m.solid[i]) continue; seen[i]=1; q.push([nx,ny]); } }
  const reach = (px: number, py: number) => seen[Math.floor((py-1)/TILE)*m.width+Math.floor(px/TILE)] === 1;
  for (const o of m.objects) {
    if (o.type === 'building' && o.doorDx !== undefined) {
      const { x: tx, y: ty } = doorApproach(o);
      if (!seen[ty*m.width+tx]) { console.log(id, 'door unreachable', o.id); bad++; }
    }
    for (const s of o.seats ?? []) if (!reach(s.standX, s.standY) || isBlocked(m, s.standX, s.standY)) { console.log(id, 'seat stand blocked', o.id, s); bad++; }
  }
  if (m.exit) { const c = getArea(m.exit.area)!; if (isBlocked(c, m.exit.x, m.exit.y)) { console.log(id, 'exit lands blocked'); bad++; } }
}
console.log(bad ? `${bad} problems` : 'all maps OK');

// ---- vehicles: spawns valid, cars can reach Azad Hind Fauj Marg ----
import { bodyBlocked, type VehicleLike } from '../src/vehicles';
import { onMainRoad } from '../src/maps/campus';
{
  const m = getArea('campus')!;
  const parked: VehicleLike[] = m.vehicleSpawns.map((s, i) => ({ id: 'v' + i, kind: s.kind, x: s.x, y: s.y, dir: s.dir, rider: null }));
  let vbad = 0;
  parked.forEach((v) => {
    if (bodyBlocked(m, parked, v.kind, v.dir, v.x, v.y, v.id)) { console.log('vehicle spawn blocked', v.kind, (v.x / 16).toFixed(1), (v.y / 16).toFixed(1)); vbad++; }
  });
  // BFS over an 8px lattice with free turning between car orientations.
  for (const v of parked.filter((p) => p.kind === 'car')) {
    const others = parked.filter((p) => p.id !== v.id);
    const key = (x: number, y: number) => `${x},${y}`;
    const seen = new Set([key(v.x, v.y)]);
    const q = [[v.x, v.y]];
    let reached = false;
    while (q.length && !reached) {
      const [x, y] = q.shift()!;
      if (onMainRoad(Math.floor(x / 16), Math.floor((y - 1) / 16))) { reached = true; break; }
      for (const [dx, dy, d] of [[8, 0, 'right'], [-8, 0, 'left'], [0, 8, 'down'], [0, -8, 'up']] as const) {
        const nx = x + dx, ny = y + dy;
        if (seen.has(key(nx, ny))) continue;
        if (bodyBlocked(m, others, 'car', d, nx, ny)) continue;
        seen.add(key(nx, ny));
        q.push([nx, ny]);
      }
    }
    if (!reached) { console.log('car cannot reach main road from', (v.x / 16).toFixed(1), (v.y / 16).toFixed(1)); vbad++; }
  }
  console.log(vbad ? `${vbad} vehicle problems` : `vehicles OK (${parked.length} spawns)`);
}
