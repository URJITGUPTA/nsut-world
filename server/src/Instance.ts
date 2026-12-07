import type { Server, Socket } from 'socket.io';
import {
  ATM_LINES,
  BOOKS,
  CAMPUS_EVENTS,
  LANDMARKS,
  CHAT_MAX_LEN,
  CHAT_RADIUS,
  COMPUTER_LINES,
  VEHICLES,
  VOICE_RANGE_TILES,
  encodeVoice,
  decodeVoice,
  PASSENGER_CAPACITY,
  passengerOffset,
  bodyBlocked,
  exitSpot,
  hitsParked,
  vehicleBox,
  FEET_H,
  FEET_W,
  HOUR_RATE,
  INTERACT_RANGE,
  RECONNECT_GRACE_MS,
  TILE,
  TEMPLE_DONATION_AMOUNTS,
  TEMPLE_OFFERING_BALANCE,
  MAX_STAMINA,
  CONSUME_DURATION_MS,
  REST_DELAY_MS,
  SEATED_STAMINA_PER_SECOND,
  STANDING_STAMINA_PER_SECOND,
  footSpeed,
  staminaCost,
  consumableRecovery,
  WEATHERS,
  distToObject,
  doorRect,
  findMenuItem,
  findObject,
  getArea,
  isBlocked,
  nearestFree,
  pitchLocal,
  pitchPoint,
  type AreaMap,
  type AvatarConfig,
  type BallState,
  type CampusEvent,
  type CampusLocation,
  type CampusPlayer,
  type MeetFlag,
  type ChatMsg,
  type ClientToServer,
  type VehicleState,
  type Dir,
  type Emote,
  type InteractRequest,
  type InteractResponse,
  type ItemIcon,
  type Consumable,
  type NpcAnswer,
  type PlayerInfo,
  type PlayerState,
  type ServerToClient,
  type Snapshot,
  type Weather,
  type Species,
  type WorldState,
} from '@nsut/shared';
import { NoticeStore } from './notices';
import { CampusMissions } from './missions';
import { Showtime } from './showtime';
import { CampusEventDirector } from './eventScenes';
import { NpcDirector, npcLimits } from './npcs';
import { AnimalDirector } from './animals';
import { Kalki } from './kalki';
import { RateLimiter } from './rate';
import { answerShopQuestion, shopGuideMode } from './shopGuide';

type IO = Server<ClientToServer, ServerToClient>;
type Sock = Socket<ClientToServer, ServerToClient>;
const queuedVoiceFrames = new WeakMap<Sock, number>();
const MAX_QUEUED_VOICE_FRAMES = 6;
const NEARBY_ACTOR_RANGE = 72 * TILE;
const DISTANT_ACTOR_UPDATE_MS = 1000;

export interface ServerPlayer extends PlayerState {
  name: string;
  avatar: AvatarConfig;
  area: string;
  token: string;
  socketId: string | null;
  lastMoveAt: number;
  /** Remaining movement distance allowance (px). */
  moveBudget: number;
  heldUntil: number;
  snapshotDeltas?: boolean;
  heldConsumable?: Consumable;
  lastPhysicalMoveAt?: number;
  finishConsumingAt?: number;
  templeDonated?: number;
  disconnectedAt: number | null;
  userId: string | null;
  voiceEnabled?: boolean;
  voiceFormat?: 'base64';
  voiceCodec?: 'mulaw';
  voicePeerKey?: string;
  /** Computer-controlled campus character. */
  npc: boolean;
  species?: Species;
  variant?: number;
  limits: { chat: RateLimiter; emote: RateLimiter; move: RateLimiter; interact: RateLimiter; world: RateLimiter };
}

const pick = <T>(a: readonly T[]) => a[Math.floor(Math.random() * a.length)];

/** Server-side vehicle: public state plus its home spot for respawning. */
interface ServerVehicle extends VehicleState {
  home: { x: number; y: number; dir: Dir };
  lastUsed: number;
  lastMoved?: number;
  passengers: (string | null)[];
}

/** Vehicles left away from home this long are returned to their spawn. */
const VEHICLE_RETURN_MS = 3 * 60_000;

/**
 * One campus instance: up to INSTANCE_CAPACITY players sharing the same
 * world clock, weather, cycles, ball and events. Each area (campus or an
 * interior) is a Socket.IO room `${instance}:${area}`.
 */
export class Instance {
  readonly players = new Map<string, ServerPlayer>();
  readonly vehicles: ServerVehicle[] = [];
  ball: BallState;
  score: [number, number] = [0, 0];
  lastKicker: Pick<ServerPlayer, 'id' | 'name'> | null = null;
  world: WorldState;
  event: CampusEvent | null = null;
  private eventDirector: CampusEventDirector;
  private nextWeatherAt = 0;
  private nextEventAt = Date.now() + 45_000;
  private campus: AreaMap;
  private nextMapUpdate = 0;
  private meetFlags = new Map<string, MeetFlag>();
  private meetupFollowers = new Map<string, string>();

  constructor(
    readonly id: string,
    private io: IO,
    private notices: NoticeStore,
  ) {
    this.campus = getArea('campus')!;
    this.world = { hour: 8.5, rate: HOUR_RATE, at: Date.now(), weather: 'sunny' };
    this.scheduleWeather();
    this.campus.vehicleSpawns.forEach((s, i) =>
      this.vehicles.push({ id: `v${i}`, kind: s.kind, style: s.style, x: s.x, y: s.y, dir: s.dir, rider: null, passengers: Array(PASSENGER_CAPACITY[s.kind]).fill(null), home: { x: s.x, y: s.y, dir: s.dir }, lastUsed: 0 }),
    );
    const f = this.campus.field!;
    this.ball = { x: f.x, y: f.y, vx: 0, vy: 0 };
    this.npcs = new NpcDirector(this);
    this.npcs.spawn();
    this.showtime = new Showtime(this);
    this.missions = new CampusMissions(this);
    this.eventDirector = new CampusEventDirector(this, this.campus);
    this.animals = new AnimalDirector(this);
    this.animals.spawn();
    this.kalki = new Kalki(this);
    this.kalki.spawn();
  }

  readonly missions: CampusMissions;
  readonly showtime: Showtime;
  readonly npcs: NpcDirector;
  readonly animals: AnimalDirector;
  readonly kalki: Kalki;
  private lastTick = Date.now();
  private lastMapPayload = '';
  private lastMapSentAt = 0;
  private snapshots = new Map<string, {
    fullAt: number;
    distantAt: number;
    players: Map<string, string>;
    vehicles: Map<string, string>;
    ball: string;
    score: string;
  }>();

