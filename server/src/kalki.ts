import {
  DEFAULT_AVATAR,
  KALKI_CAUGHT,
  KALKI_GIVE_UP,
  KALKI_MUTTER,
  KALKI_REPLIES,
  KALKI_SHOUTS,
  KALKI_WARN,
  LANDMARKS,
  TILE,
  findPath,
  getArea,
  type AreaMap,
  type AvatarConfig,
  type Dir,
} from '@nsut/shared';
import type { Instance, ServerPlayer } from './Instance';

/**
 * Kalki — a grumpy old man who walks the campus.
 *
 * He hates people hanging around him. Walk close to him (or circle him) and
 * he warns you, then chases you, waving his finger. He is faster than a walk
 * but slower than a run (Shift), so you can always get away by sprinting.
 * Catch → a lecture, then he cools off and goes back to his stroll.
 */

const STROLL_SPEED = 32; // px/s — slow, he's old
const CHASE_SPEED = 112; // walk is 84, run is 138
const NEAR = 3.5 * TILE; // personal space
const WATCH = 6 * TILE; // close enough to notice someone circling
const WARN_AFTER = 600; // ms inside personal space before he complains
const ANGRY_AFTER = 1500; // ms inside personal space before he chases
const CIRCLE_ANGLE = Math.PI * 1.35; // ~240° sweep around him also sets him off
const CATCH = 14;
const GIVE_UP_DIST = 10 * TILE;
const MAX_CHASE_MS = 14_000;

/** Kalki's look: balding, white hair and moustache, glasses, cream kurta. */
export const KALKI_AVATAR: AvatarConfig = {
  ...DEFAULT_AVATAR,
  skin: 2,
  hair: 10, // Balding
  hairColor: 8, // white
  face: 5, // Grumpy (moustache + furrowed brows)
  shirt: 2, // Kurta
  shirtColor: 4, // cream
  pants: 1, // Trousers
  pantsColor: 2, // brown
  shoes: 2,
  accessory: 1, // Glasses
  backpack: 0,
};

interface Watch {
  near: number; // ms spent inside personal space
  sweep: number; // accumulated angle around him (radians)
  lastAngle: number | null;
  warned: boolean;
  lastSeen: number;
}

type Mode = 'idle' | 'walk' | 'chase' | 'lecture' | 'catchBreath';

export class Kalki {
  p!: ServerPlayer;
  mode: Mode = 'idle';
  private path: [number, number][] = [];
  private until = 0;
  private target: string | null = null;
  private chaseStart = 0;
  private nextRepath = 0;
  private nextShout = 0;
  private nextMutter = 0;
  private watch = new Map<string, Watch>();
  /** Players he recently dealt with — ignored for a while. */
  private forgiven = new Map<string, number>();
  private map: AreaMap;
  private spots: { x: number; y: number }[] = [];

  constructor(private inst: Instance) {
    this.map = getArea('campus')!;
    const keys = ['fountain', 'admin', 'library', 'canteen', 'moksha', 'apj', 'smartclass', 'mainGate', 'field', 'design', 'track'];
    for (const k of keys) if (LANDMARKS[k]) this.spots.push({ x: Math.round(LANDMARKS[k].x), y: Math.round(LANDMARKS[k].y) });
  }

  spawn() {
    const start = this.freeTileNear(this.spots[0] ?? { x: 100, y: 190 });
    this.p = this.inst.createNpc('Kalki', KALKI_AVATAR, 'campus', start.x * TILE + 8, start.y * TILE + 12);
    this.until = Date.now() + 3000;
    this.nextMutter = Date.now() + 30_000;
  }

  private freeTileNear(c: { x: number; y: number }) {
    const m = this.map;
    for (let r = 0; r < 14; r++)
      for (let dy = -r; dy <= r; dy++)
        for (let dx = -r; dx <= r; dx++) {
          const x = c.x + dx,
            y = c.y + dy;
          if (x > 0 && y > 0 && x < m.width - 1 && y < m.height - 1 && !m.solid[y * m.width + x]) return { x, y };
        }
    return c;
  }

