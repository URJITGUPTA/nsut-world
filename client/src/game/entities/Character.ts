import Phaser from 'phaser';
import { VEHICLES, type Species, type AvatarConfig, type Dir, type Emote, type ItemIcon, type VehicleKind } from '@nsut/shared';
import { vehicleSprite } from '../art/vehicles';
import { AV_COLS, DIR_ROW, FRAME } from '../art/avatar';
import { ensureAnimal, ensureAvatar, ensureItemTexture, ensureVehicleTexture } from '../textures';
import { ANIMAL_COLS } from '../art/animals';

const NAME_STYLE: Phaser.Types.GameObjects.Text.TextStyle = {
  fontFamily: 'Silkscreen, monospace',
  fontSize: '8px',
  color: '#fbf6e8',
  stroke: '#2a2230',
  strokeThickness: 2,
  resolution: 1,
};

const BUBBLE_STYLE: Phaser.Types.GameObjects.Text.TextStyle = {
  fontFamily: '"Pixelify Sans", monospace',
  fontSize: '8px',
  color: '#2a2230',
  wordWrap: { width: 96, useAdvancedWrap: true },
  align: 'center',
  resolution: 2,
};

/**
 * A character in the world (local or remote). Owns its sprite, shadow,
 * name label, chat bubble, emote and held-item icon. Depth is y-sorted on
 * the feet position.
 */
export class Character {
  readonly root: Phaser.GameObjects.Container;
  readonly sprite: Phaser.GameObjects.Sprite;
  private shadow: Phaser.GameObjects.Image;
  private label: Phaser.GameObjects.Text;
  private bubble: Phaser.GameObjects.Container | null = null;
  private bubbleTimer?: Phaser.Time.TimerEvent;
  private emoteImg: Phaser.GameObjects.Image | null = null;
  private smoke?: Phaser.GameObjects.Graphics;
  private heldImg: Phaser.GameObjects.Image | null = null;
  private vehicleImg: Phaser.GameObjects.Image | null = null;
  private labelY = -27;
  private voiceBadge?: Phaser.GameObjects.Text;
  private voiceUntil = 0;
  private passenger?: { kind: VehicleKind; seat: number };
  private texKey = '';
  dir: Dir = 'down';
  moving = false;
  sitting = false;
  vehicle: { kind: VehicleKind; style: string } | null = null;
  get riding() {
    return !!this.vehicle;
  }
  held: ItemIcon | null = null;
  consuming = false;
  seatDepthBoost = 0;
  running = false;
  npc = false;

  constructor(
    private scene: Phaser.Scene,
    public x: number,
    public y: number,
    avatar: AvatarConfig,
    public name: string,
    isSelf = false,
    npc = false,
    readonly species: Species | null = null,
    private variant = 0,
  ) {
    this.shadow = scene.add.image(0, 0, 'fx_shadow').setOrigin(0.5, 0.5);
    this.sprite = scene.add.sprite(0, 0, '__DEFAULT').setOrigin(0.5, 1);
    this.label = scene.add.text(0, -27, name, { ...NAME_STYLE, color: isSelf ? '#f2c14e' : npc ? '#a9c7e8' : '#fbf6e8' }).setOrigin(0.5, 1);
    this.npc = npc;
    this.root = scene.add.container(x, y, [this.shadow, this.sprite, this.label]);
    if (species) {
      // Animals: no name tag, species-sized shadow.
      this.label.setVisible(false);
      this.shadow.setScale(species === 'peacock' ? 1.3 : species === 'cat' ? 0.9 : 1);
      this.texKey = ensureAnimal(scene, species, variant);
      this.sprite.setTexture(this.texKey, 0);
      this.applyAnim(true);
    } else this.setAvatar(avatar);
    this.sync();
  }

  setAvatar(a: AvatarConfig) {
    if (this.species) return;
    this.texKey = ensureAvatar(this.scene, a);
    this.sprite.setTexture(this.texKey, DIR_ROW[this.dir] * AV_COLS);
    this.applyAnim(true);
  }

  /** Sprinting plays the walk cycle faster. */
  setRunning(r: boolean) {
    if (r === this.running) return;
    this.running = r;
    this.sprite.anims.timeScale = r ? 1.7 : 1;
  }

