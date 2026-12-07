import { useEffect, useMemo, useRef, useState } from 'react';
import { TILE, LANDMARKS, distToObject, type AreaMap, type CampusLocation, type MapObject } from '@nsut/shared';
import { TERRAIN_COLORS } from '../game/art/palette';
import type { NetClient } from '../net/NetClient';
import { store, toast, useStore } from '../state/store';

const BUILDING_FILL: Record<string, string> = {
  glass: '#cfd6dc',
  library: '#efe3c4',
  canteen: '#e3a95e',
  sports: '#e8ecef',
  academic: '#b16d57',
  boyshostel: '#a45b47',
  hostel: '#e8d596',
  hostelg: '#e6b6a6',
  quarters: '#ddd2bc',
  service: '#b9b4a8',
  health: '#f1efe9',
  temple: '#e58a52',
};

const isShopMarker = (o: MapObject) => o.type === 'nescafe' || o.type === 'chillpoint';

/** Bake the campus into a 1px-per-tile image once. */
function bake(map: AreaMap) {
  const c = document.createElement('canvas');
  c.width = map.width;
  c.height = map.height;
  const g = c.getContext('2d')!;
  const img = g.createImageData(map.width, map.height);
  for (let i = 0; i < map.terrain.length; i++) {
    const hex = TERRAIN_COLORS[map.terrain[i]] ?? '#000000';
    const n = parseInt(hex.slice(1), 16);
    img.data[i * 4] = (n >> 16) & 255;
    img.data[i * 4 + 1] = (n >> 8) & 255;
    img.data[i * 4 + 2] = n & 255;
    img.data[i * 4 + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  for (const o of map.objects) {
    if (o.type === 'building') {
      g.fillStyle = BUILDING_FILL[o.style ?? ''] ?? '#b5523b';
      g.fillRect(o.x, o.y, o.w, o.h);
      g.fillStyle = 'rgba(0,0,0,0.3)';
      g.fillRect(o.x, o.y + o.h - 1, o.w, 1);
    } else if (isShopMarker(o)) {
      g.fillStyle = o.type === 'chillpoint' ? '#4aa9ac' : '#ac7051';
      g.fillRect(o.x, o.y, o.w, o.h);
    } else if (o.type.startsWith('tree')) {
      g.fillStyle = '#3f7a35';
      g.fillRect(o.x, o.y, 1, 1);
    }
  }
  return c;
}

const SHORT: [RegExp, string][] = [
  [/Administrative Block/, 'Admin'],
  [/APJ Abdul Kalam LT Complex/, 'APJ LT Complex'],
  [/Student Activity Centre/, 'SAC'],
  [/Training & Placement/, 'T&P'],
  [/Fashion Technology Block/, 'Fashion Tech'],
  [/ \(unmapped\)/, ' ?'],
];
const short = (n: string) => SHORT.reduce((s, [re, r]) => s.replace(re, r), n);

function drawLabels(g: CanvasRenderingContext2D, objects: MapObject[], scale: number, ox: number, oy: number) {
  g.font = '10px Silkscreen, monospace';
  g.textAlign = 'center';
  for (const o of objects) {
    if ((o.type !== 'building' && !isShopMarker(o)) || o.label === false) continue;
    const label = short(o.name ?? '');
    const cx = (o.x + o.w / 2) * scale - ox,
      cy = (o.y + o.h / 2) * scale - oy;
    if (o.source === 'placeholder') {
      g.save();
      g.setLineDash([3, 3]);
      g.strokeStyle = '#fbf6e8';
      g.strokeRect(o.x * scale - ox, o.y * scale - oy, o.w * scale, o.h * scale);
      g.restore();
    }
    const tw = g.measureText(label).width + 6;
    const labelX = Math.max(tw / 2, Math.min(cx, g.canvas.width - tw / 2));
    g.fillStyle = o.source === 'placeholder' ? 'rgba(93,97,104,0.9)' : 'rgba(42,34,48,0.85)';
    g.fillRect(labelX - tw / 2, cy - 7, tw, 13);
    g.fillStyle = '#fbf6e8';
    g.fillText(label, labelX, cy + 3);
  }
}

/** Corner mini-map (a window that follows the player) and full campus map (M). */
export function Minimap({ map, mobile, net }: { map: AreaMap; mobile: boolean; net: NetClient | null }) {
  const big = useStore((s) => s.bigMap);
  const area = useStore((s) => s.area);
  const selfId = useStore((s) => s.selfId);
  const players = useStore((s) => s.campusPlayers);
  const followed = useStore((s) => s.followedFlag);
  const campusEvent = useStore((s) => s.event);
  const ownFlag = players.find((p) => p.id === selfId)?.flag;
  const [selected, setSelected] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const active = players.find((p) => p.id === selected);
  const list = players.filter((p) => p.id !== selfId);
  const landmarks = useMemo(() => map.objects.filter((o) => o.name && o.label !== false && (o.type === 'building' || isShopMarker(o))), [map]);
  const describe = (p: CampusLocation) => {
    if (p.area !== 'campus') return `Inside ${p.areaName}`;
    let best: MapObject | undefined;
    let distance = 12 * TILE;
    for (const landmark of landmarks) {
      const d = distToObject(landmark, p.x, p.y);
      if (d < distance) {
        best = landmark;
        distance = d;
      }
    }
    return best?.name ? `Near ${short(best.name)}` : 'Outdoors';
  };
  const ref = useRef<HTMLCanvasElement>(null);
  const close = () => store.set({ bigMap: false });
  const setFlag = (enabled: boolean) => {
    if (!net || saving) return;
    setSaving(true);
    net.socket.timeout(4500).emit('meetFlag', enabled, (err, ok) => {
      setSaving(false);
      if (err || !ok) toast('Could not update your flag. Try again.');
      else toast(enabled ? 'Meet-here flag shared.' : 'Meet-here flag removed.');
    });
  };
  const base = useMemo(() => bake(map), [map]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const s = store.get();
      if (s.chatFocused || s.panel || s.escMenu || e.repeat) return;
      if (e.key.toLowerCase() === 'm') store.set({ bigMap: !s.bigMap });
      if (e.key === 'Escape' && s.bigMap) {
        e.stopImmediatePropagation();
        store.set({ bigMap: false });
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  const [viewport, setViewport] = useState(() => ({ width: innerWidth, height: innerHeight }));
  useEffect(() => {
    const resize = () => setViewport({ width: innerWidth, height: innerHeight });
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, []);
  const side = viewport.width >= 640;
  const fit = Math.max(0.45, Math.min((viewport.width - (side ? 260 : 52)) / map.width, (viewport.height * 0.85 - (side ? 116 : 220)) / map.height));
  const scale = big ? fit : 2;
  const W = big ? Math.round(map.width * scale) : 180;
  const H = big ? Math.round(map.height * scale) : 130;

  useEffect(() => {
    if (!big && (mobile || area !== 'campus')) return;
    let raf = 0;
    let lastDraw = -Infinity;
    const draw = (time: number) => {
      raf = requestAnimationFrame(draw);
      if (time - lastDraw < 100) return;
      lastDraw = time;
      const c = ref.current;
      if (c) {
        const g = c.getContext('2d')!;
        g.imageSmoothingEnabled = false;
        const s = store.get();
        const self = (s.area === 'campus' ? s.self : s.campusPlayers.find((p) => p.id === s.selfId)) ?? map.spawn;
        // Window origin (px in scaled map space)
        const ox = big ? 0 : Math.max(0, Math.min(map.width * scale - W, (self.x / TILE) * scale - W / 2));
        const oy = big ? 0 : Math.max(0, Math.min(map.height * scale - H, (self.y / TILE) * scale - H / 2));
        g.fillStyle = '#2c4a2a';
        g.fillRect(0, 0, W, H);
        g.drawImage(base, -ox, -oy, map.width * scale, map.height * scale);
        if (big) drawLabels(g, map.objects, scale, ox, oy);
        if (!big) for (const d of s.dots) {
          if (!d.npc) continue;
          g.fillStyle = '#9aa3ad';
          g.fillRect((d.x / TILE) * scale - ox - 2, (d.y / TILE) * scale - oy - 2, 4, 4);
        }
        for (const p of s.campusPlayers) {
          if (p.id === s.selfId) continue;
          const x = p.x / TILE * scale - ox;
          const y = p.y / TILE * scale - oy;
          g.fillStyle = '#18232d';
          g.fillRect(x - 4, y - 4, 8, 8);
          g.fillStyle = p.id === selected ? '#e5f7ff' : '#62ccff';
          g.fillRect(x - 3, y - 3, 6, 6);
        }
        if (s.event) {
          const t = performance.now() / 300;
          g.fillStyle = Math.sin(t) > 0 ? '#e0a82e' : '#7a1f2e';
          g.fillRect(s.event.x * scale - ox - 3, s.event.y * scale - oy - 3, 7, 7);
        }
        const tracked = s.journal?.missions.find((m) => m.id === s.trackedMission && !m.complete);
        const showtime = s.trackedMission === 'showtime' && s.showtime?.stage !== 'complete' ? s.showtime : null;
        const expired = showtime?.endsAt && showtime.endsAt <= Date.now();
        const marker = showtime ? (expired ? LANDMARKS.miniaud : showtime.marker) : tracked?.marker;
        if (marker) {
          const x = marker.x * scale - ox;
          const y = marker.y * scale - oy;
          g.fillStyle = '#2a2230';
          g.fillRect(x - 4, y - 4, 9, 9);
          g.fillStyle = '#c79eff';
          g.fillRect(x - 2, y - 2, 5, 5);
        }
        g.fillStyle = '#2a2230';
        g.fillRect((self.x / TILE) * scale - ox - 3, (self.y / TILE) * scale - oy - 3, 6, 6);
        g.fillStyle = '#f2c14e';
        g.fillRect((self.x / TILE) * scale - ox - 2, (self.y / TILE) * scale - oy - 2, 4, 4);
        for (const { id, flag } of s.campusPlayers) {
          if (!flag) continue;
          const x = Math.round(flag.x / TILE * scale - ox);
          const y = Math.round(flag.y / TILE * scale - oy);
          g.fillStyle = '#271730';
          g.fillRect(x - 2, y - 14, 13, 10);
          g.fillRect(x - 2, y - 4, 4, 5);
          g.fillStyle = id === s.followedFlag ? '#ffddb7' : '#ff86cb';
          g.fillRect(x - 1, y - 13, 2, 13);
          g.fillRect(x + 1, y - 13, 9, 7);
        }
        const focus = s.campusPlayers.find((p) => p.id === selected);
        if (big && focus) {
          const x = Math.round(focus.x / TILE * scale);
          const y = Math.round(focus.y / TILE * scale);
          g.font = '12px Pixelify Sans, monospace';
          g.textAlign = 'center';
          const width = g.measureText(focus.name).width + 10;
          const labelX = Math.max(width / 2, Math.min(x, W - width / 2));
          const labelY = Math.max(19, y - 14);
          g.strokeStyle = '#e5f7ff';
          g.strokeRect(x - 6, y - 6, 12, 12);
          g.fillStyle = '#18232d';
          g.fillRect(labelX - width / 2, labelY - 13, width, 17);
          g.fillStyle = '#fff7e8';
          g.fillText(focus.name, labelX, labelY);
        }
      }
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [area, base, big, map, mobile, scale, selected, W, H]);

  if (big) {
    return (
      <div className="pointer-events-auto fixed inset-0 z-40 grid place-items-center bg-ink-900/75 p-4" onClick={close}>
        <div className="px-panel-dark campus-map-dialog" role="dialog" aria-label="Campus map" onClick={(e) => e.stopPropagation()}>
          <header className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-xs">NSUT Campus</h2>
            <button className="px-btn alt px-3 py-1 text-xs" onClick={close}>Close map</button>
          </header>
          <div className="campus-map-body">
            <div>
              <canvas
                ref={ref}
                width={W}
                height={H}
                style={{ width: W, height: H }}
                aria-label="Campus map showing players and meet-here flags"
                onClick={(e) => {
                  const r = e.currentTarget.getBoundingClientRect();
                  const x = (e.clientX - r.left) * W / r.width;
                  const y = (e.clientY - r.top) * H / r.height;
                  const nearest = [...list].reverse().find((p) => Math.hypot(p.x / TILE * scale - x, p.y / TILE * scale - y) <= 10);
                  setSelected(nearest?.id ?? null);
                }}
              />
              <p className="mt-1 text-xs text-cream-200">Gold · You &nbsp; Blue · Players &nbsp; Pink · Meet-here flags &nbsp; Purple · Mission</p>
              <p className="text-xs text-cream-200/70">Map data © OpenStreetMap contributors (ODbL)</p>
            </div>
            <div className="campus-map-players">
              <div className="flex flex-wrap items-center gap-2">
                <button className="px-btn gold px-2 text-xs" disabled={!net || saving} onClick={() => setFlag(true)}>{ownFlag ? 'Move my flag here' : 'Flag my location'}</button>
                {ownFlag && <button className="px-btn alt px-2 text-xs" disabled={saving} onClick={() => setFlag(false)}>Remove my flag</button>}
              </div>
              {ownFlag && <div className="mt-2 text-sm text-[#ffb9df]">
                <strong>My meetup</strong>
                {players.some((p) => p.followingFlag === selfId) ?
                  <ul>{players.filter((p) => p.followingFlag === selfId).map((p) =>
                    <li key={p.id}>{p.name} · {p.atMeetup ? 'Arrived' : 'On the way'}</li>)}</ul>
                  : <p>When players follow your flag, they’ll appear here.</p>}
              </div>}
              {campusEvent && <button className="px-btn alt mt-2 min-h-9 px-2 text-xs" onClick={() =>
                store.set({ trackedEvent: campusEvent.endsAt, bigMap: false })}>Directions to {campusEvent.where}</button>}
              <h3 className="mt-3 font-display text-xs">Players online</h3>
              {!list.length && <p className="text-cream-200">No other players on this campus.</p>}
              <ul className="scroll-thin mt-2 space-y-2 overflow-auto">
                {list.map((p) => (
                  <li key={p.id} className="border-l-2 border-[#62ccff] bg-black/25 px-2">
                    <button className="w-full py-1 text-left" aria-pressed={selected === p.id} onClick={() => setSelected(p.id)}>
                      <span className="block font-semibold">{p.name}</span>
                      <span className="block text-sm text-cream-200">{describe(p)}</span>
                    </button>
                    {p.followingFlag && <p className="mb-1 text-sm text-[#ffb9df]">
                      {p.atMeetup ? 'Arrived at' : 'On the way to'} {p.followingFlag === selfId ? 'your' : `${players.find((host) => host.id === p.followingFlag)?.name ?? 'a player'}’s`} meetup
                    </p>}
                    {p.flag && (
                      <button className="mb-1 w-full text-left text-[#ffb9df] underline" disabled={!net} onClick={() => net?.followMeetFlag(p.id, close)}>
                        {followed === p.id ? 'Resume following' : 'Follow flag'} · {describe(p.flag)}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
              {active && <p className="mt-2 text-sm text-[#aee4ff]" role="status">Highlighted {active.name} on the map.</p>}
            </div>
          </div>
        </div>
      </div>
    );
  }
  if (mobile) return null;
  if (area !== 'campus') {
    return <button className="px-btn alt pointer-events-auto absolute bottom-3 right-3 z-20 text-xs" onClick={() => store.set({ bigMap: true })}>Map</button>;
  }
  return (
    <button className="px-panel-dark pointer-events-auto absolute bottom-3 right-3 z-20 hidden p-1 sm:block" onClick={() => store.set({ bigMap: true })} aria-label="Open campus map (M)" title="Campus map (M)">
      <canvas ref={ref} width={W} height={H} style={{ width: W, height: H, imageRendering: 'pixelated' }} />
    </button>
  );
}