  /** Create an NPC entry in the player table (no socket, never times out). */
  createNpc(name: string, avatar: AvatarConfig, area: string, x: number, y: number, species?: Species, variant?: number): ServerPlayer {
    const p: ServerPlayer = {
      id: `npc${this.players.size}_${Math.random().toString(36).slice(2, 6)}`,
      name, avatar, area, x, y, dir: 'down', moving: false, seat: null, vehicle: null, held: null, heldUntil: 0,
      token: '', socketId: null, lastMoveAt: Date.now(), moveBudget: 0, disconnectedAt: null, userId: null, npc: true, species, variant, limits: npcLimits(),
    };
    this.players.set(p.id, p);
    return p;
  }

  isSeatTaken(key: string) {
    return this.seatTaken(key);
  }

  room(area: string) {
    return `${this.id}:${area}`;
  }

  get activeCount() {
    let n = 0;
    for (const p of this.players.values()) if (!p.disconnectedAt && !p.npc) n++;
    return n;
  }

  // ---------------------------------------------------------------- join

  addPlayer(p: ServerPlayer, socket: Sock) {
    this.players.set(p.id, p);
    this.attach(p, socket);
    this.broadcastOnline();
  }

  private get mapRoom() {
    return `${this.id}:map`;
  }

  private campusLocation(p: ServerPlayer): CampusLocation {
    const area = getArea(p.area) ?? this.campus;
    let exit = area.exit;
    while (exit && exit.area !== 'campus') exit = getArea(exit.area)?.exit;
    const position = exit ?? p;
    return { x: Math.round(position.x), y: Math.round(position.y), area: area.id, areaName: area.name };
  }

  private broadcastMap() {
    const players: CampusPlayer[] = [];
    for (const p of this.players.values()) {
      if (p.npc || !p.socketId) continue;
      const hostId = this.meetupFollowers.get(p.id);
      const destination = hostId && this.players.get(hostId)?.socketId ? this.meetFlags.get(hostId) : undefined;
      players.push({
        id: p.id, name: p.name, ...this.campusLocation(p), flag: this.meetFlags.get(p.id) ?? null,
        followingFlag: destination ? hostId : undefined,
        atMeetup: destination ? p.area === destination.area && Math.hypot(p.x - destination.localX, p.y - destination.localY) <= 2 * TILE : undefined,
      });
    }
    const payload = JSON.stringify(players);
    const now = Date.now();
    if (payload === this.lastMapPayload && now - this.lastMapSentAt < 5000) return;
    this.lastMapPayload = payload;
    this.lastMapSentAt = now;
    this.io.to(this.mapRoom).volatile.emit('campusPlayers', players);
  }

  setMeetFlag(p: ServerPlayer, enabled: boolean) {
    if (enabled) this.meetFlags.set(p.id, { ...this.campusLocation(p), localX: p.x, localY: p.y });
    else this.clearMeetFlag(p.id);
    this.broadcastMap();
  }

  private clearMeetFlag(hostId: string) {
    this.meetFlags.delete(hostId);
    for (const [follower, host] of this.meetupFollowers) {
      if (host === hostId) this.meetupFollowers.delete(follower);
    }
  }

  followMeetFlag(p: ServerPlayer, hostId: string | null) {
    if (hostId === null) this.meetupFollowers.delete(p.id);
    else {
      if (hostId === p.id || !this.meetFlags.has(hostId) || !this.players.get(hostId)?.socketId) return false;
      this.meetupFollowers.set(p.id, hostId);
    }
    this.broadcastMap();
    return true;
  }

  moveNpc(p: ServerPlayer, area: string, x: number, y: number) {
    const previous = p.area;
    Object.assign(p, { area, x, y, seat: null, moving: false, running: false });
    if (area === previous) return;
    this.io.to(this.room(previous)).emit('roster', { remove: [p.id] });
    this.io.to(this.room(area)).emit('roster', { add: [this.info(p)] });
  }

  attach(p: ServerPlayer, socket: Sock) {
    p.voiceEnabled = false;
    p.voicePeerKey = undefined;
    p.socketId = socket.id;
    p.disconnectedAt = null;
    socket.join([this.mapRoom, this.room(p.area)]);
    this.snapshots.delete(p.area);
    this.lastMapPayload = '';
    socket.to(this.room(p.area)).emit('roster', { add: [this.info(p)] });
  }

  detach(p: ServerPlayer) {
    p.voiceEnabled = false;
    p.voicePeerKey = undefined;
    p.socketId = null;
    p.disconnectedAt = Date.now();
    this.standUp(p);
    this.dismount(p);
  }

  removePlayer(p: ServerPlayer) {
    this.dismount(p);
    this.players.delete(p.id);
    this.clearMeetFlag(p.id);
    this.meetupFollowers.delete(p.id);
    this.io.to(this.room(p.area)).emit('roster', { remove: [p.id] });
    this.broadcastOnline();
  }

  info(p: ServerPlayer): PlayerInfo {
    if (!p.npc) return { id: p.id, name: p.name, avatar: p.avatar };
    return p.species ? { id: p.id, name: p.name, avatar: p.avatar, npc: true, species: p.species, variant: p.variant } : { id: p.id, name: p.name, avatar: p.avatar, npc: true };
  }

  rosterFor(area: string) {
    return [...this.players.values()].filter((p) => p.area === area && !p.disconnectedAt).map((p) => this.info(p));
  }

  broadcastOnline() {
    for (const p of this.players.values()) if (p.socketId) this.io.to(p.socketId).emit('online', this.activeCount);
  }

  // ---------------------------------------------------------------- movement

