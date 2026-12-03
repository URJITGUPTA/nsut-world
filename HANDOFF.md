# Handoff — NSUT World (2026-11-13)

## State
- Phases 1–5 and most of 6 are built and tested in the browser with two clients: movement, collision, interiors, chat, emotes, seats, menus, cycles, night and rain.
- `npm run dev` starts the client on :5190 and the server on :3001.

## Next steps
1. Done (Nov 13): the campus is imported from OpenStreetMap. Remaining gap: academic blocks aren't in OSM, so they are placeholders. Map them on OSM, re-import, and wire them up in `ENTERABLE` (`docs/CAMPUS_BLUEPRINT.md`).
2. Done: drivable cars and scooters (Nov 13). Possible next: NPC traffic, fuel or parking rules, car passengers.
3. Friends and private messages (needs Supabase tables).
4. Replace procedural art with hand-made PNGs where wanted (manifest overrides).
5. Persist player position and outfit per user in Supabase.

## Recently added
- University Athletic Track and the Department of Design compound, both hand-placed (`TRACK` / `DESIGN` in `shared/src/maps/campus.ts`, `source: 'manual'`). Kalki, the angry old man NPC (`server/src/kalki.ts`). Both added Nov 13.
- Campus wildlife (`server/src/animals.ts`), Nov 13.
- NPC students (`server/src/npcs.ts`) and invite links / LAN play (Nov 13).

## Known limitations
- Notices are stored in a JSON file on the server, which is not suitable for multiple server processes. Move them to Supabase before scaling.
- A single Node process holds all instances in memory. Horizontal scaling would need sticky sessions or the Socket.IO Redis adapter.
