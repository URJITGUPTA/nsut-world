import type { Species } from '@nsut/shared';
import { ellipse, makeCanvas, mirror, outline, px, rect, shade, type Ctx } from './canvas';

/**
 * Animal sprite sheets. Layout: 5 columns x 4 rows.
 *   rows:    0 down, 1 left, 2 right (mirrored), 3 up
 *   columns: 0 idle, 1 walk A, 2 walk B, 3 pose, 4 idle (tail flick)
 * Pose = cat loafing, peacock tail display, monkey sitting up.
 */
export const ANIMAL_COLS = 5;
export const ANIMAL_FRAME: Record<Species, { w: number; h: number }> = {
  cat: { w: 22, h: 18 },
  peacock: { w: 36, h: 32 },
  monkey: { w: 20, h: 22 },
};

type View = 'down' | 'side' | 'up';
const EYE = '#2a2230';

// ------------------------------------------------------------------ cats

const CAT_COATS = [
  { base: '#e0913a', dark: '#b8642a', belly: '#f4d7a8', stripes: true },
  { base: '#2f2a34', dark: '#1d1a22', belly: '#3d3744', stripes: false },
  { base: '#c9c9cc', dark: '#9a9aa2', belly: '#f4f0e6', stripes: true },
  { base: '#f4f0e6', dark: '#d8d3c8', belly: '#ffffff', stripes: false, patches: true },
];

function cat(g: Ctx, view: View, col: number, v: number) {
  const c = CAT_COATS[v % CAT_COATS.length];
  const leg = col === 1 ? 1 : col === 2 ? -1 : 0;
  const pose = col === 3;
  const flick = col === 4 ? 1 : 0;
  const B = 16; // ground line
  if (view === 'side') {
    if (pose) {
      // Loaf: upright, tail wrapped round the front paws.
      ellipse(g, 11, 11, 5, 4, c.base);
      ellipse(g, 7, 7, 3, 3, c.base);
      rect(g, 5, 3, 2, 2, c.base);
      rect(g, 8, 3, 2, 2, c.base);
      rect(g, 6, 14, 10, 2, c.dark);
      px(g, 6, 7, EYE);
      return;
    }
    // tail
    for (let i = 0; i < 6; i++) rect(g, 16 + Math.round(Math.sin(i / 2) * (1 + flick)), 4 + i, 2, 1, c.dark);
    // body
    ellipse(g, 11, 10, 6, 3, c.base);
    rect(g, 6, 11, 10, 2, c.belly);
    if (c.stripes) for (const x of [9, 12, 15]) rect(g, x, 7, 1, 3, c.dark);
    if ('patches' in c) {
      rect(g, 10, 8, 3, 2, '#e0913a');
      rect(g, 14, 9, 2, 2, '#2f2a34');
    }
    // legs
    rect(g, 6 + leg, 13, 2, B - 13, c.dark);
    rect(g, 9 - leg, 13, 2, B - 13, c.base);
    rect(g, 13 + leg, 13, 2, B - 13, c.dark);
    rect(g, 15 - leg, 13, 1, B - 13, c.base);
    // head
    ellipse(g, 5, 7, 3, 3, c.base);
    rect(g, 2, 3, 2, 2, c.base);
    rect(g, 6, 3, 2, 2, c.base);
    px(g, 3, 4, '#e58f9a');
    px(g, 3, 7, EYE);
    px(g, 2, 8, '#e58f9a');
    return;
  }
  if (view === 'down') {
    // tail to the side
    for (let i = 0; i < 5; i++) rect(g, 15 + (i > 2 ? 1 : 0) + flick, 9 + i, 2, 1, c.dark);
    ellipse(g, 11, pose ? 11 : 11, 5, pose ? 4 : 4, c.base);
    rect(g, 9, 11, 4, 3, c.belly);
    if (!pose) {
      rect(g, 8 + leg, 14, 2, 2, c.base);
      rect(g, 12 - leg, 14, 2, 2, c.base);
    } else rect(g, 7, 14, 9, 2, c.dark);
    ellipse(g, 11, 6, 4, 3, c.base);
    rect(g, 7, 2, 2, 2, c.base);
    rect(g, 13, 2, 2, 2, c.base);
    px(g, 8, 3, '#e58f9a');
    px(g, 13, 3, '#e58f9a');
    px(g, 9, 6, EYE);
    px(g, 13, 6, EYE);
    px(g, 11, 7, '#e58f9a');
    if (c.stripes) rect(g, 10, 3, 2, 1, c.dark);
    return;
  }
  // up: back view
  ellipse(g, 11, 10, 5, 4, c.base);
  if (c.stripes) for (const y of [8, 10, 12]) rect(g, 8, y, 6, 1, c.dark);
  for (let i = 0; i < 6; i++) rect(g, 11 + Math.round(Math.sin(i / 2 + flick) * 2), 9 - i, 1, 1, c.dark);
  ellipse(g, 11, 5, 4, 3, c.base);
  rect(g, 7, 1, 2, 2, c.base);
  rect(g, 13, 1, 2, 2, c.base);
  if (!pose) {
    rect(g, 8 + leg, 14, 2, 2, c.dark);
    rect(g, 12 - leg, 14, 2, 2, c.dark);
  }
}

