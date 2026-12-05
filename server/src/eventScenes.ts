import {
  DEFAULT_AVATAR, TILE, getArea, moveBody, nearestFree, pitchLocal, pitchPoint,
  type AreaMap, type CampusEvent, type Emote, type ItemIcon, type Consumable, type NpcDialogue,
} from '@nsut/shared';
import type { Instance, ServerPlayer } from './Instance';

interface Scene {
  room?: string;
  names: string[];
  positions?: [number, number][];
  seats?: boolean;
  item?: ItemIcon;
  cues?: [number, string, Emote?][];
  dance?: boolean;
}

const SCENES: Record<Exclude<CampusEvent['id'], 'football'>, Scene> = {
  openmic: {
    room: 'miniaud', names: ['Aarohi', 'Rishi', 'Ira', 'Tanya', 'Madhav'],
    positions: [[10, 5], [13, 5], [16, 5]], seats: true,
    cues: [[0, 'Welcome to open mic night!', 'wave'], [1, 'This one is for everyone who missed the last metro.', 'music'], [2, 'A little poem about rain on the campus roads.', 'music'], [3, 'Encore!', 'thumbs']],
  },
  hackathon: {
    room: 'apj-1', names: ['Saurabh', 'Naman', 'Kriti', 'Aniket'], seats: true,
    cues: [[0, 'Ten minutes till demos. Save your work!', 'wave'], [1, 'The build finally passed.', 'thumbs'], [2, 'Who has the HDMI adapter?', 'question']],
  },
  chai: {
    room: 'canteen', names: ['Lakshya', 'Ishani', 'Tushar'], seats: true, item: 'chai',
    cues: [[0, 'Anyone up for another cutting chai?'], [1, 'Only if we split a samosa too.', 'laugh'], [2, 'I’ll get the next round.', 'thumbs']],
  },
  rehearsal: {
    names: ['Siya', 'Navya', 'Atharv', 'Kashvi'], positions: [[-2, 1], [0, 1], [2, 1], [4, 1]], dance: true,
    cues: [[0, 'Five, six, seven, eight!', 'music'], [1, 'From the chorus again!', 'music'], [2, 'Keep the line together.', 'thumbs']],
  },
  study: {
    room: 'library', names: ['Anika', 'Ayaan', 'Ritika', 'Dhruv'], seats: true, item: 'book',
  },
  lassi: {
    names: ['Sahil', 'Pallavi', 'Amit'], positions: [[-2, 2], [0, 3], [2, 2]], item: 'glass',
    cues: [[0, 'Sweet lassi for me, please.'], [1, 'Good call in this heat.', 'thumbs'], [2, 'Take the shady spot over there.']],
  },
  quiz: {
    names: ['Shreya', 'Ishaan', 'Rhea'], positions: [[0, 3], [-2, 4], [2, 4]],
    cues: [[0, 'Come try a question from the quiz club!', 'wave'], [2, 'Take a guess. We’re all learning.', 'thumbs']],
  },
  placement: {
    room: 'tnp', names: ['Prateek', 'Janvi', 'Nakul'], positions: [[14, 5]], seats: true,
    cues: [[0, 'Tell me about a project you’re proud of.', 'question'], [1, 'I made a campus bus tracker.'], [0, 'Good. Now tell me what you’d improve.', 'thumbs']],
  },
};

const SONGS = [
  { action: 'monsoon', label: 'Monsoon on Campus', line: 'Rain on the rooftops, chai going cold…' },
  { action: 'metro', label: 'Last Metro Home', line: 'One more song before the last train home…' },
  { action: 'lamps', label: 'Under the Campus Lights', line: 'Under the campus lights, we’re still wide awake…' },
];

const QUIZ = [
  { question: 'Which planet has the shortest day?', choices: ['Mars', 'Jupiter', 'Saturn'], correct: 'Jupiter', explanation: 'Jupiter rotates in about ten hours.' },
  { question: 'Which gas makes up most of Earth’s atmosphere?', choices: ['Oxygen', 'Argon', 'Nitrogen'], correct: 'Nitrogen', explanation: 'Nitrogen makes up about 78 percent of the atmosphere.' },
  { question: 'Which instrument measures atmospheric pressure?', choices: ['Barometer', 'Anemometer', 'Thermometer'], correct: 'Barometer', explanation: 'A barometer measures air pressure.' },
];

