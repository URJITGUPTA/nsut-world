import {
  DEFAULT_AVATAR, TILE, getArea, moveBody, nearestFree, pitchLocal, pitchPoint,
  type AreaMap, type CampusEvent, type Emote, type ItemIcon,
} from '@nsut/shared';
import type { Instance, ServerPlayer } from './Instance';

interface Scene {
  room?: string;
  names: string[];
  positions?: [number, number][];
  seats?: boolean;
  item?: ItemIcon;
  cues?: [number, string, Emote?][];
  dance?: boolean;
}

const SCENES: Record<Exclude<CampusEvent['id'], 'football'>, Scene> = {
  openmic: {
    room: 'miniaud', names: ['Mic host', 'Guitarist', 'Poet', 'Audience member', 'Audience member'],
    positions: [[10, 5], [13, 5], [16, 5]], seats: true,
    cues: [[0, 'Welcome to open mic night!', 'wave'], [1, 'This one is for everyone who missed the last metro.', 'music'], [2, 'A little poem about rain on the campus roads.', 'music'], [3, 'Encore!', 'thumbs']],
  },
  hackathon: {
    room: 'apj', names: ['Hackathon mentor', 'Hacker A', 'Hacker B', 'Hacker C'], seats: true,
    cues: [[0, 'Ten minutes till demos. Save your work!', 'wave'], [1, 'The build finally passed.', 'thumbs'], [2, 'Who has the HDMI adapter?', 'question']],
  },
  chai: {
    room: 'canteen', names: ['Chai regular', 'Chai regular', 'Chai regular'], seats: true, item: 'chai',
    cues: [[0, 'Anyone up for another cutting chai?'], [1, 'Only if we split a samosa too.', 'laugh'], [2, 'I’ll get the next round.', 'thumbs']],
  },
  rehearsal: {
    names: ['Dance lead', 'Dancer', 'Dancer', 'Dancer'], positions: [[-2, 1], [0, 1], [2, 1], [4, 1]], dance: true,
    cues: [[0, 'Five, six, seven, eight!', 'music'], [1, 'From the chorus again!', 'music'], [2, 'Keep the line together.', 'thumbs']],
  },
  study: {
    room: 'library', names: ['Studying student', 'Studying student', 'Studying student', 'Studying student'], seats: true, item: 'book',
  },
  lassi: {
    names: ['Dairy regular', 'Dairy regular', 'Dairy regular'], positions: [[-2, 2], [0, 3], [2, 2]], item: 'glass',
    cues: [[0, 'Sweet lassi for me, please.'], [1, 'Good call in this heat.', 'thumbs'], [2, 'Take the shady spot over there.']],
  },
  quiz: {
    names: ['Quiz host', 'Contestant', 'Contestant'], positions: [[0, 3], [-2, 4], [2, 4]],
    cues: [[0, 'Which planet has the shortest day?', 'question'], [1, 'Jupiter?', 'question'], [0, 'Correct. One point!', 'thumbs'], [2, 'Okay, my turn.', 'wave']],
  },
  placement: {
    room: 'tnp', names: ['Placement mentor', 'Interview candidate', 'Interview candidate'], positions: [[14, 5]], seats: true,
    cues: [[0, 'Tell me about a project you’re proud of.', 'question'], [1, 'I made a campus bus tracker.'], [0, 'Good. Now tell me what you’d improve.', 'thumbs']],
  },
};

interface PlayerSlot {
  player: ServerPlayer;
  side: 1 | -1;
  along: number;
  across: number;
}

export class CampusEventDirector {
  private cast: ServerPlayer[] = [];
  private formation: PlayerSlot[] = [];
  private scene?: Scene;
  private origins: { x: number; y: number }[] = [];
  private nextAction = 0;
  private cue = 0;

  constructor(private inst: Instance, private campus: AreaMap) {}

  start(event: CampusEvent) {
    this.nextAction = this.cue = 0;
    if (event.id === 'football') {
      this.startFootball();
      return this.cast;
    }

    const scene = SCENES[event.id];
    this.scene = scene;
    const map = scene.room ? getArea(scene.room)! : this.campus;
    const seats = !scene.seats ? [] : map.objects.flatMap((o) =>
      (o.seats ?? []).map((seat, index) => ({ seat, key: `${o.id}#${index}` })),
    ).filter(({ key }) => !this.inst.isSeatTaken(key));

    this.cast = scene.names.map((name, i) => {
      const pos = scene.positions?.[i];
      const seat = pos ? undefined : seats.shift();
      const tile = map.indoor ? (pos ?? [7 + i * 2, 6]) : [event.x + (pos?.[0] ?? i), event.y + (pos?.[1] ?? 2)];
      const spot = seat?.seat ?? nearestFree(map, (tile[0] + 0.5) * TILE, tile[1] * TILE + 12);
      const actor = this.inst.createNpc(name, { ...DEFAULT_AVATAR, hair: (i + 2) % 5, shirtColor: (i * 3 + 2) % 10, backpack: 0 }, map.id, spot.x, spot.y);
      if (seat) {
        actor.seat = seat.key;
        actor.dir = seat.seat.dir;
      }
      if (scene.item) this.inst.hold(actor, scene.item, Infinity);
      return actor;
    });
    this.origins = this.cast.map(({ x, y }) => ({ x, y }));
    return this.cast;
  }

