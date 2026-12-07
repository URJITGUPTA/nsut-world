import { DEFAULT_AVATAR, LANDMARKS, T, TILE, findPath, getArea, mulberry32, type AreaMap, type ItemIcon, type Species } from '@nsut/shared';
import type { Instance, ServerPlayer } from './Instance';

/**
 * Campus wildlife: cats, peacocks and monkeys. Like human NPCs they live in
 * the instance's player table (npc + species), so every client sees the same
 * animals in the same places.
 *
 *  cats     lounge near buildings, wander up to people who stand still, can be petted
 *  peacocks stroll the lawns, keep their distance, fan their tails now and then
 *  monkeys  roam near food spots and snatch snacks from anyone holding one
 */

interface Animal {
  p: ServerPlayer;
  species: Species;
  home: { x: number; y: number };
  radius: number;
  mode: 'idle' | 'walk' | 'pose' | 'chase' | 'flee';
  path: [number, number][];
  speed: number;
  until: number;
  nextSound: number;
  nextThink: number;
  cooldown: number;
  target?: string;
}

const SOUNDS: Record<Species, string[]> = {
  cat: ['Meow.', 'Mrrp?', 'Mew!', '*purrs*', 'Mraow.'],
  peacock: ['May-awe!', 'Kee-ow!', 'Mi-aow! (the loud bird kind)'],
  monkey: ['Ooh ooh aah!', 'Eek eek!', '*chatters*'],
};

const SNACK: Record<Exclude<ItemIcon, 'cigarette' | 'book'>, string> = {
  chai: 'chai',
  coffee: 'coffee',
  glass: 'drink',
  samosa: 'samosa',
  bowl: 'Maggi',
  plate: 'plate of food',
  packet: 'chips',
  bar: 'chocolate',
  can: 'soda',
  cola: 'Coke',
  bun: 'bun',
  water: 'water bottle',
};

const SOFT = new Set<number>([T.Grass, T.GrassDark, T.Flowers, T.Dirt]);
const pick = <X>(a: readonly X[]) => a[Math.floor(Math.random() * a.length)];

export class AnimalDirector {
  readonly animals: Animal[] = [];
  private map: AreaMap;

  constructor(private inst: Instance) {
    this.map = getArea('campus')!;
  }

  /** Random walkable tile near (cx, cy); optionally lawn only. */
  private tileNear(cx: number, cy: number, r: number, lawn: boolean, rand: () => number = Math.random) {
    const m = this.map;
    for (let i = 0; i < 60; i++) {
      const x = Math.round(cx + (rand() * 2 - 1) * r),
        y = Math.round(cy + (rand() * 2 - 1) * r);
      if (x < 1 || y < 1 || x >= m.width - 1 || y >= m.height - 1) continue;
      const idx = y * m.width + x;
      if (m.solid[idx]) continue;
      if (lawn && !SOFT.has(m.terrain[idx])) continue;
      return { x, y };
    }
    return null;
  }

  spawn() {
    const rand = mulberry32(77);
    const add = (species: Species, near: { x: number; y: number }, radius: number, variant: number) => {
      const t = this.tileNear(near.x, near.y, 6, species === 'peacock', rand);
      if (!t) return;
      const name = species === 'cat' ? 'Cat' : species === 'peacock' ? 'Peacock' : 'Monkey';
      const p = this.inst.createNpc(name, DEFAULT_AVATAR, 'campus', t.x * TILE + 8, t.y * TILE + 12, species, variant);
      this.animals.push({
        p,
        species,
        home: { x: t.x, y: t.y },
        radius,
        mode: 'idle',
        path: [],
        speed: species === 'cat' ? 38 : species === 'peacock' ? 26 : 60,
        until: Date.now() + rand() * 5000,
        nextSound: Date.now() + 10_000 + rand() * 40_000,
        nextThink: 0,
        cooldown: 0,
      });
    };
    const L = LANDMARKS;
    const at = (...keys: string[]) => keys.map((k) => L[k]).filter(Boolean);
    // Cats: the hostel and canteen regulars.
    at('jcbose', 'kaveri', 'alaknanda', 'gh3', 'canteen', 'admin', 'library', 'guesthouse', 'medical').forEach((l, i) => add('cat', l, 10, i % 4));
    // Peacocks: open lawns — Moksha Ground, the sports complex, around the fountain, near the pond.
    const lawns = at('moksha', 'field', 'fountain', 'tnp', 'miniaud');
    lawns.forEach((l, i) => add('peacock', { x: l.x + 8, y: l.y + 6 }, 18, i % 2));
    add('peacock', { x: 140, y: 35 }, 16, 0); // north lawns by the pond
    // Monkeys: where the food is.
    at('dairy', 'canteen', 'shops', 'apj', 'jcbose').forEach((l, i) => add('monkey', { x: l.x + 3, y: l.y + 3 }, 14, i % 2));
  }

