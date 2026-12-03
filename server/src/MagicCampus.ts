import type { Server } from 'socket.io';
import {
  MAGIC_MAX_HEALTH, MAGIC_PICKUP_RANGE, SPELLS, TILE, WANDS,
  bodyBlocked, getArea, hourAt, isBlocked, nearestFree, periodOf, withinCampus, LANDMARKS,
  type ClientToServer, type Dir, type MagicAction, type MagicEnemy, type MagicFrame,
  type MagicPersonal, type MagicPickup, type ServerToClient, type Spell,
} from '@nsut/shared';
import type { Instance, ServerPlayer } from './Instance';

type Point = { x: number; y: number };
type Enemy = MagicEnemy & { home: Point; next: number; target?: string; chargeUntil?: number; recovery?: number };
type Bolt = Point & { dx: number; dy: number; left: number; area: string; owner: string; hostile: boolean; spell: Spell; hit: Set<string> };
type Personal = MagicPersonal & { nextCast: number; protectedUntil: number; shieldUntil: number; nextShield: number };
const FACING: Record<Dir, [number, number]> = { up: [0,-1], down: [0,1], left: [-1,0], right: [1,0] };
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const unit = (a: Point, b: Point) => {
  const d = distance(a,b) || 1;
  return { x: (b.x-a.x)/d, y: (b.y-a.y)/d };
};

export class MagicCampus {
  private states = new Map<string, Personal>();
  private enemies: Enemy[] = [];
  private pickups: MagicPickup[] = [];
  private bolts: Bolt[] = [];
  private lifts = new Map<string, number>();
  private night = false;
  readonly spawn: Point;

  constructor(private instance: Instance, private io: Server<ClientToServer, ServerToClient>) {
    const map = getArea('campus')!;
    const at = (key: string, dx = 0, dy = 0) => {
      const p = LANDMARKS[key] ?? { x: map.spawn.x / TILE, y: map.spawn.y / TILE };
      return nearestFree(map, (p.x + dx) * TILE + 8, (p.y + dy) * TILE + 10);
    };
    const indoor = (name: string, dx: number, dy: number) => {
      const room = getArea(name)!;
      return nearestFree(room, room.spawn.x + dx, room.spawn.y + dy);
    };
    this.spawn = at('admin', 0, 6);
    const groundWands = ['field', 'moksha', 'track'] as const;
    const hide = groundWands[Math.floor(Math.random() * groundWands.length)];
    const hints: Record<string, string> = { field: 'the football goals', moksha: 'Moksha Ground', track: 'the athletics track' };
    this.pickups = [
      { id:'rowan', area:'campus', ...at('admin', -1, 5), kind:'starter' },
      { id:'broom', area:'admin', ...indoor('admin', -25, -35), kind:'broom' },
      { id:'clue', area:'canteen', ...indoor('canteen', -24, -28), kind:'clue', text:`The Auric Wand glimmers near ${hints[hide]}. The Moonhart Wand is hidden in the Central Library.` },
      { id:'tide', area:'canteen', ...indoor('canteen', 70, -64), kind:'tide' },
      { id:'auric', area:'campus', ...at(hide, 4, 1), kind:'auric' },
      { id:'guardian', area:'library', ...indoor('library', -78, -70), kind:'guardian' },
    ];
    const sites = [at('admin', 3, 10), at('fountain', 4, 4), at('canteen', -4, 4), at('field', -5, 1)];
    this.enemies = sites.map((home, i) => ({ id:`duel-${i}`, kind:'duelist', ...home, home, health:65, next:0, charging:false }));
  }

  private state(p: ServerPlayer) {
    let s = this.states.get(p.id);
    if (!s) {
      s = { health: MAGIC_MAX_HEALTH, wands:[], broom:false, flying:false, shield:false, nextCast:0, protectedUntil:Date.now()+2500, shieldUntil:0, nextShield:0 };
      this.states.set(p.id, s);
    }
    return s;
  }

