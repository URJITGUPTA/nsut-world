import { useSyncExternalStore } from 'react';

const touchMedia = window.matchMedia('(pointer: coarse) and (hover: none)');

export function isTouchDevice() {
  return touchMedia.matches;
}

function subscribe(callback: () => void) {
  touchMedia.addEventListener('change', callback);
  return () => touchMedia.removeEventListener('change', callback);
}

export function useTouchDevice() {
  return useSyncExternalStore(subscribe, isTouchDevice);
}

export async function enterLandscape() {
  const orientation = screen.orientation as (ScreenOrientation & { lock?: (mode: 'landscape') => Promise<void> }) | undefined;
  if (!orientation?.lock) return;
  try {
    if (!document.fullscreenElement && !matchMedia('(display-mode: standalone)').matches) {
      await document.documentElement.requestFullscreen?.();
    }
    await orientation.lock('landscape');
  } catch {
    // The in-game rotation hint remains available on browsers that deny orientation locks.
  }
}