  private nearestPlayer(a: Animal, radius: number, filter?: (q: ServerPlayer) => boolean) {
    let best: ServerPlayer | null = null;
    let bestD = radius;
    for (const q of this.inst.players.values()) {
      if (q.npc || q.disconnectedAt || q.area !== 'campus') continue;
      if (filter && !filter(q)) continue;
      const d = Math.hypot(q.x - a.p.x, q.y - a.p.y);
      if (d < bestD) {
        bestD = d;
        best = q;
      }
    }
    return best ? { q: best, d: bestD } : null;
  }

  private walkTo(a: Animal, tx: number, ty: number, mode: Animal['mode'] = 'walk') {
    const sx = Math.floor(a.p.x / TILE),
      sy = Math.floor((a.p.y - 1) / TILE);
    const path = findPath(this.map, sx, sy, tx, ty, undefined, 4000);
    if (!path || !path.length) return false;
    a.path = path;
    a.mode = mode;
    a.p.pose = null;
    return true;
  }

  private say(a: Animal) {
    this.inst.say(a.p, pick(SOUNDS[a.species]), a.species);
  }

  tick(dt: number, now: number, nearViewer: (p: ServerPlayer) => boolean = () => true) {
    for (const a of this.animals) {
      const p = a.p;
      if (!nearViewer(p)) {
        p.moving = p.running = false;
        continue;
      }
      // --- decisions (a few times a second)
      if (now > a.nextThink) {
        a.nextThink = now + 400 + Math.random() * 300;
        if (a.species === 'monkey' && a.mode !== 'flee' && now > a.cooldown) {
          // Snack thief: go for anyone holding food nearby.
          const mark = this.nearestPlayer(a, 8 * TILE, (q) => !!q.held && q.held !== 'cigarette' && q.held !== 'book' && !q.vehicle && !q.finishConsumingAt);
          if (mark) {
            if (mark.d < 14) this.steal(a, mark.q, now);
            else if (a.mode !== 'chase' || a.target !== mark.q.id || !a.path.length) {
              a.target = mark.q.id;
              if (this.walkTo(a, Math.floor(mark.q.x / TILE), Math.floor((mark.q.y - 1) / TILE), 'chase') && a.mode === 'chase') {
                if (Math.random() < 0.3) this.say(a);
              }
            }
          } else if (a.mode === 'chase') a.mode = 'idle';
        }
        if (a.species === 'peacock' && a.mode !== 'walk') {
          const near = this.nearestPlayer(a, 2.5 * TILE);
          if (near) {
            // Shy: walk away from whoever got close.
            const ax = p.x + (p.x - near.q.x) * 2,
              ay = p.y + (p.y - near.q.y) * 2;
            const t = this.tileNear(ax / TILE, ay / TILE, 2, true);
            if (t) this.walkTo(a, t.x, t.y);
          }
        }
        if (a.species === 'cat' && a.mode === 'idle') {
          const friend = this.nearestPlayer(a, 5 * TILE, (q) => !q.moving && !q.vehicle);
          if (friend && friend.d > 20 && Math.random() < 0.35) {
            this.walkTo(a, Math.floor(friend.q.x / TILE), Math.floor((friend.q.y - 1) / TILE) + 1);
          }
        }
        // Occasional sounds when someone is around to hear them.
        if (now > a.nextSound && this.nearestPlayer(a, 9 * TILE)) {
          a.nextSound = now + 25_000 + Math.random() * 50_000;
          if (a.species === 'peacock' && a.mode === 'idle') this.display(a, now);
          else this.say(a);
        }
      }

      // --- movement
      if (a.mode === 'walk' || a.mode === 'chase' || a.mode === 'flee') {
        const speed = a.mode === 'walk' ? a.speed : a.species === 'monkey' ? 125 : a.speed * 2;
        let budget = (speed * dt) / 1000;
        while (budget > 0 && a.path.length) {
          const [tx, ty] = a.path[0];
          const gx = tx * TILE + 8,
            gy = ty * TILE + 12;
          const dx = gx - p.x,
            dy = gy - p.y;
          const d = Math.hypot(dx, dy);
          if (d > 0.01) p.dir = Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'left' : 'right') : dy < 0 ? 'up' : 'down';
          if (d <= budget) {
            p.x = gx;
            p.y = gy;
            budget -= d;
            a.path.shift();
          } else {
            p.x += (dx / d) * budget;
            p.y += (dy / d) * budget;
            budget = 0;
          }
        }
        p.moving = a.path.length > 0;
        p.running = p.moving && a.mode !== 'walk';
        if (!a.path.length) {
          a.mode = 'idle';
          p.running = false;
          a.until = now + (a.species === 'cat' ? 6000 : 3000) + Math.random() * 9000;
          // Cats like to loaf when they stop.
          if (a.species === 'cat' && Math.random() < 0.6) p.pose = 'sit';
        }
        continue;
      }
      if (a.mode === 'pose') {
        if (now > a.until) {
          p.pose = null;
          a.mode = 'idle';
          a.until = now + 4000;
        }
        continue;
      }
      // idle → wander around home
      p.moving = false;
      if (now > a.until) {
        const t = this.tileNear(a.home.x, a.home.y, a.radius, a.species === 'peacock');
        if (!t || !this.walkTo(a, t.x, t.y)) a.until = now + 3000;
      }
    }
  }

  private display(a: Animal, now: number) {
    a.mode = 'pose';
    a.path = [];
    a.p.moving = false;
    a.p.pose = 'display';
    a.p.dir = 'down';
    a.until = now + 5000;
    this.say(a);
  }

  private steal(a: Animal, victim: ServerPlayer, now: number) {
    const item = victim.held;
    if (!item || victim.finishConsumingAt || item === 'cigarette' || item === 'book') return;
    victim.held = null;
    victim.heldConsumable = undefined;
    a.p.held = item;
    a.p.heldUntil = now + 15_000;
    a.cooldown = now + 75_000;
    this.inst.systemChat('campus', `A monkey snatched ${victim.name}'s ${SNACK[item] ?? 'snack'}!`);
    this.inst.say(a.p, 'Eek eek! *grabs it*', 'monkey');
    // Run off somewhere to enjoy it.
    const t = this.tileNear(a.home.x, a.home.y, a.radius, false);
    if (t) this.walkTo(a, t.x, t.y, 'flee');
  }

  /** A player pressed E on an animal. */
  interact(p: ServerPlayer, animal: ServerPlayer): { ok: boolean; message?: string; error?: string } {
    const a = this.animals.find((x) => x.p.id === animal.id);
    if (!a) return { ok: false, error: 'It wandered off.' };
    if (Math.hypot(a.p.x - p.x, a.p.y - p.y) > 30) return { ok: false, error: 'Get a little closer.' };
    const now = Date.now();
    if (a.species === 'cat') {
      a.mode = 'pose';
      a.path = [];
      a.p.moving = false;
      a.p.pose = 'sit';
      a.until = now + 6000;
      this.inst.emote(a.p, 'heart');
      this.inst.say(a.p, '*purrs loudly*', 'cat');
      return { ok: true, message: pick(['The cat leans into your hand. Purr.', 'You made a friend. It demands more pets.', 'The cat blinks slowly at you. That means love.']) };
    }
    if (a.species === 'peacock') {
      if (a.mode !== 'pose') this.display(a, now);
      return { ok: true, message: 'The peacock fans out its tail. Dramatic.' };
    }
    this.inst.say(a.p, 'Eek!', 'monkey');
    return { ok: true, message: a.p.held ? 'The monkey clutches its stolen snack and stares you down.' : 'The monkey eyes your pockets. Better not be holding food.' };
  }
}
