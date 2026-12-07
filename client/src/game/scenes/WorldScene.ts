import Phaser from 'phaser';
import {
  VEHICLES,
  EMOTES,
  INTERP_DELAY_MS,
  NET_SEND_HZ,
  TILE,
  MAX_STAMINA,
  footSpeed,
  getArea,
  hourAt,
  moveBody,
  type AreaMap,
  type BallState,
  type ChatMsg,
  type VehicleState,
  type Dir,
  type JoinResponse,
  type PlayerInfo,
  type PlayerState,
  type Snapshot,
  type WorldState,
} from '@nsut/shared';
import type { NetClient } from '../../net/NetClient';
import { bus, touchInput } from '../../state/bus';
import { isTouchDevice } from '../../ui/mobile';
import { pushChat, store, toast } from '../../state/store';
import { Character } from '../entities/Character';
import { AreaView, DEPTH_OVERHEAD } from '../systems/AreaView';
import { AudioManager } from '../systems/Audio';
import { CameraRig } from '../systems/CameraRig';
import { Interactions, type Target } from '../systems/Interactions';
import { Lighting } from '../systems/Lighting';
import { WeatherFX } from '../systems/Weather';
import { ensureBaseTextures, ensureVehicleTexture } from '../textures';
import { vehicleSprite } from '../art/vehicles';
import type { LightSource } from '../systems/AreaView';

interface Remote {
  char: Character;
  buf: (PlayerState & { at: number })[];
}

type KeyMap = Record<'up' | 'down' | 'left' | 'right' | 'w' | 'a' | 's' | 'd' | 'e' | 'f' | 'h' | 'shift', Phaser.Input.Keyboard.Key>;

export class WorldScene extends Phaser.Scene {
  private net!: NetClient;
  private audio!: AudioManager;
  private rig!: CameraRig;
  private lighting!: Lighting;
  private weather!: WeatherFX;
  private interactions!: Interactions;
  private keys!: KeyMap;
  private pendingConsume = false;
  private emoteKeys: Phaser.Input.Keyboard.Key[] = [];

  private view: AreaView | null = null;
  private map: AreaMap | null = null;
  private me: Character | null = null;
  private remotes = new Map<string, Remote>();
  private infos = new Map<string, PlayerInfo>();
  private vehicleImgs = new Map<string, Phaser.GameObjects.Image>();
  private vehicles: VehicleState[] = [];
  /** Current velocity (px/s) — vehicles accelerate, walking is instant. */
  private vel = { x: 0, y: 0 };
  private ballImg: Phaser.GameObjects.Image | null = null;
  private ballShadow: Phaser.GameObjects.Image | null = null;
  private ball: BallState | null = null;
  private ballPrev: { x: number; y: number; at: number } | null = null;
  private ballNext: { x: number; y: number; at: number } | null = null;
  private eventMarker: Phaser.GameObjects.Image | null = null;

  private world: WorldState | null = null;
  private seq = 0;
  private lastSend = 0;
  private lastSent = { x: 0, y: 0, dir: 'down' as Dir, moving: false };
  private sitting = false;
  private riding: string | null = null;
  private passengerSeat?: number;
  private pendingVehicle = false;
  private transitioning = false;
  private stepTimer = 0;
  private uiTimer = 0;
  private offs: (() => void)[] = [];

  constructor() {
    super('world');
  }

  create() {
    this.net = this.registry.get('net');
    this.audio = this.registry.get('audio');
    ensureBaseTextures(this);
    this.cameras.main.setBackgroundColor('#1a1620');
    this.rig = new CameraRig(this.cameras.main);
    this.rig.autoZoom(store.get().settings.zoom);
    this.lighting = new Lighting(this);
    this.weather = new WeatherFX(this, () => this.lighting.lightning());
    this.weather.onThunder = () => this.audio.thunder();
    this.interactions = new Interactions(this);

    const kb = this.input.keyboard!;
    const K = Phaser.Input.Keyboard.KeyCodes;
    const add = (code: number) => kb.addKey(code, false);
    this.keys = { up: add(K.UP), down: add(K.DOWN), left: add(K.LEFT), right: add(K.RIGHT), w: add(K.W), a: add(K.A), s: add(K.S), d: add(K.D), e: add(K.E), f: add(K.F), h: add(K.H), shift: add(K.SHIFT) };
    this.emoteKeys = [K.ONE, K.TWO, K.THREE, K.FOUR, K.FIVE, K.SIX, K.SEVEN, K.EIGHT, K.NINE].map(add);

    this.scale.on('resize', () => {
      this.rig.autoZoom(store.get().settings.zoom);
      if (this.me) this.rig.snap(this.me.x, this.me.y);
    });

    this.wireNet();
    this.wireBus();
    this.events.once('shutdown', () => this.teardown());

    this.net.onJoined = (res, resumed) => this.onJoined(res, resumed);
    this.net.connect();
  }

  // ------------------------------------------------------------------ networking

