import {
  DEFAULT_AVATAR, LANDMARKS, PASSPORT_STOPS, TILE, getArea, nearestFree,
  type InteractResponse, type MapObject, type MissionJournal, type NpcDialogue, type SavedProgress, type VehicleState,
} from '@nsut/shared';
import type { Instance, ServerPlayer } from './Instance';

const HIDDEN = new Map([
  ['library:egg', { name: 'The Library Ghost', text: 'This old library card is stamped “RETURN BY 1983”. Someone wrote “renewed again” beneath it.' }],
  ['temple:egg', { name: 'A Wish Beneath the Steps', text: 'A tiny paper wish says “Please let the campus dogs find shade in summer.” A paw print sits beneath it.' }],
  ['chillpoint:egg', { name: 'The Unclaimed Order', text: 'Order No. 404. One Coke. Customer: “Loading…” The receipt is still waiting to be collected.' }],
]);
export const MESS_COMPLETE = 'Mission complete: Mess Menu Mystery';
export const CORRECTED_MESS_NOTICE = 'Mess correction for today: Rajma at J. C. Bose and chole at Ramanujan. Please check the hostel name before taking a tray.';

interface Progress {
  stamps: number;
  goal: boolean;
  ride: boolean;
  mess: number;
  discoveries: Set<string>;
}

export class CampusMissions {
  private progress = new WeakMap<ServerPlayer, Progress>();
  private pickups = new WeakMap<ServerPlayer, { vehicle: string; driver: string; x: number; y: number }>();
  private bose: ServerPlayer;
  private ramanujan: ServerPlayer;

  constructor(private inst: Instance) {
    this.bose = this.spawn('Kavish', 'jcbose', 23.5, 8.75);
    this.ramanujan = this.spawn('Ishita', 'ramanujan', 23.5, 8.75);
  }

  private spawn(name: string, area: string, x: number, y: number) {
    const spot = nearestFree(getArea(area)!, x * TILE, y * TILE);
    return this.inst.createNpc(name, { ...DEFAULT_AVATAR, shirtColor: 3, backpack: 0 }, area, spot.x, spot.y);
  }

  private forPlayer(p: ServerPlayer): Progress {
    let state = this.progress.get(p);
    if (!state) {
      state = { stamps: 0, goal: false, ride: false, mess: 0, discoveries: new Set() };
      this.progress.set(p, state);
    }
    return state;
  }

  snapshot(p: ServerPlayer): SavedProgress {
    const { discoveries, ...state } = this.forPlayer(p);
    return { version: 1, ...state, discoveries: [...discoveries] };
  }

  restore(p: ServerPlayer, save: SavedProgress) {
    const bounded = (value: number, max: number) => Number.isInteger(value) ? Math.max(0, Math.min(max, value)) : 0;
    this.progress.set(p, {
      stamps: bounded(save.stamps, PASSPORT_STOPS.length),
      goal: save.goal === true,
      ride: save.ride === true,
      mess: bounded(save.mess, 3),
      discoveries: new Set([...HIDDEN.keys()].filter((id) => Array.isArray(save.discoveries) && save.discoveries.includes(id))),
    });
  }

  status(p: ServerPlayer): MissionJournal {
    const state = this.forPlayer(p);
    const stop = PASSPORT_STOPS[state.stamps];
    const event = this.inst.event;
    const liveEvent = event && event.endsAt > Date.now() ? event : null;
    return {
      missions: [
        { id: 'passport', title: 'Campus Passport', complete: !stop,
          objective: stop ? `${state.stamps}/4 stamps. Next stop: ${stop.name}. ${stop.clue}` : 'All four campus stamps collected.',
          marker: stop ? stop.area === 'campus' ? stop : LANDMARKS[stop.area === 'apj-2' ? 'apj' : stop.area] : undefined },
        { id: 'goal', title: 'The Last Goal', complete: state.goal,
          objective: state.goal ? 'You scored in a friendly match.' : liveEvent?.id === 'football'
            ? 'The friendly match is on. Score a goal with the shared ball at the Football Ground.'
            : 'Score a goal at the Football Ground during a Friendly football match. Watch the campus event card for kickoff.',
          marker: LANDMARKS.field },
        { id: 'ride', title: 'One More Seat', complete: state.ride,
          objective: state.ride ? 'You got to a campus event together.' : liveEvent
            ? `Ride with another player in a car or scooter, then drop the passenger off near ${liveEvent.where}.`
            : 'Invite a friend into your car or onto your scooter. Drop them off near the next campus event.',
          marker: liveEvent ?? undefined },
        { id: 'mess', title: 'Mess Menu Mystery', complete: state.mess === 3,
          objective: ['Talk to Kavish in the J. C. Bose Hostel mess.', 'Compare menus with Ishita in the Ramanujan Hostel mess.',
            'Pin the corrected specials on the notice board inside J. C. Bose Hostel.', 'You posted the corrected specials.'][state.mess],
          marker: LANDMARKS[state.mess === 1 ? 'ramanujan' : 'jcbose'] },
      ],
      discoveries: [...state.discoveries].map((id) => HIDDEN.get(id)!.name),
      hiddenCount: HIDDEN.size,
      readyToPin: state.mess === 2,
    };
  }