  /**
   * Validate a client-reported position. The client predicts movement for
   * responsiveness; the server checks speed, collisions and state and sends
   * a correction if anything is off.
   */
  handleMove(p: ServerPlayer, x: number, y: number, dir: Dir, moving: boolean, running = false) {
    if (p.passengerSeat !== undefined) return;
    if (p.finishConsumingAt) {
      if (Math.hypot(x - p.x, y - p.y) > 0.2) this.correct(p);
      return;
    }
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    if (!['down', 'up', 'left', 'right'].includes(dir)) return;
    const now = Date.now();
    const map = getArea(p.area)!;
    if (p.seat) {
      // Sitting players can only change facing; any move means they stood up.
      if (Math.hypot(x - p.x, y - p.y) > 2) this.standUp(p);
      else return;
    }
    // Distance budget: refills at 1.25x the allowed speed, capped to a short
    // burst, so network jitter is tolerated but sustained speed hacks are not.
    const dt = Math.min(1000, now - p.lastMoveAt) / 1000;
    const veh = p.vehicle ? this.vehicles.find((v) => v.id === p.vehicle) ?? null : null;
    const stamina = p.stamina ?? MAX_STAMINA;
    const sprint = !veh && running && stamina > 0;
    const speed = veh ? VEHICLES[veh.kind].speed : footSpeed(stamina, sprint);
    p.moveBudget = Math.min(speed * 0.6, p.moveBudget + speed * 1.25 * dt);
    const dist = Math.hypot(x - p.x, y - p.y);
    p.lastMoveAt = now;
    // Collision uses the body's real shape: feet for walkers, the vehicle's
    // box (and road-only rule for cars), plus parked cars as obstacles.
    const parked = p.area === 'campus' ? this.vehicles : [];
    const trapped = !veh && hitsParked(parked, p.x, p.y, FEET_W, FEET_H);
    const blocked = bodyBlocked(map, trapped ? [] : parked, veh?.kind ?? null, dir, x, y, veh?.id);
    if (dist > p.moveBudget + 1 || blocked) {
      this.correct(p);
      return;
    }
    p.moveBudget -= dist;
    if (dist > 0) p.lastPhysicalMoveAt = now;
    p.x = x;
    p.y = y;
    p.dir = dir;
    p.moving = moving;
    p.running = sprint && moving;
    if (!veh && dist > 0) p.stamina = Math.max(0, stamina - staminaCost(dist, sprint));
    p.lastMoveAt = now;
    if (veh) {
      veh.x = x;
      veh.y = y;
      veh.dir = dir;
      veh.lastUsed = now;
      if (dist > 0.05) veh.lastMoved = now;
      for (const id of veh.passengers) {
        const passenger = id ? this.players.get(id) : undefined;
        if (passenger) this.syncPassenger(passenger, veh);
      }
    }
    if (p.area === 'campus') this.dribble(p);
  }

  correct(p: ServerPlayer) {
    if (p.socketId) this.io.to(p.socketId).emit('correct', { x: p.x, y: p.y, area: p.area });
  }

  // ---------------------------------------------------------------- doors

  useDoor(p: ServerPlayer, doorId: string, socket: Sock) {
    if (p.finishConsumingAt) return { ok: false, error: 'Finish your food or drink first.' };
    const map = getArea(p.area)!;
    const door = findObject(map, doorId);
    if (!door) return { ok: false, error: 'No door here.' };
    if (p.vehicle) return { ok: false, error: 'Park your vehicle before going inside.' };
    let targetArea: string, tx: number, ty: number;
    let tdir: Dir = 'down';
    if (door.interact === 'door' && door.target) {
      const r = doorRect(door);
      if (distToObject(r, p.x, p.y) > INTERACT_RANGE + 6) return { ok: false, error: 'Move closer to the door.' };
      const inner = getArea(door.target);
      if (!inner) return { ok: false, error: 'This building is closed.' };
      targetArea = inner.id;
      tx = inner.spawn.x;
      ty = inner.spawn.y;
      tdir = 'up';
    } else if (door.interact === 'exit' && map.exit) {
      if (distToObject(door, p.x, p.y) > INTERACT_RANGE + 6) return { ok: false, error: 'Move closer to the exit.' };
      targetArea = map.exit.area;
      tx = map.exit.x;
      ty = map.exit.y;
      tdir = map.exit.dir ?? tdir;
    } else {
      return { ok: false, error: 'That is not a door.' };
    }
    this.standUp(p);
    socket.leave(this.room(p.area));
    this.io.to(this.room(p.area)).emit('roster', { remove: [p.id] });
    p.area = targetArea;
    const free = nearestFree(getArea(targetArea)!, tx, ty);
    p.x = free.x;
    p.y = free.y;
    p.dir = tdir;
    p.moving = false;
    p.lastMoveAt = Date.now();
    socket.join(this.room(p.area));
    this.snapshots.delete(p.area);
    socket.to(this.room(p.area)).emit('roster', { add: [this.info(p)] });
    return { ok: true, area: p.area, x: p.x, y: p.y, dir: p.dir, roster: this.rosterFor(p.area).filter((r) => r.id !== p.id) };
  }

  // ---------------------------------------------------------------- interactions

  private seatTaken(key: string) {
    for (const q of this.players.values()) if (q.seat === key) return true;
    return false;
  }

  standUp(p: ServerPlayer) {
    if (!p.seat) return;
    const [objId, idx] = p.seat.split('#');
    const obj = findObject(getArea(p.area)!, objId);
    const seat = obj?.seats?.[Number(idx)];
    if (seat) {
      p.x = seat.standX;
      p.y = seat.standY;
    }
    p.seat = null;
    p.lastPhysicalMoveAt = p.lastMoveAt = Date.now();
  }

  private syncPassenger(p: ServerPlayer, v: ServerVehicle) {
    const offset = passengerOffset(v.kind, v.dir, p.passengerSeat!);
    p.x = v.x + offset.x;
    p.y = v.y + offset.y;
    p.dir = v.dir;
    p.moving = false;
    p.running = false;
  }

  private isVehicleMoving(v: ServerVehicle) {
    return Date.now() - (v.lastMoved ?? 0) < 350;
  }

  dismount(p: ServerPlayer, force = true): boolean {
    if (!p.vehicle) return true;
    const v = this.vehicles.find((o) => o.id === p.vehicle);
    const passenger = p.passengerSeat !== undefined;
    if (v) {
      if (passenger && !force && this.isVehicleMoving(v)) return false;
      if (v.kind === 'car' || passenger) {
        const map = getArea(p.area)!;
        const spot = exitSpot(map, this.vehicles.map((o) => o === v ? { ...o, rider: null } : o), v);
        if (!spot && !force) return false;
        const safe = spot ?? nearestFree(map, v.x, v.y + 12);
        p.x = safe.x;
        p.y = safe.y;
      }
      if (!force) {
        const riders = passenger ? [p] : v.passengers.flatMap((id) => {
          const rider = id ? this.players.get(id) : undefined;
          return rider ? [rider] : [];
        });
        for (const rider of riders) {
          for (const finisher of this.missions.droppedOff(rider, v)) this.sendMissions(finisher, 'Mission complete: One More Seat');
        }
      }
      if (passenger) v.passengers[p.passengerSeat!] = null;
      else {
        v.rider = null;
        for (const id of v.passengers) {
          const rider = id ? this.players.get(id) : undefined;
          if (rider) this.dismount(rider);
        }
      }
      v.lastUsed = Date.now();
    }
    p.vehicle = null;
    p.passengerSeat = undefined;
    p.moving = false;
    p.running = false;
    p.lastPhysicalMoveAt = p.lastMoveAt = Date.now();
    p.moveBudget = 0;
    return true;
  }

