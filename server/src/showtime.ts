import {
  DEFAULT_AVATAR, LANDMARKS, SHOWTIME_LIMIT_MS, TILE, getArea, nearestFree,
  type NpcDialogue, type ShowtimeStage, type ShowtimeStatus,
} from '@nsut/shared';
import type { Instance, ServerPlayer } from './Instance';

const OBJECTIVES: Record<ShowtimeStage, { text: string; place: string }> = {
  available: { text: 'Meet Meher inside the Mini Auditorium, near the stage.', place: 'miniaud' },
  fountain: { text: 'Ask Neel at the Central Fountain about the running order.', place: 'fountain' },
  canteen: { text: 'Collect the running order from Vasudha inside the Students’ Centre.', place: 'canteen' },
  return: { text: 'Bring the running order back to Meher at the Mini Auditorium.', place: 'miniaud' },
  complete: { text: 'You got the running order back in time for the show.', place: 'miniaud' },
  expired: { text: 'Time is up. Talk to Meher at the Mini Auditorium to try again.', place: 'miniaud' },
};

type Progress = { stage: Exclude<ShowtimeStage, 'available' | 'expired'>; endsAt: number };

export class Showtime {
  private progress = new WeakMap<ServerPlayer, Progress>();
  private host: ServerPlayer;
  private runner: ServerPlayer;
  private friend: ServerPlayer;
  private guitarist: ServerPlayer;

  constructor(private inst: Instance) {
    const fountain = LANDMARKS.fountain;
    this.host = this.spawn('Meher', 'miniaud', 11.5, 6.75, 9);
    this.runner = this.spawn('Neel', 'campus', fountain.x - 2, fountain.y + 1, 1);
    this.friend = this.spawn('Vasudha', 'canteen', 16.5, 5.75, 6);
    this.guitarist = this.spawn('Armaan', 'miniaud', 14.5, 5.75, 2);
  }

  private spawn(name: string, area: string, x: number, y: number, shirtColor: number) {
    const spot = nearestFree(getArea(area)!, x * TILE, y * TILE);
    return this.inst.createNpc(name, { ...DEFAULT_AVATAR, shirtColor, backpack: 0 }, area, spot.x, spot.y);
  }

  snapshot(p: ServerPlayer) {
    return this.progress.get(p);
  }

  restore(p: ServerPlayer, progress: Progress | undefined) {
    if (!progress || !['fountain', 'canteen', 'return', 'complete'].includes(progress.stage) ||
      !Number.isSafeInteger(progress.endsAt) || progress.endsAt <= 0 ||
      progress.endsAt > Date.now() + SHOWTIME_LIMIT_MS) return;
    this.progress.set(p, { stage: progress.stage, endsAt: progress.endsAt });
  }

  status(p: ServerPlayer): ShowtimeStatus {
    const progress = this.progress.get(p);
    const stage = !progress ? 'available' : progress.stage !== 'complete' && Date.now() >= progress.endsAt ? 'expired' : progress.stage;
    const { text, place } = OBJECTIVES[stage];
    if (stage === 'fountain') return { stage, objective: text, endsAt: progress?.endsAt, marker: { x: this.runner.x / TILE, y: this.runner.y / TILE } };
    return { stage, objective: text, endsAt: progress?.endsAt, marker: LANDMARKS[place] };
  }

  talk(p: ServerPlayer, npc: ServerPlayer, action?: string): NpcDialogue | undefined {
    const name = npc.name;
    const status = this.status(p);
    const { stage } = status;
    const line = (text: string, choice?: NpcDialogue['choice']) => ({ name, text, choice });

    if (npc === this.host) {
      if (stage === 'available' || stage === 'expired') {
        if (action === 'showtime-accept') {
          this.progress.set(p, { stage: 'fountain', endsAt: Date.now() + SHOWTIME_LIMIT_MS });
          return line('Try Neel at the Central Fountain. He was taking photos when I last had the running order.');
        }
        return line(stage === 'expired'
          ? 'We can still get the next set ready. Want to try again?'
          : 'We go on in ten minutes and I’ve lost the running order. Can you help me track it down?',
          { action: 'showtime-accept', label: 'Accept mission' });
      }
      if (stage === 'return') {
        if (action === 'showtime-finish') {
          this.progress.set(p, { stage: 'complete', endsAt: status.endsAt! });
          this.playEncore(p);
          return line('You saved the set! Close this conversation and stay by the stage. Armaan is about to play the first song.');
        }
        return line('Is that the running order? Perfect timing.', { action: 'showtime-finish', label: 'Hand over running order' });
      }
      if (stage === 'complete') {
        if (action === 'showtime-encore') {
          this.playEncore(p);
          return line('Armaan’s happy to play it again. Close this conversation to watch.');
        }
        return line('Thanks again for saving the set.', { action: 'showtime-encore', label: 'Request an encore' });
      }
      return line(status.objective);
    }

    if (npc === this.runner) {
      if (stage !== 'fountain') return line('The fountain is my favourite spot to take photos between classes.');
      if (action !== 'showtime-clue') return line('You’re looking for Meher’s running order? I saw where it went.', { action: 'showtime-clue', label: 'Ask where it went' });
      this.progress.set(p, { stage: 'canteen', endsAt: status.endsAt! });
      return line('Vasudha picked it up and took it inside the Students’ Centre. Look for her near the food counter.');
    }

    if (npc === this.friend) {
      if (stage !== 'canteen') return line('You can usually find me here before an open mic.');
      if (action !== 'showtime-collect') return line('I kept the running order somewhere safe. You’re taking it back to Meher?', { action: 'showtime-collect', label: 'Take the running order' });
      this.progress.set(p, { stage: 'return', endsAt: status.endsAt! });
      return line('Here you go. Meher is waiting by the stage inside the Mini Auditorium.');
    }

    if (npc === this.guitarist) return line('I’m tuning up for the open mic. Meher’s organising the set.');
    return undefined;
  }

  private encore = new WeakSet<ServerPlayer>();

  private playEncore(p: ServerPlayer) {
    if (this.encore.has(p)) return;
    this.encore.add(p);
    setTimeout(() => {
      this.encore.delete(p);
      if (!p.socketId || p.area !== this.guitarist.area || Math.hypot(p.x - this.guitarist.x, p.y - this.guitarist.y) > 8 * TILE) return;
      this.inst.emote(this.guitarist, 'music', p);
      setTimeout(() => {
        if (p.area === this.guitarist.area) this.inst.say(this.guitarist, 'This song goes out to the friend who saved tonight’s show.', undefined, p);
      }, 2800);
    }, 4200);
  }
}
