import { AVATAR_OPTIONS as O, type AvatarConfig } from '@nsut/shared';
import { makeCanvas, mirror, outline, rect, shade, type Ctx } from './canvas';

/**
 * Layered avatar sprite sheet generator.
 *
 * Frame: 16 x 24 px. Sheet: 6 columns x 4 rows.
 *   rows:    0 down, 1 left, 2 right, 3 up
 *   columns: 0 idle, 1 walk A, 2 walk pass, 3 walk B, 4 sit, 5 idle breath
 * The feet sit on the bottom row of the frame (y = 23).
 */
export const AV_W = 16;
export const AV_H = 24;
export const AV_COLS = 6;
export const DIR_ROW = { down: 0, left: 1, right: 2, up: 3 } as const;
export const FRAME = { idle: 0, walkA: 1, pass: 2, walkB: 3, sit: 4, breath: 5 } as const;

const TURBAN = ['#2f4c7a', '#e07a2e', '#7a1f2e', '#2e7d5b', '#e0a82e', '#f4f0e6', '#7b5ea7', '#c0392b', '#f4f0e6'];
const EYE = '#2a2230';

type View = 'down' | 'side' | 'up';

interface Pose {
  /** Body vertical offset (bob / sit). */
  by: number;
  /** Leg phase: -1, 0, 1. */
  leg: number;
  sit: boolean;
  breath: boolean;
}

function colors(a: AvatarConfig) {
  const skin = O.skin[a.skin];
  const hair = a.hair === 9 ? TURBAN[a.hairColor] : O.hairColor[a.hairColor];
  const shirt = O.shirtColor[a.shirtColor];
  const pants = O.pantsColor[a.pantsColor];
  return {
    skin,
    skinDark: shade(skin, -0.18),
    hair,
    hairDark: shade(hair, -0.3),
    hairLight: shade(hair, 0.25),
    shirt,
    shirtDark: shade(shirt, -0.22),
    shirtLight: shade(shirt, 0.2),
    pants,
    pantsDark: shade(pants, -0.25),
    shoes: O.shoes[a.shoes],
    pack: a.backpack > 0 ? (O.backpack[a.backpack] as string) : null,
  };
}

// --------------------------------------------------------------- legs / lower body

function lowerBody(g: Ctx, a: AvatarConfig, c: ReturnType<typeof colors>, view: View, p: Pose) {
  const style = O.pants[a.pants];
  const shorts = style === 'Shorts';
  const skirt = style === 'Skirt';
  const track = style === 'Track pants';
  if (p.sit) {
    // Seated: short legs tucked forward.
    if (view === 'side') {
      rect(g, 5, 18, 7, 2, c.pants);
      rect(g, 10, 20, 2, 2, shorts || skirt ? c.skin : c.pants);
      rect(g, 10, 22, 3, 1, c.shoes);
    } else {
      rect(g, 5, 18, 6, 3, skirt ? c.pants : c.pants);
      rect(g, 5, 21, 2, 1, shorts || skirt ? c.skin : c.pantsDark);
      rect(g, 9, 21, 2, 1, shorts || skirt ? c.skin : c.pantsDark);
      rect(g, 5, 22, 2, 1, c.shoes);
      rect(g, 9, 22, 2, 1, c.shoes);
    }
    return;
  }
  const legColor = shorts || skirt ? c.skin : c.pants;
  const legDark = shorts || skirt ? c.skinDark : c.pantsDark;
  if (view === 'side') {
    const front = p.leg,
      back = -p.leg;
    // back leg
    rect(g, 7 + back, 18, 2, 4, legDark);
    rect(g, 6 + back * 1.5, 22, 3, 2, shade(c.shoes, -0.2));
    // front leg
    rect(g, 7 + front, 18, 2, 4, legColor);
    rect(g, 6 + front * 1.5, 22, 3, 2, c.shoes);
    rect(g, 5, 17, 6, 2, c.pants);
    if (skirt) rect(g, 4, 17, 8, 3, c.pants);
    if (shorts) rect(g, 5, 17, 6, 2, c.pants);
  } else {
    const lUp = p.leg > 0 ? 1 : 0,
      rUp = p.leg < 0 ? 1 : 0;
    rect(g, 5, 18, 3, 4 - lUp, legColor);
    rect(g, 8, 18, 3, 4 - rUp, legColor);
    rect(g, 8, 18, 1, 4 - rUp, legDark);
    rect(g, 5, 22 - lUp, 3, 2, c.shoes);
    rect(g, 8, 22 - rUp, 3, 2, c.shoes);
    rect(g, 5, 17, 6, 2, c.pants);
    if (shorts) rect(g, 5, 17, 6, 3, c.pants), rect(g, 7, 19, 2, 1, legColor);
    if (skirt) {
      rect(g, 4, 17, 8, 3, c.pants);
      rect(g, 4, 19, 8, 1, c.pantsDark);
    }
    if (track) {
      rect(g, 5, 18, 1, 4 - lUp, '#f4f0e6');
      rect(g, 10, 18, 1, 4 - rUp, '#f4f0e6');
    }
  }
}