  hold(p: ServerPlayer, icon: ItemIcon, ms = 8000) {
    if (p.finishConsumingAt) return;
    p.held = icon;
    p.heldConsumable = undefined;
    p.heldUntil = Date.now() + ms;
  }

  holdConsumable(p: ServerPlayer, item: Consumable) {
    if (p.finishConsumingAt) return;
    this.hold(p, item.icon, Infinity);
    p.heldConsumable = item;
  }

  consume(p: ServerPlayer, requiredVerb?: Consumable['verb']): InteractResponse {
    if (p.finishConsumingAt) return { ok: false, error: 'Finish your food or drink first.' };
    const item = p.heldConsumable;
    if (!item || (requiredVerb && item.verb !== requiredVerb)) return { ok: false, error: 'Pick up something to eat or drink first.' };
    if (p.vehicle) return { ok: false, error: `Get out of the vehicle to ${item.verb}.` };
    p.finishConsumingAt = Date.now() + CONSUME_DURATION_MS;
    p.moving = p.running = false;
    return { ok: true, x: p.x, y: p.y };
  }

  private finishConsuming(p: ServerPlayer, now: number) {
    if (!p.finishConsumingAt || now < p.finishConsumingAt) return;
    p.finishConsumingAt = undefined;
    const item = p.heldConsumable;
    if (!item) return;
    p.heldConsumable = undefined;
    p.held = null;
    const previous = p.stamina ?? MAX_STAMINA;
    p.stamina = Math.min(MAX_STAMINA, previous + consumableRecovery(item));
    p.lastMoveAt = now;
    const result = { id: p.id, name: item.name, restored: Math.ceil(p.stamina) - Math.ceil(previous) };
    this.io.to(this.room(p.area)).emit('consumed', { ...result, verb: item.verb });
    if (item.verb === 'eat') this.io.to(this.room(p.area)).emit('ate', result);
  }

  private recoverStamina(p: ServerPlayer, now: number, dt: number) {
    const stamina = p.stamina ?? MAX_STAMINA;
    if (p.npc || !p.socketId || p.vehicle || p.finishConsumingAt || stamina >= MAX_STAMINA) return;
    const restAt = (p.lastPhysicalMoveAt ?? 0) + REST_DELAY_MS;
    const elapsed = p.seat ? dt : Math.max(0, Math.min(dt, now - restAt));
    const rate = p.seat ? SEATED_STAMINA_PER_SECOND : STANDING_STAMINA_PER_SECOND;
    if (elapsed > 0) p.stamina = Math.min(MAX_STAMINA, stamina + elapsed * rate / 1000);
  }

  private withinTalkRange(p: ServerPlayer, npc: ServerPlayer) {
    return p.area === npc.area && !p.vehicle && !p.seat && !p.finishConsumingAt &&
      Math.hypot(npc.x - p.x, npc.y - p.y) <= INTERACT_RANGE + 9;
  }

  async askNpc(p: ServerPlayer, id: string, question: string): Promise<NpcAnswer> {
    const npc = this.players.get(id);
    if (!npc || !this.npcs.isShopGuide(npc)) return { ok: false, error: 'Talk to Sunita at Mother Dairy to ask a question.' };
    if (!this.withinTalkRange(p, npc)) return { ok: false, error: 'Move closer to Amul wali didi to ask.' };
    const distance = (shop: string) => {
      const object = this.campus.objects.find((candidate) => candidate.target === shop);
      return object ? distToObject(object, p.x, p.y) : Infinity;
    };
    const event = this.event && Date.now() < this.event.endsAt
      ? { title: this.event.title, where: this.event.where } : null;
    return answerShopQuestion(question, {
      area: getArea(p.area)!.name,
      stamina: Math.ceil(p.stamina ?? MAX_STAMINA),
      heldItem: p.heldConsumable,
      nearestShop: distance('safal') < distance('dairy') ? 'Safal' : 'Mother Dairy',
      event,
    });
  }