const ACTIVITIES = {
  hackathon: { intro: 'We’re testing our campus shuttle tracker. How would you help us test it?', choices: [
    { action: 'routes', label: 'Test the route on foot', reply: 'Great. We’ll compare the app’s stops with the actual route.' },
    { action: 'offline', label: 'Try it with no signal', reply: 'Good catch. We should tell riders when their bus location is out of date.' },
  ], emote: 'thumbs' },
  chai: { intro: 'Pull up a chair. What are you having?', choices: [
    { action: 'cup', label: 'Join the chai round', reply: 'Here’s your chai. Sit with us for a bit!' },
  ], item: { id: 'chai', name: 'Cutting Chai', icon: 'chai', verb: 'drink' } },
  rehearsal: { intro: 'We’re about to start the chorus. Want to dance with us?', choices: [
    { action: 'dance', label: 'Dance through the chorus', reply: 'Five, six, seven, eight! Nice work keeping the beat.' },
  ], emote: 'music' },
  study: { intro: 'We’ve got a quiet table for the next few minutes. Want to read with us?', choices: [
    { action: 'read', label: 'Pick up a book', reply: 'Here you go. Find a seat and read for as long as you like.' },
  ], item: 'book' },
  lassi: { intro: 'We’re taking a lassi break. Want a glass?', choices: [
    { action: 'glass', label: 'Join the lassi break', reply: 'Here’s a chilled glass. Come stand in the shade with us.' },
  ], item: { id: 'lassi', name: 'Sweet Lassi', icon: 'glass', verb: 'drink' } },
  placement: { intro: 'Let’s practice. How would you start answering “Tell me about a project you’re proud of”?', choices: [
    { action: 'problem', label: 'Explain the problem I solved', reply: 'Good opening. Now explain what you personally did and how you measured the result.' },
    { action: 'team', label: 'Describe what I contributed', reply: 'Good. Add enough context to explain why your part mattered to the team.' },
  ], emote: 'thumbs' },
} satisfies Record<string, { intro: string; choices: { action: string; label: string; reply: string }[]; emote?: Emote; item?: ItemIcon | Consumable }>;

interface PlayerSlot {
  player: ServerPlayer;
  side: 1 | -1;
  along: number;
  across: number;
}

export class CampusEventDirector {
  private cast: ServerPlayer[] = [];
  private formation: PlayerSlot[] = [];
  private scene?: Scene;
  private origins: { x: number; y: number }[] = [];
  private nextAction = 0;
  private cue = 0;
  private quiz = QUIZ[0];
  private responses = new Map<string, string>();
  private teams = new Map<string, 1 | -1>();
  private songQueue: { who: string; song: (typeof SONGS)[number] }[] = [];

  constructor(private inst: Instance, private campus: AreaMap) {}

  start(event: CampusEvent) {
    this.nextAction = this.cue = 0;
    this.quiz = QUIZ[Math.floor(Math.random() * QUIZ.length)];
    if (event.id === 'football') {
      this.startFootball();
      return this.cast;
    }

    const scene = SCENES[event.id];
    this.scene = scene;
    const map = scene.room ? getArea(scene.room)! : this.campus;
    const seats = !scene.seats ? [] : map.objects.flatMap((o) =>
      (o.seats ?? []).map((seat, index) => ({ seat, key: `${o.id}#${index}` })),
    ).filter(({ key }) => !this.inst.isSeatTaken(key));

    this.cast = scene.names.map((name, i) => {
      const pos = scene.positions?.[i];
      const seat = pos ? undefined : seats.shift();
      const tile = map.indoor ? (pos ?? [7 + i * 2, 6]) : [event.x + (pos?.[0] ?? i), event.y + (pos?.[1] ?? 2)];
      const spot = seat?.seat ?? nearestFree(map, (tile[0] + 0.5) * TILE, tile[1] * TILE + 12);
      const actor = this.inst.createNpc(name, { ...DEFAULT_AVATAR, hair: (i + 2) % 5, shirtColor: (i * 3 + 2) % 10, backpack: 0 }, map.id, spot.x, spot.y);
      if (seat) {
        actor.seat = seat.key;
        actor.dir = seat.seat.dir;
      }
      if (scene.item) this.inst.hold(actor, scene.item, Infinity);
      return actor;
    });
    this.origins = this.cast.map(({ x, y }) => ({ x, y }));
    return this.cast;
  }

