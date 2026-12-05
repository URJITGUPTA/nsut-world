# NSUT World

A browser-based multiplayer pixel-art campus inspired by **Netaji Subhas University of Technology, Dwarka**. You can walk the campus, enter buildings, sit on benches, order chai at the tapri, ride a shared cycle or scooter, drive a car around the campus roads, kick a football around the main ground, chat with people nearby and send emotes. Everyone in the same instance shares one clock and the same weather.

> **The map is real.** The campus is generated from OpenStreetMap: roads, footways, lawns, the pond, pitches, gates, the boundary wall and building footprints. It is rotated onto the tile grid at 3.5 m per tile. Academic blocks aren't mapped in OSM yet, so they appear as clearly marked placeholders. See [docs/CAMPUS_BLUEPRINT.md](docs/CAMPUS_BLUEPRINT.md).
>
> Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL.

## Quick start

```bash
npm install
npm run dev
```

- Client: <http://localhost:5190> (Vite + React + Phaser)
- Game server: `:3001` (Node + Socket.IO), proxied by Vite at `/socket.io`

To test multiplayer, open two browser tabs. Each tab is its own player, because session tokens live in `sessionStorage`.

### Playing with friends

- **Same Wi-Fi:** in the game, click **Invite** (top-left) and send the link, for example `http://192.168.x.x:5190/?campus=campus-1`. Your friend joins *your* campus instance. Networks that isolate devices (many office and guest Wi-Fi networks) block this.
- **Anywhere:** host it online. `npm run build && npm start` runs everything in one Node process on `$PORT`, which works on any Node host with WebSocket support. The Invite button then shares the public URL.

### Production

```bash
npm run build        # builds client/dist
npm start            # one Node process serves the client and the socket server on $PORT
```

### Amul wali didi’s dialogue

Sunita answers typed questions at Mother Dairy. The campus guide can answer about food, stamina and the current event. To enable OpenAI replies, set `OPENAI_API_KEY` as a server-side environment variable on Render and redeploy. Set `NPC_OPENAI_MODEL` to override the default `gpt-4.1-mini`. The campus guide also handles replies when OpenAI is unavailable.

## Controls

| Action | Keys |
| --- | --- |
| Walk | W A S D or arrow keys (diagonal speed is normalised) |
| Run | Hold Shift while moving (on touch, push the joystick all the way) |
| Interact (enter, sit, order, read, ride, drive, park, kick) | E |
| Eat held food or drink a held beverage | F or the Eat / Drink button |
| Horn / bell while riding or driving | H |
| Chat with people nearby | Enter, type, Enter |
| Emotes | 1–9, or the emote bar |
| Campus map | M |
| Menu (avatar, settings, leave) | Esc |
| Touch devices | On-screen joystick and E button |

Change the weather or time of day by clicking the clock (top-right) or in Settings during play. You can also type `/time 21` or `/weather sunny|cloudy|rain|storm` in chat. Changes apply to everyone on your campus and are announced in chat, with a short cooldown.

## What's implemented