  interact(p: ServerPlayer, req: InteractRequest): InteractResponse {
    if (p.finishConsumingAt) return { ok: false, error: 'Finish your food or drink first.' };
    const map = getArea(p.area)!;

    // Shared vehicles live outside the static map.
    if (/^v\d+$/.test(req.objectId)) return this.vehicleInteract(p, req.objectId);
    if (req.objectId === 'ball') {
      this.kick(p);
      return { ok: true };
    }

    const npc = this.players.get(req.objectId);
    if (npc?.npc && npc.area === p.area) {
      if (npc.species) return this.animals.interact(p, npc);
      if (!this.withinTalkRange(p, npc)) {
        return { ok: false, error: 'Move closer to talk.' };
      }
      if (this.npcs.isShopGuide(npc)) {
        return { ok: true, dialogue: {
          name: 'Amul wali didi',
          text: 'Namaste, beta! I’m Sunita. Ask me what to eat, what’s on the menu, or what’s happening on campus.',
          questions: shopGuideMode,
        } };
      }
      return { ok: true, dialogue: this.showtime.talk(p, npc, req.action) ?? this.missions.talk(p, npc, req.action)
        ?? this.eventDirector.talk(this.event, p, npc, req.action) ?? this.npcs.dialogue(npc), showtime: this.showtime.status(p), journal: this.missions.status(p) };
    }

    const obj = findObject(map, req.objectId);
    if (!obj) return { ok: false, error: 'Nothing there.' };
    if (distToObject(obj, p.x, p.y) > INTERACT_RANGE + 8) return { ok: false, error: 'Too far away.' };

    if (obj.interact === 'mission' || obj.interact === 'egg' || req.action === 'mess-pin') {
      if (p.vehicle || p.seat) return { ok: false, error: 'Stand here on foot to interact.' };
      return this.missions.interact(p, obj, req.action) ?? { ok: false, error: 'Nothing to do here yet.' };
    }

    // Seating (benches, desks, tables, sofas, computers)
    if (obj.seats && (obj.interact === 'sit' || (obj.interact === 'computer' && req.action !== 'use'))) {
      if (p.vehicle) return { ok: false, error: 'Park your vehicle first.' };
      let best = -1,
        bestD = Infinity;
      obj.seats.forEach((s, i) => {
        if (req.seat !== undefined && req.seat !== i) return;
        if (this.seatTaken(`${obj.id}#${i}`)) return;
        const d = Math.hypot(s.x - p.x, s.y - p.y);
        if (d < bestD) {
          bestD = d;
          best = i;
        }
      });
      if (best < 0) return { ok: false, error: 'All seats are taken.' };
      const s = obj.seats[best];
      this.standUp(p);
      p.seat = `${obj.id}#${best}`;
      p.x = s.x;
      p.y = s.y;
      p.dir = s.dir;
      p.moving = false;
      const msg = obj.interact === 'computer' ? pick(COMPUTER_LINES) : undefined;
      return { ok: true, x: s.x, y: s.y, dir: s.dir, message: msg };
    }

    switch (obj.interact) {
      case 'donation': {
        const total = p.templeDonated ?? 0;
        const remaining = TEMPLE_OFFERING_BALANCE - total;
        if (!req.action) return { ok: true, donation: { total, remaining } };
        const amount = TEMPLE_DONATION_AMOUNTS.find((value) => String(value) === req.action);
        if (!amount) return { ok: false, error: 'Choose one of the displayed offerings.' };
        if (amount > remaining) return { ok: false, error: 'Your offering balance is too low.', donation: { total, remaining } };
        p.templeDonated = total + amount;
        return {
          ok: true,
          message: `Thank you for your ₹${amount} offering. Jai Mata Di.`,
          donation: { total: p.templeDonated, remaining: remaining - amount },
        };
      }
      case 'menu': {
        const menuId = obj.target ?? 'canteen';
        if (!req.action) return { ok: true };
        const item = findMenuItem(menuId, req.action);
        if (!item) return { ok: false, error: 'Not on the menu.' };
        const verb = item.verb;
        if (verb === 'smoke') this.hold(p, item.icon);
        else this.holdConsumable(p, { ...item, verb });
        this.action(p, `${verb === 'eat' ? 'grabs' : 'orders'} ${item.name}`);
        const tip = verb === 'smoke' ? '' : verb === 'eat' ? ' Eat it to restore stamina.' : ' Drink it to restore stamina.';
        return { ok: true, message: `You got ${item.name}${item.price ? ` for ₹${item.price}` : ''}.${tip}` };
      }
      case 'cooler':
        this.holdConsumable(p, { id: 'water', name: 'Cold Water', icon: 'water', verb: 'drink' });
        return { ok: true, message: 'Drink the cold water to restore stamina.' };
      case 'atm':
        return { ok: true, message: pick(ATM_LINES) };
      case 'bookshelf':
        return { ok: true, message: `You pull out: ${pick(BOOKS)}` };
      case 'read':
      case 'message':
        return { ok: true, message: obj.text ?? `${obj.name ?? 'It'} — nothing written here.` };
      case 'notice':
        return { ok: true };
      default:
        return { ok: false, error: 'Nothing happens.' };
    }
  }

  private vehicleInteract(p: ServerPlayer, id: string): InteractResponse {
    const v = this.vehicles.find((v) => v.id === id);
    if (!v || p.area !== 'campus') return { ok: false, error: 'Nothing to ride here.' };
    const name = VEHICLES[v.kind].name;
    if (p.vehicle === id) {
      const passenger = p.passengerSeat !== undefined;
      if (passenger && this.isVehicleMoving(v)) return { ok: false, error: 'Wait for the vehicle to stop.' };
      if (!this.dismount(p, false)) return { ok: false, error: 'No room to get out here — move a bit.' };
      return { ok: true, x: p.x, y: p.y, dir: p.dir, message: passenger ? `You get out of the ${name}.` : `You park the ${name}.` };
    }
    if (p.vehicle) return { ok: false, error: 'Park your current vehicle first.' };
    if (p.seat) return { ok: false, error: 'Stand up first.' };
    const b = vehicleBox(v.kind, v.dir);
    const reach = distToObject({ x: (v.x - b.w / 2) / TILE, y: (v.y - b.h) / TILE, w: b.w / TILE, h: b.h / TILE }, p.x, p.y);
    if (reach > 22) return { ok: false, error: 'Too far away.' };
    if (v.rider) {
      const seat = v.passengers.indexOf(null);
      if (seat < 0) return { ok: false, error: `No passenger seats available on this ${name}.` };
      if (this.isVehicleMoving(v)) return { ok: false, error: 'Wait for the vehicle to stop.' };
      v.passengers[seat] = p.id;
      p.vehicle = id;
      p.passengerSeat = seat;
      this.syncPassenger(p, v);
      this.missions.boarded(p, v);
      return { ok: true, x: p.x, y: p.y, dir: p.dir, passengerSeat: seat, message: 'Riding along. You can get out when the vehicle stops.' };
    }
    v.rider = p.id;
    v.lastUsed = Date.now();
    p.vehicle = id;
    p.x = v.x;
    p.y = v.y;
    p.dir = v.dir;
    p.moveBudget = 0;
    p.lastMoveAt = Date.now();
    const hint = v.kind === 'car' ? 'Engine on. Cars stay on roads.' : v.kind === 'scooter' ? 'Scooter started.' : 'Ring ring!';
    return { ok: true, x: v.x, y: v.y, dir: v.dir, message: hint };
  }

  honk(p: ServerPlayer) {
    const v = p.vehicle ? this.vehicles.find((v) => v.id === p.vehicle) : null;
    if (!v || v.rider !== p.id) return;
    this.io.to(this.room(p.area)).emit('honk', { id: p.id, kind: v.kind });
  }

  /** Return vehicles abandoned away from home once their spot is clear. */
  private returnVehicles(now: number) {
    for (const v of this.vehicles) {
      if (v.rider || now - v.lastUsed < VEHICLE_RETURN_MS) continue;
      if (Math.hypot(v.x - v.home.x, v.y - v.home.y) < 4 && v.dir === v.home.dir) continue;
      const others = this.vehicles.filter((o) => o.id !== v.id);
      const b = vehicleBox(v.kind, v.home.dir);
      if (hitsParked(others, v.home.x, v.home.y, b.w, b.h)) continue;
      let occupied = false;
      for (const q of this.players.values()) if (q.area === 'campus' && Math.abs(q.x - v.home.x) < b.w / 2 + 6 && q.y > v.home.y - b.h - 4 && q.y < v.home.y + 6) occupied = true;
      if (occupied) continue;
      v.x = v.home.x;
      v.y = v.home.y;
      v.dir = v.home.dir;
      v.lastUsed = now;
    }
  }