  private wireNet() {
    const s = this.net.socket;
    s.on('snapshot', (snap) => this.onSnapshot(snap));
    s.on('roster', (r) => {
      for (const p of r.add ?? []) this.addRemote(p);
      for (const id of r.remove ?? []) this.removeRemote(id);
    });
    s.on('correct', (p) => {
      if (!this.me || p.area !== store.get().area) return;
      this.me.setPosition(p.x, p.y);
      this.vel = { x: 0, y: 0 };
      this.lastSent.x = p.x;
      this.lastSent.y = p.y;
    });
    s.on('missions', (journal, message) => {
      store.set({ journal });
      if (message) toast(message);
    });
    s.on('chat', (m) => this.onChat(m));
    s.on('emote', ({ id, emote }) => {
      const c = id === store.get().selfId ? this.me : this.remotes.get(id)?.char;
      if (c && (!c.npc || !c.speakingNow)) {
        c.emote(emote);
        this.audio.pop();
      }
    });
    s.on('world', (w) => this.setWorld(w));
    s.on('notices', (n) => store.set({ notices: n }));
    s.on('event', (e) => {
      store.set((state) => ({
        event: e,
        trackedEvent: e?.endsAt === state.trackedEvent ? state.trackedEvent : null,
      }));
      this.updateEventMarker();
    });
    s.on('online', (n) => store.set({ online: n }));
    s.on('honk', ({ id, kind }) => {
      if (id === store.get().selfId) return; // already played locally
      const c = this.remotes.get(id)?.char;
      if (!c || !this.me) return;
      const d = Math.hypot(c.x - this.me.x, c.y - this.me.y);
      if (d < 20 * TILE) this.audio.horn(kind, 1 - d / (20 * TILE));
    });
    s.on('say', ({ id, text, sound }) => {
      const c = this.remotes.get(id)?.char;
      if (!c || !this.me) return;
      const d = Math.hypot(c.x - this.me.x, c.y - this.me.y);
      const someoneIsSpeaking = this.me.speakingNow || [...this.remotes.values()].some(({ char }) => char !== c && char.speakingNow);
      if (d <= 12 * TILE && !someoneIsSpeaking) c.say(text);
      if (sound) this.audio.animal(sound, Math.max(0, 1 - d / (16 * TILE)));
    });
    s.on('consumed', ({ id, name, verb, restored }) => {
      if (id !== store.get().selfId) return;
      if (verb === 'drink') this.audio.slurp();
      else this.audio.pop();
      const action = verb === 'drink' ? 'Drank' : 'Ate';
      toast(restored > 0 ? `${action} ${name}. +${restored} stamina.` : `${action} ${name}. Stamina is full.`);
    });
    s.on('goal', (g) => {
      store.set({ score: g.score });
      if (g.scorer) toast(`${g.scorer} scored! ${g.score[0]} – ${g.score[1]}`);
    });
  }

  private wireBus() {
    this.offs.push(
      bus.on('interact', () => this.tryInteract()),
      bus.on('consume', () => this.tryConsume()),
      bus.on('honk', () => this.tryHonk()),
      bus.on('voiceActivity', (id) => this.remotes.get(id)?.char.speaking()),
      bus.on('emote', (e) => this.net.socket.emit('emote', e)),
      bus.on('chat', (text) => this.sendChat(text)),
      bus.on('order', ({ objectId, itemId }) => {
        this.net.socket.emit('interact', { objectId, action: itemId }, (res) => {
          if (res.ok) {
            this.audio.blip();
            if (res.message) toast(res.message);
          } else if (res.error) toast(res.error);
        });
        store.set({ panel: null });
      }),
      bus.on('postNotice', (text) =>
        this.net.socket.emit('postNotice', text, (res) => {
          if (res.ok) toast('Notice pinned to the board!');
          else toast(res.error ?? 'Could not post.');
        }),
      ),
      bus.on('profile', () => {
        const { profile } = store.get();
        this.me?.setAvatar(profile.avatar);
        this.net.socket.emit('profile', { name: profile.name, avatar: profile.avatar });
      }),
      bus.on('setWorld', (p) => this.net.socket.emit('setWorld', p)),
      bus.on('settings', () => {
        const st = store.get().settings;
        this.rig.autoZoom(st.zoom);
        if (this.me) this.rig.snap(this.me.x, this.me.y);
        this.me?.showName(st.showNames);
        for (const r of this.remotes.values()) r.char.showName(st.showNames && !r.char.npc);
        this.audio.setVolume(st.volume);
        this.audio.setAmbience(st.ambience);
      }),
    );
  }

