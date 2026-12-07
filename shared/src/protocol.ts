import type { AvatarConfig } from './avatar';
import type { CAMPUS_EVENTS, ConsumableLabel, Emote, ItemIcon } from './content';
import type { Dir } from './maps/types';
import type { WorldState } from './world';
import type { VehicleKind } from './vehicles';

/** Static info about a player (sent on join / area change). */
export interface PlayerInfo {
  id: string;
  name: string;
  avatar: AvatarConfig;
  /** Computer-controlled campus character. */
  npc?: boolean;
  /** Animal NPCs. */
  species?: Species;
  /** Colour variant for animals. */
  variant?: number;
}

export type Species = 'cat' | 'peacock' | 'monkey';

/** Dynamic per-tick state. */
export interface PlayerState {
  id: string;
  x: number;
  y: number;
  dir: Dir;
  moving: boolean;
  running?: boolean;
  /** Special animal pose (cat loafing, peacock tail display). */
  pose?: 'sit' | 'display' | null;
  /** Seat key `${objectId}#${seatIndex}` when sitting. */
  seat: string | null;
  /** Vehicle id when riding / driving. */
  vehicle: string | null;
  passengerSeat?: number;
  /** Item currently held/consumed (shown as an icon). */
  held: ItemIcon | null;
  stamina?: number;
  consumable?: ConsumableLabel;
  consuming?: boolean;
  foodName?: string;
  eating?: boolean;
}

export interface VehicleState {
  id: string;
  kind: VehicleKind;
  style: string;
  x: number;
  y: number;
  rider: string | null;
  passengers?: (string | null)[];
  moving?: boolean;
  dir: Dir;
}

export interface BallState {
  x: number;
  y: number;
  vx: number;
  vy: number;
}

export interface Snapshot {
  /** A delta contains only changed players, vehicles and ball state. */
  delta?: true;
  area?: string;
  t: number;
  players: PlayerState[];
  vehicles: VehicleState[];
  ball: BallState | null;
  score?: [number, number];
}

/** World pixels on the campus map. Interiors are anchored at their campus entrance. */
export interface CampusLocation {
  x: number;
  y: number;
  area: string;
  areaName: string;
}

export interface MeetFlag extends CampusLocation {
  localX: number;
  localY: number;
}

export interface CampusPlayer extends CampusLocation {
  id: string;
  name: string;
  flag: MeetFlag | null;
  followingFlag?: string;
  atMeetup?: boolean;
}

export interface CampusEvent {
  id: (typeof CAMPUS_EVENTS)[number]['id'];
  title: string;
  where: string;
  x: number;
  y: number;
  endsAt: number;
  area?: string;
  localX?: number;
  localY?: number;
}

export interface SavedProgress {
  version: 1;
  stamps: number;
  goal: boolean;
  ride: boolean;
  mess: number;
  discoveries: string[];
  showtime?: { stage: Exclude<ShowtimeStatus['stage'], 'available' | 'expired'>; endsAt: number };
}

export interface Notice {
  id: string;
  text: string;
  author: string;
  at: number;
}

export interface JoinRequest {
  snapshotDeltas?: boolean;
  name: string;
  avatar: AvatarConfig;
  /** Session token from a previous connection, for reconnection. */
  token?: string;
  /** Supabase access token, when auth is configured. */
  accessToken?: string;
  /** Preferred instance (from an invite link), e.g. "campus-1". */
  campus?: string;
  progress?: SavedProgress;
}

import type { NpcDialogue, ShowtimeStatus } from './showtime';
import type { MissionJournal } from './missions';

export interface JoinResponse {
  progress?: SavedProgress;
  journal?: MissionJournal;
  showtime?: ShowtimeStatus;
  ok: boolean;
  error?: string;
  selfId?: string;
  token?: string;
  name?: string;
  instance?: string;
  area?: string;
  x?: number;
  y?: number;
  dir?: Dir;
  world?: WorldState;
  roster?: PlayerInfo[];
  notices?: Notice[];
  event?: CampusEvent | null;
  online?: number;
}

