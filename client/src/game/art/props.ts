import { PROPS, TILE } from '@nsut/shared';
import { P } from './palette';
import { ellipse, makeCanvas, outline, rect, rng, shade, speckle, type Ctx } from './canvas';

export interface PropArt {
  canvas: HTMLCanvasElement;
  /** Canvas pixel that maps to the footprint top-left. */
  ox: number;
  oy: number;
  /** Light source position relative to footprint top-left (px). */
  light?: { x: number; y: number; r: number };
  /** 'ground' renders under everything, 'overhead' above characters. */
  layer?: 'ground' | 'overhead';
}

type Draw = (g: Ctx, w: number, h: number) => void;

/**
 * Build a prop sprite. `cw`/`ch` is the art size; the footprint (from the
 * shared catalogue) is anchored bottom-centre.
 */
function make(type: string, cw: number, ch: number, draw: Draw, opts: Partial<PropArt> & { noOutline?: boolean; fw?: number; fh?: number } = {}): PropArt {
  const def = PROPS[type] ?? { w: opts.fw ?? 1, h: opts.fh ?? 1 };
  const FW = (opts.fw ?? def.w) * TILE,
    FH = (opts.fh ?? def.h) * TILE;
  const [c, g] = makeCanvas(cw + 2, ch + 2);
  g.save();
  g.translate(1, 1);
  draw(g, cw, ch);
  g.restore();
  if (!opts.noOutline) outline(c);
  return { canvas: c, ox: 1 + Math.floor((cw - FW) / 2), oy: 1 + ch - FH, light: opts.light, layer: opts.layer };
}

// ------------------------------------------------------------------ nature

function canopy(g: Ctx, cx: number, cy: number, rx: number, ry: number, base: string, light: string, dark: string, seed: number) {
  const r = rng(seed);
  ellipse(g, cx, cy, rx, ry, dark);
  ellipse(g, cx, cy - 1, rx - 1, ry - 1, base);
  for (let i = 0; i < 14; i++) {
    const a = r() * Math.PI * 2,
      d = r() * 0.75;
    const x = cx + Math.cos(a) * rx * d,
      y = cy + Math.sin(a) * ry * d;
    ellipse(g, x, y, 3, 2, r() < 0.5 ? light : base);
    rect(g, x - 1, y + 2, 3, 1, dark);
  }
  ellipse(g, cx - rx * 0.35, cy - ry * 0.45, rx * 0.35, ry * 0.25, light);
}

const tree = (type: string, base: string, light: string, dark: string, flowers?: string[]) =>
  make(type, 36, 46, (g) => {
    rect(g, 16, 30, 4, 16, P.woodDark);
    rect(g, 16, 30, 1, 16, P.wood);
    rect(g, 14, 44, 8, 2, P.woodDark);
    canopy(g, 18, 18, 16, 15, base, light, dark, type.length * 31);
    if (flowers) {
      const r = rng(7);
      for (let i = 0; i < 26; i++) {
        const a = r() * Math.PI * 2,
          d = r() * 0.85;
        rect(g, 18 + Math.cos(a) * 15 * d, 18 + Math.sin(a) * 13 * d, 2, 1, flowers[i % flowers.length]);
      }
    }
  });

function ashoka() {
  return make('tree_ashoka', 18, 50, (g) => {
    rect(g, 8, 42, 2, 8, P.woodDark);
    for (let y = 2; y < 44; y++) {
      const w = Math.round(2 + Math.sin(((y - 2) / 42) * Math.PI) * 7 + (y > 30 ? 1 : 0));
      rect(g, 9 - w, y, w * 2, 1, y % 4 === 0 ? P.hedgeLight : y % 4 === 2 ? P.hedgeDark : P.hedge);
    }
    for (let y = 6; y < 40; y += 5) rect(g, 6 + (y % 3), y, 2, 2, '#6aa14a');
  });
}

function palm() {
  return make('tree_palm', 36, 50, (g) => {
    for (let y = 16; y < 50; y++) rect(g, 16 + Math.round(Math.sin(y / 9) * 2), y, 4, 1, y % 3 ? '#9b7a4e' : '#7e6040');
    const frond = (dx: number, dy: number) => {
      for (let i = 0; i < 14; i++) {
        const x = 18 + dx * i,
          y = 15 + dy * i + (i * i) / 14;
        rect(g, x, y, 3, 2, i % 2 ? P.hedge : P.hedgeLight);
      }
    };
    frond(1, -0.4);
    frond(-1, -0.4);
    frond(1.1, 0.3);
    frond(-1.1, 0.3);
    frond(0.3, -0.9);
    ellipse(g, 18, 15, 3, 2, '#7e6040');
  });
}

// ------------------------------------------------------------------ props

const apjChair = (back: string, seat: string) =>
  make('chair', 13, 13, (g) => {
    rect(g, 2, 2, 9, 7, back);
    rect(g, 3, 7, 7, 5, seat);
    rect(g, 1, 7, 1, 5, '#bbb0a2');
    rect(g, 11, 7, 1, 5, '#bbb0a2');
  });