  private onJoined(res: JoinResponse, resumed: boolean) {
    if (res.world) this.setWorld(res.world);
    store.set((state) => ({
      notices: res.notices ?? [], event: res.event ?? null, showtime: res.showtime ?? null, journal: res.journal ?? null,
      trackedEvent: res.event?.endsAt === state.trackedEvent ? state.trackedEvent : null,
    }));
    const { profile } = store.get();
    if (res.name && res.name !== profile.name) store.set({ profile: { ...profile, name: res.name } });
    this.loadArea(res.area ?? 'campus', res.x!, res.y!, res.dir ?? 'down', res.roster ?? []);
    if (!resumed) {
      pushChat({ id: 'system', name: 'NSUT', text: `Welcome to NSUT World, ${res.name}! You're in ${res.instance}.`, t: Date.now(), kind: 'system' });
    }
  }

  private setWorld(w: WorldState) {
    // Convert the server's epoch to local time once to tolerate clock skew.
    this.world = { ...w, at: Date.now() };
    store.set({ world: this.world });
  }

  private onSnapshot(snap: Snapshot) {
    if (snap.area && snap.area !== this.map?.id) return;
    const score = store.get().score;
    if (snap.score && (score[0] !== snap.score[0] || score[1] !== snap.score[1])) store.set({ score: snap.score });
    const now = performance.now();
    const selfId = store.get().selfId;
    for (const p of snap.players) {
      if (p.id === selfId) {
        this.reconcileSelf(p);
        continue;
      }
      const r = this.remotes.get(p.id);
      if (!r) continue;
      const previous = r.buf.at(-1);
      if (previous && now - previous.at > 300) r.buf = [{ ...previous, at: now - 80 }];
      r.buf.push({ ...p, at: now });
      if (r.buf.length > 30) r.buf.shift();
    }
    // Keep our own vehicle where we predict it, take everything else from the server.
    const mine = this.passengerSeat === undefined ? this.riding : null;
    if (!snap.delta || snap.vehicles.length) {
      const incoming = snap.vehicles.map((v) => (v.id === mine && this.me ? { ...v, x: this.me.x, y: this.me.y, dir: this.me.dir } : v));
      if (snap.delta) {
        const vehicles = new Map(this.vehicles.map((v) => [v.id, v]));
        for (const vehicle of incoming) vehicles.set(vehicle.id, vehicle);
        this.vehicles = [...vehicles.values()];
      } else {
        this.vehicles = incoming;
      }
      this.syncVehicles();
    }
    if (snap.ball) {
      const previous = this.ballNext;
      this.ballPrev = previous && now - previous.at < 300 ? previous
        : { x: previous?.x ?? snap.ball.x, y: previous?.y ?? snap.ball.y, at: now - 80 };
      this.ballNext = { x: snap.ball.x, y: snap.ball.y, at: now };
      this.ball = snap.ball;
    }
  }

  /** Server is authoritative for seat / cycle / held state. */
  private reconcileSelf(p: PlayerState) {
    if (!this.me) return;
    this.me.setHeld(p.held);
    this.me.consuming = !!(p.consuming ?? p.eating);
    const stamina = p.stamina ?? MAX_STAMINA;
    const consumable = p.consumable ?? (p.foodName ? { name: p.foodName, verb: 'eat' as const } : null);
    const previous = store.get();
    if (stamina !== previous.stamina || consumable?.name !== previous.consumable?.name ||
      consumable?.verb !== previous.consumable?.verb || this.me.consuming !== previous.consuming) {
      store.set({ stamina, consumable, consuming: this.me.consuming });
    }
    if (!!p.seat !== this.sitting) {
      if (!p.seat && this.sitting) {
        this.sitting = false;
        this.me.setPosition(p.x, p.y);
      }
    }
    if (this.pendingVehicle) return;
    if (p.passengerSeat !== undefined) {
      this.me.setPosition(p.x, p.y);
      const ride = this.vehicleInfo(p.vehicle);
      this.me.setState(p.dir, false, true, null, ride ? { kind: ride.kind, seat: p.passengerSeat } : undefined);
    }
    this.passengerSeat = p.passengerSeat;
    if (p.vehicle !== this.riding) {
      // Server dismounted us (e.g. after a reconnect).
      this.riding = p.vehicle;
      this.vel = { x: 0, y: 0 };
      if (!p.vehicle) this.me.setPosition(p.x, p.y);
    }
  }

  private addRemote(info: PlayerInfo) {
    if (info.id === store.get().selfId) return;
    this.infos.set(info.id, info);
    const existing = this.remotes.get(info.id);
    if (existing) {
      existing.char.setAvatar(info.avatar);
      existing.char.setName(info.name);
      return;
    }
    if (!this.map) return;
    const c = new Character(this, -100, -100, info.avatar, info.name, false, !!info.npc, info.species ?? null, info.variant ?? 0);
    c.showName(!info.npc && store.get().settings.showNames);
    c.root.setVisible(false);
    this.remotes.set(info.id, { char: c, buf: [] });
  }

  private removeRemote(id: string) {
    const r = this.remotes.get(id);
    if (!r) return;
    const img = r.char.root;
    this.tweens.add({ targets: img, alpha: 0, duration: 250, onComplete: () => r.char.destroy() });
    this.remotes.delete(id);
  }

