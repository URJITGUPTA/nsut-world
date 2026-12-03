import type Phaser from 'phaser';
import { MAGIC_PICKUP_RANGE, SPELLS, TILE, WANDS, type AreaMap, type MagicFrame, type MagicPersonal } from '@nsut/shared';

export const FLIGHT_HEIGHT = 26;

export class MagicView {
  private art: Phaser.GameObjects.Graphics;
  private labels = new Map<string, Phaser.GameObjects.Text>();
  private grounds: Phaser.GameObjects.Graphics;

  constructor(private scene: Phaser.Scene, map: AreaMap) {
    this.art = scene.add.graphics().setDepth(79700);
    this.grounds = scene.add.graphics().setDepth(-9100);
    for (const obj of map.objects) {
      if (obj.type !== 'building' && obj.type !== 'lamp' && obj.type !== 'door') continue;
      const x=(obj.x+obj.w/2)*TILE, y=(obj.y+obj.h)*TILE+7;
      this.grounds.lineStyle(1,0x947bff,0.75).strokeCircle(x,y,8);
      this.grounds.lineStyle(1,0xedd690,0.6).strokeTriangle(x,y-9,x-7,y+5,x+7,y+5);
    }
  }

  draw(frame: MagicFrame, personal: MagicPersonal | null, self: {x:number;y:number}, time: number) {
    const g=this.art.clear();
    const shown=new Set<string>();
    const view=this.scene.cameras.main.worldView;
    const visible=(x:number,y:number)=>x>=view.x-100 && y>=view.y-100 && x<=view.right+100 && y<=view.bottom+100;
    for (const item of frame.pickups) {
      if (!visible(item.x,item.y) || (item.kind==='broom' ? personal?.broom : item.kind!=='clue' && personal?.wands.includes(item.kind))) continue;
      const {x,y}=item;
      const bob=Math.sin(time/280)*3;
      const color=item.kind==='guardian'?0xc9faff:item.kind==='broom'?0xf1c283:0xb59aff;
      g.fillStyle(color,0.16).fillCircle(x,y-8,17+bob);
      g.lineStyle(1,color,0.8).strokeEllipse(x,y,23,9);
      if (item.kind==='broom') {
        g.lineStyle(3,0xc18c55).lineBetween(x-10,y-7+bob,x+9,y-15+bob);
        g.fillStyle(color).fillTriangle(x-12,y-8+bob,x-17,y-2+bob,x-7,y-3+bob);
      } else if (item.kind==='clue') {
        g.fillStyle(0xf7d995).fillRect(x-5,y-17+bob,10,10);
        g.lineStyle(1,0x916944).lineBetween(x-3,y-12+bob,x+3,y-12+bob);
      } else {
        g.lineStyle(3,color).lineBetween(x-6,y-4+bob,x+7,y-17+bob);
        g.fillStyle(0xffffff).fillCircle(x+7,y-17+bob,2);
      }
      if (Math.hypot(x-self.x,y-self.y)<=MAGIC_PICKUP_RANGE) {
        const name=item.kind==='broom'?'Flying broom':item.kind==='clue'?'Read clue':WANDS[item.kind].name;
        shown.add(item.id);
        let label=this.labels.get(item.id);
        if (!label) {
          label=this.scene.add.text(x,y-35,`G · ${name}`,{fontSize:'9px',fontFamily:'monospace',color:'#fff3be',backgroundColor:'#282043',padding:{x:3,y:2}}).setOrigin(0.5).setDepth(79701);
          this.labels.set(item.id,label);
        }
      }
    }
    for (const [id,label] of this.labels) if (!shown.has(id)) { label.destroy(); this.labels.delete(id); }

    for (const enemy of frame.enemies) {
      const {x,y}=enemy;
      if (!visible(x,y)) continue;
      if (enemy.kind==='dementor') {
        const drift=Math.sin(time/200)*3;
        g.fillStyle(0x7698e2,0.21).fillCircle(x,y-19+drift,18);
        g.fillStyle(0x201c35,0.96).fillTriangle(x,y-40+drift,x-13,y-2+drift,x+12,y-2+drift);
        g.fillStyle(0x332950,0.85).fillTriangle(x+4,y-24+drift,x-2,y+5+drift,x+16,y-4+drift);
        g.fillStyle(0x110e20).fillCircle(x,y-27+drift,5);
        g.fillStyle(0xc6ddff).fillRect(x-2,y-27+drift,4,2);
      } else {
        g.fillStyle(0x672d75).fillTriangle(x,y-20,x-9,y,x+9,y);
        g.fillStyle(0xcb9b70).fillCircle(x,y-22,4);
        g.fillStyle(0x442950).fillTriangle(x-8,y-23,x+1,y-35,x+8,y-23);
        g.lineStyle(2,0xffd991).lineBetween(x+5,y-12,x+13,y-20);
        if (enemy.charging) {
          g.fillStyle(0xff91c1,0.32).fillCircle(x+13,y-20,8);
          g.fillStyle(0xffd7ef).fillCircle(x+13,y-20,3);
        }
      }
      const max=enemy.kind==='dementor'?100:65;
      g.fillStyle(0x271d32).fillRect(x-10,y+4,20,3);
      g.fillStyle(enemy.kind==='dementor'?0x9babef:0xf3a1bc).fillRect(x-10,y+4,20*enemy.health/max,3);
    }
    for (const bolt of frame.bolts) {
      const {x,y,dx,dy}=bolt;
      if (!visible(x,y)) continue;
      const s=SPELLS[bolt.spell];
      g.fillStyle(s.color,0.2).fillCircle(x,y,s.radius*0.65);
      g.lineStyle(bolt.spell==='wave'?7:3,s.color,0.86).lineBetween(x-dx*19,y-dy*19,x,y);
      g.fillStyle(0xfff2dd).fillCircle(x,y,3);
      if (bolt.spell==='patronum') {
        g.lineStyle(2,s.color,0.95).strokeEllipse(x,y,22,13);
        g.lineBetween(x-4,y-5,x-9,y-16).lineBetween(x+4,y-5,x+9,y-16);
        g.lineBetween(x-7,y-10,x-13,y-12).lineBetween(x+7,y-10,x+13,y-12);
      }
    }
    for (const item of frame.lifted) g.lineStyle(2,0xffdc85,0.85).strokeEllipse(item.x,item.y+1,30,11);
    if (personal?.shield) g.lineStyle(2,0xa5d8ff,0.75).strokeCircle(self.x,self.y-12-(personal.flying?FLIGHT_HEIGHT:0),17);
  }

  broom(x:number,y:number,dir:string) {
    const height=y-FLIGHT_HEIGHT-5;
    const sign=dir==='left'?-1:1;
    this.art.lineStyle(2,0xd8a464).lineBetween(x-sign*13,height+3,x+sign*12,height-3);
    this.art.fillStyle(0xe7c277).fillTriangle(x-sign*10,height+1,x-sign*20,height+7,x-sign*12,height+8);
    this.art.fillStyle(0xb39aff,0.42).fillCircle(x-sign*20,height+7,3);
  }

  destroy() {
    this.art.destroy();
    this.grounds.destroy();
    for (const label of this.labels.values()) label.destroy();
  }
}