const ART: Record<string, () => PropArt> = {
  tree_neem: () => tree('tree_neem', P.hedgeLight, '#6fae4f', P.hedge),
  tree_gulmohar: () => tree('tree_gulmohar', '#5a9a3e', '#73b452', '#3f7a35', ['#e8562e', '#f07a3a', '#d8402a']),
  tree_ashoka: ashoka,
  tree_palm: palm,
  bush: () =>
    make('bush', 18, 15, (g) => {
      canopy(g, 9, 8, 8, 6, P.hedgeLight, '#6fae4f', P.hedge, 3);
    }),
  planter: () =>
    make('planter', 32, 18, (g) => {
      rect(g, 0, 8, 32, 10, P.sandstoneDark);
      rect(g, 0, 8, 32, 2, P.sandstoneLight);
      canopy(g, 16, 6, 15, 5, P.hedgeLight, '#6fae4f', P.hedge, 9);
      for (const x of [5, 14, 24]) rect(g, x, 3, 2, 2, '#e2574c');
    }),
  pot: () =>
    make('pot', 12, 18, (g) => {
      rect(g, 2, 10, 8, 8, '#b5603f');
      rect(g, 1, 10, 10, 2, '#c97452');
      canopy(g, 6, 6, 5, 5, P.hedgeLight, '#6fae4f', P.hedge, 5);
    }),
  bench: () =>
    make('bench', 30, 20, (g) => {
      // back rest
      rect(g, 1, 0, 28, 3, P.woodLight);
      rect(g, 1, 4, 28, 3, P.wood);
      rect(g, 3, 0, 2, 12, P.steelDark);
      rect(g, 25, 0, 2, 12, P.steelDark);
      // seat
      rect(g, 0, 9, 30, 5, P.woodLight);
      rect(g, 0, 12, 30, 2, P.woodDark);
      rect(g, 2, 14, 2, 6, P.steelDark);
      rect(g, 26, 14, 2, 6, P.steelDark);
    }),
  lamp: () =>
    make(
      'lamp',
      12,
      44,
      (g) => {
        rect(g, 5, 6, 2, 36, '#4a4f57');
        rect(g, 4, 40, 4, 4, '#3a3f47');
        rect(g, 1, 2, 10, 4, '#3a3f47');
        rect(g, 2, 5, 8, 2, '#fff1b8');
        rect(g, 5, 0, 2, 2, '#3a3f47');
      },
      { light: { x: 8, y: -24, r: 52 } },
    ),
  bin: () =>
    make('bin', 10, 14, (g) => {
      rect(g, 0, 2, 10, 12, '#2e7d5b');
      rect(g, 0, 2, 10, 2, '#3f9a72');
      rect(g, 1, 0, 8, 2, '#26614a');
      rect(g, 3, 7, 4, 3, P.white);
    }),
  sign: () =>
    make('sign', 32, 26, (g) => {
      rect(g, 4, 14, 2, 12, P.steelDark);
      rect(g, 26, 14, 2, 12, P.steelDark);
      rect(g, 0, 0, 32, 16, P.maroon);
      rect(g, 1, 1, 30, 1, P.maroonLight);
      rect(g, 3, 4, 26, 1, P.cream);
      rect(g, 3, 7, 20, 1, P.cream);
      rect(g, 3, 10, 23, 1, P.cream);
    }),
  cooler: () =>
    make('cooler', 14, 24, (g) => {
      rect(g, 0, 4, 14, 20, P.steel);
      rect(g, 0, 4, 14, 2, '#d7dde1');
      rect(g, 12, 6, 2, 18, P.steelDark);
      rect(g, 2, 0, 10, 4, '#4aa3d8');
      rect(g, 3, 12, 2, 2, P.black);
      rect(g, 9, 12, 2, 2, P.black);
      rect(g, 2, 18, 10, 2, P.steelDark);
    }),
  vending: () =>
    make('vending', 16, 30, (g) => {
      rect(g, 0, 0, 16, 30, '#b83a3a');
      rect(g, 0, 0, 16, 2, '#d25050');
      rect(g, 2, 4, 9, 17, '#2a3442');
      for (let y = 6; y < 20; y += 4) for (let x = 3; x < 10; x += 3) rect(g, x, y, 2, 2, ['#f2c14e', '#4aa3d8', '#e58fb0', '#6fae4f'][(x + y) % 4]);
      rect(g, 12, 6, 3, 6, '#2a2230');
      rect(g, 3, 24, 9, 3, '#2a2230');
    }),
  car: () => car('#c0392b'),
  bike: () =>
    make('bike', 30, 20, (g) => {
      for (const x of [6, 23]) {
        ellipse(g, x, 15, 5, 5, P.black);
        ellipse(g, x, 15, 2, 2, P.steelDark);
      }
      rect(g, 8, 8, 14, 5, '#2a2a33');
      rect(g, 9, 6, 9, 3, '#c0392b');
      rect(g, 18, 4, 2, 6, P.steelDark);
      rect(g, 17, 3, 6, 2, P.black);
      rect(g, 5, 8, 6, 2, P.black);
      rect(g, 22, 9, 3, 2, '#fff1b8');
    }),
  cyclestand: () =>
    make(
      'cyclestand',
      64,
      10,
      (g) => {
        rect(g, 0, 6, 64, 2, P.steelDark);
        for (let x = 4; x < 64; x += 16) {
          rect(g, x, 0, 2, 8, P.steel);
          rect(g, x + 8, 0, 2, 8, P.steel);
          rect(g, x, 0, 10, 2, P.steel);
        }
      },
      { layer: 'ground' },
    ),
  notice: () =>
    make('notice', 32, 30, (g) => {
      rect(g, 3, 18, 2, 12, P.woodDark);
      rect(g, 27, 18, 2, 12, P.woodDark);
      rect(g, 0, 0, 32, 20, P.woodDark);
      rect(g, 2, 2, 28, 16, '#c79a62');
      speckle(g, 2, 2, 28, 16, '#b88a52', 0.15, rng(4));
      const papers: [number, number, string][] = [[4, 4, P.white], [12, 3, '#f2e28a'], [21, 5, '#bfe3f2'], [6, 11, '#f7c6d6'], [16, 11, P.white]];
      for (const [x, y, c] of papers) {
        rect(g, x, y, 7, 6, c);
        rect(g, x + 1, y + 2, 5, 1, '#9a9a9a');
        rect(g, x + 3, y, 1, 1, '#c0392b');
      }
    }),
  atm: () =>
    make('atm', 16, 28, (g) => {
      rect(g, 0, 0, 16, 28, '#2f5e9e');
      rect(g, 0, 0, 16, 5, '#24497b');
      rect(g, 3, 1, 10, 3, P.cream);
      rect(g, 3, 8, 10, 7, '#9fd0e8');
      rect(g, 3, 17, 10, 4, P.steel);
      for (let x = 4; x < 12; x += 2) rect(g, x, 18, 1, 2, P.steelDark);
      rect(g, 5, 23, 6, 1, P.black);
    }),
  campus_stamp: () =>
    make('campus_stamp', 13, 15, (g) => {
      rect(g, 3, 8, 7, 6, '#64506e');
      rect(g, 2, 6, 9, 4, '#9271a7');
      rect(g, 4, 2, 5, 5, '#f0dac2');
      rect(g, 5, 3, 3, 3, '#a74562');
      rect(g, 4, 13, 5, 1, '#e6b67e');
    }),
  easter_note: () =>
    make('easter_note', 8, 6, (g) => {
      rect(g, 1, 1, 6, 4, '#e3d5ab');
      rect(g, 2, 2, 4, 1, '#9e8265');
      rect(g, 2, 4, 2, 1, '#bda583');
    }, { layer: 'ground' }),
  chillpoint: () =>
    make('chillpoint', 82, 66, (g) => {
      // Turquoise pillars, dark roller shutters and a cream fascia from the reference.
      rect(g, 2, 15, 78, 47, '#398b9f');
      rect(g, 0, 7, 82, 10, '#77777c');
      for (let x = 2; x < 82; x += 4) rect(g, x, 7, 1, 9, '#a2a1a0');
      rect(g, 2, 17, 78, 13, '#e5cfab');
      rect(g, 3, 28, 76, 2, '#ae9776');
      g.fillStyle = '#992e32';
      g.font = 'bold 9px monospace';
      g.textAlign = 'center';
      g.fillText('CHILL POINT', 41, 26);
      rect(g, 5, 32, 26, 27, '#352f36');
      for (let y = 34; y <= 56; y += 3) rect(g, 6, y, 24, 1, '#61545a');
      rect(g, 36, 33, 39, 24, '#292a30');
      rect(g, 36, 43, 38, 2, '#675243');
      rect(g, 36, 55, 39, 5, '#b1875c');
      for (const [x, color] of [[41, '#ca5148'], [46, '#a2b078'], [58, '#ca5148'], [64, '#db9d42']] as const) {
        rect(g, x, 47, 3, 7, color);
        rect(g, x, 47, 3, 1, '#e5ded0');
      }
      rect(g, 3, 60, 76, 5, '#817b70');
      rect(g, 3, 60, 76, 1, '#afa797');
    }, { light: { x: 55, y: 58, r: 28 } }),
  street_litter: () =>
    make('street_litter', 16, 9, (g) => {
      rect(g, 1, 5, 4, 2, '#bcaaa0');
      rect(g, 2, 4, 2, 1, '#e6d9ba');
      rect(g, 8, 1, 4, 3, '#a9483d');
      rect(g, 11, 1, 1, 3, '#b5ad9d');
      rect(g, 12, 6, 2, 1, '#6d7852');
    }, { layer: 'ground', noOutline: true }),
  garbage_bags: () =>
    make('garbage_bags', 18, 14, (g) => {
      ellipse(g, 8, 10, 8, 3, '#666949');
      ellipse(g, 6, 9, 5, 4, '#353935');
      ellipse(g, 13, 9, 4, 3, '#4c5041');
      rect(g, 3, 4, 4, 2, '#51564c');
      rect(g, 5, 3, 1, 2, '#77756c');
      rect(g, 13, 5, 2, 1, '#6c705a');
      rect(g, 14, 12, 3, 1, '#c3a875');
    }, { layer: 'ground' }),
  cracked_asphalt: () =>
    make('cracked_asphalt', 16, 12, (g) => {
      for (const [x, y, w] of [[1, 3, 3], [4, 4, 3], [6, 5, 2], [8, 6, 3], [10, 7, 3], [11, 8, 4], [7, 7, 1], [6, 8, 2], [5, 9, 1]]) {
        rect(g, x, y, w, 1, '#42434c');
      }
    }, { layer: 'ground', noOutline: true }),
  nescafe: () =>
    make('nescafe', 60, 70, (g) => {
      // Pale plinth, vertical timber siding, and a black service window.
      rect(g, 5, 64, 50, 6, '#d5d1c5');
      rect(g, 6, 22, 48, 42, '#8e5239');
      for (let x = 7; x < 54; x += 3) {
        rect(g, x, 24, 1, 39, '#734032');
        rect(g, x + 1, 24, 1, 39, '#a9694a');
      }
      rect(g, 29, 31, 22, 26, '#201e24');
      rect(g, 31, 33, 18, 7, '#393137');
      rect(g, 31, 42, 18, 12, '#354350');
      rect(g, 31, 53, 18, 2, '#5b6f75');
      for (let x = 32; x < 49; x += 3) {
        rect(g, x, 35, 2, 4, x % 2 ? '#e9b466' : '#bd624a');
        rect(g, x, 49, 2, 4, x % 2 ? '#b7c183' : '#d6ad69');
      }
      rect(g, 8, 48, 20, 11, '#251e24');
      rect(g, 15, 33, 7, 9, '#be3842');
      rect(g, 11, 41, 8, 3, '#be3842');
      g.fillStyle = '#fff2e5';
      g.font = 'bold 5px monospace';
      g.textAlign = 'center';
      g.fillText('NESCAFÉ', 18, 55);
      // Overhanging corrugated metal roof from the photo.
      rect(g, 4, 3, 52, 4, '#c8cdd1');
      rect(g, 1, 7, 58, 15, '#e0e4e6');
      for (let x = 3; x < 58; x += 5) rect(g, x, 7, 1, 15, '#a5adb4');
      rect(g, 0, 21, 60, 3, '#68727d');
      rect(g, 3, 24, 54, 2, '#f4f1e8');
    }, { light: { x: 29, y: 51, r: 44 } }),
  dairy: () =>
    make('dairy', 54, 50, (g) => {
      rect(g, 4, 5, 46, 43, '#e7ded1');
      rect(g, 2, 3, 50, 17, '#224b88');
      rect(g, 2, 19, 50, 3, '#e8eef5');
      rect(g, 2, 22, 50, 2, '#53667f');
      rect(g, 5, 6, 22, 11, '#3287bf');
      g.fillStyle = '#fff9eb';
      g.font = 'bold 5px monospace';
      g.textAlign = 'center';
      g.fillText('MOTHER', 16, 11);
      g.fillText('DAIRY', 16, 16);
      const cartons = ['#f0d175', '#b7c879', '#f4c1cc', '#d8edfa', '#eca571'];
      cartons.forEach((color, i) => {
        const x = 30 + i * 4;
        rect(g, x, 8 + i % 2, 3, 8, color);
        rect(g, x, 10 + i % 2, 3, 1, '#f5eefa');
      });
      rect(g, 17, 25, 32, 16, '#293142');
      rect(g, 20, 28, 10, 12, '#3896bf');
      for (const x of [21, 26]) rect(g, x, 32, 3, 7, '#235b83');
      rect(g, 32, 35, 16, 11, '#317caf');
      rect(g, 31, 34, 18, 3, '#b8dae5');
      for (const [x, y] of [[4, 28], [4, 33], [4, 38], [4, 43], [12, 38], [12, 43], [45, 40], [45, 45]]) {
        rect(g, x, y, 8, 5, '#275498');
        rect(g, x, y, 8, 1, '#507dc2');
        rect(g, x + 2, y + 2, 4, 1, '#345f9e');
      }
      rect(g, 16, 46, 28, 3, '#aaa69c');
    }, { light: { x: 28, y: 17, r: 40 } }),
  safal: () =>
    make('safal', 54, 50, (g) => {
      rect(g, 4, 4, 46, 43, '#d9d7c7');
      rect(g, 3, 5, 48, 16, '#347d57');
      rect(g, 12, 6, 27, 12, '#f4f0dd');
      g.fillStyle = '#ab3e42';
      g.font = 'bold 8px monospace';
      g.textAlign = 'center';
      g.fillText('Safal', 26, 15);
      rect(g, 4, 19, 46, 2, '#eae9d5');
      rect(g, 8, 28, 37, 18, '#36352c');
      for (let x = 2; x < 52; x += 5) {
        const green = x % 2 === 0;
        rect(g, x, 22, 5, 10, green ? '#3b8d69' : '#efeada');
        rect(g, x, 29, 5, 3, green ? '#296849' : '#d1cab8');
      }
      const produce = [['#ce5448', '#df7249'], ['#72a94f', '#a0b367'], ['#edb05a', '#d89146'], ['#79505a', '#9e6a70']];
      produce.forEach(([base, light], i) => {
        const x = 4 + 12 * i;
        rect(g, x, 37, 11, 8, '#536948');
        rect(g, x + 1, 38, 9, 3, '#354b38');
        for (const dx of [2, 5, 8]) {
          rect(g, x + dx, 36 + dx % 2, 3, 3, base);
          rect(g, x + dx, 36 + dx % 2, 1, 1, light);
        }
        rect(g, x + 1, 44, 9, 1, '#829070');
        rect(g, x + 2, 45, 1, 4, '#45503b');
        rect(g, x + 8, 45, 1, 4, '#45503b');
      });
    }, { light: { x: 24, y: 19, r: 32 } }),
  tapri: () =>
    make(
      'tapri',
      48,
      42,
      (g) => {
        // tin roof
        rect(g, 0, 0, 48, 10, '#8a8f96');
        for (let x = 0; x < 48; x += 3) rect(g, x, 0, 1, 10, '#6f747b');
        rect(g, 0, 10, 48, 2, '#5d6168');
        rect(g, 3, 12, 2, 18, P.woodDark);
        rect(g, 43, 12, 2, 18, P.woodDark);
        // banner
        rect(g, 8, 12, 32, 6, '#e0a82e');
        rect(g, 11, 14, 26, 2, P.maroon);
        // counter
        rect(g, 0, 28, 48, 14, P.wood);
        rect(g, 0, 28, 48, 3, P.woodLight);
        for (let x = 4; x < 46; x += 8) rect(g, x, 32, 1, 10, P.woodDark);
        // kettle + glasses
        rect(g, 8, 22, 8, 6, P.steel);
        rect(g, 7, 21, 10, 2, P.steelDark);
        rect(g, 16, 23, 3, 1, P.steel);
        for (let x = 24; x < 40; x += 4) rect(g, x, 24, 3, 4, '#e8d2a8'), rect(g, x, 24, 3, 1, '#c88a4a');
      },
      { light: { x: 24, y: -10, r: 40 } },
    ),
  statue: () =>
    make('statue', 30, 48, (g) => {
      rect(g, 2, 30, 26, 18, P.sandstoneDark);
      rect(g, 2, 30, 26, 3, P.sandstoneLight);
      rect(g, 6, 36, 18, 6, P.maroon);
      rect(g, 8, 38, 14, 1, P.cream);
      // bust
      rect(g, 7, 18, 16, 12, '#6b5a3e');
      rect(g, 7, 18, 16, 3, '#83704f');
      ellipse(g, 15, 11, 6, 7, '#7a6646');
      rect(g, 10, 4, 10, 4, '#5a4a32');
      rect(g, 12, 11, 6, 1, '#4a3c28');
      rect(g, 11, 9, 2, 1, '#9a8660');
    }),
  fountain: () =>
    make('fountain', 64, 64, (g) => {
      ellipse(g, 32, 34, 31, 26, P.sandstoneDark);
      ellipse(g, 32, 33, 29, 24, P.sandstoneLight);
      ellipse(g, 32, 34, 25, 20, P.waterDark);
      ellipse(g, 32, 33, 24, 19, P.water);
      for (const [x, y] of [[20, 30], [40, 38], [30, 44], [44, 26]]) rect(g, x, y, 5, 1, P.waterLight);
      ellipse(g, 32, 30, 7, 5, P.sandstoneDark);
      ellipse(g, 32, 29, 6, 4, P.sandstoneLight);
      rect(g, 31, 14, 3, 16, P.foam);
      for (let i = 0; i < 6; i++) rect(g, 25 + i * 2.5, 15 + Math.abs(i - 2.5) * 2, 2, 2, P.foam);
    }),
  flag: () =>
    make('flag', 26, 60, (g) => {
      rect(g, 2, 2, 2, 56, P.steel);
      rect(g, 0, 56, 6, 4, P.steelDark);
      rect(g, 4, 4, 22, 5, '#ff9933');
      rect(g, 4, 9, 22, 5, '#ffffff');
      rect(g, 4, 14, 22, 5, '#138808');
      ellipse(g, 15, 11, 2, 2, '#000080');
      ellipse(g, 15, 11, 1, 1, '#ffffff');
    }),
  hoop: () =>
    make('hoop', 18, 40, (g) => {
      rect(g, 8, 12, 2, 28, P.steelDark);
      rect(g, 0, 0, 18, 12, P.white);
      rect(g, 5, 4, 8, 5, '#c0392b');
      rect(g, 6, 5, 6, 3, P.white);
      rect(g, 5, 11, 8, 2, '#e07a2e');
    }),
  speaker: () =>
    make('speaker', 14, 24, (g) => {
      rect(g, 0, 0, 14, 24, '#2a2a33');
      ellipse(g, 7, 7, 4, 4, '#444450');
      ellipse(g, 7, 7, 2, 2, '#1a1a20');
      ellipse(g, 7, 17, 5, 5, '#444450');
      ellipse(g, 7, 17, 2, 2, '#1a1a20');
    }),
  gatepillar: () =>
    make(
      'gatepillar',
      30,
      52,
      (g) => {
        rect(g, 0, 8, 30, 44, P.sandstone);
        for (let y = 12; y < 52; y += 6) rect(g, 0, y, 30, 1, P.sandstoneDark);
        rect(g, 0, 8, 30, 3, P.sandstoneLight);
        rect(g, 26, 8, 4, 44, P.sandstoneDark);
        rect(g, -1, 4, 32, 5, P.maroon);
        rect(g, 10, 0, 10, 5, '#3a3f47');
        rect(g, 11, 1, 8, 3, '#fff1b8');
      },
      { light: { x: 16, y: -20, r: 44 } },
    ),
  gatearch: () =>
    make(
      'gatearch',
      192,
      26,
      (g) => {
        rect(g, 0, 0, 192, 22, P.maroon);
        rect(g, 0, 0, 192, 3, P.maroonLight);
        rect(g, 0, 19, 192, 3, '#5a1622');
        rect(g, 12, 5, 168, 12, P.cream);
        rect(g, 12, 16, 168, 1, P.creamDark);
        rect(g, 0, 22, 192, 4, 'rgba(0,0,0,0.25)');
      },
      { layer: 'overhead' },
    ),
  guardhut: () =>
    make(
      'guardhut',
      30,
      40,
      (g) => {
        rect(g, 0, 0, 30, 8, P.maroon);
        rect(g, 0, 6, 30, 2, '#5a1622');
        rect(g, 2, 8, 26, 32, P.cream);
        rect(g, 5, 12, 20, 10, P.glass);
        rect(g, 5, 12, 20, 2, P.glassLight);
        rect(g, 11, 26, 8, 14, P.woodDark);
      },
      { light: { x: 16, y: 0, r: 36 } },
    ),
  umbrella: () =>
    make('umbrella', 36, 44, (g) => {
      rect(g, 17, 14, 2, 22, P.steelDark);
      ellipse(g, 18, 34, 13, 6, P.white);
      ellipse(g, 18, 33, 12, 5, '#f4efe4');
      for (let i = 0; i < 36; i++) {
        const y = Math.round(10 - Math.sin((i / 35) * Math.PI) * 9);
        rect(g, i, y, 1, 14 - y, Math.floor(i / 6) % 2 ? P.mustard : P.maroon);
      }
      rect(g, 0, 13, 36, 1, '#5a1622');
    }),
  counter: () =>
    make('counter', 64, 26, (g) => {
      rect(g, 0, 6, 64, 20, P.steel);
      rect(g, 0, 6, 64, 3, '#d7dde1');
      for (let x = 2; x < 62; x += 12) {
        rect(g, x, 1, 10, 6, P.steelDark);
        rect(g, x + 1, 2, 8, 4, ['#d9a441', '#c45a2e', '#e8d2a8', '#7aa64a', '#b03a2e'][(x / 12) % 5 | 0]);
      }
      rect(g, 0, 14, 64, 1, P.steelDark);
      for (let x = 8; x < 64; x += 16) rect(g, x, 16, 1, 10, P.steelDark);
    }),
  dtable: () =>
    make('dtable', 32, 18, (g) => {
      rect(g, 0, 2, 32, 10, '#e9e4d8');
      rect(g, 0, 2, 32, 2, '#f8f4ea');
      rect(g, 0, 11, 32, 2, '#b9b2a2');
      rect(g, 2, 13, 2, 5, P.steelDark);
      rect(g, 28, 13, 2, 5, P.steelDark);
      rect(g, 8, 5, 5, 3, P.white);
      rect(g, 20, 4, 3, 4, '#c88a4a');
    }),
  desk: () =>
    make('desk', 32, 20, (g) => {
      rect(g, 0, 4, 32, 10, P.woodLight);
      rect(g, 0, 4, 32, 2, '#caa070');
      rect(g, 0, 13, 32, 2, P.woodDark);
      rect(g, 2, 15, 2, 5, P.woodDark);
      rect(g, 28, 15, 2, 5, P.woodDark);
      rect(g, 5, 0, 7, 6, '#2f5e9e');
      rect(g, 6, 1, 5, 1, P.white);
      rect(g, 20, 6, 6, 4, P.white);
      rect(g, 21, 7, 4, 1, '#9a9a9a');
    }),
  pcdesk: () =>
    make('pcdesk', 32, 24, (g) => {
      rect(g, 0, 8, 32, 10, '#d8d4cc');
      rect(g, 0, 8, 32, 2, '#ece9e2');
      rect(g, 0, 17, 32, 2, '#a9a39a');
      rect(g, 2, 19, 2, 5, P.steelDark);
      rect(g, 28, 19, 2, 5, P.steelDark);
      rect(g, 7, 0, 18, 11, '#2a2a33');
      rect(g, 8, 1, 16, 8, '#4aa3d8');
      rect(g, 9, 2, 8, 1, '#bfe3f2');
      rect(g, 9, 4, 11, 1, '#9fd0e8');
      rect(g, 9, 6, 6, 1, '#9fd0e8');
      rect(g, 14, 11, 4, 2, '#2a2a33');
      rect(g, 8, 13, 16, 3, '#3a3a45');
    }),
  bookshelf: () =>
    make('bookshelf', 32, 34, (g) => {
      rect(g, 0, 0, 32, 34, P.woodDark);
      rect(g, 2, 2, 28, 30, '#5e3e28');
      const r = rng(11);
      const cols = ['#c0392b', '#2f5e9e', '#2e7d5b', '#e0a82e', '#7b5ea7', '#f4f0e6', '#d96a3b'];
      for (let shelf = 0; shelf < 3; shelf++) {
        const y = 2 + shelf * 10;
        rect(g, 2, y + 9, 28, 1, P.wood);
        for (let x = 3; x < 29; ) {
          const w = 2 + Math.floor(r() * 2),
            h = 5 + Math.floor(r() * 3);
          rect(g, x, y + 9 - h, w, h, cols[Math.floor(r() * cols.length)]);
          x += w + (r() < 0.2 ? 1 : 0);
        }
      }
    }),
  coffee: () =>
    make('coffee', 16, 28, (g) => {
      rect(g, 0, 0, 16, 28, '#3a3540');
      rect(g, 0, 0, 16, 3, '#55505c');
      rect(g, 3, 5, 10, 5, '#c88a4a');
      rect(g, 4, 6, 8, 1, P.cream);
      rect(g, 4, 14, 8, 8, '#1f1b24');
      rect(g, 6, 18, 4, 4, P.white);
      rect(g, 12, 12, 2, 2, '#6fae4f');
    }),
  whiteboard: () =>
    make('whiteboard', 64, 28, (g) => {
      rect(g, 0, 0, 64, 22, P.steelDark);
      rect(g, 2, 2, 60, 18, '#fbfbf8');
      rect(g, 6, 6, 30, 1, '#2f5e9e');
      rect(g, 6, 10, 40, 1, '#c0392b');
      rect(g, 6, 14, 22, 1, '#2e7d5b');
      rect(g, 4, 20, 56, 2, P.steel);
      rect(g, 10, 22, 2, 6, P.steelDark);
      rect(g, 52, 22, 2, 6, P.steelDark);
    }),
  blackboard: () =>
    make('blackboard', 96, 28, (g) => {
      rect(g, 0, 0, 96, 24, P.woodDark);
      rect(g, 2, 2, 92, 20, '#2f4f3a');
      rect(g, 8, 6, 40, 1, '#e8efe8');
      rect(g, 8, 10, 60, 1, '#e8efe8');
      rect(g, 8, 14, 30, 1, '#e8efe8');
      rect(g, 70, 8, 14, 8, 'rgba(232,239,232,0.5)');
      rect(g, 4, 22, 88, 2, P.wood);
      rect(g, 14, 22, 3, 1, P.white);
    }),
  apj_chair_dark: () => apjChair('#393035', '#242631'),
  apj_chair_blue: () => apjChair('#355074', '#283b5e'),
  apj_door: () =>
    make('apj_door', 48, 39, (g) => {
      rect(g, 0, 0, 48, 39, '#75462f');
      rect(g, 2, 1, 44, 37, '#bb8757');
      rect(g, 5, 8, 38, 29, '#624033');
      for (const x of [7, 25]) {
        rect(g, x, 10, 16, 26, '#99704f');
        rect(g, x + 4, 14, 8, 11, '#486574');
        rect(g, x + 4, 14, 8, 1, '#b0c4cb');
      }
      rect(g, 20, 26, 2, 4, '#ead2ab');
      rect(g, 26, 26, 2, 4, '#ead2ab');
      rect(g, 2, 36, 44, 2, '#d0b49b');
    }),
  apj_seatrow: () =>
    make('apj_seatrow', 112, 16, (g) => {
      rect(g, 0, 11, 112, 5, '#5d5656');
      rect(g, 0, 14, 112, 1, '#b9b0aa');
      for (let x = 0; x < 112; x += 16) {
        rect(g, x + 1, 2, 14, 11, '#3e2929');
        rect(g, x + 3, 3, 10, 8, '#292a33');
        rect(g, x + 2, 2, 12, 2, '#62504d');
        rect(g, x + 14, 9, 1, 4, '#aba39c');
      }
    }),
  apj_deskrow: () =>
    make('apj_deskrow', 112, 17, (g) => {
      rect(g, 0, 2, 112, 6, '#ecdfb9');
      rect(g, 0, 8, 112, 7, '#b79a72');
      rect(g, 0, 8, 112, 1, '#f7edcf');
      for (let x = 0; x < 112; x += 16) {
        rect(g, x + 4, 4, 3, 2, '#b29d85');
        rect(g, x + 8, 10, 2, 2, x % 3 ? '#4b7197' : '#842e36');
        rect(g, x + 15, 9, 1, 6, '#ac8c65');
      }
    }),
  apj_aisle: () =>
    make('apj_aisle', 32, 16, (g) => {
      rect(g, 0, 0, 32, 16, '#777789');
      rect(g, 0, 10, 32, 6, '#646370');
      rect(g, 1, 10, 30, 2, '#eeeaff');
      rect(g, 1, 12, 30, 1, '#b4b6f3');
    }, { layer: 'ground', noOutline: true }),
  apj_screen: () =>
    make('apj_screen', 128, 48, (g) => {
      rect(g, 0, 0, 128, 48, '#70422d');
      for (let x = 2; x < 128; x += 5) rect(g, x, 2, 1, 44, '#996242');
      rect(g, 7, 3, 114, 39, '#352f35');
      rect(g, 10, 6, 108, 32, '#e9eced');
      rect(g, 12, 8, 104, 25, '#f9f6e9');
      rect(g, 11, 38, 106, 2, '#a8aaaf');
    }),
  apj_lectern: () =>
    make('apj_lectern', 32, 33, (g) => {
      rect(g, 6, 10, 20, 21, '#754837');
      rect(g, 8, 13, 16, 13, '#9c6a45');
      rect(g, 2, 8, 28, 5, '#b1865a');
      rect(g, 20, 3, 1, 7, '#24252b');
      rect(g, 17, 1, 5, 2, '#303039');
      rect(g, 11, 16, 10, 5, '#caba9f');
    }),
  apj_projector: () =>
    make('apj_projector', 16, 40, (g) => {
      rect(g, 7, 1, 2, 6, '#73747f');
      rect(g, 2, 6, 12, 7, '#363841');
      rect(g, 5, 7, 6, 4, '#727386');
      rect(g, 6, 7, 4, 1, '#d3e3f5');
    }, { layer: 'overhead' }),
  seatrow: () =>
    make('seatrow', 144, 18, (g) => {
      for (let i = 0; i < 9; i++) {
        const x = i * 16 + 2;
        rect(g, x, 0, 12, 10, P.maroon);
        rect(g, x, 0, 12, 2, P.maroonLight);
        rect(g, x + 1, 10, 10, 4, '#5a1622');
        rect(g, x + 5, 14, 2, 4, P.steelDark);
      }
    }),
  sofa: () =>
    make('sofa', 48, 22, (g) => {
      rect(g, 0, 0, 48, 10, P.maroon);
      rect(g, 0, 0, 48, 2, P.maroonLight);
      rect(g, 0, 8, 48, 10, '#8a2a3a');
      rect(g, 0, 8, 48, 2, P.maroonLight);
      rect(g, 15, 8, 1, 8, '#5a1622');
      rect(g, 31, 8, 1, 8, '#5a1622');
      rect(g, 0, 4, 4, 14, '#5a1622');
      rect(g, 44, 4, 4, 14, '#5a1622');
      rect(g, 2, 18, 3, 4, P.woodDark);
      rect(g, 43, 18, 3, 4, P.woodDark);
    }),
  tv: () =>
    make('tv', 48, 30, (g) => {
      rect(g, 6, 0, 36, 20, '#1f1b24');
      rect(g, 8, 2, 32, 15, '#2e7d5b');
      rect(g, 8, 10, 32, 7, '#6fae4f');
      rect(g, 22, 6, 4, 4, P.white);
      rect(g, 10, 3, 8, 2, '#f2c14e');
      rect(g, 0, 20, 48, 10, P.wood);
      rect(g, 0, 20, 48, 2, P.woodLight);
      rect(g, 22, 18, 4, 2, '#1f1b24');
    }),
  carrom: () =>
    make('carrom', 32, 32, (g) => {
      rect(g, 0, 0, 32, 32, P.woodDark);
      rect(g, 3, 3, 26, 26, '#e8d2a8');
      for (const [x, y] of [[3, 3], [26, 3], [3, 26], [26, 26]]) rect(g, x, y, 3, 3, P.black);
      ellipse(g, 16, 16, 4, 4, '#c0392b');
      ellipse(g, 16, 16, 2, 2, '#e8d2a8');
      rect(g, 12, 11, 2, 2, P.black);
      rect(g, 19, 19, 2, 2, P.white);
      rect(g, 10, 18, 2, 2, P.white);
    }),
  ttable: () =>
    make('ttable', 48, 32, (g) => {
      rect(g, 0, 2, 48, 24, '#1f5a8a');
      rect(g, 0, 2, 48, 2, '#2f74ad');
      rect(g, 23, 0, 2, 28, P.white);
      rect(g, 0, 14, 48, 1, P.white);
      rect(g, 2, 26, 2, 6, P.steelDark);
      rect(g, 44, 26, 2, 6, P.steelDark);
    }),
  durga_shrine: () =>
    make('durga_shrine', 72, 72, (g) => {
      const gold = '#f0c267', lightGold = '#ffe4a0', darkGold = '#98603a';
      // Carved arch, marigold garlands and the pedestal.
      rect(g, 5, 19, 62, 43, '#813b35');
      ellipse(g, 36, 20, 28, 18, '#a4533d');
      ellipse(g, 36, 22, 23, 14, '#552d31');
      rect(g, 13, 22, 46, 37, '#552d31');
      for (const x of [6, 60]) {
        rect(g, x, 20, 6, 41, darkGold);
        rect(g, x + 1, 20, 2, 39, gold);
        for (let y = 24; y <= 51; y += 4) ellipse(g, x + 4, y, 2, 2, y % 8 ? '#e99136' : '#f3c355');
      }
      rect(g, 3, 60, 66, 9, '#ad6d48');
      rect(g, 1, 66, 70, 5, '#77443a');
      rect(g, 4, 60, 64, 2, lightGold);
      // Halo and crown.
      ellipse(g, 36, 24, 14, 16, darkGold);
      ellipse(g, 36, 24, 12, 14, gold);
      ellipse(g, 36, 24, 10, 12, '#e48e4d');
      rect(g, 29, 19, 14, 16, '#30232b');
      rect(g, 31, 13, 10, 9, gold);
      rect(g, 34, 9, 4, 6, gold);
      rect(g, 35, 13, 2, 5, '#ad3048');
      rect(g, 32, 21, 8, 10, '#e8ac75');
      rect(g, 33, 24, 1, 1, '#30232b');
      rect(g, 38, 24, 1, 1, '#30232b');
      rect(g, 35, 22, 2, 2, '#ad3048');
      rect(g, 35, 28, 2, 1, '#a45049');
      rect(g, 30, 27, 2, 3, lightGold);
      rect(g, 40, 27, 2, 3, lightGold);
      // Raised arms, trident, and the gold-edged red sari.
      for (const x of [21, 44]) {
        rect(g, x, 32, 7, 3, '#e8ac75');
        rect(g, x, 27, 3, 8, '#e8ac75');
        rect(g, x, 30, 3, 1, gold);
      }
      rect(g, 19, 20, 1, 25, gold);
      rect(g, 16, 22, 7, 1, lightGold);
      for (const x of [16, 19, 22]) rect(g, x, x === 19 ? 17 : 19, 1, 4, lightGold);
      ellipse(g, 48, 26, 4, 2, '#ee8a9c');
      rect(g, 27, 31, 18, 11, '#a92f46');
      rect(g, 24, 40, 24, 9, '#bd3e4d');
      rect(g, 21, 48, 30, 5, '#8a2a45');
      for (let step = 0; step < 5; step++) rect(g, 40 - step * 2, 32 + step * 3, 4, 3, gold);
      rect(g, 29, 38, 4, 3, '#e8ac75');
      rect(g, 40, 38, 5, 3, '#e8ac75');
      // Lotus petals and offerings on the pedestal.
      for (const x of [23, 29, 36, 43, 49]) {
        ellipse(g, x, 55, 5, 3, '#c85c83');
        rect(g, x - 1, 53, 2, 2, '#f5a0ac');
      }
      rect(g, 24, 58, 24, 2, '#aa4767');
      for (const x of [12, 55]) {
        rect(g, x, 57, 5, 2, '#c98341');
        rect(g, x + 1, 54, 2, 3, lightGold);
      }
    }),
  diya: () =>
    make('diya', 14, 14, (g) => {
      ellipse(g, 7, 10, 6, 3, '#b2673e');
      ellipse(g, 7, 8, 5, 2, '#e3a057');
      rect(g, 6, 4, 3, 5, '#ffd785');
      rect(g, 7, 2, 1, 4, '#fff1b5');
    }, { light: { x: 8, y: 9, r: 24 } }),
  donation_box: () =>
    make('donation_box', 18, 20, (g) => {
      rect(g, 1, 4, 16, 15, '#834a34');
      rect(g, 2, 6, 14, 12, '#b4764d');
      rect(g, 0, 2, 18, 5, '#d9a85e');
      rect(g, 5, 4, 8, 2, '#513233');
      rect(g, 6, 9, 6, 5, '#ecc16e');
      rect(g, 8, 10, 2, 3, '#995936');
    }),
  rug: () =>
    make(
      'rug',
      64,
      48,
      (g) => {
        rect(g, 0, 0, 64, 48, '#8a3a2e');
        rect(g, 3, 3, 58, 42, '#c46a3a');
        rect(g, 6, 6, 52, 36, '#8a3a2e');
        for (let i = 0; i < 4; i++) ellipse(g, 32, 24, 18 - i * 4, 12 - i * 3, i % 2 ? '#e0a82e' : '#c46a3a');
      },
      { noOutline: true, layer: 'ground' },
    ),
  reception: () =>
    make('reception', 96, 24, (g) => {
      rect(g, 0, 2, 96, 22, P.wood);
      rect(g, 0, 2, 96, 4, P.woodLight);
      rect(g, 0, 6, 96, 1, P.woodDark);
      rect(g, 34, 10, 28, 8, P.maroon);
      rect(g, 37, 13, 22, 2, P.cream);
      rect(g, 10, -2, 10, 6, '#2a2a33');
      rect(g, 11, -1, 8, 3, '#4aa3d8');
      rect(g, 78, 0, 6, 4, '#f4f0e6');
    }),
  poster: () =>
    make('poster', 28, 20, (g) => {
      rect(g, 0, 0, 28, 18, P.maroon);
      rect(g, 2, 2, 24, 14, P.cream);
      rect(g, 4, 4, 14, 2, P.maroon);
      rect(g, 4, 8, 20, 1, '#9a9a9a');
      rect(g, 4, 11, 16, 1, '#9a9a9a');
    }),
  exitdoor: () =>
    make(
      'exitdoor',
      32,
      16,
      (g) => {
        rect(g, 0, 0, 32, 16, '#2a2230');
        rect(g, 2, 0, 28, 16, '#f6e7b8');
        rect(g, 4, 0, 24, 16, '#fff3cf');
      },
      { fw: 2, fh: 1, noOutline: true, layer: 'ground' },
    ),
  chair: () =>
    make('chair', 12, 14, (g) => {
      rect(g, 0, 0, 12, 4, P.woodDark);
      rect(g, 0, 4, 12, 6, P.wood);
      rect(g, 1, 10, 2, 4, P.woodDark);
      rect(g, 9, 10, 2, 4, P.woodDark);
    }, { fw: 1, fh: 1 }),
};