  stop() {
    const cast = this.cast;
    const kushagra = this.inst.npcs.footballPlayer;
    if (this.formation.length && kushagra) kushagra.moving = kushagra.running = false;
    this.cast = [];
    this.formation = [];
    this.scene = undefined;
    this.origins = [];
    this.responses.clear();
    this.teams.clear();
    this.songQueue = [];
    return cast;
  }

  talk(event: CampusEvent | null, p: ServerPlayer, npc: ServerPlayer, action?: string) {
    if (!event || Date.now() >= event.endsAt ||
      (!this.cast.includes(npc) && !(event.id === 'football' && npc === this.inst.npcs.footballPlayer))) return;
    return this.activity(event, p, action ?? null);
  }

  activity(event: CampusEvent, p: ServerPlayer, action: string | null): NpcDialogue {
    const host = this.cast[0];
    const name = event.id === 'football' ? 'Kushagra' : host.name;
    if (event.id === 'football') {
      const previous = this.teams.get(p.id);
      const teamName = (side: number) => side === 1 ? 'Maroon' : 'Blue';
      if (previous) return { name, text: `You’re on Team ${teamName(previous)}. Get open for a pass, then kick toward the ${teamName(-previous)} goal.` };
      if (action === 'maroon' || action === 'blue') {
        this.teams.set(p.id, action === 'maroon' ? 1 : -1);
        return this.activity(event, p, null);
      }
      return { name, text: 'Pick a team. Your teammates can pass to you when you’re open on the pitch.',
        choices: [{ action: 'maroon', label: 'Join Team Maroon' }, { action: 'blue', label: 'Join Team Blue' }] };
    }

    const previous = this.responses.get(p.id);
    if (previous) return { name, text: previous };
    const respond = (text: string) => {
      this.responses.set(p.id, text);
      return { name, text };
    };
    if (event.id === 'quiz') {
      if (action && this.quiz.choices.includes(action)) {
        this.inst.emote(p, action === this.quiz.correct ? 'thumbs' : 'question');
        return respond((action === this.quiz.correct ? 'Correct! ' : `The answer is ${this.quiz.correct}. `) + this.quiz.explanation);
      }
      return { name, text: this.quiz.question, choices: this.quiz.choices.map((label) => ({ action: label, label })) };
    }
    if (event.id === 'openmic') {
      const song = SONGS.find((entry) => entry.action === action);
      if (!song) return { name, text: 'What should we perform next?', choices: SONGS };
      if (Date.now() + 5000 * (this.songQueue.length + 1) >= event.endsAt) return { name, text: 'We’re wrapping up. Request a song at the next open mic!' };
      this.songQueue.push({ who: p.name, song });
      return respond(`“${song.label}” is on the setlist. Listen near the stage.`);
    }
    const activity: { intro: string; choices: { action: string; label: string; reply: string }[]; emote?: Emote; item?: ItemIcon | Consumable } = ACTIVITIES[event.id];
    const choice = activity.choices.find((entry) => entry.action === action);
    if (!choice) return { name, text: activity.intro, choices: activity.choices };
    if (activity.emote) this.inst.emote(p, activity.emote);
    if (typeof activity.item === 'string') this.inst.hold(p, activity.item);
    else if (activity.item) this.inst.holdConsumable(p, activity.item);
    return respond(choice.reply);
  }

  tick(dt: number, now: number) {
    if (this.formation.length) {
      this.playFootball(dt, now);
      return;
    }
    const scene = this.scene;
    if (!scene || !this.cast.length) return;
    if (scene.dance) {
      const beat = Math.sin(now / 360) * 10;
      this.cast.forEach((actor, i) => this.walk(actor, this.origins[i].x + beat, this.origins[i].y, dt, 50));
    }

    const cues = scene.cues;
    if (!cues?.length || now < this.nextAction) return;
    const [index, text, emote] = cues[this.cue % cues.length];
    const actor = this.cast[index];
    const audience = [...this.inst.players.values()].some((p) =>
      p.socketId && p.area === actor.area && Math.hypot(p.x - actor.x, p.y - actor.y) < 13 * TILE,
    );
    if (!audience) {
      this.nextAction = now + 400;
      return;
    }
    const song = this.songQueue.shift();
    if (song) {
      this.inst.say(this.cast[0], `For ${song.who} — ${song.song.label}! ♪ ${song.song.line}`);
      this.inst.emote(this.cast[0], 'music');
      this.nextAction = now + 5000;
      return;
    }
    this.inst.say(actor, text);
    if (emote) this.inst.emote(actor, emote);
    this.cue++;
    this.nextAction = now + 5000;
  }