  talk(p: ServerPlayer, npc: ServerPlayer, action?: string): NpcDialogue | undefined {
    const state = this.forPlayer(p);
    if (npc === this.bose) {
      if (state.mess === 0) {
        if (action === 'mess-bose') {
          state.mess = 1;
          return { name: npc.name, text: 'Our kitchen is making rajma, but the sign says chole. Ask Ishita at Ramanujan what they’re serving.' };
        }
        return { name: npc.name, text: 'Someone swapped the mess signs. Can you help me check the specials?',
          choice: { action: 'mess-bose', label: 'Check the mess menu' } };
      }
      return { name: npc.name, text: this.status(p).missions[3].objective };
    }
    if (npc === this.ramanujan) {
      if (state.mess === 1) {
        if (action === 'mess-ramanujan') {
          state.mess = 2;
          return { name: npc.name, text: 'We’re serving chole. Please pin the correction on the notice board inside J. C. Bose so people stop going to the wrong mess.' };
        }
        return { name: npc.name, text: 'I just came from the serving counter. What did Kavish’s sign say?',
          choice: { action: 'mess-ramanujan', label: 'Compare the specials' } };
      }
      return { name: npc.name, text: 'Kavish always knows what’s going on at the hostel mess.' };
    }
    return undefined;
  }

  interact(p: ServerPlayer, obj: MapObject, action?: string): InteractResponse | undefined {
    const state = this.forPlayer(p);
    if (obj.type === 'campus_stamp') {
      const stop = PASSPORT_STOPS[state.stamps];
      if (!stop) return { ok: true, message: 'Your campus passport is already full.' };
      if (obj.id !== `${stop.area}:stamp`) return { ok: true, message: `Next passport stamp: ${stop.name}.` };
      state.stamps++;
      return { ok: true, journal: this.status(p), message: state.stamps === PASSPORT_STOPS.length
        ? 'Mission complete: Campus Passport' : `Stamped: ${stop.name}. ${state.stamps}/4 collected.` };
    }
    if (obj.type === 'easter_note') {
      const egg = HIDDEN.get(obj.id);
      if (!egg) return;
      state.discoveries.add(obj.id);
      return { ok: true, journal: this.status(p), dialogue: egg };
    }
    if (p.area === 'jcbose' && obj.type === 'notice' && action === 'mess-pin' && state.mess === 2) {
      state.mess = 3;
      return { ok: true, journal: this.status(p), message: MESS_COMPLETE };
    }
    return undefined;
  }

  goal(p: ServerPlayer | undefined) {
    if (!p?.socketId || p.npc || this.inst.event?.id !== 'football' || this.inst.event.endsAt <= Date.now()) return;
    const state = this.forPlayer(p);
    if (state.goal) return;
    state.goal = true;
    return p;
  }

  boarded(passenger: ServerPlayer, v: VehicleState) {
    if (!passenger.npc && v.rider) this.pickups.set(passenger, { vehicle: v.id, driver: v.rider, x: v.x, y: v.y });
  }

  droppedOff(passenger: ServerPlayer, v: VehicleState) {
    const pickup = this.pickups.get(passenger);
    this.pickups.delete(passenger);
    const event = this.inst.event;
    if (!event || event.endsAt <= Date.now() || !pickup || pickup.vehicle !== v.id || pickup.driver !== v.rider) return [];
    if (Math.hypot(v.x - pickup.x, v.y - pickup.y) < 3 * TILE || Math.hypot(v.x - event.x * TILE, v.y - event.y * TILE) > 10 * TILE) return [];
    const driver = this.inst.players.get(pickup.driver);
    const complete = [];
    for (const p of [passenger, driver]) {
      if (!p?.socketId || p.npc || this.forPlayer(p).ride) continue;
      this.forPlayer(p).ride = true;
      complete.push(p);
    }
    return complete;
  }
}