  sendState(p: ServerPlayer) {
    if (!p.socketId) return;
    const { health, wands, broom, flying, shield } = this.state(p);
    this.io.to(p.socketId).emit('magicState', { health, wands, broom, flying, shield });
  }

  disconnect(p: ServerPlayer) {
    const state = this.states.get(p.id);
    if (state?.flying) {
      state.flying = false;
      p.flying = false;
      Object.assign(p, nearestFree(getArea('campus')!, p.x, p.y));
    }
  }

  remove(id: string) {
    this.states.delete(id);
  }

  private tell(p: ServerPlayer, text: string) {
    if (p.socketId) this.io.to(p.socketId).emit('magicNotice', text);
  }

  action(p: ServerPlayer, action: MagicAction) {
    const s = this.state(p);
    const now = Date.now();
    if (action === 'pickup') {
      if (s.flying || p.vehicle) return;
      const item = this.pickups.filter(o=>o.area===p.area && distance(o,p)<=MAGIC_PICKUP_RANGE)
        .filter(o=>o.kind==='clue' || (o.kind==='broom' ? !s.broom : !s.wands.includes(o.kind)))
        .sort((a,b)=>distance(a,p)-distance(b,p))[0];
      if (!item) return this.tell(p,'Move closer to a glowing collectible.');
      if (item.kind==='clue') return this.tell(p,item.text!);
      if (item.kind==='broom') {
        s.broom=true;
        this.tell(p,'Broom collected. Press B outdoors to take off.');
      } else {
        s.wands.push(item.kind);
        const wand = WANDS[item.kind];
        this.tell(p,wand.spell ? `Found ${wand.name}. Unlocked ${SPELLS[wand.spell].name}!` : 'Rowan Wand collected. Z water · X fire · C force.');
      }
      this.sendState(p);
      return;
    }
    if (action==='broom') {
      if (!s.broom) return this.tell(p,'Find a broom inside the Admin Block.');
      if (p.area!=='campus' || p.vehicle || p.seat) return this.tell(p,'Take off outdoors while standing.');
      if (s.flying && bodyBlocked(getArea('campus')!,this.instance.vehicles,null,p.dir,p.x,p.y)) return this.tell(p,'Fly over clear ground before landing.');
      s.flying=!s.flying;
      p.flying=s.flying;
      p.moveBudget=0;
      p.lastMoveAt=now;
      this.sendState(p);
      return;
    }
    if (p.vehicle || p.seat || !s.wands.length) return;
    if (action==='shield') {
      if (now<s.nextShield) return;
      s.shield=true;
      s.shieldUntil=now+1100;
      s.nextShield=now+2900;
      this.sendState(p);
      return;
    }
    if (now<s.nextCast || !Object.hasOwn(SPELLS,action)) return;
    if (action!=='water' && action!=='fire' && action!=='force' && !s.wands.some(w=>WANDS[w].spell===action)) return;
    s.nextCast=now+SPELLS[action].cooldown;
    const [dx,dy]=FACING[p.dir];
    this.cast(p, {x:dx,y:dy}, action, p.area,p.id,false);
  }

  private cast(point: Point, direction: Point, spell: Spell, area: string, owner: string, hostile: boolean) {
    this.bolts.push({ x:point.x, y:point.y-3, dx:direction.x, dy:direction.y, spell, area, owner, hostile, left:SPELLS[spell].range, hit:new Set() });
  }

  private hurt(p: ServerPlayer, amount: number, direction: Point, now: number) {
    const s=this.state(p);
    if (s.shield || now<s.protectedUntil) return;
    s.health=Math.max(0,s.health-amount);
    s.protectedUntil=now+650;
    if (s.health===0) {
      this.instance.respawnFromMagic(p,this.spawn);
      Object.assign(s,{health:MAGIC_MAX_HEALTH, flying:false, shield:false, protectedUntil:now+3800});
      this.tell(p,'You fell and respawned at the Admin Block. Your gear is safe.');
    } else {
      if (!p.vehicle && !p.flying && !p.seat && this.shift(p,p.area,direction,14)) this.instance.correct(p);
      this.tell(p,`Spell hit · ${s.health} health`);
    }
    this.sendState(p);
  }