// ------------------------------------------------------------------ peacocks

const PEA = { blue: '#1f5fae', blueLight: '#3d86d6', teal: '#1f8a7a', tail: '#3f7a35', tailLight: '#6fae4f', bronze: '#b8862e', eye: '#1f3f8a', leg: '#8d7a6a' };

function peacockEye(g: Ctx, x: number, y: number) {
  rect(g, x - 1, y - 1, 3, 3, PEA.bronze);
  px(g, x, y, PEA.eye);
}

function peacock(g: Ctx, view: View, col: number, v: number) {
  const female = v === 1; // peahen: browner, short tail
  const leg = col === 1 ? 1 : col === 2 ? -1 : 0;
  const body = female ? '#8a7a5e' : PEA.blue;
  const bodyLight = female ? '#a8977a' : PEA.blueLight;
  if (col === 3 && !female) {
    // Display: the full fan behind the body.
    for (let r = 15; r > 3; r -= 2) ellipse(g, 18, 17, r, Math.round(r * 0.85), r % 4 === 1 ? PEA.tail : PEA.tailLight);
    for (let i = 0; i < 9; i++) {
      const a = Math.PI * (0.05 + (i / 8) * 0.9);
      peacockEye(g, 18 - Math.cos(a) * 12, 17 - Math.sin(a) * 11);
    }
    for (let i = 0; i < 6; i++) {
      const a = Math.PI * (0.15 + (i / 5) * 0.7);
      peacockEye(g, 18 - Math.cos(a) * 7, 17 - Math.sin(a) * 6);
    }
    g.clearRect(0, 22, 36, 10);
    ellipse(g, 18, 23, 4, 4, body);
    rect(g, 17, 14, 3, 9, body);
    ellipse(g, 18, 13, 2, 2, body);
    for (const x of [16, 18, 20]) px(g, x, 9, PEA.blue);
    px(g, 17, 13, EYE);
    rect(g, 16, 27, 1, 3, PEA.leg);
    rect(g, 20, 27, 1, 3, PEA.leg);
    return;
  }
  if (view === 'side') {
    // tail trailing behind (to the right when facing left)
    if (!female) {
      for (let i = 0; i < 16; i++) rect(g, 16 + i, 19 - Math.floor(i / 6), 1, 4 - Math.floor(i / 8), i % 3 ? PEA.tail : PEA.tailLight);
      for (const x of [20, 25, 30]) px(g, x, 19 - Math.floor((x - 16) / 6), PEA.bronze);
    } else rect(g, 16, 18, 6, 3, '#6e6048');
    ellipse(g, 13, 19, 5, 4, body);
    rect(g, 10, 17, 4, 2, bodyLight);
    rect(g, 8, 9, 3, 9, body);
    ellipse(g, 9, 8, 2, 2, body);
    px(g, 8, 8, EYE);
    rect(g, 6, 8, 2, 1, '#c9b48a');
    for (const x of [8, 9, 10]) px(g, x, 5, female ? '#6e6048' : PEA.blue);
    if (!female) rect(g, 11, 16, 4, 1, PEA.teal);
    rect(g, 12 + leg, 23, 1, 7, PEA.leg);
    rect(g, 15 - leg, 23, 1, 7, PEA.leg);
    return;
  }
  if (view === 'down') {
    if (!female) for (let i = 0; i < 5; i++) rect(g, 15 - i, 8 + i * 2, 7 + i * 2, 2, i % 2 ? PEA.tail : PEA.tailLight);
    ellipse(g, 18, 20, 4, 4, body);
    rect(g, 17, 10, 3, 10, body);
    ellipse(g, 18, 9, 2, 2, body);
    px(g, 17, 9, EYE);
    px(g, 19, 9, EYE);
    for (const x of [17, 18, 19]) px(g, x, 6, female ? '#6e6048' : PEA.blue);
    rect(g, 16 + leg, 24, 1, 6, PEA.leg);
    rect(g, 20 - leg, 24, 1, 6, PEA.leg);
    return;
  }
  // up: walking away, tail towards the viewer
  ellipse(g, 18, 16, 4, 4, body);
  rect(g, 17, 7, 3, 9, body);
  ellipse(g, 18, 6, 2, 2, body);
  for (const x of [17, 18, 19]) px(g, x, 3, female ? '#6e6048' : PEA.blue);
  if (!female) {
    for (let i = 0; i < 12; i++) rect(g, 16 - Math.floor(i / 4), 19 + i, 5 + Math.floor(i / 2), 1, i % 3 ? PEA.tail : PEA.tailLight);
    peacockEye(g, 18, 27);
    peacockEye(g, 15, 29);
    peacockEye(g, 21, 29);
  } else rect(g, 16, 19, 5, 4, '#6e6048');
  rect(g, 16 + leg, 20, 1, 4, PEA.leg);
  rect(g, 20 - leg, 20, 1, 4, PEA.leg);
}

