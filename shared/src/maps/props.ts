import { TILE } from '../constants';
import type { InteractKind, MapObject, Seat } from './types';

export interface PropDef {
  w: number;
  h: number;
  solid: boolean;
  interact?: InteractKind;
  light?: boolean;
  /** Build seat positions for this placement. */
  seats?: (o: Pick<MapObject, 'x' | 'y' | 'w' | 'h'>) => Seat[];
  /** Default label shown in prompts. */
  name?: string;
}

const T = TILE;

/** Seats on the front edge of a bench-like object; player faces the camera. */
const frontSeats = (o: Pick<MapObject, 'x' | 'y' | 'w' | 'h'>): Seat[] =>
  Array.from({ length: o.w }, (_, i) => {
    const x = (o.x + i) * T + T / 2;
    return { x, y: (o.y + o.h - 1) * T + 13, dir: 'down', standX: x, standY: (o.y + o.h) * T + 10 };
  });

/** Chairs in the row below a desk; player faces the desk (up). */
const deskSeats = (o: Pick<MapObject, 'x' | 'y' | 'w' | 'h'>): Seat[] =>
  Array.from({ length: o.w }, (_, i) => {
    const x = (o.x + i) * T + T / 2;
    const y = (o.y + o.h) * T + 9;
    return { x, y, dir: 'up', standX: x, standY: y + 3 };
  });

/** Chairs above and below a dining table. */
const tableSeats = (o: Pick<MapObject, 'x' | 'y' | 'w' | 'h'>): Seat[] => {
  const seats: Seat[] = [];
  for (let i = 0; i < o.w; i++) {
    const x = (o.x + i) * T + T / 2;
    const yb = (o.y + o.h) * T + 9;
    const ya = (o.y - 1) * T + 12;
    seats.push({ x, y: yb, dir: 'up', standX: x, standY: yb + 3 });
    seats.push({ x, y: ya, dir: 'down', standX: x, standY: ya - 2 });
  }
  return seats;
};

/** Chairs left and right of a 2x2 umbrella table. */
const sideSeats = (o: Pick<MapObject, 'x' | 'y' | 'w' | 'h'>): Seat[] => {
  const y = (o.y + o.h - 1) * T + 12;
  const xl = (o.x - 1) * T + 10;
  const xr = (o.x + o.w) * T + 6;
  return [
    { x: xl, y, dir: 'right', standX: xl - 2, standY: y },
    { x: xr, y, dir: 'left', standX: xr + 2, standY: y },
  ];
};

/**
 * Reusable prop catalogue. Placement code only provides a type and
 * position; size, collision and interaction come from here.
 */
