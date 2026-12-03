import Phaser from 'phaser';
import { toast } from '../../state/store';

interface ManifestEntry {
  key: string;
  file: string;
}

/**
 * Loads optional hand-made art overrides listed in /assets/manifest.json.
 * Any texture key found there replaces the procedurally generated version.
 * Missing files or a malformed manifest are reported and the game falls
 * back to generated art — loading errors never block play.
 */
export class BootScene extends Phaser.Scene {
  private failures: string[] = [];

  constructor() {
    super('boot');
  }

  preload() {
    this.load.on(Phaser.Loader.Events.FILE_LOAD_ERROR, (file: Phaser.Loader.File) => {
      this.failures.push(file.key);
      console.warn(`[assets] failed to load ${file.key} (${file.src})`);
    });
    this.load.json('manifest', 'assets/manifest.json');
  }

  create() {
    const manifest = this.cache.json.get('manifest') as { overrides?: ManifestEntry[] } | undefined;
    const entries = Array.isArray(manifest?.overrides) ? manifest!.overrides : [];
    if (!entries.length) return this.done();
    for (const e of entries) {
      if (typeof e?.key === 'string' && typeof e?.file === 'string') this.load.image(e.key, `assets/${e.file}`);
    }
    this.load.once(Phaser.Loader.Events.COMPLETE, () => this.done());
    this.load.start();
  }

  private done() {
    const real = this.failures.filter((k) => k !== 'manifest');
    if (real.length) toast(`${real.length} art file(s) failed to load — using generated art instead.`);
    this.scene.start('world');
  }
}
