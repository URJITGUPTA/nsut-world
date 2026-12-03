import { useEffect, useState } from 'react';
import { store, useStore } from './state/store';
import { MainMenu } from './ui/MainMenu';
import { AvatarEditor } from './ui/AvatarEditor';
import { GameView } from './ui/GameView';
import { loadRemoteProfile, authMode } from './net/auth';

export default function App() {
  const screen = useStore((s) => s.screen);
  const [fontsReady, setFontsReady] = useState(false);

  useEffect(() => {
    // Pixel fonts must be ready before Phaser rasterises any text.
    Promise.race([
      Promise.all([document.fonts.load('8px "Silkscreen"'), document.fonts.load('8px "Pixelify Sans"')]),
      new Promise((r) => setTimeout(r, 2500)),
    ]).finally(() => setFontsReady(true));
    if (authMode === 'supabase') {
      loadRemoteProfile().then((p) => {
        if (p && p.name) store.set({ profile: p });
      });
    }
  }, []);

  if (!fontsReady) {
    return <div className="grid h-full place-items-center font-display text-cream-200">Loading NSUT World…</div>;
  }
  if (screen === 'game') return <GameView />;
  if (screen === 'customize') return <AvatarEditor />;
  return <MainMenu />;
}