// --------------------------------------------------------------- torso & arms

function torso(g: Ctx, a: AvatarConfig, c: ReturnType<typeof colors>, view: View, p: Pose) {
  const y = 11 + p.by;
  const style = O.shirt[a.shirt];
  const long = style === 'Kurta';
  const h = long ? 8 : 7;
  const x0 = view === 'side' ? 5 : 4,
    w = view === 'side' ? 6 : 8;
  rect(g, x0, y, w, h, c.shirt);
  rect(g, x0 + w - 1, y, 1, h, c.shirtDark);
  rect(g, x0, y, w, 1, c.shirtLight);
  if (view === 'down') {
    if (style === 'T-shirt') rect(g, 7, y, 2, 1, c.skin);
    if (style === 'Shirt') {
      rect(g, 6, y, 1, 2, '#f4f0e6');
      rect(g, 9, y, 1, 2, '#f4f0e6');
      for (let i = 2; i < h; i += 2) rect(g, 8, y + i, 1, 1, c.shirtDark);
    }
    if (style === 'Kurta') {
      rect(g, 8, y, 1, 4, c.shirtDark);
      rect(g, 7, y, 2, 1, c.skin);
      rect(g, 4, y + h - 1, 8, 1, c.shirtDark);
    }
    if (style === 'Hoodie') {
      rect(g, 6, y + 1, 1, 3, '#f4f0e6');
      rect(g, 9, y + 1, 1, 3, '#f4f0e6');
      rect(g, 5, y + 4, 6, 2, c.shirtDark);
    }
    if (style === 'Jacket') {
      rect(g, 7, y, 2, h, '#f4f0e6');
      rect(g, 6, y, 1, h, c.shirtDark);
      rect(g, 9, y, 1, h, c.shirtDark);
    }
    if (c.pack) {
      rect(g, 5, y, 1, 4, c.pack);
      rect(g, 10, y, 1, 4, c.pack);
    }
  }
  if (view === 'up') {
    if (style === 'Hoodie') rect(g, 5, y, 6, 2, c.shirtDark);
    if (c.pack) {
      rect(g, 4, y + 1, 8, 6, c.pack);
      rect(g, 4, y + 1, 8, 1, shade(c.pack, 0.25));
      rect(g, 5, y + 3, 6, 2, shade(c.pack, -0.25));
      rect(g, 6, y + 3, 4, 1, shade(c.pack, 0.1));
    }
  }
  if (view === 'side' && c.pack) {
    rect(g, 10, y + 1, 3, 6, c.pack);
    rect(g, 10, y + 1, 3, 1, shade(c.pack, 0.25));
    rect(g, 12, y + 2, 1, 5, shade(c.pack, -0.25));
  }
}

function arms(g: Ctx, c: ReturnType<typeof colors>, view: View, p: Pose, a: AvatarConfig) {
  const y = 12 + p.by;
  const sleeve = O.shirt[a.shirt] === 'T-shirt' ? 3 : 4;
  if (view === 'side') {
    const swing = p.sit ? 1 : p.leg;
    rect(g, 7 + swing, y, 2, sleeve, c.shirtDark);
    rect(g, 7 + swing, y + sleeve, 2, 5 - sleeve, c.skin);
    if (p.sit) rect(g, 8, y + 4, 3, 1, c.skin);
    return;
  }
  const l = p.sit ? 0 : p.leg,
    r = p.sit ? 0 : -p.leg;
  rect(g, 3, y + l, 1, sleeve, c.shirt);
  rect(g, 3, y + l + sleeve, 1, 5 - sleeve, c.skin);
  rect(g, 12, y + r, 1, sleeve, c.shirtDark);
  rect(g, 12, y + r + sleeve, 1, 5 - sleeve, c.skinDark);
}

// --------------------------------------------------------------- head, face, hair

