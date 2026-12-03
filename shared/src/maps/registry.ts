import { buildCampus } from './campus';
import { INTERIOR_IDS, buildInterior } from './interiors';
import type { AreaMap } from './types';

export const AREA_IDS = ['campus', ...INTERIOR_IDS];

export function isMokshaCampus(instance: unknown): boolean {
  return typeof instance === 'string' && /^moksha(?:-[1-9]\d*)?$/.test(instance);
}

export function getArea(id: string, moksha = false): AreaMap | null {
  if (id === 'campus') return buildCampus(moksha);
  return buildInterior(id);
}

export function findObject(map: AreaMap, id: string) {
  return map.objects.find((o) => o.id === id) ?? null;
}
