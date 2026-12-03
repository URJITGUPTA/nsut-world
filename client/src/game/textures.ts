import Phaser from 'phaser';
import { EMOTES, avatarKey, type AvatarConfig, type ItemIcon, type MapObject } from '@nsut/shared';
import { AV_COLS, AV_H, AV_W, DIR_ROW, buildAvatarSheet } from './art/avatar';
import { drawBuilding } from './art/buildings';
import { ball, charShadow, cloudShadow, emoteBubble, eventMarker, glow, itemIcon, keyCap, lightBrush, rainDrop, splash } from './art/fx';
import { cycleArt, propArt } from './art/props';
import { TILESET_KEY, buildTileset } from './art/tiles';
import { vehicleCanvas } from './art/vehicles';
import { ANIMAL_COLS, ANIMAL_FRAME, animalKey, buildAnimalSheet } from './art/animals';
import type { Species } from '@nsut/shared';

/**
 * Texture manager. Every key is generated procedurally on first use unless a
 * real PNG with the same key was already loaded from /assets/manifest.json —
 * so hand-made art can replace any generated sprite without code changes.
 */
function addCanvas(scene: Phaser.Scene, key: string, canvas: HTMLCanvasElement) {
  if (scene.textures.exists(key)) return;
  scene.textures.addCanvas(key, canvas);
}

export function ensureBaseTextures(scene: Phaser.Scene) {
  addCanvas(scene, TILESET_KEY, buildTileset());
  addCanvas(scene, 'fx_rain', rainDrop());
  addCanvas(scene, 'fx_splash', splash());
  addCanvas(scene, 'fx_lightbrush', lightBrush(64));
  addCanvas(scene, 'fx_glow', glow(48));
  addCanvas(scene, 'fx_glow_small', glow(20));
  addCanvas(scene, 'fx_cloud', cloudShadow());
  addCanvas(scene, 'fx_shadow', charShadow());
  addCanvas(scene, 'fx_ball', ball());
  addCanvas(scene, 'fx_key_e', keyCap('E'));
  addCanvas(scene, 'fx_event', eventMarker());
  addCanvas(scene, 'cycle_h', cycleArt(false));
  addCanvas(scene, 'cycle_v', cycleArt(true));
  for (const e of EMOTES) addCanvas(scene, `emote_${e}`, emoteBubble(e));
}

export function ensureItemTexture(scene: Phaser.Scene, icon: ItemIcon) {
  const key = `item_${icon}`;
  addCanvas(scene, key, itemIcon(icon));
  return key;
}

export function ensureBuildingTexture(scene: Phaser.Scene, o: MapObject) {
  const art = drawBuilding(o);
  const key = `bld_${o.id}`;
  addCanvas(scene, key, art.canvas);
  addCanvas(scene, `${key}_lit`, art.lit);
  return { key, litKey: `${key}_lit`, art };
}

export function ensurePropTexture(scene: Phaser.Scene, type: string, style?: string) {
  const art = propArt(type, style);
  if (!art) return null;
  const key = style ? `prop_${type}_${style}` : `prop_${type}`;
  addCanvas(scene, key, art.canvas);
  return { key, art };
}

/** Generate (once) the sprite sheet + animations for an avatar config. */
export function ensureAvatar(scene: Phaser.Scene, a: AvatarConfig) {
  const key = avatarKey(a);
  if (!scene.textures.exists(key)) {
    const sheet = buildAvatarSheet(a);
    const tex = scene.textures.addCanvas(key, sheet)!;
    let i = 0;
    for (let row = 0; row < 4; row++) for (let col = 0; col < AV_COLS; col++) tex.add(i++, 0, col * AV_W, row * AV_H, AV_W, AV_H);
  }
  for (const [dir, row] of Object.entries(DIR_ROW)) {
    const f = (c: number) => ({ key, frame: row * AV_COLS + c });
    if (!scene.anims.exists(`${key}_walk_${dir}`)) scene.anims.create({ key: `${key}_walk_${dir}`, frames: [f(1), f(2), f(3), f(2)], frameRate: 9, repeat: -1 });
    if (!scene.anims.exists(`${key}_idle_${dir}`)) scene.anims.create({ key: `${key}_idle_${dir}`, frames: [f(0), f(0), f(0), f(0), f(5), f(0)], frameRate: 3, repeat: -1 });
  }
  return key;
}

/** Generate a vehicle texture (see art/vehicles.ts for the key format). */
export function ensureVehicleTexture(scene: Phaser.Scene, key: string) {
  if (!scene.textures.exists(key)) {
    const c = vehicleCanvas(key);
    if (c) scene.textures.addCanvas(key, c);
  }
  return key;
}

/** Generate (once) an animal sprite sheet + its walk / idle animations. */
export function ensureAnimal(scene: Phaser.Scene, species: Species, variant = 0) {
  const key = animalKey(species, variant);
  if (!scene.textures.exists(key)) {
    const { w, h } = ANIMAL_FRAME[species];
    const tex = scene.textures.addCanvas(key, buildAnimalSheet(species, variant))!;
    let i = 0;
    for (let row = 0; row < 4; row++) for (let col = 0; col < ANIMAL_COLS; col++) tex.add(i++, 0, col * w, row * h, w, h);
  }
  for (const [dir, row] of Object.entries(DIR_ROW)) {
    const f = (c: number) => ({ key, frame: row * ANIMAL_COLS + c });
    const rate = species === 'monkey' ? 10 : species === 'cat' ? 7 : 5;
    if (!scene.anims.exists(`${key}_walk_${dir}`)) scene.anims.create({ key: `${key}_walk_${dir}`, frames: [f(1), f(0), f(2), f(0)], frameRate: rate, repeat: -1 });
    if (!scene.anims.exists(`${key}_idle_${dir}`)) scene.anims.create({ key: `${key}_idle_${dir}`, frames: [f(0), f(0), f(0), f(4), f(0), f(4)], frameRate: 2, repeat: -1 });
  }
  return key;
}
