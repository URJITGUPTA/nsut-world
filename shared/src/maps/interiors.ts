import { doorApproach } from '../collision';
import { PASSPORT_STOPS } from '../missions';
import { TILE } from '../constants';
import { AreaBuilder } from './builder';
import { BUILDINGS } from './campus';
import { T } from './terrain';
import type { AreaMap } from './types';

type Layout = (b: AreaBuilder, w: number, h: number) => void;

interface RoomDef {
  w: number;
  h: number;
  floor: number;
  layout: Layout;
  entranceX?: number;
}

const hostelCommon: RoomDef = {
  w: 22,
  h: 14,
  floor: T.FloorWood,
  layout: (b) => {
    b.prop('tv', 9, 3, { text: 'India need 12 off the last over... the whole common room is screaming.' });
    b.prop('rug', 9, 6);
    b.prop('sofa', 4, 7);
    b.prop('sofa', 15, 7);
    b.prop('carrom', 3, 10, { text: 'Carrom: the queen is pocketed. Someone yells "COVER!"' });
    b.prop('ttable', 15, 10, { text: 'Table tennis: you lose 11–3 to a second-year. Respect.' });
    b.prop('cooler', 20, 3);
    b.prop('notice', 2, 3, { name: 'Hostel Notice Board' });
    b.prop('poster', 13, 3, { name: 'Rules', text: 'In-time 11 PM. No cooking in rooms. Yes, that includes the kettle Maggi.' });
  },
};

const MESS_MENU = 'Mon: Rajma · Tue: Kadhi · Wed: Aloo-Gobhi · Thu: Paneer · Fri: Chole · Sat: Khichdi · Sun: Special';

const APJ_ROOMS = [
  { id: 'apj-1', name: 'APJ-1', doorX: 4, rows: 5, desks: false },
  { id: 'apj-2', name: 'APJ-2', doorX: 13, rows: 5, desks: true },
  { id: 'apj-5', name: 'APJ-5', doorX: 22, rows: 4, desks: false },
];

function apjTheatre(rows: number, desks: boolean): RoomDef {
  return {
    w: 30,
    h: rows * 3 + 10,
    floor: desks ? T.FloorWood : T.ApjFloor,
    layout: (b, w, h) => {
      b.fill(T.FloorWood, 2, 3, w - 4, 4);
      b.fill(T.FloorTile, 1, 7, 2, h - 8);
      b.fill(T.FloorTile, w - 3, 7, 2, h - 8);
      b.prop('apj_screen', 11, 3);
      b.prop('apj_lectern', 7, 5, { text: 'A microphone and presentation controls sit on top.' });
      b.prop('speaker', 3, 4);
      b.prop('speaker', 26, 4);
      for (let i = 0; i < rows; i++) {
        const y = 8 + i * 3;
        for (const x of [3, 12, 21]) b.prop(desks ? 'apj_deskrow' : 'apj_seatrow', x, y);
        for (const x of [10, 19]) b.prop('apj_aisle', x, y);
      }
      b.prop('apj_projector', 14, Math.floor(h / 2));
    },
  };
}