  private tile(q: { x: number; y: number }) {
    return { x: Math.floor(q.x / TILE), y: Math.floor((q.y - 1) / TILE) };
  }

  private walkTo(tx: number, ty: number) {
    const s = this.tile(this.p);
    const path = findPath(this.map, s.x, s.y, tx, ty, undefined, 3500);
    if (!path) return false;
    this.path = path;
    return true;
  }

  private face(x: number, y: number) {
    const dx = x - this.p.x,
      dy = y - this.p.y;
    this.p.dir = (Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'left' : 'right') : dy < 0 ? 'up' : 'down') as Dir;
  }

  private pick<X>(a: readonly X[]) {
    return a[Math.floor(Math.random() * a.length)];
  }

  /** Real players on foot on the campus. */
  private walkers() {
    const out: ServerPlayer[] = [];
    for (const q of this.inst.players.values()) if (!q.npc && !q.disconnectedAt && q.area === 'campus' && !q.vehicle && !q.seat) out.push(q);
    return out;
  }

  private startChase(q: ServerPlayer, now: number) {
    this.mode = 'chase';
    this.target = q.id;
    this.chaseStart = now;
    this.nextRepath = 0;
    this.nextShout = now + 2500;
    this.path = [];
    this.inst.emote(this.p, 'angry');
    this.inst.chat(this.p, this.pick(KALKI_SHOUTS));
    this.watch.clear();
  }

  private endChase(now: number, line: string | null) {
    if (this.target) this.forgiven.set(this.target, now + 40_000);
    this.target = null;
    this.path = [];
    this.p.moving = false;
    this.p.running = false;
    this.mode = 'catchBreath';
    this.until = now + 4000;
    if (line) this.inst.chat(this.p, line);
  }

  /** Watch who's hanging around; decide whether to get angry. */
  private notice(dt: number, now: number) {
    const seen = new Set<string>();
    for (const q of this.walkers()) {
      if ((this.forgiven.get(q.id) ?? 0) > now) continue;
      const d = Math.hypot(q.x - this.p.x, q.y - this.p.y);
      if (d > WATCH) continue;
      seen.add(q.id);
      let w = this.watch.get(q.id);
      if (!w) this.watch.set(q.id, (w = { near: 0, sweep: 0, lastAngle: null, warned: false, lastSeen: now }));
      w.lastSeen = now;
      if (d < NEAR) w.near += dt;
      else w.near = Math.max(0, w.near - dt / 2);
      // Track how far the player has walked around him.
      const a = Math.atan2(q.y - this.p.y, q.x - this.p.x);
      if (w.lastAngle !== null) {
        let da = a - w.lastAngle;
        if (da > Math.PI) da -= Math.PI * 2;
        if (da < -Math.PI) da += Math.PI * 2;
        w.sweep += da;
      }
      w.lastAngle = a;
      if (!w.warned && (w.near > WARN_AFTER || Math.abs(w.sweep) > Math.PI * 0.75)) {
        w.warned = true;
        this.face(q.x, q.y);
        this.inst.emote(this.p, 'angry');
        this.inst.chat(this.p, this.pick(KALKI_WARN));
      }
      if (w.near > ANGRY_AFTER || Math.abs(w.sweep) > CIRCLE_ANGLE) {
        this.startChase(q, now);
        return;
      }
    }
    // Forget people who wandered off.
    for (const [id, w] of this.watch) if (!seen.has(id) && now - w.lastSeen > 4000) this.watch.delete(id);
  }

  private step(speed: number, dt: number) {
    const p = this.p;
    let budget = (speed * dt) / 1000;
    while (budget > 0 && this.path.length) {
      const [tx, ty] = this.path[0];
      const gx = tx * TILE + 8,
        gy = ty * TILE + 12;
      const dx = gx - p.x,
        dy = gy - p.y;
      const d = Math.hypot(dx, dy);
      if (d > 0.01) this.face(gx, gy);
      if (d <= budget) {
        p.x = gx;
        p.y = gy;
        budget -= d;
        this.path.shift();
      } else {
        p.x += (dx / d) * budget;
        p.y += (dy / d) * budget;
        budget = 0;
      }
    }
    return budget;
  }

  tick(dt: number, now: number) {
    const p = this.p;
    if (!p) return;
    switch (this.mode) {
      case 'chase': {
        const q = this.target ? this.inst.players.get(this.target) : undefined;
        if (!q || q.disconnectedAt || q.area !== 'campus') return this.endChase(now, this.pick(KALKI_GIVE_UP));
        if (q.vehicle) return this.endChase(now, 'Hmph! Running away on wheels? Cowards!');
        const d = Math.hypot(q.x - p.x, q.y - p.y);
        if (d > GIVE_UP_DIST || now - this.chaseStart > MAX_CHASE_MS) return this.endChase(now, this.pick(KALKI_GIVE_UP));
        if (d < CATCH) {
          this.face(q.x, q.y);
          this.inst.emote(p, 'angry');
          this.inst.action(p, `wags a finger at ${q.name}.`);
          this.inst.chat(p, this.pick(KALKI_CAUGHT));
          this.endChase(now, null);
          this.mode = 'lecture';
          this.until = now + 3500;
          return;
        }
        if (now > this.nextShout) {
          this.nextShout = now + 3500 + Math.random() * 2500;
          this.inst.chat(p, this.pick(KALKI_SHOUTS));
        }
        if (now > this.nextRepath || !this.path.length) {
          this.nextRepath = now + 500;
          const t = this.tile(q);
          this.walkTo(t.x, t.y);
        }
        const left = this.step(CHASE_SPEED, dt);
        // Last stretch: same tile as the player, close in directly.
        if (!this.path.length && left > 0 && d > 1) {
          const k = Math.min(left, d) / d;
          p.x += (q.x - p.x) * k;
          p.y += (q.y - p.y) * k;
          this.face(q.x, q.y);
        }
        p.moving = true;
        p.running = true;
        return;
      }
      case 'lecture':
      case 'catchBreath':
        p.moving = false;
        p.running = false;
        if (now > this.until) {
          this.mode = 'idle';
          this.until = now + 2000;
        }
        return;
      case 'walk': {
        this.notice(dt, now);
        if (this.mode !== 'walk') return;
        this.step(STROLL_SPEED, dt);
        p.moving = this.path.length > 0;
        p.running = false;
        if (!this.path.length) {
          this.mode = 'idle';
          this.until = now + 5000 + Math.random() * 10_000;
        }
        return;
      }
      default: {
        p.moving = false;
        p.running = false;
        this.notice(dt, now);
        if (this.mode !== 'idle') return;
        if (now > this.nextMutter && this.walkers().some((q) => Math.hypot(q.x - p.x, q.y - p.y) < 10 * TILE)) {
          this.nextMutter = now + 40_000 + Math.random() * 60_000;
          this.inst.chat(p, this.pick(KALKI_MUTTER));
        }
        if (now > this.until) {
          const s = this.spots[Math.floor(Math.random() * this.spots.length)];
          const t = s && this.freeTileNear({ x: s.x + Math.round(Math.random() * 6 - 3), y: s.y + Math.round(Math.random() * 4 - 2) });
          if (t && this.walkTo(t.x, t.y)) this.mode = 'walk';
          else this.until = now + 3000;
        }
      }
    }
  }

  /** Someone said something near him. */
  onChat(from: ServerPlayer, text: string) {
    if (!this.p || from.area !== 'campus' || Math.hypot(from.x - this.p.x, from.y - this.p.y) > 6 * TILE) return;
    if (!/\b(hi+|hello|hey+|namaste|kalki|uncle|sorry|yo)\b/i.test(text)) return;
    setTimeout(() => {
      if (this.mode === 'chase') return;
      if (/sorry/i.test(text)) {
        this.forgiven.set(from.id, Date.now() + 60_000);
        this.watch.delete(from.id);
        this.inst.chat(this.p, 'Hmph. Okay, okay. Just don\'t do it again.');
        return;
      }
      this.face(from.x, from.y);
      this.inst.chat(this.p, this.pick(KALKI_REPLIES));
    }, 800);
  }
}
