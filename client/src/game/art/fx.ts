import type { Emote, ItemIcon } from '@nsut/shared';
import { P } from './palette';
import { ellipse, makeCanvas, outline, rect, type Ctx } from './canvas';

/** Pixel emote icons drawn inside a speech bubble (16x18). */
const EMOTE_DRAW: Record<Emote, (g: Ctx) => void> = {
  heart: (g) => {
    rect(g, 4, 4, 3, 2, '#e2574c');
    rect(g, 9, 4, 3, 2, '#e2574c');
    rect(g, 3, 5, 10, 3, '#e2574c');
    rect(g, 4, 8, 8, 1, '#e2574c');
    rect(g, 5, 9, 6, 1, '#e2574c');
    rect(g, 6, 10, 4, 1, '#e2574c');
    rect(g, 7, 11, 2, 1, '#e2574c');
    rect(g, 4, 5, 1, 1, '#f7a8a0');
  },
  wave: (g) => {
    rect(g, 5, 5, 6, 6, '#e8b98f');
    for (const x of [5, 7, 9, 11]) rect(g, x, 2 + (x === 11 ? 3 : 0), 1, 4, '#e8b98f');
    rect(g, 3, 7, 2, 2, '#e8b98f');
    rect(g, 6, 11, 4, 1, '#c99a6e');
  },
  laugh: (g) => {
    ellipse(g, 8, 7, 5, 5, '#f2c14e');
    rect(g, 5, 5, 2, 1, P.outline);
    rect(g, 9, 5, 2, 1, P.outline);
    rect(g, 5, 8, 6, 2, P.outline);
    rect(g, 6, 9, 4, 1, '#e2574c');
  },
  wow: (g) => {
    rect(g, 7, 2, 2, 7, '#e2574c');
    rect(g, 7, 10, 2, 2, '#e2574c');
  },
  question: (g) => {
    rect(g, 5, 2, 6, 2, '#2f5e9e');
    rect(g, 10, 3, 2, 3, '#2f5e9e');
    rect(g, 7, 6, 3, 2, '#2f5e9e');
    rect(g, 7, 8, 2, 1, '#2f5e9e');
    rect(g, 7, 10, 2, 2, '#2f5e9e');
  },
  music: (g) => {
    rect(g, 6, 2, 6, 2, '#7b5ea7');
    rect(g, 6, 2, 1, 8, '#7b5ea7');
    rect(g, 11, 2, 1, 7, '#7b5ea7');
    rect(g, 4, 9, 3, 2, '#7b5ea7');
    rect(g, 9, 8, 3, 2, '#7b5ea7');
  },
  sleep: (g) => {
    rect(g, 3, 4, 5, 1, '#2f5e9e');
    rect(g, 6, 5, 1, 1, '#2f5e9e');
    rect(g, 5, 6, 1, 1, '#2f5e9e');
    rect(g, 3, 7, 5, 1, '#2f5e9e');
    rect(g, 9, 7, 4, 1, '#4aa3d8');
    rect(g, 11, 8, 1, 1, '#4aa3d8');
    rect(g, 9, 9, 4, 1, '#4aa3d8');
  },
  thumbs: (g) => {
    rect(g, 4, 6, 3, 6, '#2f5e9e');
    rect(g, 7, 6, 5, 6, '#e8b98f');
    rect(g, 8, 2, 2, 4, '#e8b98f');
    rect(g, 7, 4, 1, 2, '#e8b98f');
    for (const y of [7, 9]) rect(g, 7, y, 5, 1, '#c99a6e');
  },
  angry: (g) => {
    // Red "anger vein" cross.
    const r = '#d8352a';
    rect(g, 3, 3, 3, 2, r), rect(g, 3, 3, 2, 3, r);
    rect(g, 10, 3, 3, 2, r), rect(g, 11, 3, 2, 3, r);
    rect(g, 3, 9, 3, 2, r), rect(g, 3, 8, 2, 3, r);
    rect(g, 10, 9, 3, 2, r), rect(g, 11, 8, 2, 3, r);
  },
};