  stop() {
    const cast = this.cast;
    const kushagra = this.inst.npcs.footballPlayer;
    if (this.formation.length && kushagra) kushagra.moving = kushagra.running = false;
    this.cast = [];
    this.formation = [];
    this.scene = undefined;
    this.origins = [];
    return cast;
  }

  tick(dt: number, now: number) {
    if (this.formation.length) {
      this.playFootball(dt, now);
      return;
    }
    const scene = this.scene;
    if (!scene || !this.cast.length) return;
    if (scene.dance) {
      const beat = Math.sin(now / 360) * 10;
      this.cast.forEach((actor, i) => this.walk(actor, this.origins[i].x + beat, this.origins[i].y, dt, 50));
    }

    const cues = scene.cues;
    if (!cues?.length || now < this.nextAction) return;
    const [index, text, emote] = cues[this.cue % cues.length];
    const actor = this.cast[index];
    const audience = [...this.inst.players.values()].some((p) =>
      p.socketId && p.area === actor.area && Math.hypot(p.x - actor.x, p.y - actor.y) < 13 * TILE,
    );
    if (!audience) {
      this.nextAction = now + 400;
      return;
    }
    this.inst.say(actor, text);
    if (emote) this.inst.emote(actor, emote);
    this.cue++;
    this.nextAction = now + 5000;
  }

  private startFootball() {
    const field = this.campus.field!;
    for (const side of [1, -1] as const) {
      const slots = [[-0.82, 0], [-0.42, -0.48], [-0.42, 0.48], [0.04, -0.58], [0.04, 0.58]];
      for (const [i, [along, across]] of slots.entries()) {
        const spot = pitchPoint(field, along * side * field.halfLength, across * field.halfWidth);
        const team = side === 1 ? 'Maroon' : 'Blue';
        const actor = this.inst.createNpc(`${team} ${i + 1}`, { ...DEFAULT_AVATAR, shirt: 1, shirtColor: side === 1 ? 0 : 1, hair: (i + 1) % 5, backpack: 0 }, 'campus', spot.x, spot.y);
        this.cast.push(actor);
        this.formation.push({ player: actor, side, along: along * side, across });
      }
    }
    const kushagra = this.inst.npcs.footballPlayer;
    if (kushagra) {
      Object.assign(kushagra, pitchPoint(field, -0.10 * field.halfLength, 0));
      this.formation.push({ player: kushagra, side: 1, along: -0.10, across: 0 });
    }
  }

  private playFootball(dt: number, now: number) {
    const field = this.campus.field!;
    const ball = this.inst.ball;
    const { along, across } = pitchLocal(field, ball.x, ball.y);
    const distance = (p: ServerPlayer) => Math.hypot(p.x - ball.x, p.y - 3 - ball.y);
    const chasers = new Set<PlayerSlot>();
    for (const side of [1, -1]) {
      const team = this.formation.filter((slot) => slot.side === side);
      chasers.add(team.reduce((best, slot) => distance(slot.player) < distance(best.player) ? slot : best));
    }
    const playerOnBall = [...this.inst.players.values()].some((p) => p.socketId && p.area === 'campus' && distance(p) < 24);

    for (const slot of this.formation) {
      const p = slot.player;
      const d = distance(p);
      if (chasers.has(slot) && !playerOnBall) {
        const aim = pitchPoint(field, slot.side * (field.halfLength + 12), 0);
        if (d < 18) {
          p.moving = p.running = false;
          if (now >= this.nextAction) {
            this.inst.kick(p, aim);
            this.nextAction = now + 850;
          }
        } else this.walk(p, ball.x, ball.y + 3, dt, 112);
        continue;
      }
      const a = Math.max(-0.86, Math.min(0.86, slot.along + along / field.halfLength * 0.32));
      const c = Math.max(-0.80, Math.min(0.80, slot.across + across / field.halfWidth * 0.26));
      const target = pitchPoint(field, a * field.halfLength, c * field.halfWidth);
      this.walk(p, target.x, target.y, dt, 72);
    }
  }

  private walk(p: ServerPlayer, x: number, y: number, dt: number, speed: number) {
    const dx = x - p.x, dy = y - p.y;
    const length = Math.hypot(dx, dy);
    p.moving = p.running = false;
    if (length < 2) return;
    const direction = Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'left' : 'right') : (dy < 0 ? 'up' : 'down');
    const step = Math.min(length, speed * dt / 1000);
    const map = getArea(p.area)!;
    const moved = moveBody(map, map.indoor ? [] : this.inst.vehicles, null, direction, p.dir, p.x, p.y, dx * step / length, dy * step / length);
    p.moving = p.x !== moved.x || p.y !== moved.y;
    p.running = p.moving && speed > 90;
    Object.assign(p, moved);
  }
}
