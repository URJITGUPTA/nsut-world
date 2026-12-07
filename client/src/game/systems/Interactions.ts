import Phaser from 'phaser';
import { INTERACT_RANGE, TILE, VEHICLES, distToObject, doorRect, vehicleBox, type AreaMap, type BallState, type InteractKind, type MapObject, type VehicleState } from '@nsut/shared';
import { DEPTH_OVERHEAD } from './AreaView';

export interface Target {
  kind: InteractKind | 'stand' | 'park' | 'animal' | 'talk';
  id: string;
  label: string;
  /** Prompt anchor (world px). */
  x: number;
  y: number;
  obj?: MapObject;
}

/** Prompt label per interaction kind — the reusable part of each interaction. */
const INTERACTION_CELL = 8 * TILE;

const LABELS: Record<string, (o: MapObject) => string> = {
  door: (o) => `Enter ${o.name}`,
  exit: (o) => o.name ?? 'Exit to campus',
  sit: (o) => (o.type === 'desk' ? 'Sit at desk' : o.type === 'dtable' || o.type === 'umbrella' ? 'Take a seat' : `Sit on ${o.name?.toLowerCase() ?? 'seat'}`),
  mission: () => 'Stamp your passport',
  egg: (o) => `Inspect ${o.name}`,
  donation: () => 'Make an offering',
  menu: (o) => `Order at ${o.name}`,
  notice: (o) => `Read ${o.name}`,
  read: (o) => `Read ${o.name}`,
  atm: () => 'Use ATM',
  cooler: () => 'Drink water',
  bookshelf: () => 'Browse books',
  computer: (o) => `Use ${o.name?.toLowerCase() ?? 'computer'}`,
  message: (o) => o.type === 'durga_shrine' ? 'View Maa Durga' : `Check ${o.name}`,
};

/**
 * Finds the best interactable near the player each frame and draws a small
 * contextual "[E] label" prompt above it.
 */
export class Interactions {
  private prompt: Phaser.GameObjects.Container;
  private text: Phaser.GameObjects.Text;
  private bg: Phaser.GameObjects.Graphics;
  private objectCells = new WeakMap<AreaMap, Map<string, MapObject[]>>();
  current: Target | null = null;

  constructor(private scene: Phaser.Scene) {
    const key = scene.add.image(0, 0, 'fx_key_e').setOrigin(0, 0.5);
    this.text = scene.add.text(14, 0, '', { fontFamily: 'Silkscreen, monospace', fontSize: '8px', color: '#fbf6e8', resolution: 1 }).setOrigin(0, 0.5);
    this.bg = scene.add.graphics();
    this.prompt = scene.add.container(0, 0, [this.bg, key, this.text]).setDepth(DEPTH_OVERHEAD + 6000).setVisible(false);
  }

  private objectsNear(map: AreaMap, px: number, py: number) {
    let cells = this.objectCells.get(map);
    if (!cells) {
      cells = new Map();
      for (const obj of map.objects) {
        if (!obj.interact) continue;
        // Index the same generous bounds as the interaction check below.
        const cx = (obj.x + obj.w / 2) * TILE;
        const cy = (obj.y + obj.h / 2) * TILE;
        const rx = obj.w * TILE + 40;
        const ry = obj.h * TILE + 40;
        for (let x = Math.floor((cx - rx) / INTERACTION_CELL); x <= Math.floor((cx + rx) / INTERACTION_CELL); x++) {
          for (let y = Math.floor((cy - ry) / INTERACTION_CELL); y <= Math.floor((cy + ry) / INTERACTION_CELL); y++) {
            const key = `${x},${y}`;
            const group = cells.get(key);
            if (group) group.push(obj);
            else cells.set(key, [obj]);
          }
        }
      }
      this.objectCells.set(map, cells);
    }
    return cells.get(`${Math.floor(px / INTERACTION_CELL)},${Math.floor(py / INTERACTION_CELL)}`) ?? [];
  }