  setName(n: string) {
    this.name = n;
    this.label.setText(n);
  }

  showName(v: boolean) {
    this.label.setVisible(v && !this.species);
  }

  get speakingNow() {
    return this.bubble !== null;
  }

  labelBounds() {
    return new Phaser.Geom.Rectangle(this.x - this.label.width / 2, this.y + this.labelY - this.label.height, this.label.width + 2, this.label.height + 2);
  }

  speechBounds() {
    return this.bubble?.getBounds();
  }

  clearSpeech() {
    this.bubbleTimer?.remove();
    this.bubble?.destroy();
    this.bubble = null;
  }

  setState(dir: Dir, moving: boolean, sitting: boolean, vehicle: { kind: VehicleKind; style: string } | null, passenger?: { kind: VehicleKind; seat: number }) {
    const vChanged = vehicle?.kind !== this.vehicle?.kind || vehicle?.style !== this.vehicle?.style;
    const changed = dir !== this.dir || moving !== this.moving || sitting !== this.sitting || passenger?.kind !== this.passenger?.kind || passenger?.seat !== this.passenger?.seat || vChanged;
    this.dir = dir;
    this.moving = moving;
    this.sitting = sitting;
    this.passenger = passenger;
    this.vehicle = vehicle ? { ...vehicle } : null;
    if (changed) this.applyAnim(false);
  }

  pose: 'sit' | 'display' | null = null;

  /** Animal poses: cat loaf, peacock tail display, monkey sitting up. */
  setPose(p: 'sit' | 'display' | null) {
    if (p === this.pose) return;
    this.pose = p;
    this.applyAnim(true);
  }

  private applyAnim(force: boolean) {
    const row = DIR_ROW[this.dir];
    if (this.species) {
      const posed = this.pose || (this.species === 'monkey' && this.held && !this.moving);
      if (posed) {
        this.sprite.anims.stop();
        this.sprite.setFrame((this.pose === 'display' ? DIR_ROW.down : row) * ANIMAL_COLS + 3);
      } else {
        const key = `${this.texKey}_${this.moving ? 'walk' : 'idle'}_${this.dir}`;
        if (force || this.sprite.anims.currentAnim?.key !== key) this.sprite.play(key, true);
      }
      return;
    }
    if (this.sitting || this.riding) {
      this.sprite.anims.stop();
      this.sprite.setFrame(row * AV_COLS + FRAME.sit);
    } else {
      const key = `${this.texKey}_${this.moving ? 'walk' : 'idle'}_${this.dir}`;
      if (force || this.sprite.anims.currentAnim?.key !== key) this.sprite.play(key, true);
    }
    this.updateVehicle();
  }

  private updateVehicle() {
    const v = this.vehicle;
    if (!v) {
      this.vehicleImg?.destroy();
      this.vehicleImg = null;
      this.sprite.setVisible(this.passenger?.kind !== 'car').setY(this.passenger?.kind === 'scooter' ? -6 : 0);
      this.shadow.setVisible(!this.passenger);
      this.labelY = this.passenger?.kind === 'car' ? -62 - this.passenger.seat * 11 : -27;
      this.label.setY(this.labelY);
      return;
    }
    const spr = vehicleSprite(v.kind, v.style, this.dir);
    ensureVehicleTexture(this.scene, spr.key);
    if (!this.vehicleImg) {
      this.vehicleImg = this.scene.add.image(0, 0, spr.key).setOrigin(0.5, 1);
      this.root.addAt(this.vehicleImg, 1);
    }
    this.vehicleImg.setTexture(spr.key).setFlip(spr.flipX, spr.flipY).setPosition(0, spr.dy);
    const enclosed = VEHICLES[v.kind].enclosed;
    this.sprite.setVisible(!enclosed).setY(spr.riderY);
    this.shadow.setVisible(!enclosed);
    // Riding away from the camera puts the vehicle in front of the rider.
    this.root.moveTo(this.vehicleImg, this.dir === 'up' && !enclosed ? this.root.length - 1 : 1);
    this.labelY = spr.labelY;
    this.label.setY(this.labelY);
  }

