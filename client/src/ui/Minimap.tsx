import { useEffect, useMemo, useRef, useState } from 'react';
import { TILE, type AreaMap, type MapObject } from '@nsut/shared';
import { TERRAIN_COLORS } from '../game/art/palette';
import { store, useStore } from '../state/store';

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
};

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
    } else if (o.type === 'nescafe') {
      g.fillStyle = '#ac7051';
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
    if ((o.type !== 'building' && o.type !== 'nescafe') || o.label === false) continue;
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
    g.fillStyle = o.source === 'placeholder' ? 'rgba(93,97,104,0.9)' : 'rgba(42,34,48,0.85)';
    g.fillRect(cx - tw / 2, cy - 7, tw, 13);
    g.fillStyle = '#fbf6e8';
    g.fillText(label, cx, cy + 3);
  }
}

/** Corner mini-map (a window that follows the player) and full campus map (M). */
export function Minimap({ map, mobile }: { map: AreaMap; mobile: boolean }) {
  const big = useStore((s) => s.bigMap);
  const ref = useRef<HTMLCanvasElement>(null);
  const base = useMemo(() => bake(map), [map]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.key === 'm' || e.key === 'M') && !store.get().chatFocused && !store.get().panel) store.set({ bigMap: !store.get().bigMap });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const [viewport, setViewport] = useState(() => ({ width: innerWidth, height: innerHeight }));
  useEffect(() => {
    const resize = () => setViewport({ width: innerWidth, height: innerHeight });
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, []);
  const fit = Math.max(0.5, Math.floor(Math.min((viewport.width - 64) / map.width, (viewport.height - 110) / map.height) * 2) / 2);
  const scale = big ? fit : 2;
  const W = big ? Math.round(map.width * scale) : 180;
  const H = big ? Math.round(map.height * scale) : 130;

  useEffect(() => {
    if (mobile && !big) return;
    let raf = 0;
    const draw = () => {
      const c = ref.current;
      if (c) {
        const g = c.getContext('2d')!;
        g.imageSmoothingEnabled = false;
        const s = store.get();
        const self = s.self ?? { x: map.spawn.x, y: map.spawn.y };
        // Window origin (px in scaled map space)
        const ox = big ? 0 : Math.max(0, Math.min(map.width * scale - W, (self.x / TILE) * scale - W / 2));
        const oy = big ? 0 : Math.max(0, Math.min(map.height * scale - H, (self.y / TILE) * scale - H / 2));
        g.fillStyle = '#2c4a2a';
        g.fillRect(0, 0, W, H);
        g.drawImage(base, -ox, -oy, map.width * scale, map.height * scale);
        if (big) drawLabels(g, map.objects, scale, ox, oy);
        for (const d of s.dots) {
          g.fillStyle = d.npc ? '#9aa3ad' : '#4aa3d8';
          g.fillRect((d.x / TILE) * scale - ox - 2, (d.y / TILE) * scale - oy - 2, 4, 4);
        }
        if (s.event) {
          const t = performance.now() / 300;
          g.fillStyle = Math.sin(t) > 0 ? '#e0a82e' : '#7a1f2e';
          g.fillRect(s.event.x * scale - ox - 3, s.event.y * scale - oy - 3, 7, 7);
        }
        g.fillStyle = '#2a2230';
        g.fillRect((self.x / TILE) * scale - ox - 3, (self.y / TILE) * scale - oy - 3, 6, 6);
        g.fillStyle = '#f2c14e';
        g.fillRect((self.x / TILE) * scale - ox - 2, (self.y / TILE) * scale - oy - 2, 4, 4);
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [base, big, map, mobile, scale, W, H]);

  if (big) {
    return (
      <div className="pointer-events-auto fixed inset-0 z-40 grid place-items-center bg-ink-900/75 p-4" onClick={() => store.set({ bigMap: false })}>
        <div className="px-panel-dark max-h-full max-w-full overflow-auto p-2" role="dialog" aria-label="Campus map" onClick={(e) => e.stopPropagation()}>
          <div className="mb-1 flex flex-wrap justify-between gap-2 font-display text-[10px] uppercase tracking-widest text-cream-200">
            <span>NSUT Campus · Dwarka</span>
            <span className="normal-case tracking-normal text-cream-200/80">
              <span className="mr-1 inline-block h-2 w-3 border border-dashed border-cream-200 align-middle" /> not yet in OpenStreetMap
            </span>
            <button className="px-btn alt px-3 py-1" onClick={() => store.set({ bigMap: false })}>Close map</button>
          </div>
          <canvas ref={ref} width={W} height={H} style={{ width: W, height: H, imageRendering: 'pixelated' }} />
          <div className="mt-1 text-right text-[11px] text-cream-200/70">Map data © OpenStreetMap contributors (ODbL)</div>
        </div>
      </div>
    );
  }
  if (mobile) return null;
  return (
    <button className="px-panel-dark pointer-events-auto absolute bottom-3 right-3 z-20 hidden p-1 sm:block" onClick={() => store.set({ bigMap: true })} aria-label="Open campus map (M)" title="Campus map (M)">
      <canvas ref={ref} width={W} height={H} style={{ width: W, height: H, imageRendering: 'pixelated' }} />
    </button>
  );
}
