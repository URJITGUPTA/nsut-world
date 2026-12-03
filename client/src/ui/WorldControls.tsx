import { hourAt, periodOf, type Weather } from '@nsut/shared';
import { bus } from '../state/bus';
import { useStore } from '../state/store';
import { PixelIcon } from './PixelIcon';

const WEATHER: { id: Weather; label: string; icon: string }[] = [
  { id: 'sunny', label: 'Sunny', icon: 'sun' },
  { id: 'cloudy', label: 'Cloudy', icon: 'cloud' },
  { id: 'rain', label: 'Rain', icon: 'rain' },
  { id: 'storm', label: 'Storm', icon: 'storm' },
];

const TIMES: { label: string; hour: number; period: string; icon: string }[] = [
  { label: 'Morning', hour: 8, period: 'morning', icon: 'sun' },
  { label: 'Afternoon', hour: 13, period: 'afternoon', icon: 'sun' },
  { label: 'Evening', hour: 18.3, period: 'evening', icon: 'cloud' },
  { label: 'Night', hour: 21.5, period: 'night', icon: 'moon' },
];

/**
 * Change the campus weather and time of day. The world is shared, so a
 * change applies to everyone in this campus and is announced in chat.
 */
export function WorldControls({ compact = false }: { compact?: boolean }) {
  const world = useStore((s) => s.world);
  const area = useStore((s) => s.area);
  const period = world ? periodOf(hourAt(world, Date.now())) : null;
  const btn = (active: boolean) =>
    `flex flex-col items-center gap-1 px-2 py-1.5 font-display text-[9px] uppercase tracking-wide ${active ? 'bg-maroon-700 text-cream-50' : compact ? 'bg-ink-800 text-cream-100 hover:bg-maroon-800' : 'bg-cream-100 text-ink-800 hover:bg-cream-200'}`;
  return (
    <div className="space-y-3">
      <div>
        <div className={`mb-1.5 font-display text-[10px] uppercase tracking-widest ${compact ? 'text-cream-200/80' : 'text-ink-700'}`}>Weather</div>
        <div className="grid grid-cols-4 gap-1.5">
          {WEATHER.map((w) => (
            <button key={w.id} className={btn(world?.weather === w.id)} onClick={() => bus.emit('setWorld', { weather: w.id })} aria-pressed={world?.weather === w.id}>
              <PixelIcon name={w.icon} size={20} />
              {w.label}
            </button>
          ))}
        </div>
      </div>
      <div>
        <div className={`mb-1.5 font-display text-[10px] uppercase tracking-widest ${compact ? 'text-cream-200/80' : 'text-ink-700'}`}>Time of day</div>
        <div className="grid grid-cols-4 gap-1.5">
          {TIMES.map((t) => (
            <button key={t.label} className={btn(period === t.period)} onClick={() => bus.emit('setWorld', { hour: t.hour })} aria-pressed={period === t.period}>
              <PixelIcon name={t.icon} size={20} />
              {t.label}
            </button>
          ))}
        </div>
      </div>
      <p className={`text-[12px] leading-snug ${compact ? 'text-cream-200/70' : 'text-ink-700'}`}>
        Changes apply to everyone on this campus.{area !== 'campus' ? ' You are indoors, so step outside to see the weather.' : ''}
      </p>
    </div>
  );
}
