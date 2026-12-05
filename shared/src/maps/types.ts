export type Dir = 'down' | 'left' | 'right' | 'up';

export interface VehicleSpawn {
  kind: 'cycle' | 'scooter' | 'car';
  x: number;
  y: number;
  dir: Dir;
  style: string;
}

export type InteractKind =
  | 'door'
  | 'exit'
  | 'sit'
  | 'menu'
  | 'donation'
  | 'mission'
  | 'egg'
  | 'notice'
  | 'read'
  | 'atm'
  | 'cooler'
  | 'bookshelf'
  | 'computer'
  | 'message'
  | 'vehicle'
  | 'ball';

/** A seat a player can occupy. Coordinates are world px (feet point). */
export interface Seat {
  x: number;
  y: number;
  dir: Dir;
  /** Where the player is placed when they stand up. */
  standX: number;
  standY: number;
}

/**
 * Any placed thing in an area: buildings, props, furniture, trees.
 * Footprint (x, y, w, h) is in tiles. Art may extend beyond the footprint
 * (tree canopies, building roofs) — that is purely a client concern.
 */
export interface MapObject {
  id: string;
  type: string;
  x: number;
  y: number;
  w: number;
  h: number;
  solid: boolean;
  name?: string;
  interact?: InteractKind;
  /** door: target area id. menu: menu id. */
  target?: string;
  seats?: Seat[];
  /** Building facade style / prop colour variant. */
  style?: string;
  /** Door offset along the building edge, in tiles. */
  doorDx?: number;
  doorSide?: Exclude<Dir, 'down'>;
  /** Text payload for signs / messages. */
  text?: string;
  /** Emits light at night. */
  light?: boolean;
  /**
   * Whether the placement has been verified against the real NSUT campus.
   * Unverified items are approximations and must be checked against the
   * official campus map before being presented as accurate.
   */
  verified?: boolean;
  note?: string;
  /** Render a facade name plate (buildings). */
  label?: boolean;
  /** Provenance of a building footprint. */
  source?: 'osm' | 'osm-point' | 'manual' | 'placeholder';
}

/** Football pitch in world pixels. The long axis is a unit vector. */
export interface FootballField {
  x: number;
  y: number;
  axisX: number;
  axisY: number;
  halfLength: number;
  halfWidth: number;
  goalHalfWidth: number;
}

export interface AreaMap {
  id: string;
  name: string;
  width: number;
  height: number;
  /** Terrain id per tile (row-major). */
  terrain: Uint8Array;
  /** 1 = blocked for walking (terrain + solid objects). */
  solid: Uint8Array;
  objects: MapObject[];
  /** Default spawn (px, feet point). */
  spawn: { x: number; y: number };
  indoor: boolean;
  /** For interiors: where the exit leads. */
  exit?: { area: string; x: number; y: number; dir?: Dir };
  field?: FootballField;
  /** Spots where shared vehicles spawn (px; feet/rear-axle point). */
  vehicleSpawns: VehicleSpawn[];
}
