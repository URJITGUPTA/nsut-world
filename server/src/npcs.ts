import {
  DEFAULT_AVATAR,
  LANDMARKS,
  NPC_CHATTER,
  NPC_GREETINGS,
  NPC_INDOOR_LINES,
  NPC_NAMES,
  NPC_QUESTION_REPLIES,
  NPC_REPLIES,
  TILE,
  findPath,
  getArea,
  mulberry32,
  nearestFree,
  randomAvatar,
  vehicleBox,
  type AreaMap,
  type Dir,
  type MapObject,
} from '@nsut/shared';
import type { Instance, ServerPlayer } from './Instance';
import { RateLimiter } from './rate';

const NPC_SPEED = 50; // px/s — a relaxed stroll
const CAMPUS_NPCS = 22;
const SHOP_GREETING_RANGE = 2.75 * TILE;
const SHOPKEEPERS = [
  {
    name: 'Amul wale Bhaiya',
    avatar: { ...DEFAULT_AVATAR, hair: 7, shirt: 3, shirtColor: 1, pants: 1, backpack: 0 },
    welcome: 'Arre, aao beta! Thandi lassi piyoge?',
    reply: 'Haan ji, bolo! Lassi, chaach, ya ice cream?',
  },
  {
    name: 'Amul wali didi',
    avatar: { ...DEFAULT_AVATAR, hair: 4, shirt: 2, shirtColor: 9, pants: 1, backpack: 0 },
    welcome: 'Namaste beta! Kaisi chal rahi hai classes?',
    reply: 'Bilkul beta. Take your time, I’m right here if you need anything.',
  },
];
/** Seated NPCs inside buildings: area id → how many. */
const INDOOR: Record<string, { count: number; lines: string }> = {
  library: { count: 3, lines: 'library' },
  canteen: { count: 4, lines: 'canteen' },
  apj: { count: 3, lines: 'lab' },
  smartclass: { count: 3, lines: 'classroom' },
  jcbose: { count: 2, lines: 'hostel' },
  sac: { count: 2, lines: 'sports' },
  design: { count: 3, lines: 'design' },
};

const pick = <T>(a: readonly T[], r: () => number = Math.random) => a[Math.floor(r() * a.length)];

interface Brain {
  p: ServerPlayer;
  mode: 'idle' | 'walk' | 'sit';
  path: [number, number][];
  until: number;
  seat?: { objectId: string; index: number };
  indoorLines?: string;
  nextChat: number;
  nextLook: number;
  greeted: Map<string, number>;
}

/**
 * Server-side campus NPCs. They are ordinary entries in the instance's player
 * table (flagged `npc`), so snapshots, rosters, chat bubbles and emotes reach
 * every client exactly like real players — everyone sees the same NPCs.
 */
export class NpcDirector {
  readonly brains: Brain[] = [];
  private campus: AreaMap;
  private seats: { o: MapObject; index: number }[] = [];
  private spots: { x: number; y: number }[] = [];
  private shopkeepers: { player: ServerPlayer; welcome: string; reply: string }[] = [];
  private shopVisits = new Map<string, { since: number; greeted: number; lastReply: number }>();

  constructor(private inst: Instance) {
    this.campus = getArea('campus')!;
    for (const o of this.campus.objects) {
      if (o.type === 'bench' || o.type === 'umbrella') o.seats?.forEach((_, index) => this.seats.push({ o, index }));
    }
    for (const l of Object.values(LANDMARKS)) this.spots.push({ x: Math.round(l.x), y: Math.round(l.y) });
  }

  spawn() {
    const rand = mulberry32(2026);
    const names = [...NPC_NAMES];
    let n = 0;
    const make = (area: string, x: number, y: number): ServerPlayer => {
      const name = names[n++ % names.length];
      return this.inst.createNpc(name, randomAvatar(rand), area, x, y);
    };

    // Strollers spread over the campus landmarks.
    for (let i = 0; i < CAMPUS_NPCS; i++) {
      const s = this.spots[i % this.spots.length];
      const start = this.freeTileNear(this.campus, s.x, s.y);
      if (!start) continue;
      const p = make('campus', start.x * TILE + 8, start.y * TILE + 12);
      this.brains.push({ p, mode: 'idle', path: [], until: Date.now() + Math.random() * 4000, nextChat: Date.now() + 20_000 + Math.random() * 60_000, nextLook: 0, greeted: new Map() });
    }

    const dairy = this.campus.objects.find((o) => o.target === 'dairy');
    if (dairy) {
      this.shopkeepers = SHOPKEEPERS.map((keeper, i) => {
        const x = (dairy.x + 0.5 + i * (dairy.w - 1)) * TILE;
        const y = (dairy.y + dairy.h + i) * TILE + 11;
        const spot = nearestFree(this.campus, x, y);
        return { player: this.inst.createNpc(keeper.name, keeper.avatar, 'campus', spot.x, spot.y), welcome: keeper.welcome, reply: keeper.reply };
      });
    }

    // Seated NPCs inside buildings.
    for (const [area, cfg] of Object.entries(INDOOR)) {
      const map = getArea(area);
      if (!map) continue;
      const seats = map.objects.flatMap((o) => (o.seats ?? []).map((s, index) => ({ o, s, index })));
      for (let i = 0; i < cfg.count && seats.length; i++) {
        const { o, s, index } = seats.splice(Math.floor(rand() * seats.length), 1)[0];
        const p = make(area, s.x, s.y);
        p.seat = `${o.id}#${index}`;
        p.dir = s.dir;
        this.brains.push({ p, mode: 'sit', path: [], until: Infinity, indoorLines: cfg.lines, nextChat: Date.now() + 30_000 + Math.random() * 60_000, nextLook: 0, greeted: new Map() });
      }
    }
  }

