import {
  DEFAULT_AVATAR,
  DESIGN,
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
  hourAt,
  moveBody,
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
const GOSSIP = [
  ['Did you hear? The canteen has brownies today.', 'Then why are we walking this slowly?', 'Because you’re still telling us the first half of the story.'],
  ['Guess who said “five minutes” and hasn’t left the hostel yet.', 'At this point, “five minutes” is a campus time zone.', 'I’m getting chai before we wait any longer.'],
  ['Someone in the batch group sent the wrong timetable again.', 'That explains why half the class is at APJ.', 'Send the right one before we join them!'],
];

const ROUTINE_LINES = {
  lecture: ['I’m reviewing the slides before the lecture starts.', 'APJ-2 is quiet before class.', 'I saved you a seat near the aisle.'],
  afterClass: ['That last APJ example finally clicked.', 'I’m comparing notes before the next lecture.', 'We’re meeting up here after class.'],
  lunch: ['Lunch break at Bose. Grab a tray and sit with us!', 'I’m going back for a little more rajma.', 'We saved room at our table.'],
  evening: ['We come to Chill Point after classes. Want to hang out?', 'I’m taking a break with a cold Coke.', 'Catch us outside APJ again tomorrow.'],
  hostel: ['I’m heading back to my room after this.', 'See you at APJ in the morning.', 'It’s quiet in the hostel this late.'],
};

const SHOP_GREETING_RANGE = 2.75 * TILE;
const SHOPKEEPERS = [
  {
    name: 'Mohan',
    avatar: { ...DEFAULT_AVATAR, hair: 7, shirt: 3, shirtColor: 1, pants: 1, backpack: 0 },
    welcome: 'Arre, aao beta! Thandi lassi piyoge?',
    reply: 'Haan ji, bolo! Lassi, chaach, ya ice cream?',
  },
  {
    name: 'Sunita',
    answersQuestions: true,
    avatar: { ...DEFAULT_AVATAR, hair: 4, shirt: 2, shirtColor: 9, pants: 1, backpack: 0 },
    welcome: 'Namaste beta! Kaisi chal rahi hai classes?',
    reply: 'Bilkul beta. Take your time, I’m right here if you need anything.',
  },
];
/** Seated NPCs inside buildings: area id → how many. */
const INDOOR: Record<string, { count: number; lines: string }> = {
  library: { count: 3, lines: 'library' },
  canteen: { count: 4, lines: 'canteen' },
  smartclass: { count: 3, lines: 'classroom' },
  'apj-1': { count: 3, lines: 'lab' },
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
  private couple?: { players: [ServerPlayer, ServerPlayer]; x: number; y: number; start: number; kissed: boolean };
  private footballer?: { player: ServerPlayer; kickAt: number };
  private gossip?: { players: ServerPlayer[]; route: [number, number][]; progress: number; pauseUntil: number; nextLine: number; line: number; topic: number };
  private chillVisitors?: { smoker: ServerPlayer; drinker: ServerPlayer; nextSmoke: number; nextSip: number; nextLine: number };
  private shopGuide?: ServerPlayer;
  private shopkeepers: { player: ServerPlayer; welcome: string; reply: string }[] = [];
  private routine: { player: ServerPlayer; route: [number, number][] }[] = [];
  private routinePhase?: keyof typeof ROUTINE_LINES;
  private nextRoutineLine = 0;
  private routineSpeaker = 0;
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
        const player = this.inst.createNpc(keeper.name, keeper.avatar, 'campus', spot.x, spot.y);
        if (keeper.answersQuestions) this.shopGuide = player;
        return { player, welcome: keeper.welcome, reply: keeper.reply };
      });
    }

    this.spawnCampusScenes(rand);
    const chillPoint = this.campus.objects.find((o) => o.id === 'chillpoint')!;
    const curbY = (chillPoint.y + chillPoint.h + 2) * TILE + 10;
    const smoker = this.inst.createNpc('Nikhil', { ...DEFAULT_AVATAR, shirtColor: 5 }, 'campus', (chillPoint.x + 1) * TILE + 8, curbY);
    const drinker = this.inst.createNpc('Ritu', { ...DEFAULT_AVATAR, hair: 4, shirtColor: 9 }, 'campus', smoker.x + 2 * TILE, curbY + 7);
    smoker.dir = 'right';
    drinker.dir = 'left';
    this.chillVisitors = { smoker, drinker, nextSmoke: 0, nextSip: 0, nextLine: 0 };

    this.routine = ['Leena', 'Yuvraj', 'Samaira'].map((name) => {
      const area = getArea('apj-2')!;
      return { player: this.inst.createNpc(name, randomAvatar(rand), area.id, area.spawn.x, area.spawn.y), route: [] };
    });
    this.tickRoutine(0, Date.now());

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

  private spawnCampusScenes(rand: () => number) {
    const { hall } = DESIGN;
    const x = (hall.x + hall.w - 1) * TILE;
    const y = (hall.y + hall.h + 2) * TILE + 12;
    const a = this.inst.createNpc('Raghav', { ...DEFAULT_AVATAR, shirtColor: 5, backpack: 0 }, 'campus', x - 9, y);
    const b = this.inst.createNpc('Aditi', { ...DEFAULT_AVATAR, hair: 4, shirtColor: 9, backpack: 0 }, 'campus', x + 9, y);
    a.dir = 'right';
    b.dir = 'left';
    this.couple = { players: [a, b], x, y, start: 0, kissed: false };

    const ball = this.inst.ball;
    this.footballer = {
      player: this.inst.createNpc('Kushagra', { ...DEFAULT_AVATAR, shirt: 1, shirtColor: 6, backpack: 0 }, 'campus', ball.x, ball.y + 3 * TILE),
      kickAt: 0,
    };

    const center = LANDMARKS.fountain;
    const points = [[-5, 3], [4, 3], [4, -3], [-5, -3]].map(([dx, dy]) =>
      this.freeTileNear(this.campus, Math.round(center.x) + dx, Math.round(center.y) + dy));
    const route: [number, number][] = [];
    for (let i = 0; i < points.length; i++) {
      const from = points[i], to = points[(i + 1) % points.length];
      if (!from || !to) return;
      const leg = findPath(this.campus, from.x, from.y, to.x, to.y);
      if (!leg?.length) return;
      route.push(...leg);
    }
    const players = ['Tejanshi', 'Snigdha', 'Nandini'].map((name, i) =>
      this.inst.createNpc(name, randomAvatar(rand), 'campus', route[i][0] * TILE + 8, route[i][1] * TILE + 12));
    this.gossip = { players, route, progress: 2, pauseUntil: 0, nextLine: 0, line: 0, topic: 0 };
  }

  private tickRoutine(dt: number, now: number) {
    const hour = hourAt(this.inst.world, now);
    const phase = hour < 8 || hour >= 21 ? 'hostel' : hour < 10 ? 'lecture'
      : hour >= 12 && hour < 14 ? 'lunch' : hour >= 17 ? 'evening' : 'afterClass';
    if (phase !== this.routinePhase) {
      this.routinePhase = phase;
      this.nextRoutineLine = now + 5000;
      const areaId = phase === 'lecture' ? 'apj-2' : phase === 'lunch' || phase === 'hostel' ? 'jcbose' : 'campus';
      const map = getArea(areaId)!;
      const apjExit = getArea('apj')!.exit!;
      const chill = this.campus.objects.find((obj) => obj.id === 'chillpoint')!;
      for (const [i, actor] of this.routine.entries()) {
        const p = actor.player;
        const origin = phase === 'afterClass' ? apjExit : phase === 'evening'
          ? { x: (chill.x + 1) * TILE, y: (chill.y + chill.h + 4.5) * TILE } : map.spawn;
        const seat = phase === 'lunch' || phase === 'lecture' ? map.objects
          .filter((obj) => phase === 'lecture' || obj.name === 'Mess table')
          .flatMap((obj) => (obj.seats ?? []).map((spot, index) => ({ spot, key: `${obj.id}#${index}` })))
          .find(({ key }) => !this.inst.isSeatTaken(key)) : undefined;
        const start = seat?.spot ?? nearestFree(map, origin.x + (i - 1) * 23, origin.y + 9 * i);
        this.inst.moveNpc(p, areaId, start.x, start.y);
        if (seat) {
          p.seat = seat.key;
          p.dir = seat.spot.dir;
        }
        p.held = null;
        if (phase === 'lunch') this.inst.hold(p, 'plate', Infinity);
        if (phase === 'evening') this.inst.hold(p, 'cola', Infinity);
        const fromX = Math.floor(start.x / TILE), fromY = Math.floor(start.y / TILE);
        const goal = phase === 'afterClass' ? this.freeTileNear(map, fromX + (i - 1) * 2, fromY + 5 + i) : null;
        actor.route = goal ? findPath(map, fromX, fromY, goal.x, goal.y) ?? [] : [];
      }
    }

    for (const { player, route } of this.routine) {
      player.moving = false;
      const waypoint = route[0];
      if (!waypoint) continue;
      const x = waypoint[0] * TILE + 8, y = waypoint[1] * TILE + 12;
      const distance = Math.hypot(x - player.x, y - player.y);
      if (distance < 3) {
        route.shift();
        continue;
      }
      this.face(player, x, y);
      const step = Math.min(distance, NPC_SPEED * dt / 1000) / distance;
      const moved = moveBody(this.campus, this.inst.vehicles, null, player.dir, player.dir,
        player.x, player.y, (x - player.x) * step, (y - player.y) * step);
      player.moving = moved.x !== player.x || moved.y !== player.y;
      Object.assign(player, moved);
    }
    if (now >= this.nextRoutineLine) {
      const speaker = this.routineSpeaker++ % this.routine.length;
      const p = this.routine[speaker].player;
      if (this.realPlayersNear(p.area, p.x, p.y, 5 * TILE).length) this.inst.say(p, ROUTINE_LINES[phase][speaker]);
      this.nextRoutineLine = now + 14_000;
    }
  }

  private tickChillPoint(now: number) {
    const visitors = this.chillVisitors;
    if (!visitors || !this.realPlayersNear('campus', visitors.smoker.x, visitors.smoker.y, 10 * TILE).length) return;
    if (now >= visitors.nextSmoke) {
      this.inst.hold(visitors.smoker, 'cigarette', 7400);
      visitors.nextSmoke = now + 11_000;
    }
    if (now >= visitors.nextSip) {
      this.inst.hold(visitors.drinker, 'cola', 4500);
      visitors.nextSip = now + 9400;
    }
    if (now >= visitors.nextLine) {
      this.inst.say(visitors.drinker, 'Ugh, the drain smells rough today.');
      visitors.nextLine = now + 38_000;
    }
  }

  private tickCouple(now: number) {
    const couple = this.couple;
    if (!couple) return;
    const [a, b] = couple.players;
    if (!couple.start && this.realPlayersNear('campus', couple.x, couple.y, 9 * TILE).length) {
      couple.start = now;
      couple.kissed = false;
    }
    if (!couple.start) return;
    const elapsed = now - couple.start;
    const amount = Math.max(0, Math.min(1, elapsed / 900, (4000 - elapsed) / 900));
    a.x = couple.x - (9 - 5 * amount);
    b.x = couple.x + (9 - 5 * amount);
    a.moving = b.moving = elapsed < 900 || (elapsed > 3100 && elapsed < 4000);
    if (elapsed >= 900 && !couple.kissed) {
      couple.kissed = true;
      this.inst.emote(a, 'heart');
      this.inst.emote(b, 'heart');
      this.inst.action(a, 'shares a kiss with Aditi.');
    }
    if (elapsed >= 15_000) couple.start = 0;
  }

  get footballPlayer() {
    return this.footballer?.player;
  }

  private tickFootball(dt: number, now: number) {
    const npc = this.footballer;
    if (!npc || this.inst.event?.id === 'football') return;
    const p = npc.player;
    const { ball } = this.inst;
    const distance = Math.hypot(ball.x - p.x, ball.y - (p.y - 3));
    this.face(p, ball.x, ball.y);
    p.moving = p.running = false;
    // Give players first chance at the shared ball in a close contest.
    if (this.realPlayersNear('campus', ball.x, ball.y, 2 * TILE).length) return;
    if (distance <= 20 && now >= npc.kickAt) {
      this.inst.kick(p);
      npc.kickAt = now + 1400;
      return;
    }
    if (distance <= 13) return;
    const dx = ball.x - p.x, dy = ball.y + 3 - p.y;
    const length = Math.hypot(dx, dy);
    if (!length) return;
    const step = Math.min(length, 110 * dt / 1000);
    const moved = moveBody(this.campus, this.inst.vehicles, null, p.dir, p.dir, p.x, p.y, dx * step / length, dy * step / length);
    p.moving = p.running = moved.x !== p.x || moved.y !== p.y;
    p.x = moved.x;
    p.y = moved.y;
    p.dir = moved.dir;
  }

  private tickGossip(dt: number, now: number) {
    const group = this.gossip;
    if (!group) return;
    const { players, route } = group;
    const walking = now >= group.pauseUntil;
    if (walking) {
      group.progress += 2.3 * dt / 1000;
      if (group.progress >= route.length) {
        group.progress -= route.length;
        group.pauseUntil = now + 4800;
      }
    }
    for (const [i, p] of players.entries()) {
      const t = (group.progress - i * 0.95 + route.length) % route.length;
      const at = Math.floor(t), frac = t - at;
      const [x, y] = route[at], [nx, ny] = route[(at + 1) % route.length];
      p.x = (x + (nx - x) * frac) * TILE + 8;
      p.y = (y + (ny - y) * frac) * TILE + 12;
      p.moving = walking;
      if (walking) this.face(p, nx * TILE + 8, ny * TILE + 12);
      else if (p !== players[group.line]) this.face(p, players[group.line].x, players[group.line].y);
    }
    if (now < group.nextLine || !this.realPlayersNear('campus', players[0].x, players[0].y, 8 * TILE).length) return;
    if (group.line === 0) group.pauseUntil = now + 8500;
    const speaker = players[group.line];
    this.inst.chat(speaker, GOSSIP[group.topic][group.line]);
    group.line = (group.line + 1) % players.length;
    group.nextLine = now + (group.line === 0 ? 13_000 : 3500);
    if (group.line === 0) group.topic = (group.topic + 1) % GOSSIP.length;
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
  tick(dt: number, now: number, nearViewer: (p: ServerPlayer) => boolean = () => true) {
    this.greetDairyVisitors(now);
    this.tickCouple(now);
    this.tickChillPoint(now);
    this.tickFootball(dt, now);
    this.tickGossip(dt, now);
    this.tickRoutine(dt, now);
    for (const b of this.brains) {
      const p = b.p;
      if (!nearViewer(p)) {
        p.moving = false;
        continue;
      }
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

  isShopGuide(npc: ServerPlayer | undefined) {
    return npc !== undefined && npc === this.shopGuide;
  }

  dialogue(npc: ServerPlayer) {
    const scheduled = this.routine.findIndex(({ player }) => player === npc);
    if (scheduled >= 0 && this.routinePhase) return { name: npc.name, text: ROUTINE_LINES[this.routinePhase][scheduled] };
    const keeper = this.shopkeepers.find(({ player }) => player === npc);
    if (keeper) return { name: npc.name, text: keeper.reply };
    if (npc === this.footballer?.player) {
      return { name: npc.name, text: 'Up for a kickabout? Come onto the pitch and I’ll give you a turn with the ball.' };
    }
    const brain = this.brains.find(({ p }) => p === npc);
    const lines = brain?.indoorLines ? NPC_INDOOR_LINES[brain.indoorLines] ?? NPC_CHATTER : NPC_CHATTER;
    return { name: npc.name, text: pick(lines) };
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
