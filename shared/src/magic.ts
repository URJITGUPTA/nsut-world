import { TILE } from './constants';

export const BROOM_SPEED = 245;
export const MAGIC_MAX_HEALTH = 100;
export const MAGIC_PICKUP_RANGE = 30;

export const SPELLS = {
  water: { name: 'Water Jet', color: 0x62dcff, range: 150, speed: 300, damage: 14, push: 22, cooldown: 650, radius: 11 },
  fire: { name: 'Ember Burst', color: 0xff8946, range: 145, speed: 270, damage: 28, push: 12, cooldown: 950, radius: 13 },
  force: { name: 'Force Pulse', color: 0xc8a7ff, range: 125, speed: 320, damage: 9, push: 50, cooldown: 750, radius: 15 },
  wave: { name: 'Tidal Wave', color: 0x7cf8f4, range: 180, speed: 240, damage: 22, push: 55, cooldown: 1800, radius: 27 },
  lift: { name: 'Levitate', color: 0xffdc85, range: 160, speed: 290, damage: 8, push: 45, cooldown: 1550, radius: 18 },
  patronum: { name: 'Expecto Patronum', color: 0xb9f9ff, range: 220, speed: 320, damage: 10, push: 66, cooldown: 2700, radius: 25 },
  hex: { name: 'Hex', color: 0xf28ac3, range: 150, speed: 190, damage: 18, push: 16, cooldown: 1600, radius: 12 },
} as const;

export type Spell = keyof typeof SPELLS;
export type Wand = 'starter' | 'tide' | 'auric' | 'guardian';
export type MagicAction = 'pickup' | 'broom' | 'shield' | Exclude<Spell, 'hex'>;

export const WANDS: Record<Wand, { name: string; spell?: Spell }> = {
  starter: { name: 'Rowan Wand' },
  tide: { name: 'Tideglass Wand', spell: 'wave' },
  auric: { name: 'Auric Wand', spell: 'lift' },
  guardian: { name: 'Moonhart Wand', spell: 'patronum' },
};

export interface MagicPersonal {
  health: number;
  wands: Wand[];
  broom: boolean;
  flying: boolean;
  shield: boolean;
}

export type MagicPickupKind = Wand | 'broom' | 'clue';
export interface MagicPickup {
  id: string;
  area: string;
  x: number;
  y: number;
  kind: MagicPickupKind;
  text?: string;
}

export interface MagicEnemy {
  id: string;
  x: number;
  y: number;
  kind: 'duelist' | 'dementor';
  health: number;
  charging: boolean;
}

export interface MagicFrame {
  area: string;
  pickups: MagicPickup[];
  enemies: MagicEnemy[];
  bolts: { x: number; y: number; dx: number; dy: number; spell: Spell }[];
  lifted: { id: string; x: number; y: number }[];
}

export function isMagicCampus(instance: unknown): boolean {
  return typeof instance === 'string' && /^magic(?:-[1-9]\d*)?$/.test(instance);
}

export function withinCampus(x: number, y: number, width: number, height: number): boolean {
  return x >= TILE && y >= TILE && x <= (width - 1) * TILE && y <= (height - 1) * TILE;
}