  private onChat(m: ChatMsg) {
    if (m.kind !== 'chat') return;
    pushChat(m);
    const c = m.id === store.get().selfId ? this.me : this.remotes.get(m.id)?.char;
    if (c) {
      for (const { char } of this.remotes.values()) if (char.npc && char.speakingNow) char.clearSpeech();
      c.say(m.text);
    }
    if (m.id !== store.get().selfId) this.audio.blip();
  }

  private sendChat(text: string) {
    const t = text.trim();
    if (!t) return;
    if (t.startsWith('/')) {
      const [cmd, arg] = t.slice(1).split(/\s+/);
      if (cmd === 'time' && arg) bus.emit('setWorld', { hour: Number(arg) });
      else if (cmd === 'weather' && arg) bus.emit('setWorld', { weather: arg });
      else if (cmd === 'emote' && arg && (EMOTES as readonly string[]).includes(arg)) bus.emit('emote', arg as (typeof EMOTES)[number]);
      else toast('Commands: /time <0-23>, /weather sunny|cloudy|rain|storm, /emote <name>. Hold Shift to run.');
      return;
    }
    this.net.socket.emit('chat', t);
  }

  // ------------------------------------------------------------------ areas

  private loadArea(areaId: string, x: number, y: number, dir: Dir, roster: PlayerInfo[]) {
    const map = getArea(areaId);
    if (!map) {
      toast(`Unknown area "${areaId}"`);
      return;
    }
    for (const r of this.remotes.values()) r.char.destroy();
    this.remotes.clear();
    this.infos.clear();
    for (const img of this.vehicleImgs.values()) img.destroy();
    this.vehicleImgs.clear();
    this.vehicles = [];
    this.vel = { x: 0, y: 0 };
    this.ballImg?.destroy();
    this.ballShadow?.destroy();
    this.ballImg = this.ballShadow = null;
    this.ball = this.ballNext = this.ballPrev = null;
    this.view?.destroy();

    this.map = map;
    this.view = new AreaView(this, map);
    this.rig.setBounds(this.view.widthPx, this.view.heightPx);
    this.weather.setWorldSize(this.view.widthPx, this.view.heightPx);

    const { profile, settings } = store.get();
    if (!this.me) this.me = new Character(this, x, y, profile.avatar, profile.name, true);
    else {
      this.me.setPosition(x, y);
      this.me.setName(profile.name);
    }
    this.me.showName(settings.showNames);
    this.sitting = false;
    this.riding = null;
    this.passengerSeat = undefined;
    this.pendingVehicle = false;
    this.me.setState(dir, false, false, null);
    this.me.sync();
    this.lastSent = { x, y, dir, moving: false };
    for (const info of roster) this.addRemote(info);
    if (areaId === 'campus') {
      this.ballShadow = this.add.image(0, 0, 'fx_shadow').setScale(0.6);
      this.ballImg = this.add.image(0, 0, 'fx_ball');
    }
    this.updateEventMarker();
    this.rig.snap(x, y);
    store.set({ area: areaId, areaName: map.name, driverVehicle: null, passenger: false, prompt: null, self: { x, y }, sitting: false, panel: null, banner: map.name });
    this.time.delayedCall(2600, () => store.get().banner === map.name && store.set({ banner: null }));
  }

  private updateEventMarker() {
    this.eventMarker?.destroy();
    this.eventMarker = null;
    const e = store.get().event;
    if (!e || !this.map) return;
    const outdoors = this.map.id === 'campus';
    if (!outdoors && (this.map.id !== e.area || e.localX === undefined || e.localY === undefined)) return;
    const x = outdoors ? e.x * TILE : e.localX!;
    const y = outdoors ? e.y * TILE : e.localY! - 24;
    this.eventMarker = this.add.image(x, y - 10, 'fx_event').setDepth(DEPTH_OVERHEAD + 10);
    this.tweens.add({ targets: this.eventMarker, y: y - 16, yoyo: true, repeat: -1, duration: 600, ease: 'Sine.InOut' });
  }

  /** Parked vehicles are standalone images; ridden ones are drawn by their rider. */
  private syncVehicles() {
    if (!this.map || this.map.id !== 'campus') return;
    const seen = new Set<string>();
    for (const v of this.vehicles) {
      seen.add(v.id);
      let img = this.vehicleImgs.get(v.id);
      if (!img) {
        img = this.add.image(v.x, v.y, '__DEFAULT').setOrigin(0.5, 1);
        this.vehicleImgs.set(v.id, img);
      }
      img.setVisible(!v.rider);
      if (!v.rider) {
        const spr = vehicleSprite(v.kind, v.style, v.dir);
        ensureVehicleTexture(this, spr.key);
        img.setTexture(spr.key).setFlip(spr.flipX, spr.flipY);
        img.setPosition(Math.round(v.x), Math.round(v.y + spr.dy)).setDepth(v.y);
      }
    }
    for (const [id, img] of this.vehicleImgs) if (!seen.has(id)) img.destroy(), this.vehicleImgs.delete(id);
  }

