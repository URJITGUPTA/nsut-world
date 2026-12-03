import { buildCampus } from './campus';
import { INTERIOR_IDS, buildInterior } from './interiors';
import type { AreaMap } from './types';

export const AREA_IDS = ['campus', ...INTERIOR_IDS];

export function getArea(id: string): AreaMap | null {
  if (id === 'campus') return buildCampus();
  return buildInterior(id);
}

export function findObject(map: AreaMap, id: string) {
  return map.objects.find((o) => o.id === id) ?? null;
}