  say(text: string) {
    if (this.npc) {
      this.emoteImg?.destroy();
      this.emoteImg = null;
    }
    this.clearSpeech();
    const t = this.scene.add.text(0, 0, text, BUBBLE_STYLE).setOrigin(0.5, 1);
    const w = Math.ceil(t.width) + 8,
      h = Math.ceil(t.height) + 4;
    const g = this.scene.add.graphics();
    g.fillStyle(0x2a2230, 1).fillRect(-w / 2 - 1, -h - 1, w + 2, h + 2);
    g.fillStyle(0xfbf6e8, 1).fillRect(-w / 2, -h, w, h);
    g.fillStyle(0xfbf6e8, 1).fillRect(-2, 0, 4, 2);
    g.fillStyle(0x2a2230, 1).fillRect(-3, 0, 1, 2).fillRect(2, 0, 1, 2).fillRect(-2, 2, 4, 1);
    t.setPosition(0, -2);
    this.bubble = this.scene.add.container(0, -36, [g, t]);
    this.root.add(this.bubble);
    this.bubbleTimer = this.scene.time.delayedCall(Math.min(9000, 3500 + text.length * 70), () => {
      this.bubble?.destroy();
      this.bubble = null;
    });
  }

  emote(e: Emote) {
    this.emoteImg?.destroy();
    const img = this.scene.add.image(0, -32, `emote_${e}`).setOrigin(0.5, 1);
    this.emoteImg = img;
    this.root.add(img);
    this.scene.tweens.add({ targets: img, y: -38, duration: 260, ease: 'Back.Out' });
    this.scene.tweens.add({ targets: img, alpha: 0, delay: 2200, duration: 400, onComplete: () => img.destroy() });
  }

  setHeld(icon: ItemIcon | null) {
    if (icon === this.held) return;
    this.held = icon;
    if (this.species) this.applyAnim(true);
    this.heldImg?.destroy();
    this.heldImg = null;
    this.smoke?.destroy();
    this.smoke = undefined;
    if (icon) {
      const key = ensureItemTexture(this.scene, icon);
      this.heldImg = this.scene.add.image(8, -9, key).setOrigin(0.5, 1);
      this.root.add(this.heldImg);
      if (icon === 'cigarette') {
        this.smoke = this.scene.add.graphics();
        this.root.add(this.smoke);
      }
    }
  }

  setPosition(x: number, y: number) {
    this.x = x;
    this.y = y;
  }

  speaking() {
    this.voiceUntil = this.scene.time.now + 240;
    if (!this.voiceBadge) {
      this.voiceBadge = this.scene.add.text(0, 0, 'MIC', { ...NAME_STYLE, color: '#84ffcf' }).setOrigin(0.5, 1);
      this.root.add(this.voiceBadge);
    }
  }

  /** Push position/depth to display objects. */
  sync() {
    this.root.setPosition(Math.round(this.x), Math.round(this.y));
    this.root.setDepth(this.y + (this.passenger ? 10 : this.sitting ? this.seatDepthBoost : 0));
    const handX = this.dir === 'left' ? -8 : 8;
    if (this.heldImg) {
      const bite = this.consuming ? (1 - Math.cos(this.scene.time.now / 45)) / 2 : 0;
      const x = Math.round(handX * (1 - bite * 0.75));
      const y = this.held === 'cigarette' ? -15 : -9 - Math.round(bite * 7);
      this.heldImg.setPosition(x, y).setVisible(this.dir !== 'up' || this.consuming);
    }
    if (this.smoke) {
      this.smoke.clear().setVisible(this.dir !== 'up');
      for (let i = 0; i < 3; i++) {
        const age = ((this.scene.time.now + i * 420) % 1260) / 1260;
        const x = handX + 3 + Math.round(3 * age);
        const y = -22 - Math.round(10 * age);
        this.smoke.fillStyle(0xd3d6d8, 0.55 * (1 - age)).fillRect(x, y, 2 + Math.floor(age * 3), 2);
      }
    }
    this.voiceBadge?.setY(this.labelY - 12).setVisible(this.scene.time.now < this.voiceUntil);
    if (this.bubble) this.bubble.y = this.vehicle ? this.labelY - 9 : this.sitting ? -32 : -36;
  }

  destroy() {
    this.bubbleTimer?.remove();
    this.root.destroy();
  }
}