  private vehicleInfo(id: string | null) {
    if (!id) return null;
    const v = this.vehicles.find((o) => o.id === id);
    return v ? { kind: v.kind, style: v.style } : null;
  }

  // ------------------------------------------------------------------ interactions

  private tryHonk() {
    if (!this.riding || this.passengerSeat !== undefined || this.pendingVehicle || this.transitioning) return;
    this.net.socket.emit('honk');
    this.audio.horn(this.vehicleInfo(this.riding)?.kind ?? 'car', 1);
  }

  private tryConsume() {
    const state = store.get();
    if (!this.me || this.transitioning || this.pendingConsume || this.pendingVehicle || this.riding ||
      !state.consumable || state.consuming || state.chatFocused || state.panel || state.escMenu || state.bigMap) return;
    this.pendingConsume = true;
    this.net.socket.timeout(5000).emit('consume', (err, res) => {
      this.pendingConsume = false;
      if (!this.me?.root.active) return;
      if (err || !res?.ok) return toast(res?.error ?? 'Could not eat right now.');
      if (res.x !== undefined && res.y !== undefined) this.me.setPosition(res.x, res.y);
      store.set({ consuming: true });
    });
  }

  private tryInteract() {
    const t = this.interactions.current;
    if (!t || this.transitioning || this.pendingVehicle || !this.me || store.get().consuming) return;
    const s = this.net.socket;
    switch (t.kind) {
      case 'stand':
        this.standUp();
        return;
      case 'park':
      case 'vehicle': {
        const mounting = t.kind === 'vehicle';
        const info = this.vehicleInfo(t.id);
        this.pendingVehicle = true;
        s.timeout(6000).emit('interact', { objectId: t.id }, (err, res) => {
          this.pendingVehicle = false;
          if (!this.me?.root.active) return;
          if (err) return toast('The server did not respond.');
          if (!res.ok) return toast(res.error ?? 'Nope.');
          this.riding = mounting ? t.id : null;
          this.passengerSeat = res.passengerSeat;
          this.vel = { x: 0, y: 0 };
          if (res.x !== undefined && res.y !== undefined) this.me!.setPosition(res.x, res.y);
          this.me!.setState(res.dir ?? this.me!.dir, false, res.passengerSeat !== undefined, mounting && res.passengerSeat === undefined ? info : null, res.passengerSeat !== undefined && info ? { kind: info.kind, seat: res.passengerSeat } : undefined);
          this.lastSent = { x: this.me!.x, y: this.me!.y, dir: this.me!.dir, moving: false };
          if (info?.kind === 'cycle') this.audio.bell();
          else if (mounting && res.passengerSeat === undefined) this.audio.ignition(info?.kind ?? 'car');
          else this.audio.door();
          if (res.message) toast(res.message);
        });
        return;
      }
      case 'ball':
        s.emit('kick');
        this.audio.kick();
        return;
      case 'door':
      case 'exit':
        this.useDoor(t);
        return;
      case 'notice':
        store.set({ panel: { kind: 'notice', objectId: t.id } });
        this.audio.blip();
        return;
      case 'mission':
      case 'egg':
      case 'talk': {
        const area = this.map?.id;
        s.timeout(5000).emit('interact', { objectId: t.id }, (err, res) => {
          if (!this.me?.root.active || this.map?.id !== area || store.get().panel) return;
          if (err || !res?.ok) return toast(res?.error ?? 'Could not interact.');
          if (res.journal) store.set({ journal: res.journal });
          if (res.showtime) store.set({ showtime: res.showtime });
          if (res.dialogue) store.set({ panel: { kind: 'dialogue', objectId: t.id, dialogue: res.dialogue } });
          if (res.message) toast(res.message);
          this.audio.blip();
        });
        return;
      }
      case 'donation':
        s.timeout(5000).emit('interact', { objectId: t.id }, (err, res) => {
          if (!this.me?.root.active || this.map?.id !== 'temple' || store.get().panel) return;
          if (err || !res?.ok || !res.donation) return toast(res?.error ?? 'Could not open the donation box.');
          store.set({ panel: { kind: 'donation', objectId: t.id, donation: res.donation } });
          this.audio.blip();
        });
        return;
      case 'menu':
        store.set({ panel: { kind: 'menu', objectId: t.id, menuId: t.obj?.target ?? 'canteen' } });
        this.audio.blip();
        return;
      default:
        s.emit('interact', { objectId: t.id }, (res) => {
          if (!res.ok) return toast(res.error ?? 'Nothing happens.');
          if (res.x !== undefined && res.y !== undefined) {
            // Server granted a seat.
            this.sitting = true;
            this.me!.setPosition(res.x, res.y);
            this.me!.seatDepthBoost = res.dir === 'down' ? 6 : 0;
            this.me!.setState(res.dir ?? 'down', false, true, null);
            this.lastSent = { x: res.x, y: res.y, dir: res.dir ?? 'down', moving: false };
            store.set({ sitting: true });
            this.audio.sit();
          }
          if (res.message) {
            if (t.kind === 'read' || t.kind === 'bookshelf' || t.kind === 'message' || t.kind === 'atm' || t.kind === 'computer')
              store.set({ panel: { kind: 'message', title: t.obj?.name ?? 'Note', text: res.message } });
            else toast(res.message);
          }
        });
    }
  }

