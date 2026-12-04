import { useState } from 'react';
import { AVATAR_OPTIONS, randomAvatar, type AvatarConfig, type AvatarField } from '@nsut/shared';
import { saveRemoteProfile } from '../net/auth';
import { bus } from '../state/bus';
import { persist, store, useStore } from '../state/store';
import { AvatarCanvas } from './AvatarCanvas';

const SECTIONS: { field: AvatarField; label: string; kind: 'swatch' | 'list' }[] = [
  { field: 'skin', label: 'Skin tone', kind: 'swatch' },
  { field: 'hair', label: 'Hairstyle', kind: 'list' },
  { field: 'hairColor', label: 'Hair colour', kind: 'swatch' },
  { field: 'face', label: 'Face', kind: 'list' },
  { field: 'shirt', label: 'Top', kind: 'list' },
  { field: 'shirtColor', label: 'Top colour', kind: 'swatch' },
  { field: 'pants', label: 'Bottoms', kind: 'list' },
  { field: 'pantsColor', label: 'Bottoms colour', kind: 'swatch' },
  { field: 'shoes', label: 'Shoes', kind: 'swatch' },
  { field: 'accessory', label: 'Accessory', kind: 'list' },
  { field: 'backpack', label: 'Backpack', kind: 'swatch' },
];

const DIRS = ['down', 'left', 'up', 'right'] as const;

export function AvatarEditor({ inGame = false, onDone }: { inGame?: boolean; onDone?: () => void }) {
  const profile = useStore((s) => s.profile);
  const [a, setA] = useState<AvatarConfig>(profile.avatar);
  const [name, setName] = useState(profile.name);
  const [dirIdx, setDirIdx] = useState(0);
  const [walking, setWalking] = useState(true);

  const set = (f: AvatarField, v: number) => setA((prev) => ({ ...prev, [f]: v }));
  const cycle = (f: AvatarField, d: number) => {
    const n = AVATAR_OPTIONS[f].length;
    set(f, (a[f] + d + n) % n);
  };

  const save = () => {
    const p = { name: name.trim().slice(0, 16) || profile.name, avatar: a };
    store.set({ profile: p });
    persist('profile', p);
    void saveRemoteProfile(p);
    if (inGame) {
      bus.emit('profile');
      onDone?.();
    } else store.set({ screen: 'menu' });
  };

  return (
    <div className={`${inGame ? '' : 'h-full'} avatar-editor flex w-full items-center justify-center overflow-y-auto bg-ink-900 p-4`}>
      <div className="flex w-full max-w-4xl flex-col gap-6 md:flex-row">
        <div className="px-panel flex flex-col items-center gap-4 p-6 md:w-72">
          <h2 className="font-display text-sm uppercase tracking-widest text-maroon-700">Your student</h2>
          <div className="grid h-[200px] w-[150px] place-items-center bg-[#6fa64c] shadow-[inset_0_-16px_0_#5e9441]">
            <AvatarCanvas avatar={a} scale={7} dir={DIRS[dirIdx]} walking={walking} />
          </div>
          <div className="flex gap-2">
            <button className="px-btn alt px-3 py-1 text-[11px]" onClick={() => setDirIdx((dirIdx + 3) % 4)} aria-label="Rotate left">
              ⟲
            </button>
            <button className="px-btn alt px-3 py-1 text-[11px]" onClick={() => setWalking(!walking)}>
              {walking ? 'Idle' : 'Walk'}
            </button>
            <button className="px-btn alt px-3 py-1 text-[11px]" onClick={() => setDirIdx((dirIdx + 1) % 4)} aria-label="Rotate right">
              ⟳
            </button>
          </div>
          <input className="px-input w-full" value={name} maxLength={16} placeholder="Username" onChange={(e) => setName(e.target.value)} />
          <button className="px-btn alt w-full text-[11px]" onClick={() => setA(randomAvatar())}>
            Randomise
          </button>
          <div className="mt-auto flex w-full gap-3">
            <button className="px-btn alt flex-1 text-[11px]" onClick={() => (inGame ? onDone?.() : store.set({ screen: 'menu' }))}>
              Cancel
            </button>
            <button className="px-btn gold flex-1 text-[11px]" onClick={save}>
              Save
            </button>
          </div>
        </div>

        <div className="px-panel scroll-thin grid flex-1 grid-cols-1 gap-x-6 gap-y-4 overflow-y-auto p-6 sm:grid-cols-2" style={{ maxHeight: inGame ? '70vh' : '80vh' }}>
          {SECTIONS.map(({ field, label, kind }) => {
            const opts = AVATAR_OPTIONS[field] as readonly string[];
            return (
              <div key={field}>
                <div className="mb-2 font-display text-[10px] uppercase tracking-widest text-ink-700">{label}</div>
                {kind === 'swatch' ? (
                  <div className="flex flex-wrap gap-2">
                    {opts.map((c, i) => (
                      <button
                        key={i}
                        onClick={() => set(field, i)}
                        aria-label={`${label} ${i + 1}`}
                        className="h-7 w-7"
                        style={{
                          background: c.startsWith('#') ? c : 'repeating-linear-gradient(45deg,#efe3c4 0 4px,#d8c9a3 4px 8px)',
                          boxShadow: a[field] === i ? '0 0 0 3px #2a2230, 0 0 0 6px #e0a82e' : '0 0 0 3px #2a2230',
                        }}
                      >
                        {!c.startsWith('#') && <span className="font-display text-[8px] text-ink-800">✕</span>}
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="flex items-center gap-2">
                    <button className="px-btn alt px-2 py-1 text-[10px]" onClick={() => cycle(field, -1)} aria-label={`Previous ${label}`}>
                      ◀
                    </button>
                    <div className="flex-1 bg-cream-200 py-1 text-center font-display text-[11px] shadow-[inset_0_2px_0_#d8c9a3]">{opts[a[field]]}</div>
                    <button className="px-btn alt px-2 py-1 text-[10px]" onClick={() => cycle(field, 1)} aria-label={`Next ${label}`}>
                      ▶
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
