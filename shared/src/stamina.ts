import { RUN_SPEED, TILE, WALK_SPEED } from './constants';
import type { Consumable } from './content';

export const MAX_STAMINA = 100;
export const LOW_STAMINA = 20;
export const CONSUME_DURATION_MS = 1200;
export const REST_DELAY_MS = 2000;
export const STANDING_STAMINA_PER_SECOND = 1.5;
export const SEATED_STAMINA_PER_SECOND = 5;
const EXHAUSTED_SPEED = WALK_SPEED * 0.55;
const WALK_PIXELS_PER_POINT = 9 * TILE;

export function footSpeed(stamina: number, sprinting: boolean) {
  if (stamina <= 0) return EXHAUSTED_SPEED;
  return sprinting ? RUN_SPEED : WALK_SPEED;
}

export function staminaCost(distance: number, sprinting: boolean) {
  return distance / WALK_PIXELS_PER_POINT * (sprinting ? 2.2 : 1);
}

export function foodRecovery(itemId: string) {
  return ['maggi', 'chole', 'rajma', 'thali'].includes(itemId) ? 55 : 30;
}

export function consumableRecovery(item: Pick<Consumable, 'verb' | 'id'>) {
  return item.verb === 'drink' ? 15 : foodRecovery(item.id);
}
