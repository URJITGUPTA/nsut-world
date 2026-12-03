import Phaser from 'phaser';
import type { NetClient } from '../net/NetClient';
import { BootScene } from './scenes/BootScene';
import { WorldScene } from './scenes/WorldScene';
import type { AudioManager } from './systems/Audio';

export function createGame(parent: HTMLElement, net: NetClient, audio: AudioManager) {
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent,
    backgroundColor: '#1a1620',
    pixelArt: true,
    roundPixels: true,
    antialias: false,
    scale: { mode: Phaser.Scale.RESIZE, width: parent.clientWidth, height: parent.clientHeight },
    fps: { target: 60, smoothStep: true },
    input: { keyboard: true, touch: true },
    disableContextMenu: true,
    scene: [BootScene, WorldScene],
    callbacks: {
      preBoot: (g) => {
        g.registry.set('net', net);
        g.registry.set('audio', audio);
      },
    },
  });
  if (import.meta.env.DEV) (window as unknown as { __nsut: Phaser.Game }).__nsut = game;
  return game;
}
