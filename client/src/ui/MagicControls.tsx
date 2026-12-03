import { useEffect } from 'react';
import { MAGIC_MAX_HEALTH, SPELLS, WANDS, type MagicAction } from '@nsut/shared';
import type { NetClient } from '../net/NetClient';
import { store, useStore } from '../state/store';

const keys: Record<string,MagicAction> = { g:'pickup', b:'broom', z:'water', x:'fire', c:'force', q:'shield', v:'wave', f:'lift', r:'patronum' };

export function MagicControls({ net }: { net: NetClient }) {
  const magic=useStore(s=>s.magic);
  useEffect(()=>{
    const keydown=(e:KeyboardEvent)=>{
      const st=store.get();
      if (e.repeat || st.chatFocused || st.panel || st.escMenu || (e.target instanceof HTMLElement && e.target.matches('input, textarea, select, [contenteditable]'))) return;
      const action=keys[e.key.toLowerCase()];
      if (!action) return;
      e.preventDefault();
      net.socket.emit('magic',action);
    };
    window.addEventListener('keydown',keydown);
    return ()=>window.removeEventListener('keydown',keydown);
  },[net]);

  if (!magic) return null;
  const powers=magic.wands.flatMap(w=>WANDS[w].spell ?? []);
  const button=(key:string, label:string)=><button key={key} type="button" className="px-btn alt px-1.5 py-1 text-[10px]" onClick={()=>net.socket.emit('magic',keys[key])}>{label} · {key.toUpperCase()}</button>;
  return (
    <section aria-label="Magic tools" className="px-panel-dark absolute left-3 top-24 z-20 max-w-[min(310px,calc(100vw-94px))] space-y-1 p-2 text-[13px] text-cream-100">
      <div className="flex items-center gap-2">
        <span>Health {magic.health}</span>
        <progress className="h-2 w-20 accent-purple-400" max={MAGIC_MAX_HEALTH} value={magic.health} aria-label="Health"/>
        {magic.shield && <span>Shielded</span>}
      </div>
      {!magic.wands.length && <p>Collect the glowing Rowan Wand near the Admin Block.</p>}
      <div className="flex flex-wrap gap-1">
        {button('g','Collect')}
        {magic.wands.length>0 && ['z','x','c','q'].map(k=>button(k,k==='q'?'Shield':SPELLS[keys[k] as 'water'|'fire'|'force'].name))}
        {powers.includes('wave') && button('v',SPELLS.wave.name)}
        {powers.includes('lift') && button('f',SPELLS.lift.name)}
        {powers.includes('patronum') && button('r',SPELLS.patronum.name)}
        {magic.broom && button('b',magic.flying?'Land':'Take off')}
      </div>
    </section>
  );
}