  private standUp() {
    if (!this.sitting || !this.me || !this.map) return;
    this.sitting = false;
    this.net.socket.emit('stand');
    // Mirror the server's stand position so we don't get corrected.
    const seatObj = this.map.objects.find((o) => o.seats?.some((s) => Math.hypot(s.x - this.me!.x, s.y - this.me!.y) < 1));
    const seat = seatObj?.seats?.find((s) => Math.hypot(s.x - this.me!.x, s.y - this.me!.y) < 1);
    if (seat) this.me.setPosition(seat.standX, seat.standY);
    this.me.setState(this.me.dir, false, false, null);
    store.set({ sitting: false });
  }

  private useDoor(t: Target) {
    this.transitioning = true;
    this.net.socket.timeout(5000).emit('door', t.id, (err, res) => {
      if (err || !res.ok) {
        this.transitioning = false;
        toast(res?.error ?? 'The door is stuck.');
        return;
      }
      this.audio.door();
      this.cameras.main.fadeOut(140, 26, 22, 32);
      this.cameras.main.once('camerafadeoutcomplete', () => {
        this.loadArea(res.area!, res.x!, res.y!, res.dir ?? 'down', res.roster ?? []);
        this.cameras.main.fadeIn(200, 26, 22, 32);
        this.transitioning = false;
      });
    });
  }

  // ------------------------------------------------------------------ frame