export const PROPS: Record<string, PropDef> = {
  // Nature
  tree_neem: { w: 1, h: 1, solid: true },
  tree_gulmohar: { w: 1, h: 1, solid: true },
  tree_ashoka: { w: 1, h: 1, solid: true },
  tree_palm: { w: 1, h: 1, solid: true },
  bush: { w: 1, h: 1, solid: true },
  planter: { w: 2, h: 1, solid: true },
  pot: { w: 1, h: 1, solid: true },

  // Campus props
  bench: { w: 2, h: 1, solid: true, interact: 'sit', seats: frontSeats, name: 'Bench' },
  lamp: { w: 1, h: 1, solid: true, light: true },
  bin: { w: 1, h: 1, solid: true },
  sign: { w: 2, h: 1, solid: true, interact: 'read', name: 'Signboard' },
  cooler: { w: 1, h: 1, solid: true, interact: 'cooler', name: 'Water cooler' },
  vending: { w: 1, h: 1, solid: true, interact: 'menu', name: 'Vending machine' },
  car: { w: 3, h: 2, solid: true },
  bike: { w: 2, h: 1, solid: true, interact: 'message', name: 'Motorcycle' },
  cyclestand: { w: 4, h: 1, solid: false },
  notice: { w: 2, h: 1, solid: true, interact: 'notice', name: 'Notice board' },
  atm: { w: 1, h: 1, solid: true, interact: 'atm', name: 'ATM' },
  campus_stamp: { w: 1, h: 1, solid: false, interact: 'mission', name: 'Passport stamp' },
  easter_note: { w: 1, h: 1, solid: false, interact: 'egg' },
  chillpoint: { w: 5, h: 4, solid: true, interact: 'menu', name: 'Chill Point' },
  street_litter: { w: 1, h: 1, solid: false },
  garbage_bags: { w: 1, h: 1, solid: false },
  cracked_asphalt: { w: 1, h: 1, solid: false },
  nescafe: { w: 3, h: 4, solid: true, interact: 'menu', name: 'Nescafé', light: true },
  dairy: { w: 3, h: 2, solid: true, interact: 'menu', name: 'Mother Dairy', light: true },
  safal: { w: 3, h: 2, solid: true, interact: 'menu', name: 'Safal', light: true },
  tapri: { w: 3, h: 2, solid: true, interact: 'menu', name: 'Chai tapri', light: true },
  statue: { w: 2, h: 2, solid: true, interact: 'read', name: 'Statue' },
  fountain: { w: 4, h: 4, solid: true, name: 'Fountain' },
  flag: { w: 1, h: 1, solid: true },
  hoop: { w: 1, h: 1, solid: true },
  speaker: { w: 1, h: 1, solid: true },
  gatepillar: { w: 2, h: 2, solid: true },
  gatearch: { w: 12, h: 1, solid: false },
  guardhut: { w: 2, h: 2, solid: true, interact: 'message', name: 'Guard cabin', light: true },
  umbrella: { w: 2, h: 2, solid: true, interact: 'sit', seats: sideSeats, name: 'Table' },

  // Interior furniture
  durga_shrine: { w: 4, h: 2, solid: true, interact: 'message', name: 'Maa Durga' },
  diya: { w: 1, h: 1, solid: false, light: true },
  donation_box: { w: 1, h: 1, solid: true, interact: 'donation', name: 'Donation box' },
  counter: { w: 4, h: 1, solid: true, interact: 'menu', name: 'Counter' },
  dtable: { w: 2, h: 1, solid: true, interact: 'sit', seats: tableSeats, name: 'Table' },
  desk: { w: 2, h: 1, solid: true, interact: 'sit', seats: deskSeats, name: 'Desk' },
  pcdesk: { w: 2, h: 1, solid: true, interact: 'computer', seats: deskSeats, name: 'Computer' },
  bookshelf: { w: 2, h: 1, solid: true, interact: 'bookshelf', name: 'Bookshelf' },
  coffee: { w: 1, h: 1, solid: true, interact: 'menu', name: 'Coffee machine' },
  whiteboard: { w: 4, h: 1, solid: true, interact: 'read', name: 'Whiteboard' },
  blackboard: { w: 6, h: 1, solid: true, interact: 'read', name: 'Blackboard' },
  sofa: { w: 3, h: 1, solid: true, interact: 'sit', seats: frontSeats, name: 'Sofa' },
  apj_door: { w: 3, h: 1, solid: true, interact: 'door' },
  apj_seatrow: { w: 7, h: 1, solid: true, interact: 'sit', seats: deskSeats, name: 'Auditorium seats' },
  apj_deskrow: { w: 7, h: 1, solid: true, interact: 'sit', seats: deskSeats, name: 'Lecture seats' },
  apj_aisle: { w: 2, h: 1, solid: false },
  apj_projector: { w: 1, h: 1, solid: false },
  apj_screen: { w: 8, h: 1, solid: true },
  apj_lectern: { w: 2, h: 1, solid: true, interact: 'message', name: 'Lectern' },
  seatrow: { w: 9, h: 1, solid: true, interact: 'sit', seats: deskSeats, name: 'Seats' },
  tv: { w: 3, h: 1, solid: true, interact: 'message', name: 'TV' },
  carrom: { w: 2, h: 2, solid: true, interact: 'message', name: 'Carrom board' },
  ttable: { w: 3, h: 2, solid: true, interact: 'message', name: 'Table tennis' },
  rug: { w: 4, h: 3, solid: false },
  reception: { w: 6, h: 1, solid: true, interact: 'message', name: 'Reception' },
  poster: { w: 2, h: 1, solid: true, interact: 'read', name: 'Poster' },
};

export function propDef(type: string): PropDef {
  const d = PROPS[type];
  if (!d) throw new Error(`Unknown prop type "${type}"`);
  return d;
}