  private shift(point: Point, area: string, d: Point, length: number) {
    const map=getArea(area)!;
    let moved=false;
    for (let i=0;i<length;i+=4) {
      const step=Math.min(4,length-i);
      const x=point.x+d.x*step,y=point.y+d.y*step;
      if (isBlocked(map,x,y)) break;
      Object.assign(point,{x,y});
      moved=true;
    }
    return moved;
  }

  private advanceBolt(b: Bolt, dt: number, now: number) {
    const spell=SPELLS[b.spell], map=getArea(b.area)!;
    const length=Math.min(spell.speed*dt,b.left);
    for (let travelled=0;travelled<length;travelled+=8) {
      const step=Math.min(8,length-travelled);
      b.x+=b.dx*step;
      b.y+=b.dy*step;
      b.left-=step;
      if (isBlocked(map,b.x,b.y+4,2,2)) { b.left=0; return; }
      if (b.hostile) {
        const player=[...this.instance.players.values()].find(p=>!p.npc && p.socketId && p.area===b.area && !p.flying && distance(b,p)<spell.radius+2);
        if (player) { this.hurt(player,spell.damage,{x:b.dx,y:b.dy},now); b.left=0; return; }
        continue;
      }
      for (const enemy of this.enemies) {
        if (b.area!=='campus' || enemy.health<=0 || b.hit.has(enemy.id) || distance(b,enemy)>spell.radius+3) continue;
        b.hit.add(enemy.id);
        enemy.health=Math.max(0,enemy.health-(b.spell==='patronum' && enemy.kind==='dementor' ? 110 : spell.damage));
        this.shift(enemy,b.area,{x:b.dx,y:b.dy},spell.push);
        enemy.target=b.owner;
        enemy.chargeUntil=undefined;
        enemy.charging=false;
        enemy.next=now+600;
        if (!enemy.health) {
          enemy.recovery=now+20_000;
          const owner=this.instance.players.get(b.owner);
          if (owner) this.tell(owner,enemy.kind==='dementor'?'Dementor banished.':'Duel won!');
        }
        if (b.spell!=='patronum' && b.spell!=='wave') { b.left=0; return; }
      }
      if (b.area==='campus') {
        const vehicle=this.instance.vehicles.find(v=>!v.rider && !b.hit.has(v.id) && (v.kind==='car' || v.kind==='scooter') && distance(b,{x:v.x,y:v.y-8})<spell.radius+6);
        if (vehicle) {
          b.hit.add(vehicle.id);
          for (let d=0;d<spell.push;d+=4) {
            const x=vehicle.x+b.dx*4, y=vehicle.y+b.dy*4;
            if (bodyBlocked(map,this.instance.vehicles,vehicle.kind,vehicle.dir,x,y,vehicle.id)) break;
            Object.assign(vehicle,{x,y,lastUsed:now});
          }
          if (b.spell==='lift') this.lifts.set(vehicle.id,now+1800);
          if (b.spell!=='wave') { b.left=0; return; }
        }
      }
      const npc=[...this.instance.players.values()].find(p=>p.npc && !p.seat && p.area===b.area && !b.hit.has(p.id) && distance(b,p)<spell.radius);
      if (npc) {
        this.shift(npc,b.area,{x:b.dx,y:b.dy},spell.push);
        b.hit.add(npc.id);
        if (!npc.species && b.area==='campus') {
          const owner=this.instance.players.get(b.owner);
          if (owner) this.cast(npc,unit(npc,owner),'hex',b.area,npc.id,true);
        }
        if (b.spell!=='wave' && b.spell!=='patronum') { b.left=0; return; }
      }
    }
  }