  // ---------------------------------------------------------------- football

  private dribble(p: ServerPlayer) {
    const dx = this.ball.x - p.x,
      dy = this.ball.y - (p.y - 3);
    const d = Math.hypot(dx, dy);
    if (d < 9 && d > 0.01) {
      const push = p.vehicle ? 160 : 90;
      this.ball.vx = (dx / d) * push;
      this.ball.vy = (dy / d) * push;
      this.lastKicker = { id: p.id, name: p.name };
    }
  }

  kick(p: ServerPlayer, aim?: { x: number; y: number }) {
    if (p.area !== 'campus') return;
    const dx = this.ball.x - p.x,
      dy = this.ball.y - (p.y - 3);
    const d = Math.hypot(dx, dy);
    if (d > 26) return;
    if (aim) {
      const ax = aim.x - this.ball.x, ay = aim.y - this.ball.y;
      const length = Math.hypot(ax, ay);
      if (!length) return;
      this.ball.vx = ax / length * 300;
      this.ball.vy = ay / length * 300;
      this.lastKicker = { id: p.id, name: p.name };
      return;
    }
    const dirV = { down: [0, 1], up: [0, -1], left: [-1, 0], right: [1, 0] }[p.dir];
    const nx = d > 0.01 ? dx / d : dirV[0],
      ny = d > 0.01 ? dy / d : dirV[1];
    this.ball.vx = (nx * 0.5 + dirV[0] * 0.5) * 300;
    this.ball.vy = (ny * 0.5 + dirV[1] * 0.5) * 300;
    this.lastKicker = { id: p.id, name: p.name };
  }

  stepBall(dt: number) {
    const f = this.campus.field!;
    const b = this.ball;
    if (Math.abs(b.vx) < 1 && Math.abs(b.vy) < 1) {
      b.vx = b.vy = 0;
      return;
    }
    const before = pitchLocal(f, b.x, b.y);
    const decay = Math.pow(0.35, dt);
    const next = pitchLocal(f, b.x + b.vx * dt, b.y + b.vy * dt);
    let alongSpeed = (b.vx * f.axisX + b.vy * f.axisY) * decay;
    let acrossSpeed = (b.vy * f.axisX - b.vx * f.axisY) * decay;
    const end = next.along < 0 ? -1 : 1;
    const line = end * f.halfLength;
    if (end * next.along >= f.halfLength && end * before.along < f.halfLength) {
      const t = (line - before.along) / (next.along - before.along);
      const acrossLine = before.across + (next.across - before.across) * t;
      if (Math.abs(acrossLine) <= f.goalHalfWidth - 3) {
        const side = end === 1 ? 1 : 0;
        if (this.lastKicker && this.players.get(this.lastKicker.id)?.npc === false) {
          this.score[side === 0 ? 1 : 0]++;
          const finisher = this.missions.goal(this.players.get(this.lastKicker.id));
          if (finisher) this.sendMissions(finisher, 'Mission complete: The Last Goal');
          this.io.to(this.room('campus')).emit('goal', { scorer: this.lastKicker.name, side, score: this.score });
        }
        this.lastKicker = null;
        Object.assign(b, { x: f.x, y: f.y, vx: 0, vy: 0 });
        return;
      }
    }
    if (Math.abs(next.along) >= f.halfLength) {
      next.along = end * (f.halfLength - 2);
      alongSpeed = -end * Math.abs(alongSpeed) * 0.6;
    }
    if (Math.abs(next.across) >= f.halfWidth - 4) {
      const side = Math.sign(next.across);
      next.across = side * (f.halfWidth - 4);
      acrossSpeed = -side * Math.abs(acrossSpeed) * 0.6;
    }
    Object.assign(b, pitchPoint(f, next.along, next.across), {
      vx: alongSpeed * f.axisX - acrossSpeed * f.axisY,
      vy: alongSpeed * f.axisY + acrossSpeed * f.axisX,
    });
  }

  // ---------------------------------------------------------------- social

  chat(p: ServerPlayer, raw: string, recipient?: ServerPlayer) {
    const text = sanitizeText(raw, CHAT_MAX_LEN);
    if (!text) return;
    if (p.npc) {
      this.say(p, text, undefined, recipient);
      return;
    }
    const msg: ChatMsg = { id: p.id, name: p.name, text, t: Date.now(), kind: 'chat' };
    // Proximity chat: only players in the same area and within range.
    const map = getArea(p.area)!;
    const radius = map.indoor ? Infinity : CHAT_RADIUS;
    for (const q of this.players.values()) {
      if (!q.socketId || q.area !== p.area || (recipient && q !== recipient)) continue;
      if (Math.hypot(q.x - p.x, q.y - p.y) <= radius) this.io.to(q.socketId).emit('chat', msg);
    }
    this.npcs.onChat(p, text);
    this.kalki.onChat(p, text);
  }

  /** Local speech bubble for NPCs and animal sounds. */
  say(p: ServerPlayer, text: string, sound?: Species, recipient?: ServerPlayer) {
    for (const q of this.players.values()) {
      if (!q.socketId || q.area !== p.area || (recipient && q !== recipient)) continue;
      if (Math.hypot(q.x - p.x, q.y - p.y) <= CHAT_RADIUS) this.io.to(q.socketId).emit('say', { id: p.id, text, sound });
    }
  }

  action(p: ServerPlayer, text: string) {
    const msg: ChatMsg = { id: p.id, name: p.name, text, t: Date.now(), kind: 'action' };
    for (const q of this.players.values()) {
      if (!q.socketId || q.area !== p.area) continue;
      if (Math.hypot(q.x - p.x, q.y - p.y) <= CHAT_RADIUS) this.io.to(q.socketId).emit('chat', msg);
    }
  }

  systemChat(area: string | null, text: string) {
    const msg: ChatMsg = { id: 'system', name: 'NSUT', text, t: Date.now(), kind: 'system' };
    if (area) this.io.to(this.room(area)).emit('chat', msg);
    else for (const p of this.players.values()) if (p.socketId) this.io.to(p.socketId).emit('chat', msg);
  }

  emote(p: ServerPlayer, e: Emote, recipient?: ServerPlayer) {
    const room = recipient ? recipient.socketId : this.room(p.area);
    if (room) this.io.to(room).emit('emote', { id: p.id, emote: e });
  }

  // ---------------------------------------------------------------- environment

