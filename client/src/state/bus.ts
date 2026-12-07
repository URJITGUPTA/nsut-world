import type { Emote } from '@nsut/shared';

/** Commands from the React UI to the running game scene. */
export interface BusEvents {
  interact: void;
  consume: void;
  honk: void;
  emote: Emote;
  chat: string;
  order: { objectId: string; itemId: string };
  postNotice: string;
  profile: void;
  setWorld: { hour?: number; weather?: string };
  settings: void;
  voiceActivity: string;
  joined: void;
  leave: void;
}

type Handler<T> = (payload: T) => void;

class Bus {
  private map = new Map<keyof BusEvents, Set<Handler<unknown>>>();
  on<K extends keyof BusEvents>(k: K, h: Handler<BusEvents[K]>) {
    if (!this.map.has(k)) this.map.set(k, new Set());
    this.map.get(k)!.add(h as Handler<unknown>);
    return () => this.map.get(k)!.delete(h as Handler<unknown>);
  }
  emit<K extends keyof BusEvents>(k: K, ...payload: BusEvents[K] extends void ? [] : [BusEvents[K]]) {
    this.map.get(k)?.forEach((h) => h(payload[0]));
  }
}

export const bus = new Bus();

/** Shared touch-joystick vector written by the UI, read by the game. */
export const touchInput = { x: 0, y: 0, active: false };