/** Reusable interior layouts. Several buildings can share one layout. */
const LAYOUTS: Record<string, RoomDef> = {
  apj_lobby: {
    w: 29,
    h: 13,
    floor: T.FloorTile,
    layout: (b) => {
      b.fill(T.FloorWood, 1, 3, 27, 2);
      for (const room of APJ_ROOMS) b.prop('apj_door', room.doorX, 3, {
        id: room.id, name: room.name, target: room.id,
      });
      b.prop('poster', 13, 7, { name: 'Lecture Theatre Directory', text: 'APJ-1 on the left, APJ-2 in the centre, APJ-5 on the right. The south doors lead back to campus.' });
      b.prop('bench', 3, 8);
      b.prop('bench', 24, 8);
      b.prop('pot', 1, 4);
      b.prop('pot', 27, 4);
    },
  },
  temple: {
    w: 16,
    h: 13,
    floor: T.FloorTile,
    layout: (b) => {
      b.fill(T.Stage, 4, 3, 8, 3);
      b.fill(T.Steps, 6, 6, 4, 1);
      b.fill(T.FloorCarpet, 6, 7, 4, 3);
      b.prop('durga_shrine', 6, 4, {
        text: 'Jai Mata Di. Maa Durga is seated on a lotus, framed by marigolds and glowing diyas.',
      });
      b.prop('diya', 4, 5);
      b.prop('diya', 11, 5);
      b.prop('donation_box', 11, 8);
      b.prop('pot', 2, 4);
      b.prop('pot', 13, 4);
    },
  },
  library: {
    w: 28,
    h: 18,
    floor: T.FloorCarpet,
    layout: (b) => {
      for (let x = 2; x <= 24; x += 2) if (x < 11 || x > 16) b.prop('bookshelf', x, 3);
      b.prop('poster', 12, 3, { name: 'Silence Please', text: 'SILENCE PLEASE. Library hours: 9 AM – 8 PM (10 PM during exams).' });
      b.prop('poster', 14, 3, { name: 'New Arrivals', text: 'New arrivals: Machine Learning, VLSI Design, Control Systems. Ask at the counter.' });
      for (const y of [7, 10]) for (const x of [3, 7, 11]) b.prop('desk', x, y);
      for (const y of [7, 10, 13]) for (const x of [18, 21, 24]) b.prop('bookshelf', x, y);
      b.prop('reception', 3, 14, { name: 'Issue Counter', text: 'Librarian: "Return the overdue ones first, beta. Fine is ₹2 a day."' });
      b.prop('pcdesk', 11, 14, { name: 'OPAC Terminal' });
      b.prop('pot', 1, 3);
      b.prop('pot', 26, 3);
      b.prop('pot', 1, 15);
    },
  },
  canteen: {
    w: 28,
    h: 16,
    floor: T.FloorTile,
    layout: (b) => {
      b.prop('counter', 4, 4, { target: 'canteen', name: 'Food Counter' });
      b.prop('counter', 8, 4, { target: 'canteen', name: 'Food Counter' });
      b.prop('counter', 12, 4, { target: 'canteen', name: 'Food Counter' });
      b.prop('poster', 5, 3, { name: 'Menu Board', text: 'TODAY: Chole Bhature ₹50 · Maggi ₹40 · Cutting chai ₹10 · Cold coffee ₹50' });
      b.prop('coffee', 18, 4, { target: 'coffee' });
      b.prop('cooler', 20, 4);
      b.prop('vending', 22, 4, { target: 'vending' });
      for (const y of [8, 12]) for (const x of [3, 7, 11, 15, 19, 23]) b.prop('dtable', x, y);
      b.prop('pot', 1, 3);
      b.prop('pot', 26, 3);
    },
  },
  mess: {
    w: 26,
    h: 14,
    floor: T.FloorTile,
    layout: (b) => {
      b.prop('counter', 4, 4, { target: 'mess', name: 'Mess Counter' });
      b.prop('counter', 8, 4, { target: 'mess', name: 'Mess Counter' });
      b.prop('poster', 14, 3, { name: 'Mess Menu', text: MESS_MENU });
      b.prop('cooler', 20, 4);
      for (const y of [7, 10]) for (const x of [3, 7, 11, 15, 19]) b.prop('dtable', x, y);
    },
  },
  admin: {
    w: 24,
    h: 14,
    floor: T.FloorTile,
    layout: (b) => {
      b.prop('reception', 9, 5, { name: 'Reception', text: 'Reception: "Fee receipts at window 3. Bonafide certificate takes 2 working days."' });
      b.prop('notice', 3, 3, { name: 'Office Notice Board' });
      b.prop('atm', 20, 3);
      b.prop('poster', 13, 3, { name: 'Vision', text: 'NSUT — Netaji Subhas University of Technology, New Delhi.' });
      b.prop('sofa', 2, 9);
      b.prop('sofa', 19, 9);
      b.prop('rug', 10, 8);
      b.prop('pot', 1, 3);
      b.prop('pot', 22, 3);
      b.prop('cooler', 17, 3);
    },
  },
  lab: {
    w: 30,
    h: 18,
    floor: T.FloorTile,
    layout: (b) => {
      b.prop('whiteboard', 11, 3, { text: 'TODAY: Hackathon kickoff 4 PM · Wi-Fi: ask the lab assistant · git push --force is NOT a personality.' });
      b.prop('whiteboard', 4, 3, { name: 'Seminar Schedule', text: 'APJ Seminar Hall — Placement talk Thu 3 PM · Robotics club demo Sat.' });
      for (const y of [6, 10, 14]) for (const x of [3, 7, 11, 17, 21, 25]) b.prop('pcdesk', x, y);
      b.prop('coffee', 26, 3, { target: 'coffee' });
      b.prop('cooler', 28, 3);
      b.prop('pot', 1, 3);
    },
  },
  classroom: {
    w: 22,
    h: 14,
    floor: T.FloorWood,
    layout: (b) => {
      b.prop('blackboard', 8, 3, { text: 'Lecture 14 — Fourier Transform. Assignment due Friday. Attendance below 75% = debarred!' });
      b.prop('desk', 10, 4, { name: "Professor's desk" });
      for (const y of [7, 10]) for (const x of [2, 5, 8, 12, 15, 18]) b.prop('desk', x, y);
      b.prop('poster', 2, 3, { name: 'Timetable', text: 'Mon 9AM: DSA · 11AM: Signals · 2PM: Lab · Tue: Maths III · Wed: Electives' });
    },
  },
  studio: {
    w: 26,
    h: 16,
    floor: T.FloorWood,
    layout: (b) => {
      b.prop('whiteboard', 4, 3, { name: 'Studio Crit Board', text: 'Studio crit FRIDAY 2 PM. Bring 3 concepts, not 1. "Make it pop" is not feedback.' });
      b.prop('whiteboard', 15, 3, { name: 'Design Process', text: 'Empathise → Define → Ideate → Prototype → Test → (repeat until the jury smiles)' });
      b.prop('poster', 10, 3, { name: 'Type Specimen', text: 'A giant type specimen poster. Someone has circled bad kerning in red marker.' });
      b.prop('poster', 12, 3, { name: 'Exhibition', text: 'Final-year B.Des show: product, UX and communication design. Opening Saturday 5 PM.' });
      for (const x of [3, 8, 13]) b.prop('dtable', x, 7, { name: 'Studio table' });
      for (const x of [3, 8, 13]) b.prop('dtable', x, 11, { name: 'Studio table' });
      for (const y of [7, 10]) b.prop('pcdesk', 20, y, { name: 'Design workstation', text: 'Figma is open. 47 frames named "Final_final_v3".' });
      b.prop('bookshelf', 22, 3, { name: 'Material Library', text: 'Samples of wood, acrylic, fabric and foam board. Please return what you borrow.' });
      b.prop('coffee', 19, 3, { target: 'coffee' });
      b.prop('pot', 1, 3);
      b.prop('pot', 24, 3);
      b.prop('sofa', 19, 13);
    },
  },
  guesthouse: hostelCommon,
  hostel: {
    ...hostelCommon,
    w: 40,
    entranceX: 10,
    layout: (b, w, h) => {
      hostelCommon.layout(b, w, h);
      b.fill(T.FloorTile, 22, 3, w - 23, h - 4);
      // The opening in the partition connects the common room to the dining hall.
      b.fill(T.WallInt, 21, 3, 1, 5);
      b.fill(T.FloorTile, 21, 8, 1, 3);
      b.fill(T.WallInt, 21, 11, 1, 2);
      b.prop('poster', 25, 3, { name: 'Hostel Mess Menu', text: MESS_MENU });
      b.prop('counter', 24, 4, { target: 'mess', name: 'Hostel Mess' });
      b.prop('counter', 29, 4, { target: 'mess', name: 'Hostel Mess' });
      b.prop('cooler', 37, 4);
      for (const y of [7, 10]) {
        for (const x of [25, 30, 35]) b.prop('dtable', x, y, { name: 'Mess table' });
      }
    },
  },
  auditorium: {
    w: 26,
    h: 16,
    floor: T.FloorCarpet,
    layout: (b) => {
      b.fill(T.Stage, 3, 3, 20, 3);
      b.prop('speaker', 3, 3);
      b.prop('speaker', 22, 3);
      b.prop('poster', 12, 3, { name: 'Tonight', text: "Tonight at the Mini Auditorium: open mic, a quiz, and somebody's guitar that is slightly out of tune." });
      for (const y of [8, 10, 12]) for (const x of [3, 14]) b.prop('seatrow', x, y);
    },
  },
  sports: {
    w: 24,
    h: 14,
    floor: T.FloorWood,
    layout: (b) => {
      b.prop('ttable', 4, 5, { text: 'Smash! The ball is somewhere under the bleachers now.' });
      b.prop('ttable', 10, 5, { text: 'Doubles match in progress. You wait for "next".' });
      b.prop('ttable', 16, 5, { text: 'Practice rally: 40 hits. Personal best.' });
      b.prop('bench', 3, 10);
      b.prop('bench', 8, 10);
      b.prop('bench', 14, 10);
      b.prop('bench', 19, 10);
      b.prop('cooler', 22, 3);
      b.prop('poster', 2, 3, { name: 'Sports Calendar', text: 'Inter-college football trials Saturday 7 AM on the main ground.' });
    },
  },
};

