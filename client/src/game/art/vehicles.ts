import type { Dir, VehicleKind } from '@nsut/shared';
import { P } from './palette';
import { ellipse, makeCanvas, outline, rect, shade } from './canvas';
import { cycleArt } from './props';

/**
 * Drivable vehicle sprites. Two views per kind:
 *   side — facing right (flip X for left)
 *   top  — facing down, front at the bottom (flip Y for up)
 */

const CAR_COLORS: Record<string, string> = { red: '#c0392b', white: '#ece9e2', blue: '#2f5e9e', silver: '#a9b0b6', yellow: '#e0a82e', green: '#2e7d5b' };

function carSide(color: string) {
  const [c, g] = makeCanvas(50, 32);
  g.translate(1, 1);
  const hi = shade(color, 0.3),
    lo = shade(color, -0.28);
  // body
  rect(g, 1, 12, 46, 12, color);
  rect(g, 2, 11, 44, 2, hi);
  rect(g, 1, 21, 46, 3, lo);
  // cabin
  rect(g, 11, 3, 25, 10, color);
  rect(g, 12, 2, 23, 2, hi);
  rect(g, 13, 4, 10, 8, P.glassDark);
  rect(g, 24, 4, 10, 8, P.glass);
  rect(g, 13, 4, 10, 2, P.glassLight);
  rect(g, 24, 4, 3, 1, P.glassLight);
  rect(g, 23, 3, 1, 10, lo);
  // door seam + handle
  rect(g, 24, 13, 1, 8, lo);
  rect(g, 27, 15, 3, 1, shade(color, -0.45));
  // lights, bumpers
  rect(g, 44, 14, 3, 3, '#fff1b8');
  rect(g, 1, 14, 2, 3, '#e2574c');
  rect(g, 0, 20, 4, 2, P.steelDark);
  rect(g, 44, 20, 4, 2, P.steelDark);
  // wheels
  for (const x of [10, 37]) {
    ellipse(g, x, 24, 5, 5, P.black);
    ellipse(g, x, 24, 2, 2, P.steel);
  }
  g.setTransform(1, 0, 0, 1, 0, 0);
  outline(c);
  return c;
}

function carTop(color: string) {
  const [c, g] = makeCanvas(28, 46);
  g.translate(1, 1);
  const hi = shade(color, 0.3),
    lo = shade(color, -0.28);
  // wheels peeking out
  for (const [x, y] of [[0, 8], [22, 8], [0, 32], [22, 32]]) rect(g, x, y, 4, 7, P.black);
  // body
  rect(g, 2, 1, 22, 42, color);
  rect(g, 3, 0, 20, 2, color);
  rect(g, 3, 43, 20, 1, color);
  rect(g, 2, 1, 2, 41, hi);
  rect(g, 22, 1, 2, 41, lo);
  // rear window (top), roof, windshield (bottom = front)
  rect(g, 5, 7, 16, 5, P.glassDark);
  rect(g, 5, 12, 16, 14, shade(color, 0.12));
  rect(g, 6, 13, 6, 2, hi);
  rect(g, 4, 26, 18, 7, P.glass);
  rect(g, 5, 27, 8, 2, P.glassLight);
  // bonnet line, mirrors
  rect(g, 12, 34, 2, 7, lo);
  rect(g, 0, 26, 2, 2, lo);
  rect(g, 24, 26, 2, 2, lo);
  // headlights (front/bottom), tail lights (top)
  rect(g, 4, 41, 4, 2, '#fff1b8');
  rect(g, 18, 41, 4, 2, '#fff1b8');
  rect(g, 4, 1, 4, 2, '#e2574c');
  rect(g, 18, 1, 4, 2, '#e2574c');
  g.setTransform(1, 0, 0, 1, 0, 0);
  outline(c);
  return c;
}

function scooterSide(color: string) {
  const [c, g] = makeCanvas(26, 20);
  g.translate(1, 1);
  for (const x of [5, 19]) {
    ellipse(g, x, 14, 4, 4, P.black);
    ellipse(g, x, 14, 1, 1, P.steel);
  }
  // body + footboard
  rect(g, 3, 8, 12, 5, color);
  rect(g, 3, 8, 12, 1, shade(color, 0.3));
  rect(g, 8, 12, 9, 2, P.steelDark);
  // seat
  rect(g, 3, 6, 9, 3, P.black);
  // front shield + handlebar
  rect(g, 16, 3, 4, 10, color);
  rect(g, 17, 3, 2, 10, shade(color, 0.2));
  rect(g, 15, 1, 7, 2, P.black);
  rect(g, 20, 5, 3, 2, '#fff1b8');
  g.setTransform(1, 0, 0, 1, 0, 0);
  outline(c);
  return c;
}

function scooterTop(color: string) {
  const [c, g] = makeCanvas(12, 26);
  g.translate(1, 1);
  rect(g, 3, 0, 4, 5, P.black);
  rect(g, 3, 19, 4, 5, P.black);
  rect(g, 2, 4, 6, 16, color);
  rect(g, 2, 4, 2, 16, shade(color, 0.3));
  rect(g, 3, 6, 4, 6, P.black); // seat
  rect(g, 0, 16, 10, 2, P.black); // handlebar (front = bottom)
  rect(g, 3, 20, 4, 2, '#fff1b8');
  g.setTransform(1, 0, 0, 1, 0, 0);
  outline(c);
  return c;
}

export interface VehicleSprite {
  key: string;
  flipX: boolean;
  flipY: boolean;
  /** Offset of the sprite's bottom-centre from the vehicle point. */
  dy: number;
  /** Rider sprite vertical offset (non-enclosed vehicles). */
  riderY: number;
  /** Name label height when riding. */
  labelY: number;
}

/** Canvas factories keyed by texture key; textures.ts registers them lazily. */
export function vehicleCanvas(key: string): HTMLCanvasElement | null {
  const [, kind, view, ...rest] = key.split('_');
  const style = rest.join('_');
  const color = CAR_COLORS[style] ?? (style.startsWith('#') ? style : '#2f5e9e');
  if (kind === 'car') return view === 'side' ? carSide(color) : carTop(color);
  if (kind === 'scooter') return view === 'side' ? scooterSide(color) : scooterTop(color);
  if (kind === 'cycle') return cycleArt(view === 'top', color);
  return null;
}

export function vehicleSprite(kind: VehicleKind, style: string, dir: Dir): VehicleSprite {
  const side = dir === 'left' || dir === 'right';
  const key = `veh_${kind}_${side ? 'side' : 'top'}_${style}`;
  // Side art faces right; top art faces down.
  const flipX = side && dir === 'left';
  const flipY = !side && dir === 'up';
  if (kind === 'car') return { key, flipX, flipY, dy: side ? 4 : 6, riderY: 0, labelY: side ? -36 : -50 };
  if (kind === 'scooter') return { key, flipX, flipY, dy: side ? 2 : 3, riderY: side ? -5 : -4, labelY: -32 };
  return { key, flipX, flipY: false, dy: side ? 1 : 2, riderY: side ? -6 : -4, labelY: -32 };
}
