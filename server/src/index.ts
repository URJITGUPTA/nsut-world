import { randomBytes, randomUUID } from 'node:crypto';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { createGzip } from 'node:zlib';
import { networkInterfaces } from 'node:os';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Server } from 'socket.io';
import {
  EMOTES,
  INSTANCE_CAPACITY,
  NAME_MAX,
  NAME_MIN,
  NPC_QUESTION_MAX,
  SNAPSHOT_HZ,
  BALL_HZ,
  WEATHERS,
  VOICE_FRAME_SAMPLES,
  formatHour,
  getArea,
  nearestFree,
  sanitizeAvatar,
  type ClientToServer,
  type ServerToClient,
  type Weather,
} from '@nsut/shared';
import { authMode, requireAuth, verifyAccessToken } from './auth';
import { CORRECTED_MESS_NOTICE, MESS_COMPLETE } from './missions';
import { Instance, sanitizeText, type ServerPlayer } from './Instance';
import { NoticeStore } from './notices';
import { RateLimiter } from './rate';

const here = dirname(fileURLToPath(import.meta.url));
const DEV = process.env.NODE_ENV !== 'production';
// In development use GAME_PORT (PORT is often claimed by tooling); in production honour PORT for hosts.
const PORT = Number((DEV ? process.env.GAME_PORT : process.env.PORT) ?? 3001);
const LISTEN_HOST = process.env.NSUT_LISTEN_HOST;
const DIST = resolve(here, '../../client/dist');

// ------------------------------------------------------------------ HTTP (static + health)
const MIME: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };

const http = createServer((req, res) => {
  const url = new URL(req.url ?? '/', 'http://x');
  if (url.pathname === '/api/invite') {
    // LAN addresses so an invite link works from other devices on the same network.
    const lan = Object.values(networkInterfaces())
      .flat()
      .filter((a) => a && a.family === 'IPv4' && !a.internal)
      .map((a) => a!.address);
    // Prefer normal home/office LAN ranges; VPN / CGNAT interfaces confuse people.
    const privateLan = lan.filter((ip) => /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip));
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ lan: privateLan.length ? privateLan : lan }));
    return;
  }
  if (url.pathname === '/api/health') {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ ok: true, auth: authMode, instances: instances.map((i) => ({ id: i.id, players: i.activeCount })) }));
    return;
  }
  if (!existsSync(DIST)) {
    res.writeHead(404, { 'content-type': 'text/plain' });
    res.end('NSUT World server. In development, open the Vite client at http://localhost:5190');
    return;
  }
  let file = normalize(join(DIST, decodeURIComponent(url.pathname)));
  if (!file.startsWith(DIST)) {
    res.writeHead(403).end();
    return;
  }
  if (!existsSync(file) || statSync(file).isDirectory()) {
    if (url.pathname.startsWith('/assets/')) {
      res.writeHead(404).end();
      return;
    }
    file = join(DIST, 'index.html');
  }
  const extension = extname(file);
  const stat = statSync(file);
  const etag = `W/"${stat.size.toString(16)}-${Math.trunc(stat.mtimeMs).toString(16)}"`;
  const compressible = ['.html', '.js', '.css', '.webmanifest', '.svg', '.json'].includes(extension);
  const gzip = compressible && String(req.headers['accept-encoding'] ?? '').split(',').some((entry) =>
    /^gzip(?:\s*;\s*q=(?:1(?:\.0*)?|0\.\d*[1-9]\d*))?$/i.test(entry.trim()));
  const headers: Record<string, string> = {
    'Content-Type': MIME[extension] ?? 'application/octet-stream',
    'Cache-Control': /^\/assets\/index-[\w-]+\.(js|css)$/.test(url.pathname)
      ? 'public, max-age=31536000, immutable' : 'no-cache',
    ETag: etag,
  };
  if (compressible) headers.Vary = 'Accept-Encoding';
  if ((req.method === 'GET' || req.method === 'HEAD') &&
    req.headers['if-none-match']?.split(',').some((tag) => tag.trim() === etag || tag.trim() === '*')) {
    res.writeHead(304, headers).end();
    return;
  }
  if (gzip) headers['Content-Encoding'] = 'gzip';
  else headers['Content-Length'] = String(stat.size);
  res.writeHead(200, headers);
  if (req.method === 'HEAD') return void res.end();
  const stream = createReadStream(file);
  stream.on('error', () => res.destroy());
  if (gzip) stream.pipe(createGzip()).pipe(res);
  else stream.pipe(res);
});

const io = new Server<ClientToServer, ServerToClient>(http, {
  cors: DEV ? { origin: true } : undefined,
  perMessageDeflate: { threshold: 256 },
  httpCompression: { threshold: 256 },
  pingInterval: 10_000,
  pingTimeout: 8_000,
  maxHttpBufferSize: 16_000,
});