  find(map: AreaMap, px: number, py: number, opts: { sitting: boolean; riding: string | null; passenger?: boolean; vehicles: VehicleState[]; driverName?: (id: string) => string | undefined; ball: BallState | null; npcs?: { id: string; name: string; x: number; y: number }[]; animals?: { id: string; x: number; y: number; species: string }[] }): Target | null {
    if (opts.sitting) return { kind: 'stand', id: 'stand', label: 'Stand up', x: px, y: py - 30 };
    if (opts.riding) {
      const v = opts.vehicles.find((o) => o.id === opts.riding);
      const name = v ? VEHICLES[v.kind].name : 'vehicle';
      return { kind: 'park', id: opts.riding, label: opts.passenger ? (v?.moving ? 'Wait for a stop' : 'Get out') : `Park ${name}  ·  H horn`, x: px, y: py - (v?.kind === 'car' ? 58 : 40) };
    }

    let best: Target | null = null;
    let bestD = INTERACT_RANGE;
    const consider = (t: Target, d: number) => {
      if (d < bestD) {
        bestD = d;
        best = t;
      }
    };

    for (const o of this.objectsNear(map, px, py)) {
      if (!o.interact) continue;
      // Quick reject
      if (Math.abs((o.x + o.w / 2) * TILE - px) > o.w * TILE + 40 || Math.abs((o.y + o.h / 2) * TILE - py) > o.h * TILE + 40) continue;
      if (o.interact === 'door') {
        const r = doorRect(o);
        const d = distToObject(r, px, py);
        consider({ kind: 'door', id: o.id, label: LABELS.door(o), x: (r.x + 0.5) * TILE, y: r.y * TILE - 6, obj: o }, d - 2);
        continue;
      }
      let d = distToObject(o, px, py);
      if (o.seats?.length) for (const s of o.seats) d = Math.min(d, Math.hypot(s.standX - px, s.standY - py) - 2);
      const label = (LABELS[o.interact] ?? (() => 'Interact'))(o);
      consider({ kind: o.interact, id: o.id, label, x: (o.x + o.w / 2) * TILE, y: o.y * TILE - (o.h > 1 ? 4 : 18), obj: o }, d);
    }
    for (const v of opts.vehicles) {
      if (v.rider && (v.moving || !v.passengers?.includes(null))) continue;
      const b = vehicleBox(v.kind, v.dir);
      const d = v.kind === 'car' ? distToObject({ x: (v.x - b.w / 2) / TILE, y: (v.y - b.h) / TILE, w: b.w / TILE, h: b.h / TILE }, px, py) : Math.hypot(v.x - px, v.y - py) - 4;
      if (d >= bestD) continue;
      const driver = v.rider ? opts.driverName?.(v.rider) : undefined;
      const label = v.rider
        ? `${driver ? `Ride with ${driver}` : 'Ride along'}  ·  ${1 + v.passengers!.filter(Boolean).length}/${1 + v.passengers!.length} seats`
        : v.kind === 'car' ? 'Drive car' : `Ride ${VEHICLES[v.kind].name}`;
      consider({ kind: 'vehicle', id: v.id, label, x: v.x, y: v.y - (v.kind === 'car' ? (v.dir === 'up' || v.dir === 'down' ? 50 : 36) : 22) }, d);
    }
    for (const npc of opts.npcs ?? []) {
      consider({ kind: 'talk', id: npc.id, label: `Talk to ${npc.name}`, x: npc.x, y: npc.y - 28 }, Math.hypot(npc.x - px, npc.y - py) - 6);
    }
    const ANIMAL_LABEL: Record<string, string> = { cat: 'Pet the cat', peacock: 'Admire the peacock', monkey: 'Shoo the monkey' };
    for (const a of opts.animals ?? []) {
      consider({ kind: 'animal', id: a.id, label: ANIMAL_LABEL[a.species] ?? 'Look', x: a.x, y: a.y - (a.species === 'peacock' ? 34 : 24) }, Math.hypot(a.x - px, a.y - py) - 6);
    }
    if (opts.ball) {
      const d = Math.hypot(opts.ball.x - px, opts.ball.y - (py - 3));
      consider({ kind: 'ball', id: 'ball', label: 'Kick ball', x: opts.ball.x, y: opts.ball.y - 12 }, d - 8);
    }
    return best;
  }

  show(t: Target | null, px = 0, py = 0, showPrompt = true) {
    this.current = t;
    if (!t || !showPrompt) {
      this.prompt.setVisible(false);
      return;
    }
    if (this.text.text !== t.label) {
      this.text.setText(t.label);
      const w = 14 + Math.ceil(this.text.width) + 4;
      this.bg.clear();
      this.bg.fillStyle(0x2a2230, 0.9).fillRect(-2, -7, w + 2, 14);
      this.bg.fillStyle(0x7a1f2e, 1).fillRect(-2, 6, w + 2, 1);
    }
    const w = 14 + this.text.width;
    // Keep the prompt clear of the player's head and name tag.
    let y = t.y;
    if (y > py - 44 && Math.abs(t.x - px) < w / 2 + 12) y = py - 44;
    this.prompt.setPosition(Math.round(t.x - w / 2), Math.round(y)).setVisible(true);
  }
}