  private freeTileNear(map: AreaMap, cx: number, cy: number) {
    for (let r = 0; r < 12; r++)
      for (let dy = -r; dy <= r; dy++)
        for (let dx = -r; dx <= r; dx++) {
          const x = cx + dx,
            y = cy + dy;
          if (x > 0 && y > 0 && x < map.width && y < map.height && !map.solid[y * map.width + x]) return { x, y };
        }
    return null;
  }

  /** Tiles covered by parked cars, so NPCs walk around them. */
  private carMask() {
    const m = new Uint8Array(this.campus.width * this.campus.height);
    for (const v of this.inst.vehicles) {
      if (v.rider || v.kind !== 'car') continue;
      const b = vehicleBox(v.kind, v.dir);
      for (let y = Math.floor((v.y - b.h) / TILE); y <= Math.floor((v.y - 1) / TILE); y++)
        for (let x = Math.floor((v.x - b.w / 2) / TILE); x <= Math.floor((v.x + b.w / 2 - 1) / TILE); x++) m[y * this.campus.width + x] = 1;
    }
    return m;
  }

  /** Choose somewhere to go: a free bench seat (40%) or a landmark / spot nearby. */
  private plan(b: Brain) {
    const p = b.p;
    const tx0 = Math.floor(p.x / TILE),
      ty0 = Math.floor((p.y - 1) / TILE);
    let goal: { x: number; y: number } | null = null;
    b.seat = undefined;
    if (Math.random() < 0.4) {
      const candidates = this.seats.filter(({ o, index }) => {
        const s = o.seats![index];
        return Math.abs(s.standX / TILE - tx0) + Math.abs(s.standY / TILE - ty0) < 60 && !this.inst.isSeatTaken(`${o.id}#${index}`);
      });
      if (candidates.length) {
        const { o, index } = pick(candidates);
        const s = o.seats![index];
        goal = { x: Math.floor(s.standX / TILE), y: Math.floor((s.standY - 1) / TILE) };
        b.seat = { objectId: o.id, index };
      }
    }
    if (!goal) {
      const near = this.spots.filter((s) => Math.abs(s.x - tx0) + Math.abs(s.y - ty0) < 70);
      const s = near.length ? pick(near) : pick(this.spots);
      goal = this.freeTileNear(this.campus, s.x + Math.round(Math.random() * 6 - 3), s.y + Math.round(Math.random() * 4 - 2));
    }
    if (!goal) return false;
    const path = findPath(this.campus, tx0, ty0, goal.x, goal.y, this.carMask());
    if (!path || !path.length) return false;
    b.path = path;
    b.mode = 'walk';
    return true;
  }

  private realPlayersNear(area: string, x: number, y: number, radius: number) {
    const out: ServerPlayer[] = [];
    for (const q of this.inst.players.values()) {
      if (q.npc || q.disconnectedAt || q.area !== area) continue;
      if (Math.hypot(q.x - x, q.y - y) <= radius) out.push(q);
    }
    return out;
  }