/** Which layout each enterable building uses — derived from the campus plan. */
const AREA_LAYOUT: Record<string, string> = Object.fromEntries(
  BUILDINGS.filter((b) => b.target && b.layout && b.doorDx !== undefined).map((b) => [b.target!, b.layout!]),
);

export const INTERIOR_IDS = [...Object.keys(AREA_LAYOUT), ...APJ_ROOMS.map((room) => room.id)];

const cache = new Map<string, AreaMap>();

export function buildInterior(id: string): AreaMap | null {
  if (cache.has(id)) return cache.get(id)!;
  const layoutKey = AREA_LAYOUT[id];
  const building = BUILDINGS.find((b) => b.target === id);
  const room = APJ_ROOMS.find((room) => room.id === id);
  if (!room && (!layoutKey || !building || building.doorDx === undefined)) return null;
  const def = room ? apjTheatre(room.rows, room.desks) : LAYOUTS[layoutKey];
  const { w, h } = def;
  const b = new AreaBuilder(id, w, h, def.floor);
  // Walls: three-tile-tall back wall, side walls, front wall.
  b.fill(T.WallInt, 0, 0, w, 3).fill(T.WallInt, 0, 0, 1, h).fill(T.WallInt, w - 1, 0, 1, h).fill(T.WallInt, 0, h - 1, w, 1);
  const ex = def.entranceX ?? Math.floor(w / 2) - 1;
  b.fill(T.ExitMat, ex, h - 2, 2, 1);
  b.prop('pot', 1, h - 2);
  def.layout(b, w, h);
  const stamp = PASSPORT_STOPS.find((stop) => stop.area === id);
  if (stamp) b.prop('campus_stamp', stamp.x, stamp.y, { id: `${id}:stamp` });
  if (id === 'library') b.prop('easter_note', 16, 4, { id: 'library:egg', name: 'Old library card' });
  if (id === 'temple') b.prop('easter_note', 10, 6, { id: 'temple:egg', name: 'Folded paper' });
  // Exit trigger sits on the mat.
  b.objects.push({
    id: `${id}:exit`,
    type: 'exitdoor',
    x: ex,
    y: h - 2,
    w: 2,
    h: 1,
    solid: false,
    interact: 'exit',
    name: room ? 'Return to APJ lobby' : 'Exit to campus',
  });
  const outside = room ? { x: room.doorX + 1, y: 5 } : doorApproach(building!);
  const map = b.finalize({
    name: room?.name ?? building!.name,
    spawn: { x: (ex + 1) * TILE, y: (h - 3) * TILE + 10 },
    indoor: true,
    exit: { area: room ? 'apj' : 'campus', x: (outside.x + 0.5) * TILE, y: outside.y * TILE + 12, dir: room ? 'down' : building?.doorSide },
  });
  cache.set(id, map);
  return map;
}