| Area | Status |
| --- | --- |
| Campus imported from OpenStreetMap: 248×308 tiles of 16px (3.5 m each), with autotiled roads, paths, water, hedges and courts | ✅ |
| About 100 real building footprints, landmarks at their OSM positions, woods, lamps, benches | ✅ |
| 18 enterable interiors (Admin Block, APJ LT Complex, Central Library, SAC, Students' Centre, Mini Auditorium, hostels, T&P and more) | ✅ |
| Collision with wall sliding, interaction range, y-sorted depth | ✅ |
| Avatar editor with 11 layers (skin, hair ×10, hair colour, face, top ×5, colour, bottoms ×5, colour, shoes, accessory, backpack) and 4-direction walk, idle and sit animations | ✅ |
| Real-time multiplayer: rooms per area, interpolation, reconnect with a 20s grace window, instances of 40 players | ✅ |
| Server-side validation: movement budget (speed), collision, door and seat proximity, seat ownership, rate limits, text sanitising | ✅ |
| Interactions: doors, benches/desks/sofas/tables, canteen/tapri/mess/coffee/vending menus, notice boards (shared and persisted), bookshelves, ATMs, coolers, computers, signs | ✅ |
| Shared vehicles, synced for everyone: 30 cycles, 6 scooters and 4 cars. Cars stay on roads, accelerate and brake, have headlights at night and an engine sound. Parked cars block people walking. Abandoned vehicles return to their spot after 3 minutes | ✅ |
| Server-simulated football with goals and score | ✅ |
| Day/night cycle (24 real minutes per day), lamp and window lighting, weather (sunny, cloudy, rain, storm with lightning), cloud shadows | ✅ |
| Procedural audio: birds, crickets, rain, footsteps, UI and world sounds | ✅ |
| Rotating campus events with a mini-map marker | ✅ |
| 22 server-run NPC students who walk campus paths (A*), sit on benches, chat, greet players and reply to "hi". Seated NPCs fill the library, canteen, APJ lab, Smart Class, J.C. Bose and SAC | ✅ |
| Campus wildlife: 9 cats (pet them with E), 6 peacocks (shy, they fan their tails) and 5 monkeys (they snatch snacks from anyone holding food). Server-run, so everyone sees the same animals | ✅ |
| Kalki, a grumpy old man NPC. Hang around him or circle him and he chases you, angry. Walk and he catches you for a lecture; run (Shift) and you get away. Say "sorry" to calm him | ✅ |
| University Athletic Track around the football ground, and the Department of Design compound north of J. C. Bose Hostel (hand-placed, not in OSM) | ✅ |
| Invite links that put friends on the same campus instance (`?campus=`), plus LAN play | ✅ |
| Proximity chat, speech bubbles, emotes, nearby-players list, mini-map and full map | ✅ |
| Supabase anonymous auth and persistent profiles | ✅ Optional (see below) |
| Private messages, friend lists, NPC traffic | ⏭ Roadmap |

## Architecture

```
nsut-world/
├── shared/                 # Pure TS, used by client and server (no DOM, no Phaser)
│   └── src/
│       ├── maps/           # terrain ids, prop catalogue, AreaBuilder, campus blueprint, interiors, Tiled export
│       ├── collision.ts    # one collision implementation for client prediction and server validation
│       ├── vehicles.ts     # vehicle kinds, speeds, boxes, road-only rule, parked-car blocking, exit spots
│       ├── protocol.ts     # typed Socket.IO events
│       ├── avatar.ts       # avatar schema, options, sanitiser
│       ├── content.ts      # menus, books, events, emotes
│       └── world.ts        # clock and weather types
├── server/src/
│   ├── index.ts            # HTTP + Socket.IO, join/reconnect, rate limits, static hosting
│   ├── Instance.ts         # one campus instance: players, areas, seats, cycles, ball, weather, events
│   ├── auth.ts             # optional Supabase token verification
│   └── notices.ts          # persisted notice board
└── client/src/
    ├── game/
    │   ├── art/            # procedural pixel-art generators: tiles, buildings, props, avatar, fx, palette
    │   ├── scenes/         # BootScene (asset overrides), WorldScene (game loop)
    │   ├── systems/        # AreaView (map renderer), CameraRig, Interactions, Lighting, Weather, Audio
    │   ├── entities/       # Character (local and remote players)
    │   └── textures.ts     # texture manager: generate, or use a PNG override
    ├── net/                # NetClient (socket + reconnect), auth (Supabase, optional)
    ├── state/              # tiny store (React ↔ Phaser) and command bus
    └── ui/                 # React HUD: menu, avatar editor, chat, mini-map, panels, touch controls
```

Two decisions shape most of the codebase:

- **The map is data, not an image.** The blueprint, built with `AreaBuilder`, produces terrain, collision and object lists. The client autotiles it into a Phaser tilemap and places sprites. The server loads the same data to validate movement. `npm run export:maps` writes Tiled-compatible JSON to `client/public/maps/`.
- **The art is code, so it is easy to replace.** Every sprite is drawn procedurally from one palette (`client/src/game/art/palette.ts`). To swap in hand-made art, drop a PNG into `client/public/assets/` and list it in `manifest.json`. A failed load falls back to the generated sprite. See [client/public/assets/README.md](client/public/assets/README.md).

More detail is in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

### Sizes

- Tile: 16×16 px, rendered at an integer zoom (2×, 3× or 4× depending on screen) with `pixelArt` and rounded camera.
- Avatar frame: 16×24 px. Sheet layout: 6 columns (idle, walk A, pass, walk B, sit, breath) × 4 rows (down, left, right, up).
- Buildings: footprint in tiles, art extends 30 px above for rooftop water tanks and towers.

## Supabase (optional)

The game runs without Supabase, in guest mode with profiles kept in `localStorage`. To enable accounts and persistent profiles:

1. Create a Supabase project and enable **Anonymous sign-ins** (Auth → Providers).
2. Run [`supabase/schema.sql`](supabase/schema.sql) in the SQL editor.
3. Copy `.env.example` to `client/.env` and set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
4. Set `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` for the server. Add `REQUIRE_AUTH=1` to reject unauthenticated joins.

## Useful scripts

```bash
npm run import:osm                  # rebuild the campus grid from data/osm/nsut-campus.json
npm run export:maps                 # write Tiled JSON for every area
npx tsx shared/scripts/checkMaps.ts # check that every door, seat and exit is reachable from spawn
npm run typecheck
```
