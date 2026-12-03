import { DAY_LENGTH_MS } from './constants';

export type Weather = 'sunny' | 'cloudy' | 'rain' | 'storm';
export const WEATHERS: Weather[] = ['sunny', 'cloudy', 'rain', 'storm'];

export type Period = 'morning' | 'afternoon' | 'evening' | 'night';

/** World environment broadcast by the server; identical for an instance. */
export interface WorldState {
  /** In-game hour (0–24, fractional) at `at`. */
  hour: number;
  /** Hours advanced per real millisecond. */
  rate: number;
  /** Server epoch ms when `hour` was sampled. */
  at: number;
  weather: Weather;
}

export const HOUR_RATE = 24 / DAY_LENGTH_MS;

export function hourAt(w: WorldState, now: number) {
  return (((w.hour + (now - w.at) * w.rate) % 24) + 24) % 24;
}

export function periodOf(hour: number): Period {
  if (hour >= 5 && hour < 12) return 'morning';
  if (hour >= 12 && hour < 17) return 'afternoon';
  if (hour >= 17 && hour < 20) return 'evening';
  return 'night';
}

export function formatHour(hour: number) {
  const h = Math.floor(hour);
  const m = Math.floor((hour - h) * 60);
  const ampm = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m - (m % 5)).padStart(2, '0')} ${ampm}`;
}