export function emoteBubble(e: Emote) {
  const [c, g] = makeCanvas(18, 20);
  g.translate(1, 1);
  rect(g, 0, 0, 16, 14, '#fbf6e8');
  rect(g, 1, -0, 14, 1, '#fff');
  rect(g, 6, 14, 4, 2, '#fbf6e8');
  rect(g, 7, 16, 2, 1, '#fbf6e8');
  EMOTE_DRAW[e](g);
  g.setTransform(1, 0, 0, 1, 0, 0);
  outline(c);
  return c;
}

/** 10x10 item icons for things players hold. */
const ITEM_DRAW: Record<ItemIcon, (g: Ctx) => void> = {
  chai: (g) => {
    rect(g, 2, 3, 5, 6, '#e8d2a8');
    rect(g, 2, 3, 5, 2, '#c88a4a');
    rect(g, 3, 0, 1, 2, 'rgba(255,255,255,0.7)');
    rect(g, 5, 1, 1, 2, 'rgba(255,255,255,0.7)');
  },
  coffee: (g) => {
    rect(g, 1, 3, 6, 6, P.white);
    rect(g, 1, 3, 6, 1, '#6b4a3c');
    rect(g, 7, 4, 2, 3, P.white);
  },
  glass: (g) => {
    rect(g, 2, 1, 6, 8, '#c8a27a');
    rect(g, 2, 1, 6, 2, '#f4f0e6');
    rect(g, 6, 0, 1, 3, '#e2574c');
  },
  samosa: (g) => {
    for (let i = 0; i < 6; i++) rect(g, 4 - i * 0.6, 2 + i, 2 + i * 1.2, 1, i % 2 ? '#d9a441' : '#c98c34');
  },
  bowl: (g) => {
    rect(g, 1, 4, 8, 4, '#f4f0e6');
    rect(g, 2, 8, 6, 1, '#d8d3c8');
    rect(g, 2, 3, 6, 2, '#f2c14e');
    rect(g, 3, 2, 2, 1, '#e0a82e');
  },
  plate: (g) => {
    rect(g, 0, 5, 10, 3, P.steel);
    rect(g, 2, 3, 3, 3, '#f4f0e6');
    rect(g, 5, 3, 3, 3, '#b5603f');
  },
  packet: (g) => {
    rect(g, 2, 1, 6, 8, '#e0a82e');
    rect(g, 2, 1, 6, 1, '#c0392b');
    rect(g, 3, 4, 4, 2, '#c0392b');
  },
  bar: (g) => {
    rect(g, 1, 3, 8, 4, '#6b4a3c');
    rect(g, 1, 3, 3, 4, '#c0392b');
  },
  can: (g) => {
    rect(g, 3, 1, 4, 8, '#6fae4f');
    rect(g, 3, 1, 4, 1, P.steel);
    rect(g, 3, 4, 4, 2, P.white);
  },
  cola: (g) => {
    rect(g, 3, 1, 4, 8, '#b6363d');
    rect(g, 3, 1, 4, 1, P.steel);
    rect(g, 3, 5, 4, 1, '#fff0de');
  },
  cigarette: (g) => {
    rect(g, 1, 5, 8, 2, '#eae3d1');
    rect(g, 1, 5, 2, 2, '#bd8756');
    rect(g, 8, 5, 1, 2, '#d7744d');
  },
  book: (g) => {
    rect(g, 0, 3, 10, 5, '#85513e');
    rect(g, 1, 2, 4, 5, '#f4dfb8');
    rect(g, 5, 2, 4, 5, '#e5cda6');
    rect(g, 5, 3, 1, 4, '#a88160');
  },
  bun: (g) => {
    ellipse(g, 5, 5, 4, 3, '#d9a441');
    rect(g, 2, 5, 6, 1, '#f4f0e6');
  },
  water: (g) => {
    rect(g, 3, 1, 4, 8, 'rgba(160,210,240,0.95)');
    rect(g, 4, 0, 2, 1, '#2f5e9e');
    rect(g, 3, 4, 4, 2, '#2f5e9e');
  },
};