  private face(p: ServerPlayer, x: number, y: number) {
    const dx = x - p.x,
      dy = y - p.y;
    p.dir = Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'left' : 'right') : dy < 0 ? 'up' : 'down';
  }

  private nearbyShopkeeper(p: ServerPlayer) {
    return this.shopkeepers
      .filter(({ player }) => player.area === p.area)
      .map((keeper) => ({ ...keeper, distance: Math.hypot(keeper.player.x - p.x, keeper.player.y - p.y) }))
      .filter(({ distance }) => distance <= SHOP_GREETING_RANGE)
      .sort((a, b) => a.distance - b.distance)[0];
  }

  private greetDairyVisitors(now: number) {
    if (!this.shopkeepers.length) return;
    for (const id of this.shopVisits.keys()) {
      const p = this.inst.players.get(id);
      if (!p?.socketId || !this.shopkeepers.some(({ player }) =>
        player.area === p.area && Math.hypot(player.x - p.x, player.y - p.y) <= SHOP_GREETING_RANGE + TILE
      )) this.shopVisits.delete(id);
    }
    for (const p of this.inst.players.values()) {
      if (!p.socketId || !this.nearbyShopkeeper(p)) continue;
      const visit = this.shopVisits.get(p.id) ?? { since: now, greeted: 0, lastReply: 0 };
      this.shopVisits.set(p.id, visit);
      const keeper = this.shopkeepers[visit.greeted];
      if (!keeper || now < visit.since + visit.greeted * 6200) continue;
      this.inst.emote(keeper.player, 'wave');
      this.inst.chat(keeper.player, keeper.welcome, p);
      visit.greeted++;
    }
  }

  /** Advance every NPC; called at the snapshot rate while real players are online. */
  tick(dt: number, now: number) {
    this.greetDairyVisitors(now);
    for (const b of this.brains) {
      const p = b.p;
      // --- social: greet real players who come close
      if (now > b.nextLook) {
        b.nextLook = now + 1200 + Math.random() * 800;
        const near = this.realPlayersNear(p.area, p.x, p.y, 3.5 * TILE);
        const who = near.find((q) => now - (b.greeted.get(q.id) ?? 0) > 4 * 60_000);
        if (who && Math.random() < 0.7) {
          b.greeted.set(who.id, now);
          if (b.mode !== 'sit') {
            this.face(p, who.x, who.y);
            p.moving = false;
            b.mode = 'idle';
            b.path = [];
            b.until = now + 2500;
          }
          this.inst.emote(p, 'wave');
          this.inst.chat(p, pick(NPC_GREETINGS).replace('{name}', who.name));
        } else if (now > b.nextChat && this.realPlayersNear(p.area, p.x, p.y, 10 * TILE).length) {
          b.nextChat = now + 45_000 + Math.random() * 90_000;
          this.inst.chat(p, pick(b.indoorLines ? NPC_INDOOR_LINES[b.indoorLines] ?? NPC_CHATTER : NPC_CHATTER));
        }
      }

      if (b.indoorLines) continue; // seated indoors for good

      // --- movement
      if (b.mode === 'sit') {
        if (now > b.until) {
          this.inst.standUp(p);
          b.mode = 'idle';
          b.until = now + 1000 + Math.random() * 2000;
        }
        continue;
      }
      if (b.mode === 'idle') {
        p.moving = false;
        if (now > b.until && !this.plan(b)) b.until = now + 3000;
        continue;
      }
      // walking
      let budget = (NPC_SPEED * dt) / 1000;
      while (budget > 0 && b.path.length) {
        const [tx, ty] = b.path[0];
        const gx = tx * TILE + 8,
          gy = ty * TILE + 12;
        const dx = gx - p.x,
          dy = gy - p.y;
        const d = Math.hypot(dx, dy);
        if (d <= budget) {
          p.x = gx;
          p.y = gy;
          budget -= d;
          b.path.shift();
        } else {
          p.x += (dx / d) * budget;
          p.y += (dy / d) * budget;
          budget = 0;
        }
        if (d > 0.01) p.dir = (Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'left' : 'right') : dy < 0 ? 'up' : 'down') as Dir;
      }
      p.moving = b.path.length > 0;
      if (!b.path.length) {
        if (b.seat) {
          const res = this.inst.interact(p, { objectId: b.seat.objectId, seat: b.seat.index });
          if (res.ok && p.seat) {
            b.mode = 'sit';
            b.until = now + 20_000 + Math.random() * 40_000;
            continue;
          }
        }
        b.mode = 'idle';
        b.until = now + 4000 + Math.random() * 9000;
      }
    }
  }

  /** A real player said something: a nearby NPC may answer. */
  onChat(from: ServerPlayer, text: string) {
    const greet = /\b(hi+|hello|hey+|namaste|yo|sup|hola)\b/i.test(text);
    const question = text.trim().endsWith('?');
    if (!greet && !question) return;
    const keeper = this.nearbyShopkeeper(from);
    const visit = this.shopVisits.get(from.id);
    if (keeper && visit) {
      const now = Date.now();
      if (now - visit.lastReply >= 2800) {
        visit.lastReply = now;
        this.inst.chat(keeper.player, keeper.reply, from);
      }
      return;
    }
    let best: Brain | null = null;
    let bestD = (greet ? 7 : 4) * TILE;
    for (const b of this.brains) {
      if (b.p.area !== from.area) continue;
      const d = Math.hypot(b.p.x - from.x, b.p.y - from.y);
      if (d < bestD) {
        bestD = d;
        best = b;
      }
    }
    if (!best) return;
    const npc = best;
    setTimeout(() => {
      if (!this.inst.players.has(npc.p.id)) return;
      if (npc.mode !== 'sit') this.face(npc.p, from.x, from.y);
      if (greet) this.inst.emote(npc.p, 'wave');
      this.inst.chat(npc.p, greet ? pick(NPC_REPLIES) : pick(NPC_QUESTION_REPLIES));
    }, 700 + Math.random() * 900);
  }
}

export function npcLimits() {
  return { chat: new RateLimiter(99, 99), emote: new RateLimiter(99, 99), move: new RateLimiter(99, 99), interact: new RateLimiter(99, 99), world: new RateLimiter(0, 0) };
}