  private scheduleWeather() {
    this.nextWeatherAt = Date.now() + (3 + Math.random() * 4) * 60_000;
  }

  setWorld(hour?: number, weather?: Weather) {
    const now = Date.now();
    const cur = ((this.world.hour + (now - this.world.at) * this.world.rate) % 24 + 24) % 24;
    this.world = { hour: hour ?? cur, rate: HOUR_RATE, at: now, weather: weather ?? this.world.weather };
    this.io.to(this.allRooms()).emit('world', this.world);
  }

  private allRooms() {
    return [...new Set([...this.players.values()].map((p) => this.room(p.area)))];
  }

  private rollWeather(): Weather {
    // Markov-ish transitions: weather drifts gradually.
    const w = this.world.weather;
    const r = Math.random();
    const next: Record<Weather, [Weather, number][]> = {
      sunny: [['sunny', 0.55], ['cloudy', 0.4], ['rain', 0.05]],
      cloudy: [['sunny', 0.4], ['cloudy', 0.25], ['rain', 0.3], ['storm', 0.05]],
      rain: [['cloudy', 0.45], ['rain', 0.3], ['storm', 0.2], ['sunny', 0.05]],
      storm: [['rain', 0.6], ['cloudy', 0.4]],
    };
    let acc = 0;
    for (const [n, p] of next[w]) {
      acc += p;
      if (r < acc) return n;
    }
    return 'sunny';
  }

  private rollEvent() {
    const options = CAMPUS_EVENTS.filter((e) => LANDMARKS[e.anchor]);
    if (!options.length) return;
    this.startEvent(pick(options));
  }

  progressFor(p: ServerPlayer) {
    return { ...this.missions.snapshot(p), showtime: this.showtime.snapshot(p) };
  }

  sendMissions(p: ServerPlayer, message?: string) {
    if (!p.socketId) return;
    this.io.to(p.socketId).emit('missions', this.missions.status(p), message);
    if (message) this.io.to(p.socketId).emit('progress', this.progressFor(p));
  }

  eventActivity(p: ServerPlayer, endsAt: number, action: string | null): InteractResponse {
    const event = this.event;
    if (!event || event.endsAt !== endsAt || Date.now() >= event.endsAt) return { ok: false, error: 'This event has ended.' };
    if (p.area !== (event.area ?? 'campus')) return { ok: false, error: 'Go inside the event venue to join.' };
    if (p.area === 'campus') {
      const field = this.campus.field!;
      const spot = pitchLocal(field, p.x, p.y);
      const nearby = event.id === 'football'
        ? Math.abs(spot.along) <= field.halfLength + TILE && Math.abs(spot.across) <= field.halfWidth + TILE
        : Math.hypot(p.x - event.x * TILE, p.y - event.y * TILE) <= 10 * TILE;
      if (!nearby) return { ok: false, error: 'Move closer to the event marker.' };
    }
    if (p.vehicle) return { ok: false, error: 'Park your vehicle to join.' };
    return { ok: true, dialogue: this.eventDirector.activity(event, p, action) };
  }

  private updateMissionDestinations() {
    for (const p of this.players.values()) if (p.socketId) this.sendMissions(p);
  }

  private startEvent(def: (typeof CAMPUS_EVENTS)[number]) {
    this.endEvent();
    const at = LANDMARKS[def.anchor];
    this.event = { id: def.id, title: def.title, where: def.where, x: Math.round(at.x), y: Math.round(at.y), endsAt: Date.now() + 3 * 60_000 };
    const cast = this.eventDirector.start(this.event);
    const host = cast[0];
    if (host && host.area !== 'campus') {
      const entrance = this.campusLocation(host);
      Object.assign(this.event, { area: host.area, x: entrance.x / TILE, y: entrance.y / TILE });
    }
    if (host && this.event.id !== 'football') Object.assign(this.event, { localX: host.x, localY: host.y });
    if (cast.length) this.io.to(this.room(cast[0].area)).emit('roster', { add: cast.map((p) => this.info(p)) });
    this.io.to(this.allRooms()).emit('event', this.event);
    this.updateMissionDestinations();
    this.systemChat(null, `Campus event: ${def.title} at ${def.where}! (marked on your mini-map)`);
  }

  private endEvent() {
    if (!this.event) return;
    const cast = this.eventDirector.stop();
    for (const actor of cast) this.players.delete(actor.id);
    if (cast.length) this.io.to(this.room(cast[0].area)).emit('roster', { remove: cast.map((p) => p.id) });
    this.event = null;
    this.io.to(this.allRooms()).emit('event', null);
    this.updateMissionDestinations();
    this.nextEventAt = Date.now() + 60_000 + Math.random() * 60_000;
  }

  // ---------------------------------------------------------------- tick

  private voicePeers(p: ServerPlayer) {
    return [...this.players.values()].filter((q) =>
      q !== p && q.voiceEnabled && q.socketId && p.area === q.area &&
      ((p.vehicle && p.vehicle === q.vehicle) || Math.hypot(p.x - q.x, p.y - q.y) <= VOICE_RANGE_TILES * TILE),
    );
  }

  relayVoice(p: ServerPlayer, frame: Buffer) {
    if (!p.voiceEnabled) return;
    let compact = p.voiceCodec === 'mulaw' ? frame : undefined;
    let pcm = p.voiceCodec === 'mulaw' ? undefined : frame;
    let compactText: string | undefined;
    let pcmText: string | undefined;
    for (const peer of this.voicePeers(p)) {
      const socket = this.io.sockets.sockets.get(peer.socketId!);
      if (!socket) continue;
      // An HTTP poll can deliver several frames together. Let the next
      // transport flush carry a small burst without buffering stale speech.
      const queued = queuedVoiceFrames.get(socket) ?? 0;
      if (queued >= MAX_QUEUED_VOICE_FRAMES) continue;
      let payload: Buffer | string;
      if (peer.voiceCodec === 'mulaw') {
        if (!compact && pcm) {
          const samples = new Int16Array(pcm.length / 2);
          for (let i = 0; i < samples.length; i++) samples[i] = pcm.readInt16LE(i * 2);
          compact = Buffer.from(encodeVoice(samples));
        }
        if (!compact) continue;
        payload = peer.voiceFormat === 'base64' ? (compactText ??= compact.toString('base64')) : compact;
      } else {
        pcm ??= Buffer.from(decodeVoice(compact!).buffer);
        payload = peer.voiceFormat === 'base64' ? (pcmText ??= pcm.toString('base64')) : pcm;
      }
      if (!queued) socket.conn.once('flush', () => queuedVoiceFrames.delete(socket));
      queuedVoiceFrames.set(socket, queued + 1);
      socket.emit('voiceFrame', p.id, payload);
    }
  }