export interface MoveMsg {
  x: number;
  y: number;
  dir: Dir;
  moving: boolean;
  /** Sprinting (Shift). */
  running?: boolean;
  seq: number;
}

export interface DoorResponse {
  ok: boolean;
  error?: string;
  area?: string;
  x?: number;
  y?: number;
  dir?: Dir;
  roster?: PlayerInfo[];
}

export interface InteractRequest {
  objectId: string;
  action?: string;
  payload?: string;
  seat?: number;
}

export interface TempleDonation {
  remaining: number;
  total: number;
}

export interface InteractResponse {
  journal?: MissionJournal;
  dialogue?: NpcDialogue;
  showtime?: ShowtimeStatus;
  donation?: TempleDonation;
  ok: boolean;
  error?: string;
  message?: string;
  passengerSeat?: number;
  x?: number;
  y?: number;
  dir?: Dir;
}

export interface ChatMsg {
  id: string;
  name: string;
  text: string;
  t: number;
  kind: 'chat' | 'system' | 'action';
}

export const VOICE_SAMPLE_RATE = 8000;
export const VOICE_FRAME_SAMPLES = 320;
export const VOICE_RANGE_TILES = 7;

export interface VoicePeer {
  id: string;
  name: string;
}

export interface ServerToClient {
  consumed: (result: ConsumableLabel & { id: string; restored: number }) => void;
  ate: (result: { id: string; name: string; restored: number }) => void;
  progress: (snapshot: SavedProgress) => void;
  missions: (journal: MissionJournal, message?: string) => void;
  voicePeers: (peers: VoicePeer[]) => void;
  voiceFrame: (sender: string, pcm: ArrayBuffer | string) => void;
  snapshot: (s: Snapshot) => void;
  campusPlayers: (players: CampusPlayer[]) => void;
  roster: (r: { add?: PlayerInfo[]; remove?: string[] }) => void;
  correct: (p: { x: number; y: number; area: string }) => void;
  chat: (m: ChatMsg) => void;
  emote: (e: { id: string; emote: Emote }) => void;
  world: (w: WorldState) => void;
  notices: (n: Notice[]) => void;
  event: (e: CampusEvent | null) => void;
  online: (n: number) => void;
  goal: (g: { scorer: string | null; side: number; score: [number, number] }) => void;
  honk: (h: { id: string; kind: VehicleKind }) => void;
  /** Speech-bubble only (animal sounds) — not added to the chat log. */
  say: (s: { id: string; text: string; sound?: Species }) => void;
}

export const NPC_QUESTION_MAX = 240;
export type NpcAnswer = { ok: true; text: string; source: 'ai' | 'guide' } | { ok: false; error: string };

export interface ClientToServer {
  askNpc: (id: string, question: string, ack: (res: NpcAnswer) => void) => void;
  voiceEnable: (enabled: boolean, format?: 'base64', codec?: 'mulaw') => void;
  voiceFrame: (pcm: ArrayBuffer | string) => void;
  join: (req: JoinRequest, ack: (res: JoinResponse) => void) => void;
  move: (m: MoveMsg) => void;
  meetFlag: (enabled: boolean, ack: (ok: boolean) => void) => void;
  followMeetFlag: (host: string | null, ack: (ok: boolean) => void) => void;
  eventActivity: (endsAt: number, action: string | null, ack: (res: InteractResponse) => void) => void;
  door: (doorId: string, ack: (res: DoorResponse) => void) => void;
  interact: (req: InteractRequest, ack: (res: InteractResponse) => void) => void;
  consume: (ack: (res: InteractResponse) => void) => void;
  eat: (ack: (res: InteractResponse) => void) => void;
  stand: () => void;
  chat: (text: string) => void;
  emote: (e: Emote) => void;
  kick: () => void;
  honk: () => void;
  profile: (p: { name?: string; avatar?: AvatarConfig }) => void;
  postNotice: (text: string, ack: (res: { ok: boolean; error?: string }) => void) => void;
  setWorld: (p: { hour?: number; weather?: string }) => void;
}
