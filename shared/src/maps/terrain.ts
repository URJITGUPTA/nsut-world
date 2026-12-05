/**
 * Ground terrain ids. A map's ground layer is a grid of these values.
 * The client turns them into autotiled tileset indices; the server only
 * needs to know which are solid.
 */
export const T = {
  Void: 0,
  Grass: 1,
  GrassDark: 2,
  Road: 3,
  RoadDashH: 4,
  RoadDashV: 5,
  Path: 6,
  Plaza: 7,
  Water: 8,
  Track: 9,
  Court: 10,
  Field: 11,
  Hedge: 12,
  Flowers: 13,
  Parking: 14,
  Wall: 15,
  FloorWood: 16,
  FloorTile: 17,
  FloorCarpet: 18,
  WallInt: 19,
  Dirt: 20,
  Zebra: 21,
  Stage: 22,
  Steps: 23,
  CourtClay: 24,
  ExitMat: 25,
  ApjFloor: 26,
} as const;

export type TerrainId = (typeof T)[keyof typeof T];

export const TERRAIN_NAMES: Record<number, string> = Object.fromEntries(
  Object.entries(T).map(([k, v]) => [v, k]),
);

const SOLID = new Set<number>([T.Void, T.Water, T.Hedge, T.Wall, T.WallInt]);
export const isSolidTerrain = (t: number) => SOLID.has(t);

/**
 * Terrain "class" used for autotile edges: tiles in the same class
 * blend into each other with no border.
 */
export function terrainClass(t: number): number {
  switch (t) {
    case T.Road:
    case T.RoadDashH:
    case T.RoadDashV:
    case T.Zebra:
    case T.Parking:
      return T.Road;
    case T.Grass:
    case T.GrassDark:
    case T.Flowers:
      return T.Grass;
    default:
      return t;
  }
}