// ------------------------------------------------------------------ monkeys (rhesus macaque)

function monkey(g: Ctx, view: View, col: number, v: number) {
  const fur = v === 1 ? '#9a8a6e' : '#8a7a62';
  const dark = shade(fur, -0.25),
    light = shade(fur, 0.2);
  const face = '#e8a090';
  const leg = col === 1 ? 1 : col === 2 ? -1 : 0;
  const B = 20;
  if (col === 3) {
    // Sitting up (eating / watching)
    for (let i = 0; i < 6; i++) rect(g, 14 + (i > 3 ? 1 : 0), 18 - i, 1, 1, dark);
    ellipse(g, 10, 14, 5, 5, fur);
    rect(g, 8, 13, 4, 4, light);
    ellipse(g, 10, 7, 4, 4, fur);
    ellipse(g, 10, 8, 2, 2, face);
    px(g, 9, 7, EYE);
    px(g, 11, 7, EYE);
    rect(g, 6, 7, 1, 2, face);
    rect(g, 14, 7, 1, 2, face);
    rect(g, 6, 18, 9, 2, dark);
    return;
  }
  if (view === 'side') {
    for (let i = 0; i < 7; i++) rect(g, 16 + (i < 3 ? 0 : 1), 6 + i, 1, 1, dark);
    ellipse(g, 11, 12, 6, 3, fur);
    rect(g, 7, 13, 8, 1, light);
    rect(g, 6 + leg, 14, 2, B - 14, dark);
    rect(g, 9 - leg, 14, 2, B - 14, fur);
    rect(g, 13 + leg, 14, 2, B - 14, dark);
    rect(g, 15 - leg, 14, 2, B - 14, fur);
    ellipse(g, 5, 9, 3, 3, fur);
    rect(g, 2, 8, 3, 3, face);
    px(g, 3, 8, EYE);
    rect(g, 6, 7, 1, 2, face);
    return;
  }
  if (view === 'down') {
    for (let i = 0; i < 5; i++) rect(g, 15, 8 + i, 1, 1, dark);
    ellipse(g, 10, 13, 5, 4, fur);
    rect(g, 8, 12, 4, 3, light);
    rect(g, 5, 12 + (leg > 0 ? 1 : 0), 2, 5, dark);
    rect(g, 13, 12 + (leg < 0 ? 1 : 0), 2, 5, dark);
    rect(g, 7 + leg, 17, 2, 3, dark);
    rect(g, 11 - leg, 17, 2, 3, dark);
    ellipse(g, 10, 7, 4, 4, fur);
    ellipse(g, 10, 8, 2, 2, face);
    px(g, 9, 7, EYE);
    px(g, 11, 7, EYE);
    rect(g, 5, 7, 1, 2, face);
    rect(g, 15, 7, 1, 2, face);
    return;
  }
  ellipse(g, 10, 12, 5, 4, fur);
  rect(g, 8, 10, 4, 1, dark);
  for (let i = 0; i < 6; i++) rect(g, 10 + (i > 3 ? 1 : 0), 8 - i, 1, 1, dark);
  ellipse(g, 10, 6, 4, 3, fur);
  rect(g, 7 + leg, 16, 2, 4, dark);
  rect(g, 11 - leg, 16, 2, 4, dark);
}

const DRAW: Record<Species, (g: Ctx, view: View, col: number, v: number) => void> = { cat, peacock, monkey };

export function animalKey(species: Species, variant = 0) {
  return `animal_${species}_${variant}`;
}

/** Build the 5x4 sprite sheet for a species / colour variant. */
export function buildAnimalSheet(species: Species, variant = 0) {
  const { w, h } = ANIMAL_FRAME[species];
  const [sheet, sg] = makeCanvas(w * ANIMAL_COLS, h * 4);
  const views: View[] = ['down', 'side', 'side', 'up'];
  for (let row = 0; row < 4; row++)
    for (let col = 0; col < ANIMAL_COLS; col++) {
      const [f, fg] = makeCanvas(w, h);
      fg.translate(1, 1);
      DRAW[species](fg, views[row], col, variant);
      fg.setTransform(1, 0, 0, 1, 0, 0);
      outline(f);
      sg.drawImage(row === 2 ? mirror(f) : f, col * w, row * h);
    }
  return sheet;
}