export function itemIcon(i: ItemIcon) {
  const [c, g] = makeCanvas(12, 12);
  g.translate(1, 1);
  ITEM_DRAW[i](g);
  g.setTransform(1, 0, 0, 1, 0, 0);
  outline(c);
  return c;
}

export function rainDrop() {
  const [c, g] = makeCanvas(2, 7);
  rect(g, 1, 0, 1, 2, 'rgba(200,225,255,0.35)');
  rect(g, 0, 2, 1, 5, 'rgba(210,232,255,0.75)');
  return c;
}

export function splash() {
  const [c, g] = makeCanvas(7, 3);
  rect(g, 0, 1, 2, 1, 'rgba(210,232,255,0.7)');
  rect(g, 5, 1, 2, 1, 'rgba(210,232,255,0.7)');
  rect(g, 3, 0, 1, 1, 'rgba(210,232,255,0.7)');
  return c;
}

/** Radial light used to "punch" holes into the darkness layer. */
export function lightBrush(r: number) {
  const [c, g] = makeCanvas(r * 2, r * 2);
  const grd = g.createRadialGradient(r, r, 0, r, r, r);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.45, 'rgba(255,255,255,0.75)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, r * 2, r * 2);
  return c;
}

/** Warm additive glow sprite. */
export function glow(r: number, color = '255,200,120') {
  const [c, g] = makeCanvas(r * 2, r * 2);
  const grd = g.createRadialGradient(r, r, 0, r, r, r);
  grd.addColorStop(0, `rgba(${color},0.55)`);
  grd.addColorStop(0.5, `rgba(${color},0.18)`);
  grd.addColorStop(1, `rgba(${color},0)`);
  g.fillStyle = grd;
  g.fillRect(0, 0, r * 2, r * 2);
  return c;
}

export function cloudShadow() {
  const [c, g] = makeCanvas(220, 120);
  const blobs = [
    [60, 60, 50, 34],
    [110, 50, 60, 40],
    [160, 64, 46, 30],
    [100, 80, 70, 26],
  ];
  for (const [x, y, rx, ry] of blobs) {
    const grd = g.createRadialGradient(x, y, 0, x, y, rx);
    grd.addColorStop(0, 'rgba(20,24,40,0.22)');
    grd.addColorStop(1, 'rgba(20,24,40,0)');
    g.fillStyle = grd;
    g.beginPath();
    g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    g.fill();
  }
  return c;
}

export function charShadow() {
  const [c, g] = makeCanvas(14, 5);
  ellipse(g, 7, 2, 6, 2, 'rgba(30,20,40,0.28)');
  return c;
}

export function ball() {
  const [c, g] = makeCanvas(8, 8);
  ellipse(g, 4, 4, 3, 3, P.white);
  rect(g, 3, 3, 2, 2, P.outline);
  rect(g, 1, 4, 1, 1, '#9a9a9a');
  rect(g, 6, 2, 1, 1, '#9a9a9a');
  outline(c);
  return c;
}

export function keyCap(label: string) {
  const [c, g] = makeCanvas(11, 12);
  rect(g, 0, 0, 11, 11, P.outline);
  rect(g, 1, 1, 9, 8, '#fbf6e8');
  rect(g, 1, 9, 9, 1, '#c9bf9f');
  g.fillStyle = P.maroon;
  // tiny pixel "E"
  if (label === 'E') {
    rect(g, 3, 2, 5, 1, P.maroon);
    rect(g, 3, 2, 1, 6, P.maroon);
    rect(g, 3, 5, 4, 1, P.maroon);
    rect(g, 3, 7, 5, 1, P.maroon);
  }
  return c;
}

export function eventMarker() {
  const [c, g] = makeCanvas(14, 20);
  g.translate(1, 1);
  ellipse(g, 6, 6, 6, 6, P.mustard);
  rect(g, 4, 11, 4, 3, P.mustard);
  rect(g, 5, 14, 2, 3, P.mustard);
  ellipse(g, 6, 6, 3, 3, P.maroon);
  g.setTransform(1, 0, 0, 1, 0, 0);
  outline(c);
  return c;
}