  private updateVoicePeers() {
    for (const p of this.players.values()) {
      if (!p.voiceEnabled || !p.socketId) continue;
      const peers = this.voicePeers(p).map(({ id, name }) => ({ id, name }));
      const key = JSON.stringify(peers);
      if (key === p.voicePeerKey) continue;
      p.voicePeerKey = key;
      this.io.to(p.socketId).emit('voicePeers', peers);
    }
  }

  /** Runs at SNAPSHOT_HZ. */
  tick() {
    const now = Date.now();
    const dt = Math.min(250, now - this.lastTick);
    this.lastTick = now;
    if (this.event && now >= this.event.endsAt) this.endEvent();
    const viewers = new Map<string, ServerPlayer[]>();
    for (const p of this.players.values()) {
      if (p.npc || !p.socketId || p.disconnectedAt) continue;
      const group = viewers.get(p.area);
      if (group) group.push(p);
      else viewers.set(p.area, [p]);
    }
    const nearViewer = (p: ServerPlayer) => viewers.get(p.area)?.some((viewer) =>
      Math.abs(p.x - viewer.x) <= NEARBY_ACTOR_RANGE && Math.abs(p.y - viewer.y) <= NEARBY_ACTOR_RANGE) ?? false;
    if (!this.event && now > this.nextEventAt && viewers.size) this.rollEvent();

    if (viewers.size) {
      this.npcs.tick(dt, now, nearViewer);
      this.eventDirector.tick(dt, now);
      if (viewers.has('campus')) this.animals.tick(dt, now, nearViewer);
      this.kalki.tick(dt, now);
    }
    // Expire held items
    for (const p of this.players.values()) {
      this.recoverStamina(p, now, dt);
      this.finishConsuming(p, now);
      if (p.held && now > p.heldUntil) p.held = null;
    }
    // Drop ghost sessions after the grace window
    for (const p of [...this.players.values()]) if (p.disconnectedAt && now - p.disconnectedAt > RECONNECT_GRACE_MS) this.removePlayer(p);
    this.returnVehicles(now);
    // Weather / events
    if (now > this.nextWeatherAt) {
      this.scheduleWeather();
      const w = this.rollWeather();
      if (w !== this.world.weather) this.setWorld(undefined, w);
    }
    this.updateVoicePeers();

    if (now >= this.nextMapUpdate) {
      this.nextMapUpdate = now + 1000;
      this.broadcastMap();
    }

    // Skip areas without listeners and keep one delta baseline per area.
    for (const area of this.snapshots.keys()) if (!viewers.has(area)) this.snapshots.delete(area);
    const byArea = new Map<string, PlayerState[]>();
    for (const p of this.players.values()) {
      if (p.disconnectedAt || !viewers.has(p.area)) continue;
      const last = this.snapshots.get(p.area);
      // Send distant NPCs in a slower rollup. Human movement and nearby NPCs keep the regular cadence.
      if (p.npc && p.area === 'campus' && last && now - last.fullAt < 5000 &&
        now - last.distantAt < DISTANT_ACTOR_UPDATE_MS && !nearViewer(p)) continue;
      const list = byArea.get(p.area) ?? [];
      list.push({ id: p.id, x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10, dir: p.dir, moving: p.moving, seat: p.seat, vehicle: p.vehicle, passengerSeat: p.passengerSeat, held: p.held,
        stamina: p.npc ? undefined : Math.ceil(p.stamina ?? MAX_STAMINA),
        consumable: p.heldConsumable && { name: p.heldConsumable.name, verb: p.heldConsumable.verb },
        consuming: p.finishConsumingAt ? true : undefined,
        foodName: p.heldConsumable?.verb === 'eat' ? p.heldConsumable.name : undefined,
        eating: p.heldConsumable?.verb === 'eat' && p.finishConsumingAt ? true : undefined, running: p.running || undefined, pose: p.pose ?? undefined });
      byArea.set(p.area, list);
    }
    for (const [area, players] of byArea) {
      const vehicles = area === 'campus' ? this.vehicles.map((v) => ({
        id: v.id, kind: v.kind, style: v.style, x: Math.round(v.x * 10) / 10, y: Math.round(v.y * 10) / 10,
        rider: v.rider, dir: v.dir, passengers: v.passengers, moving: this.isVehicleMoving(v),
      })) : [];
      const ball = area === 'campus' ? this.ball : null;
      const score = area === 'campus' ? this.score : undefined;
      const last = this.snapshots.get(area);
      const deltas = viewers.get(area)!.every((player) => player.snapshotDeltas === true);
      const full = !deltas || !last || now - last.fullAt >= 5000;
      const distantAt = full || now - last!.distantAt >= DISTANT_ACTOR_UPDATE_MS ? now : last!.distantAt;
      const packet: Snapshot = { t: now, area, players, vehicles, ball, score };
      if (deltas) {
        const playerState = !full && last ? last.players : new Map<string, string>();
        const changedPlayers = players.filter((p) => {
          const state = JSON.stringify(p);
          if (!full && playerState.get(p.id) === state) return false;
          playerState.set(p.id, state);
          return true;
        });
        const vehicleState = new Map(vehicles.map((v) => [v.id, JSON.stringify(v)]));
        const ballState = JSON.stringify(ball);
        const scoreState = JSON.stringify(score ?? null);
        this.snapshots.set(area, { fullAt: full ? now : last!.fullAt, distantAt, players: playerState, vehicles: vehicleState, ball: ballState, score: scoreState });
        if (!full && last) {
          packet.delta = true;
          packet.players = changedPlayers;
          packet.vehicles = vehicles.filter((v) => vehicleState.get(v.id) !== last.vehicles.get(v.id));
          if (ballState === last.ball) packet.ball = null;
          if (scoreState === last.score) packet.score = undefined;
          if (!packet.players.length && !packet.vehicles.length && !packet.ball && !packet.score) continue;
        }
      } else {
        this.snapshots.delete(area);
      }
      this.io.to(this.room(area)).emit('snapshot', packet);
    }
  }
}

export function sanitizeText(raw: unknown, max: number) {
  if (typeof raw !== 'string') return '';
  // Strip control characters and collapse whitespace.
  return raw.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e]/g, '').replace(/\s+/g, ' ').trim().slice(0, max);
}

export { WEATHERS, TILE };