function car(color: string) {
  return make('car', 46, 30, (g) => {
    rect(g, 1, 6, 44, 18, color);
    rect(g, 1, 6, 44, 3, shade(color, 0.3));
    rect(g, 1, 21, 44, 3, shade(color, -0.3));
    rect(g, 12, 2, 22, 13, shade(color, -0.1));
    rect(g, 14, 3, 8, 10, '#3f6c94');
    rect(g, 24, 3, 8, 10, '#5b8db8');
    rect(g, 14, 3, 8, 2, '#8cb8dc');
    for (const x of [8, 36]) {
      rect(g, x - 4, 22, 9, 6, P.black);
      rect(g, x - 2, 24, 5, 2, P.steelDark);
    }
    rect(g, 42, 10, 3, 3, '#fff1b8');
    rect(g, 1, 10, 2, 3, '#c0392b');
  });
}

const CAR_COLORS: Record<string, string> = { red: '#c0392b', white: '#ece9e2', blue: '#2f5e9e', silver: '#a9b0b6', yellow: '#e0a82e', green: '#2e7d5b' };
const BIKE_COLORS: Record<string, string> = { red: '#c0392b', black: '#2a2a33' };

const cache = new Map<string, PropArt>();

/** Sprite for a prop type (+ optional style variant). */
export function propArt(type: string, style?: string): PropArt | null {
  const key = style ? `${type}:${style}` : type;
  if (cache.has(key)) return cache.get(key)!;
  let art: PropArt | null = null;
  if (type === 'car' && style && CAR_COLORS[style]) art = car(CAR_COLORS[style]);
  else if (type === 'bike' && style && BIKE_COLORS[style] && style !== 'red') {
    art = ART.bike();
    const g = art.canvas.getContext('2d')!;
    g.fillStyle = BIKE_COLORS[style];
    g.fillRect(10, 7, 9, 3);
  } else if (ART[type]) art = ART[type]();
  if (art) cache.set(key, art);
  return art;
}

export const PROP_ART_TYPES = Object.keys(ART);

/** Dynamic shared cycle sprite (not a map prop). */
export function cycleArt(vertical: boolean, color = '#2f5e9e') {
  const w = vertical ? 10 : 26,
    h = vertical ? 24 : 18;
  const [c, g] = makeCanvas(w + 2, h + 2);
  g.translate(1, 1);
  if (vertical) {
    rect(g, 3, 0, 4, 7, P.black);
    rect(g, 3, 17, 4, 7, P.black);
    rect(g, 4, 6, 2, 12, color);
    rect(g, 0, 4, 10, 2, P.steelDark);
    rect(g, 3, 13, 4, 2, P.black);
  } else {
    for (const x of [5, 20]) {
      ellipse(g, x, 12, 5, 5, P.black);
      ellipse(g, x, 12, 3, 3, '#8d959c');
      ellipse(g, x, 12, 1, 1, P.black);
    }
    rect(g, 6, 8, 13, 2, color);
    rect(g, 9, 4, 2, 6, color);
    rect(g, 17, 3, 2, 7, color);
    rect(g, 7, 3, 6, 2, P.black);
    rect(g, 16, 2, 5, 2, P.steelDark);
  }
  outline(c);
  return c;
}