// ------------------------------------------------------------------ instances
const notices = new NoticeStore(resolve(here, '../data/notices.json'));
const instances: Instance[] = [];
const byToken = new Map<string, { inst: Instance; player: ServerPlayer }>();

function pickInstance(preferred?: string) {
  // Invite links name an instance so friends land on the same campus.
  const wanted = typeof preferred === 'string' ? instances.find((i) => i.id === preferred && i.activeCount < INSTANCE_CAPACITY) : undefined;
  if (wanted) return wanted;
  let inst = instances.find((i) => i.activeCount < INSTANCE_CAPACITY);
  if (!inst) {
    inst = new Instance(`campus-${instances.length + 1}`, io, notices);
    instances.push(inst);
    console.log(`[instance] created ${inst.id}`);
  }
  return inst;
}

function cleanName(raw: unknown, inst: Instance) {
  let name = sanitizeText(raw, NAME_MAX).replace(/[^\p{L}\p{N} _.\-]/gu, '');
  if (name.length < NAME_MIN) name = `Student${Math.floor(Math.random() * 900 + 100)}`;
  const taken = new Set([...inst.players.values()].filter((p) => !p.npc).map((p) => p.name.toLowerCase()));
  let final = name;
  for (let n = 2; taken.has(final.toLowerCase()); n++) final = `${name.slice(0, NAME_MAX - 3)}#${n}`;
  return final;
}