  private startFootball() {
    const field = this.campus.field!;
    for (const side of [1, -1] as const) {
      const names = side === 1 ? ['Ansh', 'Lakshay', 'Jatin', 'Vihaan', 'Mayank'] : ['Parth', 'Abhay', 'Rudra', 'Sumit', 'Aakash'];
      const slots = [[-0.82, 0], [-0.42, -0.48], [-0.42, 0.48], [0.04, -0.58], [0.04, 0.58]];
      for (const [i, [along, across]] of slots.entries()) {
        const spot = pitchPoint(field, along * side * field.halfLength, across * field.halfWidth);
        const actor = this.inst.createNpc(names[i], { ...DEFAULT_AVATAR, shirt: 1, shirtColor: side === 1 ? 0 : 1, hair: (i + 1) % 5, backpack: 0 }, 'campus', spot.x, spot.y);
        this.cast.push(actor);
        this.formation.push({ player: actor, side, along: along * side, across });
      }
    }
    const kushagra = this.inst.npcs.footballPlayer;
    if (kushagra) {
      Object.assign(kushagra, pitchPoint(field, -0.10 * field.halfLength, 0));
      this.formation.push({ player: kushagra, side: 1, along: -0.10, across: 0 });
    }
  }

  private playFootball(dt: number, now: number) {
    const field = this.campus.field!;
    const ball = this.inst.ball;
    const { along, across } = pitchLocal(field, ball.x, ball.y);
    const distance = (p: ServerPlayer) => Math.hypot(p.x - ball.x, p.y - 3 - ball.y);
    const chasers = new Set<PlayerSlot>();
    for (const side of [1, -1]) {
      const team = this.formation.filter((slot) => slot.side === side);
      chasers.add(team.reduce((best, slot) => distance(slot.player) < distance(best.player) ? slot : best));
    }
    const playerOnBall = [...this.inst.players.values()].some((p) => p.socketId && p.area === 'campus' && distance(p) < 24);

    for (const slot of this.formation) {
      const p = slot.player;
      const d = distance(p);
      if (chasers.has(slot) && !playerOnBall) {
        const goal = pitchPoint(field, slot.side * (field.halfLength + 12), 0);
        const receiver = [...this.inst.players.values()].find((player) => {
          if (!player.socketId || player.area !== 'campus' || player.vehicle || this.teams.get(player.id) !== slot.side) return false;
          const position = pitchLocal(field, player.x, player.y);
          const forward = (position.along - along) * slot.side;
          return forward >= 12 && forward <= 9 * TILE && Math.abs(position.across) < field.halfWidth;
        });
        const aim = receiver ?? goal;
        if (d < 18) {
          p.moving = p.running = false;
          if (now >= this.nextAction) {
            this.inst.kick(p, aim);
            this.nextAction = now + 850;
          }
        } else this.walk(p, ball.x, ball.y + 3, dt, 112);
        continue;
      }
      const a = Math.max(-0.86, Math.min(0.86, slot.along + along / field.halfLength * 0.32));
      const c = Math.max(-0.80, Math.min(0.80, slot.across + across / field.halfWidth * 0.26));
      const target = pitchPoint(field, a * field.halfLength, c * field.halfWidth);
      this.walk(p, target.x, target.y, dt, 72);
    }
  }

  private walk(p: ServerPlayer, x: number, y: number, dt: number, speed: number) {
    const dx = x - p.x, dy = y - p.y;
    const length = Math.hypot(dx, dy);
    p.moving = p.running = false;
    if (length < 2) return;
    const direction = Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'left' : 'right') : (dy < 0 ? 'up' : 'down');
    const step = Math.min(length, speed * dt / 1000);
    const map = getArea(p.area)!;
    const moved = moveBody(map, map.indoor ? [] : this.inst.vehicles, null, direction, p.dir, p.x, p.y, dx * step / length, dy * step / length);
    p.moving = p.x !== moved.x || p.y !== moved.y;
    p.running = p.moving && speed > 90;
    Object.assign(p, moved);
  }
}