  tick(now: number, elapsed: number) {
    const dt=Math.min(elapsed,150)/1000;
    const night=periodOf(hourAt(this.instance.world,now))==='night';
    const outdoor=[...this.instance.players.values()].filter(p=>!p.npc && p.socketId && p.area==='campus' && !p.flying);
    if (night!==this.night || (night && outdoor.length && !this.enemies.some(o=>o.kind==='dementor'))) {
      this.night=night;
      if (!night) this.enemies=this.enemies.filter(o=>o.kind!=='dementor');
      else outdoor.slice(0,4).forEach((p,i)=>{
        const map=getArea('campus')!;
        const home=nearestFree(map,p.x+(i%2? -92:92),p.y+65);
        this.enemies.push({id:`shade-${i}`,kind:'dementor',...home,home,health:100,next:now+1500,charging:false});
      });
    }
    for (const [id,s] of this.states) {
      if (s.shield && now>=s.shieldUntil) {
        s.shield=false;
        const player=this.instance.players.get(id);
        if (player) this.sendState(player);
      }
    }
    for (const [id,until] of this.lifts) if (now>=until) this.lifts.delete(id);
    for (const enemy of this.enemies) {
      if (!enemy.health) {
        if (now<(enemy.recovery??0)) continue;
        Object.assign(enemy,enemy.home,{health:enemy.kind==='dementor'?100:65,next:now+1100,target:undefined});
      }
      const target=enemy.kind==='dementor'
        ? outdoor.reduce<ServerPlayer|undefined>((best,p)=>!best||distance(enemy,p)<distance(enemy,best)?p:best,undefined)
        : outdoor.find(p=>p.id===enemy.target);
      if (!target) { enemy.charging=false; enemy.chargeUntil=undefined; continue; }
      const d=distance(enemy,target);
      const aim=unit(enemy,target);
      if (enemy.kind==='dementor') {
        const x=enemy.x+aim.x*dt*66,y=enemy.y+aim.y*dt*66;
        if (withinCampus(x,y,getArea('campus')!.width,getArea('campus')!.height)) Object.assign(enemy,{x,y});
        if (d<23 && now>=enemy.next) {
          enemy.next=now+950;
          this.hurt(target,34,aim,now);
        }
        continue;
      }
      if (d>230) { enemy.target=undefined; enemy.charging=false; enemy.chargeUntil=undefined; continue; }
      if (enemy.chargeUntil) {
        if (now<enemy.chargeUntil) continue;
        this.cast(enemy,aim,'hex','campus',enemy.id,true);
        enemy.chargeUntil=undefined;
        enemy.charging=false;
        enemy.next=now+1500;
      } else if (d<138 && now>=enemy.next) {
        enemy.chargeUntil=now+520;
        enemy.charging=true;
      } else if (d>95) this.shift(enemy,'campus',aim,dt*65);
      else if (!enemy.charging) {
        const side=Math.sin(now/590)>0?1:-1;
        this.shift(enemy,'campus',{x:-aim.y*side,y:aim.x*side},dt*40);
      }
    }
    // Keep any counter-spells created during this tick for the next step.
    for (const bolt of [...this.bolts]) this.advanceBolt(bolt,dt,now);
    this.bolts=this.bolts.filter(b=>b.left>0);
  }

  frame(area: string): MagicFrame {
    return {
      area,
      pickups:this.pickups.filter(o=>o.area===area),
      enemies:area==='campus'?this.enemies.filter(o=>o.health>0).map(({id,x,y,kind,health,charging})=>({id,x,y,kind,health,charging})):[],
      bolts:this.bolts.filter(o=>o.area===area).map(({x,y,dx,dy,spell})=>({x,y,dx,dy,spell})),
      lifted:area==='campus'?this.instance.vehicles.filter(v=>this.lifts.has(v.id) && !v.rider).map(({id,x,y})=>({id,x,y})):[],
    };
  }
}