  update(time: number, delta: number) {
    if (!this.me || !this.map || !this.view) return;
    const dt = Math.min(delta, 50);
    const st = store.get();
    const typing = st.chatFocused || !!st.panel || st.escMenu || st.bigMap;

    // --- input
    let ix = 0,
      iy = 0;
    let sprint = false;
    if (!typing && !this.transitioning) {
      const k = this.keys;
      if (k.left.isDown || k.a.isDown) ix -= 1;
      if (k.right.isDown || k.d.isDown) ix += 1;
      if (k.up.isDown || k.w.isDown) iy -= 1;
      if (k.down.isDown || k.s.isDown) iy += 1;
      sprint = k.shift.isDown;
      if (touchInput.active) {
        ix = touchInput.x;
        iy = touchInput.y;
        // On touch, pushing the stick all the way out runs.
        sprint = Math.hypot(ix, iy) > 0.92;
      }
      if (Phaser.Input.Keyboard.JustDown(k.e)) this.tryInteract();
      if (Phaser.Input.Keyboard.JustDown(k.f)) this.tryConsume();
      if (Phaser.Input.Keyboard.JustDown(k.h)) this.tryHonk();
      this.emoteKeys.forEach((key, i) => Phaser.Input.Keyboard.JustDown(key) && bus.emit('emote', EMOTES[i]));
    }

    // --- movement with collision (diagonals normalised)
    const passenger = this.passengerSeat !== undefined;
    const len = passenger || this.pendingVehicle || st.consuming ? 0 : Math.hypot(ix, iy);
    const ride = this.vehicleInfo(this.riding);
    const veh = passenger ? null : ride;
    const def = veh ? VEHICLES[veh.kind] : null;
    const running = !def && st.stamina > 0 && sprint && len > 0.15;
    const top = def ? def.speed : footSpeed(st.stamina, running);
    let nx = 0,
      ny = 0;
    if (len > 0.15) {
      if (this.sitting) this.standUp();
      nx = ix / Math.max(1, len);
      ny = iy / Math.max(1, len);
    }
    // Vehicles ease toward the target velocity (accelerate / coast / brake).
    const tx = nx * top,
      ty = ny * top;
    if (def && def.accel > 0) {
      const braking = tx * this.vel.x + ty * this.vel.y < 0 || (tx === 0 && ty === 0);
      const k = 1 - Math.exp((-def.accel * (braking ? 1.8 : 1) * dt) / 1000);
      this.vel.x += (tx - this.vel.x) * k;
      this.vel.y += (ty - this.vel.y) * k;
      if (Math.hypot(this.vel.x, this.vel.y) < 4 && len <= 0.15) this.vel = { x: 0, y: 0 };
    } else {
      this.vel = { x: tx, y: ty };
    }
    let moving = false;
    if (!this.sitting && (this.vel.x !== 0 || this.vel.y !== 0)) {
      const vx = this.vel.x,
        vy = this.vel.y;
      const want: Dir = len > 0.15 ? (Math.abs(nx) > Math.abs(ny) ? (nx < 0 ? 'left' : 'right') : ny < 0 ? 'up' : 'down') : this.me.dir;
      const vehicles = this.map.id === 'campus' ? this.vehicles : [];
      const res = moveBody(this.map, vehicles, veh?.kind ?? null, want, this.me.dir, this.me.x, this.me.y, (vx * dt) / 1000, (vy * dt) / 1000, this.riding);
      // Bumping into something kills velocity on that axis.
      if (res.x === this.me.x) this.vel.x = 0;
      if (res.y === this.me.y) this.vel.y = 0;
      moving = res.x !== this.me.x || res.y !== this.me.y;
      this.me.setPosition(res.x, res.y);
      this.me.setState(res.dir, moving, false, veh);
      this.me.setRunning(running && moving);
      if (moving && !veh) {
        this.stepTimer -= dt;
        if (this.stepTimer <= 0) {
          this.audio.step();
          this.stepTimer = running ? 175 : 280;
        }
      }
    } else if (!this.sitting) {
      this.me.setState(this.me.dir, false, passenger, veh, this.passengerSeat !== undefined && ride ? { kind: ride.kind, seat: this.passengerSeat } : undefined);
      this.me.setRunning(false);
    }
    this.audio.engine(veh && veh.kind !== 'cycle' ? veh.kind : null, Math.hypot(this.vel.x, this.vel.y) / top);
    this.me.sync();

    // --- send state
    const sendEvery = 1000 / NET_SEND_HZ;
    const changed = this.me.x !== this.lastSent.x || this.me.y !== this.lastSent.y || this.me.dir !== this.lastSent.dir || this.me.moving !== this.lastSent.moving;
    if (!passenger && !this.pendingVehicle && ((changed && time - this.lastSend > sendEvery) || time - this.lastSend > 1000)) {
      this.lastSend = time;
      this.lastSent = { x: this.me.x, y: this.me.y, dir: this.me.dir, moving: this.me.moving };
      this.net.socket.volatile.emit('move', { x: Math.round(this.me.x * 10) / 10, y: Math.round(this.me.y * 10) / 10, dir: this.me.dir, moving: this.me.moving, running: this.me.running, seq: ++this.seq });
    }

    // --- remote interpolation
    const renderAt = performance.now() - INTERP_DELAY_MS;
    for (const r of this.remotes.values()) this.interpolate(r, renderAt);

    // --- ball
    if (this.ballImg && this.ballNext && this.ballPrev) {
      const span = Math.max(1, this.ballNext.at - this.ballPrev.at);
      const t = Phaser.Math.Clamp((performance.now() - 60 - this.ballPrev.at) / span, 0, 1.3);
      const bx = this.ballPrev.x + (this.ballNext.x - this.ballPrev.x) * t;
      const by = this.ballPrev.y + (this.ballNext.y - this.ballPrev.y) * t;
      this.ballImg.setPosition(Math.round(bx), Math.round(by) - 3).setDepth(by);
      this.ballShadow!.setPosition(Math.round(bx), Math.round(by) + 1).setDepth(by - 1);
    }

    // --- interactions
    const target =
      typing || this.transitioning || st.consuming
        ? null
        : this.interactions.find(this.map, this.me.x, this.me.y, {
            sitting: this.sitting,
            riding: this.riding,
            passenger,
            vehicles: this.map.id === 'campus' ? this.vehicles : [],
            ball: this.ball,
            driverName: (id) => this.remotes.get(id)?.char.name ?? st.campusPlayers.find((player) => player.id === id)?.name,
            npcs: [...this.remotes.entries()].filter(([, r]) => r.char.npc && !r.char.species && r.char.root.visible)
              .map(([id, r]) => ({ id, x: r.char.x, y: r.char.y, name: r.char.name })),
            animals: [...this.remotes.entries()].filter(([, r]) => r.char.species && r.char.root.visible).map(([id, r]) => ({ id, x: r.char.x, y: r.char.y, species: r.char.species! })),
          });
    this.interactions.show(target, this.me.x, this.me.y, !isTouchDevice());
    const prompt = target?.label.split('  ·  ')[0] ?? null;
    const driverVehicle = veh?.kind ?? null;
    const interactionBlocked = this.pendingVehicle || (passenger && this.vehicles.some((v) => v.id === this.riding && v.moving));
    if (prompt !== st.prompt || driverVehicle !== st.driverVehicle || passenger !== st.passenger || interactionBlocked !== st.interactionBlocked) {
      store.set({ prompt, driverVehicle, passenger, interactionBlocked });
    }

    // --- camera, lighting, weather, audio
    // Look ahead in the direction of travel when driving.
    this.rig.follow(this.me.x + this.vel.x * 0.35, this.me.y + this.vel.y * 0.3, dt);
    const hour = this.world ? hourAt(this.world, Date.now()) : 12;
    const weather = this.world?.weather ?? 'sunny';
    this.view.updateOdor(this.rig.view, time, st.settings.reducedMotion);
    this.weather.update(this.rig.view, weather, this.map.indoor, dt, time);
    this.lighting.update(this.rig.view, this.view, hour, weather, this.headlights());
    this.audio.ambience(hour, weather, this.map.indoor, time);

    // --- UI feeds (throttled)
    this.uiTimer -= dt;
    if (this.uiTimer <= 0) {
      this.uiTimer = 250;
      this.publishUi();
    }
  }

