import { useEffect, useMemo, useRef, useState } from 'react';
import { buildCampus, isMokshaCampus } from '@nsut/shared';
import { renderOverview } from '../game/art/overview';
import { store, useStore } from '../state/store';
import { AvatarCanvas } from './AvatarCanvas';
import { Modal } from './Modal';
import { SettingsPanel } from './SettingsPanel';

function Backdrop() {
  const ref = useRef<HTMLDivElement>(null);
  // The heart of campus: Admin Block, Central Fountain, APJ and the library.
  const url = useMemo(() => renderOverview(buildCampus(), { x: 52, y: 110, w: 110, h: 110 }).toDataURL(), []);
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" ref={ref}>
      <img
        src={url}
        alt=""
        className="menu-pan absolute left-0 top-0 max-w-none origin-top-left"
        style={
          {
            imageRendering: 'pixelated',
            '--s': 2,
            '--dx': '1800px',
            '--dy': '1400px',
            transform: 'scale(2)',
            animation: 'pan 140s linear infinite alternate',
          } as React.CSSProperties
        }
      />
      <div className="absolute inset-0 bg-gradient-to-b from-ink-900/70 via-ink-900/30 to-ink-900/80" />
    </div>
  );
}

export function MainMenu() {
  const profile = useStore((s) => s.profile);
  const [modal, setModal] = useState<'settings' | 'about' | null>(null);
  const [name, setName] = useState(profile.name);
  const invite = new URLSearchParams(location.search).get('campus');
  const [moksha, setMoksha] = useState(() => isMokshaCampus(invite));
  const canPlay = name.trim().length >= 2;

  useEffect(() => setName(profile.name), [profile.name]);

  const play = () => {
    if (!canPlay) return;
    const p = { ...profile, name: name.trim().slice(0, 16) };
    const url = new URL(location.href);
    if (moksha !== isMokshaCampus(invite)) {
      if (moksha) url.searchParams.set('campus', 'moksha');
      else url.searchParams.delete('campus');
      history.replaceState(history.state, '', url);
    }
    store.set({ profile: p, screen: 'game' });
    try {
      localStorage.setItem('nsutworld.profile.v1', JSON.stringify(p));
    } catch {
      /* ignore */
    }
  };

  return (
    <div className="relative h-full w-full overflow-y-auto">
      <Backdrop />
      <div className="relative z-10 flex min-h-full flex-col items-center justify-center gap-4 px-4 py-5 sm:gap-8">
        <div className="text-center">
          <div className="font-display text-[10px] tracking-[0.3em] text-mustard-400 sm:text-xs">NETAJI SUBHAS UNIVERSITY OF TECHNOLOGY · DWARKA</div>
          <h1 className="mt-3 font-display text-5xl leading-none text-cream-50 drop-shadow-[4px_4px_0_#7a1f2e] sm:text-7xl" style={{ WebkitTextStroke: '2px #2a2230' }}>
            NSUT
            <span className="block text-mustard-400 drop-shadow-[4px_4px_0_#2a2230]">WORLD</span>
          </h1>
          <p className="mt-4 text-lg text-cream-100/90">Your campus. Your friends. In pixels.</p>
        </div>

        <div className="px-panel flex w-full max-w-sm flex-col items-center gap-4 p-6">
          <AvatarCanvas avatar={profile.avatar} scale={5} className="animate-bob" />
          <label className="w-full">
            <span className="font-display text-[10px] uppercase tracking-widest text-ink-700">Your name</span>
            <input
              className="px-input mt-2 w-full text-lg"
              value={name}
              maxLength={16}
              placeholder="e.g. Aarav_CSE"
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && play()}
              autoFocus
            />
          </label>
          <fieldset className="w-full">
            <legend className="mb-2 font-display text-[10px] uppercase tracking-widest text-ink-700">Campus theme</legend>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" aria-pressed={!moksha} className={`px-btn ${moksha ? 'alt' : 'gold'} px-2 text-[11px]`} onClick={() => setMoksha(false)}>Normal Day</button>
              <button type="button" aria-pressed={moksha} className={`px-btn ${moksha ? 'gold' : 'alt'} px-2 text-[11px]`} onClick={() => setMoksha(true)}>Moksha Day</button>
            </div>
          </fieldset>
          <button className="px-btn gold w-full text-base" disabled={!canPlay} onClick={play} style={{ opacity: canPlay ? 1 : 0.6 }}>
            ▶ Play
          </button>
          <div className="grid w-full grid-cols-3 gap-3">
            <button className="px-btn alt px-2 text-[11px]" onClick={() => store.set({ profile: { ...profile, name }, screen: 'customize' })}>
              Avatar
            </button>
            <button className="px-btn alt px-2 text-[11px]" onClick={() => setModal('settings')}>
              Settings
            </button>
            <button className="px-btn alt px-2 text-[11px]" onClick={() => setModal('about')}>
              About
            </button>
          </div>
        </div>
        <p className="font-display text-[10px] text-cream-200/70">WASD / ARROWS · SHIFT RUN · E INTERACT · H HORN · ENTER CHAT · 1–9 EMOTES · M MAP</p>
      </div>

      {modal === 'settings' && (
        <Modal title="Settings" onClose={() => setModal(null)}>
          <SettingsPanel />
        </Modal>
      )}
      {modal === 'about' && (
        <Modal title="About NSUT World" onClose={() => setModal(null)}>
          <div className="space-y-3 text-[15px] leading-snug">
            <p>A multiplayer pixel-art campus inspired by NSUT, Dwarka. Walk around, sit on benches, grab chai at the tapri, play football on the main ground, ride a campus cycle and hang out with friends in real time.</p>
            <p className="rounded bg-cream-200/60 p-2 text-[13px]">
              <b>The map is real.</b> Roads, paths, lawns, pitches, the pond and building footprints come from OpenStreetMap. Academic blocks that aren't mapped there yet appear as grey "?" placeholders, and you can help by adding them at openstreetmap.org.
            </p>
            <p className="text-[12px] text-ink-700">Map data © OpenStreetMap contributors, available under the Open Database License.</p>
            <p className="text-[13px] text-ink-700">Fan project — not an official NSUT product. All art is original and generated in code.</p>
          </div>
        </Modal>
      )}
    </div>
  );
}