function head(g: Ctx, c: ReturnType<typeof colors>, view: View, by: number) {
  const y = 3 + by;
  rect(g, 4, y, 8, 8, c.skin);
  rect(g, 4, y + 7, 8, 1, c.skinDark);
  g.clearRect(4, y, 1, 1);
  g.clearRect(11, y, 1, 1);
  g.clearRect(4, y + 7, 1, 1);
  g.clearRect(11, y + 7, 1, 1);
  rect(g, 6, y + 8, 4, 1, c.skinDark); // neck
  if (view === 'down') {
    rect(g, 3, y + 3, 1, 2, c.skin);
    rect(g, 12, y + 3, 1, 2, c.skinDark);
  }
  if (view === 'side') {
    rect(g, 3, y + 4, 1, 2, c.skin); // nose
    rect(g, 9, y + 3, 1, 2, c.skinDark); // ear
  }
}

function face(g: Ctx, a: AvatarConfig, c: ReturnType<typeof colors>, view: View, by: number, blink: boolean) {
  if (view === 'up') return;
  const y = 3 + by;
  const style = O.face[a.face];
  const eyesClosed = blink || style === 'Sleepy';
  const eyes = view === 'down' ? [6, 9] : [5];
  for (const [i, ex] of eyes.entries()) {
    const wink = style === 'Wink' && i === 1;
    if (eyesClosed || wink) rect(g, ex - (view === 'down' ? 0 : 0), y + 4, view === 'down' ? 1 : 1, 1, EYE), rect(g, ex + 1, y + 4, view === 'down' ? 0 : 0, 1, EYE);
    else rect(g, ex, y + 3, 1, 2, EYE);
  }
  if (style === 'Grumpy') {
    // Furrowed brows and a thick moustache in the hair colour.
    const m = c.hair;
    if (view === 'down') {
      rect(g, 5, y + 2, 2, 1, shade(m, -0.2));
      rect(g, 9, y + 2, 2, 1, shade(m, -0.2));
      rect(g, 5, y + 5, 6, 1, m);
      rect(g, 5, y + 6, 1, 1, m);
      rect(g, 10, y + 6, 1, 1, m);
      rect(g, 7, y + 6, 2, 1, shade(c.skin, -0.4));
    } else {
      rect(g, 4, y + 2, 2, 1, shade(m, -0.2));
      rect(g, 3, y + 5, 3, 1, m);
      rect(g, 3, y + 6, 1, 1, m);
    }
    return;
  }
  if (view === 'down') {
    if (style === 'Smile' || style === 'Blush' || style === 'Wink') {
      rect(g, 7, y + 6, 2, 1, shade(c.skin, -0.4));
      rect(g, 6, y + 5, 1, 1, shade(c.skin, -0.3));
      rect(g, 9, y + 5, 1, 1, shade(c.skin, -0.3));
    } else rect(g, 7, y + 6, 2, 1, shade(c.skin, -0.3));
    if (style === 'Blush') {
      rect(g, 5, y + 5, 1, 1, '#e58f9a');
      rect(g, 10, y + 5, 1, 1, '#e58f9a');
    }
  } else {
    rect(g, 4, y + 6, 2, 1, shade(c.skin, -0.3));
  }
}

