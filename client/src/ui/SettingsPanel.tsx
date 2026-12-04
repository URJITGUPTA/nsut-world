import type { ReactNode } from 'react';
import { bus } from '../state/bus';
import { persist, store, useStore, type Settings } from '../state/store';
import { useTouchDevice } from './mobile';
import { WorldControls } from './WorldControls';

/* Defined at module level so they don't remount (and drop slider drags) on every change. */
const Row = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="flex items-center justify-between gap-4 py-2">
    <span className="font-display text-[11px] uppercase tracking-wide">{label}</span>
    {children}
  </div>
);
const Toggle = ({ on, onChange }: { on: boolean; onChange: (v: boolean) => void }) => (
  <button className={`px-btn ${on ? '' : 'alt'} px-3 py-1 text-[10px]`} onClick={() => onChange(!on)} aria-pressed={on}>
    {on ? 'On' : 'Off'}
  </button>
);

export function SettingsPanel() {
  const mobile = useTouchDevice();
  const s = useStore((st) => st.settings);
  const inGame = useStore((st) => st.screen === 'game' && st.connection === 'connected');
  const update = (patch: Partial<Settings>) => {
    const next = { ...s, ...patch };
    store.set({ settings: next });
    persist('settings', next);
    bus.emit('settings');
  };
  return (
    <div className="divide-y divide-cream-300/60">
      <Row label="Volume">
        <input type="range" min={0} max={1} step={0.05} value={s.volume} onChange={(e) => update({ volume: Number(e.target.value) })} className="w-40 accent-maroon-700" />
      </Row>
      <Row label="Ambient sound">
        <Toggle on={s.ambience} onChange={(v) => update({ ambience: v })} />
      </Row>
      <Row label="Show names">
        <Toggle on={s.showNames} onChange={(v) => update({ showNames: v })} />
      </Row>
      <Row label="Zoom">
        <div className="flex gap-2">
          {([0, 2, 3, 4] as const).map((z) => (
            <button key={z} className={`px-btn ${s.zoom === z ? '' : 'alt'} px-2 py-1 text-[10px]`} onClick={() => update({ zoom: z })}>
              {z === 0 ? 'Auto' : `${z}x`}
            </button>
          ))}
        </div>
      </Row>
      <Row label="Reduce motion">
        <Toggle on={s.reducedMotion} onChange={(v) => update({ reducedMotion: v })} />
      </Row>
      {mobile && <Row label="Touch movement">
        <select aria-label="Touch movement" className="px-input min-h-11" value={s.touchDpad ? 'dpad' : 'stick'} onChange={(e) => update({ touchDpad: e.target.value === 'dpad' })}>
          <option value="stick">Joystick</option>
          <option value="dpad">Directional pad</option>
        </select>
      </Row>}
      {inGame && (
        <div className="pt-3">
          <WorldControls />
        </div>
      )}
    </div>
  );
}
