import { useSyncExternalStore } from 'react';
import { DEFAULT_AVATAR, MAX_STAMINA, type AvatarConfig, type ConsumableLabel, type CampusEvent, type CampusMissionId, type MissionJournal, type CampusPlayer, type ChatMsg, type Notice, type NpcDialogue, type ShowtimeStatus, type TempleDonation, type VehicleKind, type WorldState } from '@nsut/shared';

export type Panel =
  | { kind: 'menu'; objectId: string; menuId: string }
  | { kind: 'notice'; objectId: string }
  | { kind: 'dialogue'; objectId: string; dialogue: NpcDialogue }
  | { kind: 'mission' }
  | { kind: 'event'; endsAt: number }
  | { kind: 'donation'; objectId: string; donation: TempleDonation }
  | { kind: 'message'; title: string; text: string }
  | null;

export interface Settings {
  volume: number;
  ambience: boolean;
  showNames: boolean;
  zoom: 0 | 2 | 3 | 4;
  reducedMotion: boolean;
  touchDpad: boolean;
}

export interface MiniDot {
  id: string;
  x: number;
  y: number;
  name: string;
  npc?: boolean;
}

export interface GameStore {
  screen: 'menu' | 'customize' | 'game';
  profile: { name: string; avatar: AvatarConfig };
  settings: Settings;
  connection: 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'error';
  connError: string | null;
  selfId: string | null;
  instance: string | null;
  area: string;
  areaName: string;
  online: number;
  world: WorldState | null;
  chat: ChatMsg[];
  chatFocused: boolean;
  prompt: string | null;
  showtime: ShowtimeStatus | null;
  journal: MissionJournal | null;
  trackedMission: CampusMissionId | 'showtime';
  panel: Panel;
  nearby: { id: string; name: string; npc?: boolean }[];
  notices: Notice[];
  event: CampusEvent | null;
  trackedEvent: number | null;
  toasts: { id: number; text: string }[];
  self: { x: number; y: number } | null;
  dots: MiniDot[];
  escMenu: boolean;
  bigMap: boolean;
  campusPlayers: CampusPlayer[];
  followedFlag: string | null;
  score: [number, number];
  banner: string | null;
  driverVehicle: VehicleKind | null;
  passenger: boolean;
  interactionBlocked: boolean;
  sitting: boolean;
  stamina: number;
  consumable: ConsumableLabel | null;
  consuming: boolean;
}

const PROFILE_KEY = 'nsutworld.profile.v1';
const SETTINGS_KEY = 'nsutworld.settings.v1';

function load<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (raw) return { ...fallback, ...JSON.parse(raw) };
  } catch {
    /* storage unavailable */
  }
  return fallback;
}

export function persist(key: 'profile' | 'settings', value: unknown) {
  try {
    localStorage.setItem(key === 'profile' ? PROFILE_KEY : SETTINGS_KEY, JSON.stringify(value));
  } catch {
    /* storage unavailable */
  }
}

let state: GameStore = {
  screen: 'menu',
  profile: load(PROFILE_KEY, { name: '', avatar: { ...DEFAULT_AVATAR } }),
  settings: load<Settings>(SETTINGS_KEY, { volume: 0.6, ambience: true, showNames: true, zoom: 0, reducedMotion: false, touchDpad: false }),
  connection: 'idle',
  connError: null,
  selfId: null,
  instance: null,
  area: 'campus',
  areaName: 'NSUT Campus',
  online: 0,
  world: null,
  chat: [],
  chatFocused: false,
  prompt: null,
  showtime: null,
  journal: null,
  trackedMission: 'showtime',
  panel: null,
  nearby: [],
  notices: [],
  event: null,
  trackedEvent: null,
  toasts: [],
  self: null,
  dots: [],
  escMenu: false,
  bigMap: false,
  campusPlayers: [],
  followedFlag: null,
  score: [0, 0],
  banner: null,
  driverVehicle: null,
  passenger: false,
  interactionBlocked: false,
  sitting: false,
  stamina: MAX_STAMINA,
  consumable: null,
  consuming: false,
};

const listeners = new Set<() => void>();

export const store = {
  get: () => state,
  set(patch: Partial<GameStore> | ((s: GameStore) => Partial<GameStore>)) {
    const p = typeof patch === 'function' ? patch(state) : patch;
    state = { ...state, ...p };
    listeners.forEach((l) => l());
  },
  subscribe(l: () => void) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
};

export function useStore<T>(sel: (s: GameStore) => T): T {
  return useSyncExternalStore(store.subscribe, () => sel(state), () => sel(state));
}

let toastId = 0;
export function toast(text: string, ms = 3800) {
  const id = ++toastId;
  store.set((s) => ({ toasts: [...s.toasts.slice(-3), { id, text }] }));
  setTimeout(() => store.set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), ms);
}

export function pushChat(m: ChatMsg) {
  store.set((s) => ({ chat: [...s.chat.slice(-60), m] }));
}