io.on('connection', (socket) => {
  let ctx: { inst: Instance; player: ServerPlayer } | null = null;

  socket.on('join', async (req, ack) => {
    if (typeof ack !== 'function') return;
    if (ctx) return ack({ ok: false, error: 'Already joined.' });
    const userId = await verifyAccessToken(req?.accessToken);
    if (requireAuth && !userId) return ack({ ok: false, error: 'Please sign in to join.' });

    // Reconnection: resume a ghost session within the grace window.
    const prev = typeof req?.token === 'string' ? byToken.get(req.token) : undefined;
    if (prev && prev.player.userId === userId && prev.inst.players.has(prev.player.id)) {
      ctx = prev;
      const p = prev.player;
      if (p.socketId && p.socketId !== socket.id) io.sockets.sockets.get(p.socketId)?.disconnect(true);
      p.avatar = sanitizeAvatar(req.avatar);
      p.snapshotDeltas = req?.snapshotDeltas === true;
      prev.inst.attach(p, socket);
      prev.inst.broadcastOnline();
      console.log(`[join] ${p.name} resumed in ${prev.inst.id}/${p.area}`);
    } else {
      const inst = pickInstance(req?.campus);
      const map = getArea('campus')!;
      const spawn = nearestFree(map, map.spawn.x + (Math.random() * 48 - 24), map.spawn.y + (Math.random() * 32 - 16));
      const token = randomBytes(18).toString('base64url');
      const player: ServerPlayer = {
        id: randomUUID().slice(0, 8),
        name: cleanName(req?.name, inst),
        avatar: sanitizeAvatar(req?.avatar),
        area: 'campus',
        x: spawn.x,
        y: spawn.y,
        dir: 'up',
        moving: false,
        seat: null,
        vehicle: null,
        held: null,
        heldUntil: 0,
        token,
        socketId: socket.id,
        lastMoveAt: Date.now(),
        moveBudget: 0,
        disconnectedAt: null,
        userId,
        npc: false,
        snapshotDeltas: req?.snapshotDeltas === true,
        limits: {
          chat: new RateLimiter(5, 1.2),
          emote: new RateLimiter(4, 2),
          move: new RateLimiter(40, 30),
          interact: new RateLimiter(6, 3),
          world: new RateLimiter(2, 1 / 6),
        },
      };
      ctx = { inst, player };
      byToken.set(token, ctx);
      if (req?.progress?.version === 1) {
        inst.missions.restore(player, req.progress);
        inst.showtime.restore(player, req.progress.showtime);
      }
      inst.addPlayer(player, socket);
      console.log(`[join] ${player.name} (${player.id}) -> ${inst.id}`);
      inst.systemChat(null, `${player.name} arrived on campus.`);
    }
    const { inst, player: p } = ctx;
    ack({
      ok: true,
      selfId: p.id,
      token: p.token,
      name: p.name,
      instance: inst.id,
      area: p.area,
      x: p.x,
      y: p.y,
      dir: p.dir,
      world: inst.world,
      roster: inst.rosterFor(p.area).filter((r) => r.id !== p.id),
      notices: notices.all(),
      event: inst.event,
      showtime: inst.showtime.status(p),
      journal: inst.missions.status(p),
      progress: inst.progressFor(p),
      online: inst.activeCount,
    });
  });

  const voicePackets = new RateLimiter(5, 28);
  const voiceToggles = new RateLimiter(4, 2);
  socket.on('voiceEnable', (enabled, format, codec) => {
    if (!ctx || ctx.player.socketId !== socket.id || typeof enabled !== 'boolean') return;
    if (enabled && !voiceToggles.take()) return;
    ctx.player.voiceEnabled = enabled;
    ctx.player.voiceFormat = format === 'base64' ? format : undefined;
    ctx.player.voiceCodec = codec === 'mulaw' ? codec : undefined;
    ctx.player.voicePeerKey = undefined;
  });
  socket.on('voiceFrame', (pcm) => {
    if (!ctx || ctx.player.socketId !== socket.id || !voicePackets.take()) return;
    const bytes = VOICE_FRAME_SAMPLES * (ctx.player.voiceCodec === 'mulaw' ? 1 : 2);
    const decoded = typeof pcm === 'string' && pcm.length === Math.ceil(bytes / 3) * 4 ? Buffer.from(pcm, 'base64') : pcm;
    if (!Buffer.isBuffer(decoded) || decoded.length !== bytes) return;
    ctx.inst.relayVoice(ctx.player, decoded);
  });

  socket.on('meetFlag', (enabled, ack) => {
    if (typeof ack !== 'function') return;
    if (!ctx || ctx.player.socketId !== socket.id || typeof enabled !== 'boolean' || !ctx.player.limits.interact.take()) return ack(false);
    ctx.inst.setMeetFlag(ctx.player, enabled);
    ack(true);
  });

  socket.on('followMeetFlag', (host, ack) => {
    if (typeof ack !== 'function') return;
    if (!ctx || ctx.player.socketId !== socket.id || (host !== null && typeof host !== 'string') ||
      !ctx.player.limits.interact.take()) return ack(false);
    ack(ctx.inst.followMeetFlag(ctx.player, host));
  });

  socket.on('eventActivity', (endsAt, action, ack) => {
    if (typeof ack !== 'function') return;
    if (!ctx || ctx.player.socketId !== socket.id || (action !== null && typeof action !== 'string') ||
      !ctx.player.limits.interact.take()) return ack({ ok: false, error: 'Try again in a moment.' });
    ack(ctx.inst.eventActivity(ctx.player, endsAt, action));
  });

  socket.on('move', (m) => {
    if (!ctx || !m || !ctx.player.limits.move.take()) return;
    ctx.inst.handleMove(ctx.player, Number(m.x), Number(m.y), m.dir, !!m.moving, !!m.running);
  });

  socket.on('door', (doorId, ack) => {
    if (!ctx || typeof ack !== 'function' || typeof doorId !== 'string') return;
    if (!ctx.player.limits.interact.take()) return ack({ ok: false, error: 'Slow down!' });
    ack(ctx.inst.useDoor(ctx.player, doorId, socket));
  });

  socket.on('interact', (req, ack) => {
    if (!ctx || typeof ack !== 'function' || !req || typeof req.objectId !== 'string') return;
    if (!ctx.player.limits.interact.take()) return ack({ ok: false, error: 'Slow down!' });
    const result = ctx.inst.interact(ctx.player, { objectId: req.objectId, action: typeof req.action === 'string' ? req.action : undefined, seat: typeof req.seat === 'number' ? req.seat : undefined });
    if (result.ok && result.message === MESS_COMPLETE && req.action === 'mess-pin' &&
      !notices.all().some((n) => n.text === CORRECTED_MESS_NOTICE)) {
      notices.add(CORRECTED_MESS_NOTICE, ctx.player.name);
      for (const inst of instances) for (const q of inst.players.values()) if (q.socketId) io.to(q.socketId).emit('notices', notices.all());
    }
    if (result.ok && (result.journal || result.showtime)) socket.emit('progress', ctx.inst.progressFor(ctx.player));
    ack(result);
  });

  const questions = new RateLimiter(3, 1 / 8);
  let awaitingAnswer = false;
  socket.on('askNpc', async (id, text, ack) => {
    if (typeof ack !== 'function') return;
    const current = ctx;
    if (!current || current.player.socketId !== socket.id) return ack({ ok: false, error: 'Join campus to ask a question.' });
    const question = sanitizeText(text, NPC_QUESTION_MAX);
    if (typeof id !== 'string' || typeof text !== 'string' || !question || text.length > NPC_QUESTION_MAX) {
      return ack({ ok: false, error: `Enter a question up to ${NPC_QUESTION_MAX} characters.` });
    }
    if (awaitingAnswer || !questions.take()) return ack({ ok: false, error: 'Give didi a moment and try again.' });
    awaitingAnswer = true;
    try {
      const answer = await current.inst.askNpc(current.player, id, question);
      if (socket.connected && current.player.socketId === socket.id) ack(answer);
    } finally {
      awaitingAnswer = false;
    }
  });

  const consume = (ack: Parameters<ClientToServer['consume']>[0], foodOnly = false) => {
    if (typeof ack !== 'function') return;
    if (!ctx || ctx.player.socketId !== socket.id || !ctx.player.limits.interact.take()) {
      return ack({ ok: false, error: 'Try again in a moment.' });
    }
    ack(ctx.inst.consume(ctx.player, foodOnly ? 'eat' : undefined));
  };
  socket.on('consume', (ack) => consume(ack));
  socket.on('eat', (ack) => consume(ack, true));

  socket.on('stand', () => {
    if (ctx) ctx.inst.standUp(ctx.player);
  });

  socket.on('honk', () => {
    if (ctx && ctx.player.limits.emote.take()) ctx.inst.honk(ctx.player);
  });

  socket.on('kick', () => {
    if (ctx && ctx.player.limits.interact.take()) ctx.inst.kick(ctx.player);
  });

  socket.on('chat', (text) => {
    if (!ctx) return;
    if (!ctx.player.limits.chat.take()) return;
    ctx.inst.chat(ctx.player, text);
  });

  socket.on('emote', (e) => {
    if (!ctx || !EMOTES.includes(e) || !ctx.player.limits.emote.take()) return;
    ctx.inst.emote(ctx.player, e);
  });

  socket.on('profile', (p) => {
    if (!ctx || !p) return;
    const { inst, player } = ctx;
    if (p.avatar) player.avatar = sanitizeAvatar(p.avatar);
    if (typeof p.name === 'string' && p.name !== player.name) player.name = cleanName(p.name, inst);
    io.to(inst.room(player.area)).emit('roster', { add: [inst.info(player)] });
  });

  socket.on('postNotice', (text, ack) => {
    if (!ctx || typeof ack !== 'function') return;
    if (!ctx.player.limits.chat.take()) return ack({ ok: false, error: 'Slow down!' });
    const clean = sanitizeText(text, 160);
    if (clean.length < 4) return ack({ ok: false, error: 'Write a little more.' });
    notices.add(clean, ctx.player.name);
    for (const inst of instances) for (const q of inst.players.values()) if (q.socketId) io.to(q.socketId).emit('notices', notices.all());
    ack({ ok: true });
  });

  // Any player can change the campus weather / time of day. It's shared by
  // everyone in the instance, so it's rate-limited and announced.
  socket.on('setWorld', (p) => {
    if (!ctx || !p) return;
    if (!ctx.player.limits.world.take()) {
      socket.emit('chat', { id: 'system', name: 'NSUT', text: 'Easy! The sky needs a few seconds between changes.', t: Date.now(), kind: 'system' });
      return;
    }
    const hour = typeof p.hour === 'number' && p.hour >= 0 && p.hour < 24 ? p.hour : undefined;
    const weather = WEATHERS.includes(p.weather as Weather) ? (p.weather as Weather) : undefined;
    if (hour === undefined && weather === undefined) return;
    ctx.inst.setWorld(hour, weather);
    const what = weather ? `the weather to ${{ sunny: 'sunny', cloudy: 'cloudy', rain: 'rain', storm: 'a thunderstorm' }[weather]}` : `the time to ${formatHour(hour!)}`;
    ctx.inst.systemChat(null, `${ctx.player.name} changed ${what}.`);
  });

  socket.on('disconnect', () => {
    if (!ctx) return;
    const { inst, player } = ctx;
    if (player.socketId !== socket.id) return; // superseded by a reconnect
    inst.detach(player);
    io.to(inst.room(player.area)).emit('roster', { remove: [player.id] });
    inst.broadcastOnline();
    console.log(`[leave] ${player.name} (grace ${Math.round(20)}s)`);
  });
});

// ------------------------------------------------------------------ loops
setInterval(() => {
  for (const inst of instances) inst.tick();
  for (const [token, c] of byToken) if (!c.inst.players.has(c.player.id)) byToken.delete(token);
}, 1000 / SNAPSHOT_HZ);

let lastBall = Date.now();
setInterval(() => {
  const now = Date.now();
  const dt = (now - lastBall) / 1000;
  lastBall = now;
  for (const inst of instances) inst.stepBall(dt);
}, 1000 / BALL_HZ);

pickInstance();
const listening = () => console.log(`NSUT World server on ${LISTEN_HOST ?? ''}:${PORT} (auth: ${authMode}${DEV ? ', dev' : ''})`);
if (LISTEN_HOST) http.listen(PORT, LISTEN_HOST, listening);
else http.listen(PORT, listening);
