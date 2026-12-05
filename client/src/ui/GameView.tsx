import { MAX_STAMINA } from '@nsut/shared';
import { useEffect, useRef, useState } from 'react';
import type Phaser from 'phaser';
import { createGame } from '../game/createGame';
import { AudioManager } from '../game/systems/Audio';
import { NetClient } from '../net/NetClient';
import { store, useStore } from '../state/store';
import { HUD } from './HUD';
import { enterLandscape, useTouchDevice } from './mobile';

let audioSingleton: AudioManager | null = null;

export function GameView() {
  const mobile = useTouchDevice();
  const [portraitDismissed, setPortraitDismissed] = useState(false);
  const [network, setNetwork] = useState<NetClient | null>(null);
  const host = useRef<HTMLDivElement>(null);
  const conn = useStore((s) => s.connection);
  const err = useStore((s) => s.connError);

  useEffect(() => {
    if (!host.current) return;
    const net = new NetClient();
    setNetwork(net);
    audioSingleton ??= new AudioManager();
    const audio = audioSingleton;
    audio.start();
    const st = store.get().settings;
    audio.setVolume(st.volume);
    audio.setAmbience(st.ambience);
    const game: Phaser.Game = createGame(host.current, net, audio);
    const leave = () => store.set({ screen: 'menu' });
    window.addEventListener('nsut:leave', leave);
    return () => {
      window.removeEventListener('nsut:leave', leave);
      net.disconnect();
      game.destroy(true);
      store.set({ chat: [], selfId: null, panel: null, escMenu: false, prompt: null, dots: [], campusPlayers: [], followedFlag: null, showtime: null, journal: null, trackedMission: 'showtime', nearby: [], event: null, trackedEvent: null, bigMap: false, chatFocused: false, driverVehicle: null, passenger: false, stamina: MAX_STAMINA, consumable: null, consuming: false });
    };
  }, []);

  const frame = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const viewport = window.visualViewport;
    const element = frame.current;
    if (!mobile || !viewport || !element) return;
    const resize = () => {
      const occluded = Math.max(0, element.getBoundingClientRect().bottom - viewport.height - viewport.offsetTop);
      element.style.setProperty('--keyboard-inset', `${occluded}px`);
      element.style.setProperty('--visible-height', `${viewport.height}px`);
    };
    resize();
    viewport.addEventListener('resize', resize);
    viewport.addEventListener('scroll', resize);
    return () => {
      viewport.removeEventListener('resize', resize);
      viewport.removeEventListener('scroll', resize);
    };
  }, [mobile]);

  return (
    <div ref={frame} onClickCapture={mobile ? () => audioSingleton?.start() : undefined} className={`relative h-full w-full select-none overflow-hidden ${mobile ? 'touch-game' : ''}`}>
      <div ref={host} className="absolute inset-0" />
      {conn === 'connected' && <HUD mobile={mobile} net={network} />}
      {mobile && conn === 'connected' && !portraitDismissed && (
        <aside className="portrait-hint px-panel-dark" aria-label="Screen orientation">
          <p>Rotate your phone for landscape.</p>
          <div>
            <button className="px-btn gold" onClick={() => void enterLandscape()}>Try landscape</button>
            <button className="px-btn alt" onClick={() => setPortraitDismissed(true)}>Keep playing</button>
          </div>
        </aside>
      )}
      {(conn === 'connecting' || conn === 'reconnecting') && (
        <div className="absolute inset-0 z-40 grid place-items-center bg-ink-900/70">
          <div className="px-panel-dark px-6 py-4 font-display text-sm tracking-wider">{conn === 'connecting' ? 'Walking through the main gate…' : 'Connection lost — reconnecting…'}</div>
        </div>
      )}
      {conn === 'error' && (
        <div className="absolute inset-0 z-40 grid place-items-center bg-ink-900/80 p-4">
          <div className="px-panel max-w-sm space-y-4 p-6 text-center">
            <div className="font-display text-sm text-maroon-700">Could not join campus</div>
            <p className="text-[15px]">{err}</p>
            <p className="text-[13px] text-ink-700">Make sure the game server is running (npm run dev starts both).</p>
            <button className="px-btn" onClick={() => store.set({ screen: 'menu', connection: 'idle' })}>
              Back to menu
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
