import type { FootballField } from './maps/types';

/** Convert pitch-local coordinates (along the length and across the width) to world pixels. */
export function pitchPoint(field: FootballField, along: number, across: number) {
  return {
    x: field.x + along * field.axisX - across * field.axisY,
    y: field.y + along * field.axisY + across * field.axisX,
  };
}

export function pitchLocal(field: FootballField, x: number, y: number) {
  const dx = x - field.x;
  const dy = y - field.y;
  return {
    along: dx * field.axisX + dy * field.axisY,
    across: dy * field.axisX - dx * field.axisY,
  };
}