function hair(g: Ctx, a: AvatarConfig, c: ReturnType<typeof colors>, view: View, by: number, layer: 'back' | 'front') {
  const y = 3 + by;
  const style = O.hair[a.hair];
  const H = c.hair,
    D = c.hairDark,
    L = c.hairLight;
  if (layer === 'back') {
    // Hair behind the body (long styles)
    if (style === 'Long') {
      if (view === 'down') rect(g, 3, y + 2, 10, 10, D);
      if (view === 'side') rect(g, 8, y + 2, 4, 10, D);
    }
    if (style === 'Bob' && view !== 'up') rect(g, 3, y + 2, 10, 7, D);
    return;
  }
  const cap = (top: number, sideDown: number) => {
    rect(g, 4, y - top, 8, 3 + top, H);
    rect(g, 3, y + 1, 1, sideDown, H);
    rect(g, 12, y + 1, 1, sideDown, D);
    rect(g, 5, y - top, 3, 1, L);
  };
  if (view === 'up') {
    // Back of the head is mostly hair.
    if (style === 'Buzz') {
      rect(g, 4, y, 8, 5, D);
      return;
    }
    if (style === 'Balding') {
      // Bare crown, a fringe of hair round the back.
      rect(g, 4, y + 3, 8, 4, H);
      rect(g, 3, y + 3, 1, 3, D);
      rect(g, 12, y + 3, 1, 3, D);
      rect(g, 6, y + 1, 3, 1, shade(c.skin, 0.15));
      return;
    }
    if (style === 'Turban') {
      rect(g, 3, y - 2, 10, 8, H);
      rect(g, 4, y - 1, 8, 1, shade(H, 0.25));
      rect(g, 3, y + 3, 10, 1, shade(H, -0.25));
      return;
    }
    rect(g, 4, y - 1, 8, 8, H);
    rect(g, 3, y + 1, 1, 5, D);
    rect(g, 12, y + 1, 1, 5, D);
    rect(g, 5, y, 3, 1, L);
    if (style === 'Long') rect(g, 4, y + 6, 8, 7, H), rect(g, 4, y + 12, 8, 1, D);
    if (style === 'Ponytail') rect(g, 7, y + 6, 2, 6, H), rect(g, 7, y + 6, 2, 1, '#c0392b');
    if (style === 'Bun') rect(g, 6, y - 3, 4, 3, H), rect(g, 6, y - 3, 2, 1, L);
    if (style === 'Curly') rect(g, 3, y - 1, 10, 7, H), rect(g, 4, y - 2, 2, 1, H), rect(g, 9, y - 2, 2, 1, H);
    if (style === 'Spiky') for (let x = 4; x < 12; x += 2) rect(g, x, y - 2, 1, 1, H);
    if (style === 'Bob') rect(g, 3, y + 1, 10, 7, H);
    return;
  }
  const side = view === 'side';
  switch (style) {
    case 'Short':
      cap(1, 2);
      rect(g, 5, y + 2, 4, 1, H);
      if (side) rect(g, 7, y, 5, 5, H);
      break;
    case 'Spiky':
      cap(1, 2);
      for (let x = 4; x < 12; x += 2) rect(g, x, y - 2, 1, 1, H);
      rect(g, 6, y + 2, 1, 1, H);
      rect(g, 9, y + 2, 1, 1, H);
      if (side) rect(g, 7, y, 5, 5, H);
      break;
    case 'Long':
      cap(1, 7);
      rect(g, 4, y + 2, 3, 1, H);
      rect(g, 9, y + 2, 3, 1, H);
      if (side) rect(g, 7, y, 5, 9, H);
      break;
    case 'Ponytail':
      cap(1, 3);
      rect(g, 4, y + 2, 5, 1, H);
      if (side) rect(g, 7, y, 5, 5, H), rect(g, 12, y + 2, 2, 6, H), rect(g, 12, y + 2, 1, 1, '#c0392b');
      else rect(g, 12, y + 4, 1, 4, D);
      break;
    case 'Bun':
      cap(1, 3);
      rect(g, 6, y - 4, 4, 3, H);
      rect(g, 6, y - 4, 2, 1, L);
      if (side) rect(g, 7, y, 5, 5, H), rect(g, 10, y - 3, 3, 3, H);
      break;
    case 'Curly':
      rect(g, 3, y - 2, 10, 5, H);
      for (let x = 3; x < 13; x += 2) rect(g, x, y - 3, 1, 1, H), rect(g, x + 1, y + 3, 1, 1, D);
      rect(g, 3, y + 2, 1, 4, H);
      rect(g, 12, y + 2, 1, 4, D);
      rect(g, 5, y - 2, 2, 1, L);
      if (side) rect(g, 6, y, 7, 6, H);
      break;
    case 'Buzz':
      rect(g, 4, y, 8, 2, D);
      if (side) rect(g, 7, y, 5, 4, D);
      break;
    case 'Side part':
      cap(1, 2);
      rect(g, 4, y + 2, 5, 1, H);
      rect(g, 4, y + 3, 2, 1, H);
      rect(g, 9, y - 1, 1, 1, D);
      if (side) rect(g, 7, y, 5, 5, H);
      break;
    case 'Bob':
      cap(1, 6);
      rect(g, 4, y + 2, 8, 1, H);
      if (side) rect(g, 6, y, 7, 8, H);
      break;
    case 'Balding':
      // Shiny bald top, hair only over the ears.
      rect(g, 6, y, 3, 1, shade(c.skin, 0.2));
      if (side) rect(g, 8, y + 2, 4, 3, H), rect(g, 11, y + 1, 1, 4, D);
      else rect(g, 3, y + 2, 1, 3, H), rect(g, 12, y + 2, 1, 3, D), rect(g, 4, y + 2, 1, 1, H), rect(g, 11, y + 2, 1, 1, D);
      break;
    case 'Turban':
      rect(g, 3, y - 3, 10, 6, H);
      rect(g, 4, y - 2, 8, 1, shade(H, 0.25));
      rect(g, 3, y + 1, 10, 1, shade(H, -0.25));
      for (let x = 5; x < 12; x += 3) rect(g, x, y - 1, 2, 1, shade(H, -0.15));
      if (side) rect(g, 7, y - 1, 6, 6, H);
      break;
  }
}