  private interpolate(r: Remote, renderAt: number) {
    const b = r.buf;
    if (!b.length) return;
    // Drop samples older than the pair we need.
    while (b.length > 2 && b[1].at <= renderAt) b.shift();
    let x: number, y: number;
    const a = b[0];
    const n = b[1];
    if (n && renderAt >= a.at) {
      const t = Phaser.Math.Clamp((renderAt - a.at) / Math.max(1, n.at - a.at), 0, 1);
      x = a.x + (n.x - a.x) * t;
      y = a.y + (n.y - a.y) * t;
    } else {
      x = a.x;
      y = a.y;
    }
    const latest = b[b.length - 1];
    r.char.setPosition(x, y);
    const view = this.rig.view;
    const visible = x >= view.x - 160 && x <= view.right + 160 && y >= view.y - 160 && y <= view.bottom + 160;
    if (r.char.root.visible !== visible) r.char.root.setVisible(visible);
    if (!visible) return;
    const src = n && renderAt >= a.at ? n : a;
    r.char.seatDepthBoost = src.seat && src.dir === 'down' ? 6 : 0;
    const ride = this.vehicleInfo(src.vehicle);
    const passenger = src.passengerSeat !== undefined;
    r.char.setState(src.dir, latest.moving && !src.seat && !passenger, !!src.seat || passenger, passenger ? null : ride, src.passengerSeat !== undefined && ride ? { kind: ride.kind, seat: src.passengerSeat } : undefined);
    r.char.setHeld(latest.held);
    r.char.consuming = !!(latest.consuming ?? latest.eating);
    r.char.setRunning(!!latest.running && latest.moving);
    if (r.char.species) r.char.setPose(latest.pose ?? null);
    r.char.sync();
  }

  /** Dynamic lights for cars and scooters with someone aboard. */
  private headlights(): LightSource[] {
    const out: LightSource[] = [];
    const add = (c: Character) => {
      const v = c.vehicle;
      if (!v || v.kind === 'cycle') return;
      const car = v.kind === 'car';
      const off = { down: [0, car ? 22 : 12], up: [0, car ? -48 : -26], left: [car ? -38 : -22, -6], right: [car ? 38 : 22, -6] }[c.dir];
      out.push({ x: c.x + off[0], y: c.y + off[1], r: car ? 44 : 28 });
    };
    if (this.me) add(this.me);
    for (const r of this.remotes.values()) if (r.char.root.visible) add(r.char);
    return out;
  }

  private publishUi() {
    if (!this.me || !this.map) return;
    const showNames = store.get().settings.showNames;
    const visible = [...this.remotes.values()].map(({ char }) => char).filter((c) => c.root.visible && !c.species);
    const reserved = [this.me, ...visible.filter((c) => !c.npc)].map((c) => c.labelBounds());
    for (const c of [this.me, ...visible]) {
      const bubble = c.speechBounds();
      if (bubble) reserved.push(bubble);
    }
    const npcLabels = visible.filter((c) => c.npc)
      .map((char) => ({ char, distance: Math.hypot(char.x - this.me!.x, char.y - this.me!.y) }))
      .sort((a, b) => a.distance - b.distance);
    let shown = 0;
    for (const { char, distance } of npcLabels) {
      const bounds = char.labelBounds();
      const show = showNames && shown < 4 && distance < 7 * TILE &&
        !reserved.some((other) => Phaser.Geom.Intersects.RectangleToRectangle(bounds, other));
      char.showName(show);
      if (show) { reserved.push(bounds); shown++; }
    }
    const near: { id: string; name: string; d: number; npc: boolean }[] = [];
    const dots = [];
    for (const [id, r] of this.remotes) {
      if (r.char.species) continue; // animals stay off the people list and the map
      const d = Math.hypot(r.char.x - this.me.x, r.char.y - this.me.y);
      if (d < 12 * TILE && r.char.root.visible) near.push({ id, name: r.char.name, d, npc: r.char.npc });
      dots.push({ id, x: r.char.x, y: r.char.y, name: r.char.name, npc: r.char.npc });
    }
    near.sort((a, b) => a.d - b.d);
    store.set({ self: { x: this.me.x, y: this.me.y }, dots, nearby: near.sort((a, b) => Number(a.npc) - Number(b.npc)).slice(0, 8).map(({ id, name, npc }) => ({ id, name, npc })) });
  }

  private teardown() {
    this.offs.forEach((f) => f());
    this.offs = [];
    const s = this.net.socket;
    for (const ev of ['snapshot', 'roster', 'correct', 'chat', 'emote', 'world', 'notices', 'event', 'online', 'goal', 'honk', 'say', 'missions', 'consumed'] as const) s.off(ev);
    this.audio.engine(null, 0);
    this.net.onJoined = null;
  }
}