function accessory(g: Ctx, a: AvatarConfig, c: ReturnType<typeof colors>, view: View, by: number) {
  const y = 3 + by;
  const acc = O.accessory[a.accessory];
  if (acc === 'Cap') {
    const cc = c.shirt === '#f2efe6' ? '#7a1f2e' : shade(c.shirt, -0.1);
    if (view === 'up') rect(g, 4, y - 1, 8, 4, cc);
    else {
      rect(g, 4, y - 1, 8, 3, cc);
      rect(g, 5, y - 1, 3, 1, shade(cc, 0.3));
      if (view === 'down') rect(g, 3, y + 2, 10, 1, shade(cc, -0.3));
      else rect(g, 1, y + 2, 6, 1, shade(cc, -0.3));
    }
  }
  if (acc === 'Beanie') {
    rect(g, 4, y - 2, 8, 4, '#2f5e9e');
    rect(g, 4, y + 1, 8, 1, '#24497b');
    rect(g, 7, y - 3, 2, 1, '#f4f0e6');
  }
  if (acc === 'Headphones') {
    rect(g, 4, y - 2, 8, 1, '#2a2230');
    if (view === 'down' || view === 'up') {
      rect(g, 3, y + 2, 2, 3, '#c0392b');
      rect(g, 11, y + 2, 2, 3, '#c0392b');
    } else rect(g, 8, y + 2, 3, 3, '#c0392b');
  }
  if (view === 'up') return;
  if (acc === 'Glasses' || acc === 'Sunglasses') {
    const lens = acc === 'Sunglasses' ? '#1a1620' : 'rgba(200,230,255,0.6)';
    if (view === 'down') {
      rect(g, 5, y + 3, 3, 2, '#2a2230');
      rect(g, 8, y + 3, 3, 2, '#2a2230');
      rect(g, 6, y + 3, 1, 1, lens);
      rect(g, 9, y + 3, 1, 1, lens);
      if (acc === 'Sunglasses') rect(g, 5, y + 3, 6, 2, '#1a1620');
    } else {
      rect(g, 4, y + 3, 3, 2, '#2a2230');
      rect(g, 7, y + 3, 2, 1, '#2a2230');
    }
  }
}

// --------------------------------------------------------------- compose

function drawFrame(g: Ctx, a: AvatarConfig, view: View, p: Pose, blink = false) {
  const c = colors(a);
  const hb = p.by + (p.breath ? 1 : 0);
  hair(g, a, c, view, hb, 'back');
  if (view === 'side' && c.pack) {
    // pack is drawn with torso
  }
  lowerBody(g, a, c, view, p);
  torso(g, a, c, view, p);
  if (view === 'up') arms(g, c, view, p, a);
  head(g, c, view, hb);
  face(g, a, c, view, hb, blink);
  hair(g, a, c, view, hb, 'front');
  accessory(g, a, c, view, hb);
  if (view !== 'up') arms(g, c, view, p, a);
}

const POSES: Pose[] = [
  { by: 0, leg: 0, sit: false, breath: false }, // idle
  { by: 0, leg: 1, sit: false, breath: false }, // walk A
  { by: -1, leg: 0, sit: false, breath: false }, // pass
  { by: 0, leg: -1, sit: false, breath: false }, // walk B
  { by: 2, leg: 0, sit: true, breath: false }, // sit
  { by: 0, leg: 0, sit: false, breath: true }, // breath
];

/** Build the full 6x4 sprite sheet for an avatar config. */
export function buildAvatarSheet(a: AvatarConfig) {
  const [sheet, sg] = makeCanvas(AV_W * AV_COLS, AV_H * 4);
  const views: View[] = ['down', 'side', 'side', 'up'];
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < AV_COLS; col++) {
      const [f, fg] = makeCanvas(AV_W, AV_H);
      drawFrame(fg, a, views[row], POSES[col], col === 5 && row !== 3);
      outline(f);
      const src = row === 2 ? mirror(f) : f;
      sg.drawImage(src, col * AV_W, row * AV_H);
    }
  }
  return sheet;
}

/** A single upscaled preview frame (for the avatar editor / HUD). */
export function avatarPreview(a: AvatarConfig, dir: keyof typeof DIR_ROW, col: number, scale: number) {
  const sheet = buildAvatarSheet(a);
  const [c, g] = makeCanvas(AV_W * scale, AV_H * scale);
  g.imageSmoothingEnabled = false;
  g.drawImage(sheet, col * AV_W, DIR_ROW[dir] * AV_H, AV_W, AV_H, 0, 0, AV_W * scale, AV_H * scale);
  return c;
}
