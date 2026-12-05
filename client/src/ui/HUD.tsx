import { useEffect, useRef, useState } from 'react';
import { EMOTES, MENUS, MAX_STAMINA, LOW_STAMINA, NPC_QUESTION_MAX, TILE, SHOWTIME_TITLE, TEMPLE_DONATION_AMOUNTS, buildCampus, getArea, doorRect, pitchLocal, formatHour, hourAt, periodOf, type CampusMissionId, type DialogueChoice, type MeetFlag, type Emote, type NpcDialogue, type TempleDonation } from '@nsut/shared';
import { bus } from '../state/bus';
import { store, toast, useStore } from '../state/store';
import { AvatarCanvas } from './AvatarCanvas';
import { AvatarEditor } from './AvatarEditor';
import { Minimap } from './Minimap';
import { Modal } from './Modal';
import { PixelIcon } from './PixelIcon';
import { SettingsPanel } from './SettingsPanel';
import type { NetClient } from '../net/NetClient';
import { VoiceControls } from './VoiceControls';
import { enterLandscape } from './mobile';
import { TouchControls } from './TouchControls';
import { WorldControls } from './WorldControls';
import { emoteBubble } from '../game/art/fx';

// ------------------------------------------------------------------ top-left: profile + nearby

function StaminaMeter({ mobile }: { mobile: boolean }) {
  const stamina = useStore((s) => s.stamina);
  const item = useStore((s) => s.consumable);
  const consuming = useStore((s) => s.consuming);
  const riding = useStore((s) => !!s.driverVehicle || s.passenger);
  const blocked = useStore((s) => !!s.panel || s.escMenu || s.bigMap || s.chatFocused);
  const low = stamina <= LOW_STAMINA;
  const drink = item?.verb === 'drink';
  const action = drink ? 'Drink' : 'Eat';
  return (
    <div className="px-panel-dark mt-1 px-2 py-1.5">
      <div className="flex items-center justify-between gap-2 font-display text-[10px]">
        <span>Stamina</span><span>{stamina}%</span>
      </div>
      <div role="meter" aria-label="Stamina" aria-valuemin={0} aria-valuemax={MAX_STAMINA} aria-valuenow={stamina} className="mt-1 h-2 bg-ink-900">
        <div className={`h-full ${low ? 'bg-[#f09157]' : 'bg-[#b4d476]'}`} style={{ width: `${stamina}%` }} />
      </div>
      {low && <p role="status" className="mt-1 text-[13px] leading-tight text-mustard-400">
        {stamina === 0 ? 'Out of stamina. You’re walking slowly.' : 'Low stamina.'}{' '}
        {item ? `${action} what you’re holding or rest to recharge.` : 'Stand still or sit down to recover. Food and drinks help too.'}
      </p>}
      {item && <button type="button"
        className={`px-btn gold mt-1 w-full px-1 text-[11px] ${mobile ? 'min-h-11' : 'min-h-8'}`}
        disabled={consuming || riding || blocked} onClick={() => bus.emit('consume')}>
        {consuming ? (drink ? 'Drinking…' : 'Eating…') : riding ? `Get out to ${item.verb}` : `${action} ${item.name}${mobile ? '' : ' (F)'}`}
      </button>}
    </div>
  );
}

function ProfileCard({ mobile }: { mobile: boolean }) {
  const profile = useStore((s) => s.profile);
  const instance = useStore((s) => s.instance);
  const online = useStore((s) => s.online);
  const areaName = useStore((s) => s.areaName);
  const nearby = useStore((s) => s.nearby);
  const [open, setOpen] = useState(false);
  const [invite, setInvite] = useState(false);
  return (
    <div className="pointer-events-auto absolute left-3 top-3 z-20 w-[210px] mobile-profile">
      {invite && <InvitePanel instance={instance} onClose={() => setInvite(false)} />}
      <div className="px-panel-dark flex items-center gap-2 p-2">
        <div className="grid h-12 w-10 place-items-center overflow-hidden bg-maroon-800">
          <AvatarCanvas avatar={profile.avatar} scale={2} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="truncate font-display text-[11px] text-mustard-400">{profile.name}</div>
          <div className="truncate text-[13px] text-cream-100">{areaName}</div>
          <div className="flex items-center gap-2">
            <button className="flex items-center gap-1 text-[12px] text-cream-200/80 hover:text-cream-50" onClick={() => setOpen(!open)} aria-expanded={open}>
              <PixelIcon name="people" size={12} /> {online} online · {instance?.replace('campus-', '#')} {open ? '▴' : '▾'}
            </button>
            <button className="bg-mustard-500 px-1.5 font-display text-[9px] uppercase leading-[16px] text-ink-900 hover:bg-mustard-400" onClick={() => setInvite(true)}>
              Invite
            </button>
          </div>
        </div>
      </div>
      <StaminaMeter mobile={mobile} />
      {open && (
        <div className="px-panel-dark mt-2 p-2">
          <div className="mb-1 font-display text-[9px] uppercase tracking-widest text-cream-200/70">Nearby</div>
          {nearby.length === 0 ? (
            <div className="text-[13px] text-cream-200/70">Nobody close by. Go explore!</div>
          ) : (
            nearby.map((n) => (
              <div key={n.id} className={`flex items-center gap-2 py-0.5 text-[14px] ${n.npc ? 'text-cream-200/70' : ''}`}>
                <span className={`h-2 w-2 ${n.npc ? 'bg-[#9aa3ad]' : 'bg-[#6fae4f]'}`} /> {n.name}
                {n.npc && <span className="font-display text-[8px] uppercase tracking-wider text-[#a9c7e8]">npc</span>}
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ invite

function InvitePanel({ instance, onClose }: { instance: string | null; onClose: () => void }) {
  const [lan, setLan] = useState<string[] | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
  useEffect(() => {
    fetch('/api/invite')
      .then((r) => r.json())
      .then((d) => setLan(d.lan ?? []))
      .catch(() => setLan([]));
  }, []);
  const q = instance ? `/?campus=${encodeURIComponent(instance)}` : '/';
  const port = location.port ? `:${location.port}` : '';
  const links = local ? (lan ?? []).map((ip) => `${location.protocol}//${ip}${port}${q}`) : [`${location.origin}${q}`];
  const copy = async (l: string) => {
    try {
      await navigator.clipboard.writeText(l);
      setCopied(l);
    } catch {
      setCopied(null);
    }
  };
  return (
    <Modal title="Invite a friend" onClose={onClose} wide>
      <div className="space-y-3 text-[15px]">
        <p>Send this link. Your friend joins <b>your</b> campus ({instance?.replace('campus-', 'Campus #')}), so you'll see each other.</p>
        {lan === null && <p className="text-ink-700">Finding your network address…</p>}
        {links.map((l) => (
          <div key={l} className="flex items-center gap-2">
            <input readOnly value={l} className="px-input flex-1 text-[13px]" onFocus={(e) => e.currentTarget.select()} onKeyDown={(e) => e.stopPropagation()} />
            <button className="px-btn gold px-3 py-1 text-[10px]" onClick={() => copy(l)}>
              {copied === l ? 'Copied' : 'Copy'}
            </button>
          </div>
        ))}
        {local && lan !== null && lan.length === 0 && <p className="text-maroon-700">No network connection found. Connect to Wi-Fi to invite friends.</p>}
        {local && (
          <p className="rounded bg-cream-200/70 p-2 text-[13px] leading-snug">
            This game is running on your computer, so the link only works for friends on the <b>same Wi-Fi</b>. Networks that isolate devices (many office and guest networks) block it. For friends anywhere, the game needs to be hosted online.
          </p>
        )}
      </div>
    </Modal>
  );
}

// ------------------------------------------------------------------ top-right: clock / weather / buttons

function Clock({ onClick }: { onClick: () => void }) {
  const world = useStore((s) => s.world);
  const area = useStore((s) => s.area);
  const [, force] = useState(0);
  useEffect(() => {
    const t = setInterval(() => force((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, []);
  if (!world) return null;
  const hour = hourAt(world, Date.now());
  const period = periodOf(hour);
  const icon = period === 'night' ? 'moon' : world.weather === 'sunny' ? 'sun' : world.weather;
  const weatherLabel = { sunny: 'Sunny', cloudy: 'Cloudy', rain: 'Rain', storm: 'Heavy rain' }[world.weather];
  return (
    <button className="px-panel-dark flex items-center gap-3 px-3 py-2 text-left hover:bg-maroon-800 mobile-clock" title="Change weather / time of day" onClick={onClick} aria-label="Change weather and time of day">
      <PixelIcon name={icon} size={24} />
      <div className="leading-tight">
        <div className="font-display text-[12px] text-cream-50">{formatHour(hour)}</div>
        <div className="text-[12px] capitalize text-cream-200/80">
          {period} · {area === 'campus' ? weatherLabel : 'Indoors'}
        </div>
      </div>
    </button>
  );
}

function TopRight({ net }: { net: NetClient | null }) {
  const score = useStore((s) => s.score);
  const area = useStore((s) => s.area);
  const [sky, setSky] = useState(false);
  return (
    <div className="pointer-events-auto absolute right-3 top-3 z-20 flex flex-col items-end gap-2">
      <div className="flex items-start gap-2">
        <Clock onClick={() => setSky(!sky)} />
        <button className="px-panel-dark grid h-[46px] w-[46px] place-items-center hover:bg-maroon-800" onClick={() => store.set({ escMenu: true })} aria-label="Menu (Esc)">
          <PixelIcon name="gear" size={22} />
        </button>
      </div>
      {area === 'campus' && (score[0] > 0 || score[1] > 0) && (
        <div className="px-panel-dark px-3 py-1 font-display text-[11px]">
          Ground score {score[0]} – {score[1]}
        </div>
      )}
      {sky && (
        <div className="px-panel-dark w-[min(300px,calc(100vw-48px))] p-3">
          <div className="mb-2 flex items-center justify-between">
            <span className="font-display text-[10px] uppercase tracking-widest text-mustard-400">Campus sky</span>
            <button className="font-display text-[11px] text-cream-200 hover:text-cream-50" onClick={() => setSky(false)} aria-label="Close">
              ✕
            </button>
          </div>
          <WorldControls compact />
        </div>
      )}
      <EventCard net={net} />
      <MissionButton />
    </div>
  );
}

function EventCard({ net }: { net: NetClient | null }) {
  const event = useStore((s) => s.event);
  const tracked = useStore((s) => s.trackedEvent);
  const area = useStore((s) => s.area);
  const self = useStore((s) => s.self);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!event) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [event]);
  if (!event) return null;
  const remaining = Math.max(0, Math.ceil((event.endsAt - now) / 1000));
  const atVenue = area === (event.area ?? 'campus');
  const field = event.id === 'football' ? getArea('campus')!.field! : undefined;
  const pitch = self && field ? pitchLocal(field, self.x, self.y) : undefined;
  const closeEnough = area !== 'campus' || (field && pitch
    ? Math.abs(pitch.along) <= field.halfLength + TILE && Math.abs(pitch.across) <= field.halfWidth + TILE
    : self && Math.hypot(self.x - event.x * TILE, self.y - event.y * TILE) <= 10 * TILE);
  return (
    <div className="px-panel-dark max-w-[240px] p-2">
      <div className="flex items-center gap-1 font-display text-[9px] uppercase tracking-widest text-mustard-400">
        <PixelIcon name="pin" size={12} /> Campus event
      </div>
      <div className="text-[15px] leading-tight">{event.title}</div>
      <div className="text-[12px] text-cream-200/80">{event.where} · {Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2, '0')} left</div>
      {remaining > 0 && <div className="mt-1 flex flex-wrap gap-1">
        <button className="px-btn alt min-h-8 px-2 text-[11px]" aria-pressed={tracked === event.endsAt}
          onClick={() => store.set({ trackedEvent: tracked === event.endsAt ? null : event.endsAt })}>
          {tracked === event.endsAt ? 'Stop directions' : 'Directions'}
        </button>
        {atVenue && closeEnough && <button className="px-btn gold min-h-8 px-2 text-[11px]" disabled={!net}
          onClick={() => store.set({ panel: { kind: 'event', endsAt: event.endsAt } })}>Take part</button>}
      </div>}
    </div>
  );
}

// ------------------------------------------------------------------ chat

function ChatBox({ mobile = false }: { mobile?: boolean }) {
  const chat = useStore((s) => s.chat);
  const focused = useStore((s) => s.chatFocused);
  const [text, setText] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    if (mobile) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter' && document.activeElement !== input.current && !store.get().panel && !store.get().escMenu) {
        e.preventDefault();
        setCollapsed(false);
        input.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mobile]);

  useEffect(() => {
    log.current?.scrollTo({ top: log.current.scrollHeight });
  }, [chat, collapsed]);

  const send = () => {
    if (text.trim()) bus.emit('chat', text);
    setText('');
    input.current?.blur();
  };

  return (
    <div className={mobile ? 'mobile-chat' : 'pointer-events-auto absolute bottom-3 left-3 z-20 w-[min(360px,calc(100vw-24px))]'}>
      {!collapsed && (
        <div ref={log} className={`scroll-thin mb-2 max-h-40 overflow-y-auto px-2 py-1 text-[14px] leading-snug ${focused ? 'px-panel-dark' : 'bg-ink-900/45'}`}>
          {chat.filter((m) => m.kind === 'chat').slice(-40).map((m, i) => (
            <div key={i}>
              <span className="font-display text-[10px] text-[#9fd0e8]">{m.name}: </span>
              {m.text}
            </div>
          ))}
        </div>
      )}
      <div className="flex gap-2">
        {!mobile && <button className="px-panel-dark grid w-9 place-items-center" onClick={() => setCollapsed(!collapsed)} aria-label="Toggle chat log">
          <PixelIcon name="chat" size={16} />
        </button>}
        <input
          ref={input}
          className={`px-input min-w-0 flex-1 py-1.5 ${mobile ? 'text-base' : 'text-[14px]'}`}
          aria-label="Chat message"
          placeholder={mobile ? 'Message nearby players' : 'Press Enter to chat with people nearby…'}
          enterKeyHint="send"
          value={text}
          maxLength={140}
          onChange={(e) => setText(e.target.value)}
          onFocus={() => store.set({ chatFocused: true })}
          onBlur={() => store.set({ chatFocused: false })}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Enter') send();
            if (e.key === 'Escape') {
              setText('');
              input.current?.blur();
            }
          }}
        />
        {mobile && <button className="px-btn gold px-3" onPointerDown={(e) => e.preventDefault()} onClick={send} disabled={!text.trim()}>Send</button>}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ emote bar

const emoteUrls: Record<string, string> = {};
function emoteUrl(e: Emote) {
  return (emoteUrls[e] ??= emoteBubble(e).toDataURL());
}

function EmoteBar({ mobile = false, onPick }: { mobile?: boolean; onPick?: () => void }) {
  return (
    <div className={mobile ? 'mobile-emotes' : 'pointer-events-auto absolute bottom-3 left-1/2 z-20 hidden -translate-x-1/2 gap-1 md:flex'}>
      {EMOTES.map((e, i) => (
        <button key={e} className="px-panel-dark group relative grid h-10 w-10 place-items-center hover:bg-maroon-800" onClick={() => { bus.emit('emote', e); onPick?.(); }} aria-label={`Emote ${e}`} title={e}>
          <img src={emoteUrl(e)} alt="" width={27} height={30} style={{ imageRendering: 'pixelated' }} />
          {!mobile && <span className="absolute -top-1 right-0.5 font-display text-[8px] text-cream-200/70">{i + 1}</span>}
        </button>
      ))}
    </div>
  );
}

// ------------------------------------------------------------------ toasts / banner / prompt

function Toasts() {
  const toasts = useStore((s) => s.toasts);
  return (
    <div className="pointer-events-none absolute left-1/2 top-16 z-30 flex -translate-x-1/2 flex-col items-center gap-2">
      {toasts.map((t) => (
        <div key={t.id} className="toast-in px-panel max-w-[min(440px,90vw)] px-4 py-2 text-center text-[15px]">
          {t.text}
        </div>
      ))}
    </div>
  );
}

function Banner() {
  const banner = useStore((s) => s.banner);
  if (!banner) return null;
  return (
    <div className="pointer-events-none absolute left-1/2 top-[22%] z-10 -translate-x-1/2 text-center">
      <div className="toast-in font-display text-2xl text-cream-50 drop-shadow-[3px_3px_0_#2a2230] sm:text-3xl">{banner}</div>
    </div>
  );
}

// ------------------------------------------------------------------ panels (canteen menu, notice board, messages)

function MenuPanel({ objectId, menuId }: { objectId: string; menuId: string }) {
  const menu = MENUS[menuId] ?? MENUS.canteen;
  const close = () => store.set({ panel: null });
  return (
    <Modal title={menu.title} onClose={close}>
      <div className="grid gap-2">
        {menu.items.map((item) => (
          <button key={item.id} className="flex items-center justify-between bg-cream-100 px-3 py-2 text-left text-[16px] shadow-[inset_0_-3px_0_#e3d6b4] hover:bg-cream-200" onClick={() => bus.emit('order', { objectId, itemId: item.id })}>
            <span>{item.name}</span>
            <span className="font-display text-[11px] text-maroon-700">{item.price ? `₹${item.price}` : 'Included'}</span>
          </button>
        ))}
      </div>
      <p className="mt-3 text-[12px] text-ink-700">Prices are just for fun — no real money involved.</p>
    </Modal>
  );
}

function NoticePanel({ objectId, net }: { objectId: string; net: NetClient | null }) {
  const canPin = useStore((s) => s.area === 'jcbose' && s.journal?.readyToPin);
  const [pinning, setPinning] = useState(false);
  const pinMenu = () => {
    if (!net || pinning) return;
    setPinning(true);
    net.socket.timeout(5000).emit('interact', { objectId, action: 'mess-pin' }, (err, res) => {
      setPinning(false);
      if (err || !res?.ok) return toast(res?.error ?? 'Could not pin the menu.');
      if (res.journal) store.set({ journal: res.journal });
      if (res.message) toast(res.message);
    });
  };
  const notices = useStore((s) => s.notices);
  const [text, setText] = useState('');
  const close = () => store.set({ panel: null });
  return (
    <Modal title="Notice board" onClose={close} wide>
      <div className="space-y-2">
        {notices.map((n) => (
          <div key={n.id} className="bg-[#f2e28a] p-2 text-[15px] shadow-[3px_3px_0_#2a2230]">
            <div>{n.text}</div>
            <div className="mt-1 text-right font-display text-[9px] text-ink-700">
              — {n.author}, {new Date(n.at).toLocaleDateString()}
            </div>
          </div>
        ))}
      </div>
      {canPin && <button className="px-btn gold mt-4 text-xs" disabled={pinning || !net} onClick={pinMenu}>Pin corrected menu</button>}
      <div className="mt-4 flex gap-2">
        <input className="px-input flex-1 text-[14px]" placeholder="Pin a notice (shared with everyone)" value={text} maxLength={160} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.stopPropagation()} />
        <button
          className="px-btn px-3 text-[10px]"
          onClick={() => {
            if (text.trim()) bus.emit('postNotice', text.trim());
            setText('');
          }}
        >
          Pin
        </button>
      </div>
    </Modal>
  );
}

function DonationPanel({ objectId, donation, net }: { objectId: string; donation: TempleDonation; net: NetClient | null }) {
  const [balance, setBalance] = useState(donation);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState('');

  function donate(amount: number) {
    if (!net || pending || amount > balance.remaining) return;
    setPending(true);
    setMessage('');
    net.socket.timeout(5000).emit('interact', { objectId, action: String(amount) }, (err, res) => {
      if (res?.donation) setBalance(res.donation);
      setPending(false);
      setMessage(err ? 'Could not confirm the offering. Reopen the box to check your balance.' : res?.message ?? res?.error ?? '');
    });
  }

  return (
    <Modal title="Temple offering" onClose={() => store.set({ panel: null })}>
      <p className="text-base">Offer in-game rupees at the shrine.</p>
      <p className="py-2 text-base">Available ₹{balance.remaining} · Donated ₹{balance.total}</p>
      <div className="grid grid-cols-2 gap-3">
        {TEMPLE_DONATION_AMOUNTS.map((amount) => (
          <button className="px-btn gold text-xs disabled:opacity-50" key={amount} disabled={!net || pending || amount > balance.remaining} onClick={() => donate(amount)}>
            Donate ₹{amount}
          </button>
        ))}
      </div>
      <p className="mt-3 text-sm" role="status">{message || (balance.remaining === 0 ? 'You’ve used your offering balance for this session.' : '')}</p>
    </Modal>
  );
}

function MissionButton() {
  const mission = useStore((s) => s.showtime);
  if (!mission) return null;
  return (
    <button className="px-panel-dark min-h-11 px-3 text-sm" onClick={() => store.set({ panel: { kind: 'mission' } })}>
      Missions
    </button>
  );
}

function MissionPanel() {
  const journal = useStore((s) => s.journal);
  const tracked = useStore((s) => s.trackedMission);
  const [selected, setSelected] = useState<CampusMissionId | 'showtime'>(tracked);
  const mission = useStore((s) => s.showtime);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const remaining = Math.max(0, Math.ceil(((mission?.endsAt ?? now) - now) / 1000));
  const timed = mission?.stage === 'fountain' || mission?.stage === 'canteen' || mission?.stage === 'return';
  const entry = journal?.missions.find((item) => item.id === selected);
  const complete = selected === 'showtime' ? mission?.stage === 'complete' : entry?.complete;
  const hasMarker = selected === 'showtime' ? !!mission : !!entry?.marker;
  const objective = selected === 'showtime'
    ? timed && !remaining ? 'Time is up. Talk to Meher inside the Mini Auditorium to try again.' : mission?.objective
    : entry?.objective;
  return (
    <Modal title="Missions" onClose={() => store.set({ panel: null })}>
      <div className="grid gap-1.5">
        <button className="px-panel-dark min-h-11 px-3 text-left text-sm" aria-pressed={selected === 'showtime'} onClick={() => setSelected('showtime')}>
          {SHOWTIME_TITLE}{mission?.stage === 'complete' ? ' ✓' : ''}
        </button>
        {journal?.missions.map((item) => (
          <button key={item.id} className="px-panel-dark min-h-11 px-3 text-left text-sm" aria-pressed={selected === item.id} onClick={() => setSelected(item.id)}>
            {item.title}{item.complete ? ' ✓' : ''}
          </button>
        ))}
      </div>
      <div className="mt-4 rounded-sm border border-maroon-700/30 px-3 py-2">
        <h3 className="font-display text-xs">{selected === 'showtime' ? SHOWTIME_TITLE : entry?.title}</h3>
        <p className="mt-1 text-base">{objective}</p>
        {selected === 'showtime' && timed && remaining > 0 && (
          <p className="mt-2 font-display text-xs text-maroon-700">{Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2, '0')} left</p>
        )}
        {complete && <p className="mt-2 font-display text-xs text-maroon-700">Mission complete</p>}
        {!complete && hasMarker && (
          <button className="px-btn alt mt-3 text-xs" onClick={() => store.set({ panel: null, bigMap: true, trackedMission: selected })}>Show on map</button>
        )}
      </div>
      {!!journal?.discoveries.length && (
        <div className="mt-4">
          <h3 className="font-display text-xs">Discoveries {journal.discoveries.length}/{journal.hiddenCount}</h3>
          <ul className="mt-1 text-sm">{journal.discoveries.map((name) => <li key={name}>{name}</li>)}</ul>
        </div>
      )}
    </Modal>
  );
}

function ShopQuestions({ objectId, mode, net }: { objectId: string; mode: 'ai' | 'guide'; net: NetClient | null }) {
  const [question, setQuestion] = useState('');
  const [reply, setReply] = useState<{ question: string; text: string; source: 'ai' | 'guide' }>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  function ask() {
    const text = question.trim();
    if (!net || !text || pending) return;
    const panel = store.get().panel;
    setPending(true);
    setError('');
    net.socket.timeout(6500).emit('askNpc', objectId, text, (err, response) => {
      if (store.get().panel !== panel) return;
      setPending(false);
      if (err || !response?.ok) {
        setError(response && !response.ok ? response.error : 'Could not reach didi. Try again.');
        return;
      }
      setQuestion('');
      setReply({ question: text, text: response.text, source: response.source });
    });
  }

  return (
    <form className="mt-4 space-y-2" onSubmit={(e) => { e.preventDefault(); ask(); }}>
      <div aria-live="polite">
        {reply && <div className="break-words border-l-2 border-maroon-700 bg-cream-100 p-2">
          <p className="text-sm"><strong>You</strong> {reply.question}</p>
          <p className="mt-1"><strong>Didi</strong> {reply.text}</p>
          {mode === 'ai' && reply.source === 'guide' && <p className="text-xs">Campus guide reply</p>}
        </div>}
        {pending && <p className="text-sm">Didi is thinking…</p>}
        {error && <p className="text-sm text-maroon-700">{error}</p>}
      </div>
      <label htmlFor="shop-question" className="block text-sm">Ask didi a question</label>
      <div className="flex flex-wrap gap-2">
        <input id="shop-question" className="min-w-[12rem] flex-1 border-2 border-ink-900 bg-cream-50 px-2 py-1 text-base"
          maxLength={NPC_QUESTION_MAX} value={question} readOnly={pending}
          onChange={(e) => setQuestion(e.target.value)} placeholder="What should I eat?" />
        <button className="px-btn gold min-h-10 px-3 text-xs" disabled={!net || pending || !question.trim()}>Ask</button>
      </div>
      {mode === 'ai' && <p className="text-xs">AI replies send your question and in-game context to OpenAI.</p>}
    </form>
  );
}

function DialoguePanel({ objectId, dialogue, net }: { objectId: string; dialogue: NpcDialogue; net: NetClient | null }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const choices = dialogue.choices ?? (dialogue.choice ? [dialogue.choice] : []);
  function respond(choice: DialogueChoice) {
    if (!net || pending) return;
    setPending(true);
    const selfId = store.get().selfId;
    net.socket.timeout(5000).emit('interact', { objectId, action: choice.action }, (err, res) => {
      if (store.get().selfId === selfId) {
        if (res?.showtime) store.set({ showtime: res.showtime });
        if (res?.journal) store.set({ journal: res.journal });
      }
      const active = store.get().panel;
      if (active?.kind !== 'dialogue' || active.dialogue !== dialogue) return;
      setPending(false);
      if (err || !res?.ok || !res.dialogue) {
        setError(res?.error ?? 'Could not send your reply.');
        return;
      }
      setError('');
      store.set({ showtime: res.showtime ?? null, panel: { kind: 'dialogue', objectId, dialogue: res.dialogue } });
    });
  }
  return (
    <Modal title={dialogue.name} onClose={() => store.set({ panel: null })}>
      <p className="text-base">{dialogue.text}</p>
      {dialogue.questions && <ShopQuestions objectId={objectId} mode={dialogue.questions} net={net} />}
      {choices.map((choice) => <button key={choice.action} className="px-btn gold mr-2 mt-4 text-xs" disabled={pending || !net} onClick={() => respond(choice)}>{choice.label}</button>)}
      {error && <p role="status" className="mt-3 text-maroon-700">{error}</p>}
    </Modal>
  );
}

function EventPanel({ endsAt, net }: { endsAt: number; net: NetClient | null }) {
  const event = useStore((s) => s.event);
  const [dialogue, setDialogue] = useState<NpcDialogue>();
  const [error, setError] = useState('');
  const [pending, setPending] = useState(true);
  const close = () => store.set({ panel: null });
  useEffect(() => {
    if (!net || event?.endsAt !== endsAt) return;
    let active = true;
    net.socket.timeout(5000).emit('eventActivity', endsAt, null, (err, res) => {
      if (!active) return;
      setPending(false);
      if (err || !res?.ok) setError(res?.error ?? 'Could not reach the event.');
      else setDialogue(res.dialogue);
    });
    return () => { active = false; };
  }, [endsAt, event?.endsAt, net]);

  function respond(action: string) {
    if (!net || pending) return;
    setPending(true);
    setError('');
    net.socket.timeout(5000).emit('eventActivity', endsAt, action, (err, res) => {
      setPending(false);
      if (err || !res?.ok) setError(res?.error ?? 'Could not send your reply.');
      else setDialogue(res.dialogue);
    });
  }

  return (
    <Modal title={dialogue?.name ?? event?.title ?? 'Campus event'} onClose={close}>
      {event?.endsAt !== endsAt ? <p>This event has ended.</p> : <>
        {dialogue && <p>{dialogue.text}</p>}
        {dialogue?.choices?.map((choice) => <button key={choice.action} className="px-btn gold mr-2 mt-3 text-xs"
          onClick={() => respond(choice.action)} disabled={pending}>{choice.label}</button>)}
        {pending && !dialogue && <p role="status">Checking the venue…</p>}
        {error && <p role="status" className="mt-2 text-maroon-700">{error}</p>}
      </>}
    </Modal>
  );
}

function Panels({ net }: { net: NetClient | null }) {
  const panel = useStore((s) => s.panel);
  if (!panel) return null;
  if (panel.kind === 'menu') return <MenuPanel objectId={panel.objectId} menuId={panel.menuId} />;
  if (panel.kind === 'event') return <EventPanel key={panel.endsAt} endsAt={panel.endsAt} net={net} />;
  if (panel.kind === 'mission') return <MissionPanel />;
  if (panel.kind === 'dialogue') return <DialoguePanel key={panel.objectId} {...panel} net={net} />;
  if (panel.kind === 'notice') return <NoticePanel objectId={panel.objectId} net={net} />;
  if (panel.kind === 'donation') return <DonationPanel objectId={panel.objectId} donation={panel.donation} net={net} />;
  return (
    <Modal title={panel.title} onClose={() => store.set({ panel: null })}>
      <p className="text-[17px] leading-snug">{panel.text}</p>
    </Modal>
  );
}

// ------------------------------------------------------------------ escape menu

function EscMenu({ mobile }: { mobile: boolean }) {
  const open = useStore((s) => s.escMenu);
  const [view, setView] = useState<'main' | 'settings' | 'avatar'>('main');
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const s = store.get();
      if (s.chatFocused) return;
      if (s.panel) return store.set({ panel: null });
      store.set({ escMenu: !s.escMenu });
      setView('main');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  if (!open) return null;
  const close = () => {
    store.set({ escMenu: false });
    setView('main');
  };
  if (view === 'avatar')
    return (
      <div className="pointer-events-auto fixed inset-0 z-50 overflow-y-auto bg-ink-900/80">
        <AvatarEditor inGame onDone={close} />
      </div>
    );
  return (
    <Modal title={view === 'settings' ? 'Settings' : 'Paused'} onClose={close}>
      {view === 'settings' ? (
        <>
          <SettingsPanel />
          <button className="px-btn alt mt-4 w-full text-[11px]" onClick={() => setView('main')}>
            Back
          </button>
        </>
      ) : (
        <div className="grid gap-4 py-2">
          <button className="px-btn gold" onClick={close}>
            Resume
          </button>
          <button className="px-btn alt" onClick={() => setView('avatar')}>
            Customize avatar
          </button>
          {mobile && <button className="px-btn alt" onClick={() => void enterLandscape()}>Landscape fullscreen</button>}
          <button className="px-btn alt" onClick={() => setView('settings')}>
            Settings
          </button>
          <button
            className="px-btn"
            onClick={() => {
              store.set({ escMenu: false });
              window.dispatchEvent(new Event('nsut:leave'));
            }}
          >
            Leave campus
          </button>
          <p className="text-center text-[12px] text-ink-700">The world keeps going while this menu is open.</p>
        </div>
      )}
    </Modal>
  );
}

// ------------------------------------------------------------------ root

function MobileTools({ net }: { net: NetClient | null }) {
  const [tool, setTool] = useState<'chat' | 'emotes' | 'voice' | null>(null);
  const [micLive, setMicLive] = useState(false);
  const toggle = (next: typeof tool) => setTool(tool === next ? null : next);

  return (
    <>
      <nav className="mobile-tools" aria-label="Campus tools">
        <button className="px-panel-dark" aria-expanded={tool === 'chat'} onClick={() => toggle('chat')}>Chat</button>
        <button className="px-panel-dark" aria-expanded={tool === 'emotes'} onClick={() => toggle('emotes')}>Emotes</button>
        <button className="px-panel-dark" onClick={() => { setTool(null); store.set({ bigMap: true }); }}>Map</button>
        {net && <button className="px-panel-dark" aria-expanded={tool === 'voice'} onClick={() => toggle('voice')}>{micLive ? 'Mic live' : 'Voice'}</button>}
      </nav>
      {tool === 'chat' && <section className="mobile-drawer px-panel-dark" aria-label="Nearby chat"><ChatBox mobile /></section>}
      {tool === 'emotes' && <section className="mobile-drawer px-panel-dark" aria-label="Emotes"><EmoteBar mobile onPick={() => setTool(null)} /></section>}
      {net && (
        <section className="mobile-drawer px-panel-dark" aria-label="Voice chat" hidden={tool !== 'voice'}>
          <VoiceControls net={net} compact onMicLive={setMicLive} />
        </section>
      )}
      <TouchControls toolsOpen={tool !== null} />
    </>
  );
}

const flagArrows = ['→', '↘', '↓', '↙', '←', '↖', '↑', '↗'];
const flagDirections = ['east', 'southeast', 'south', 'southwest', 'west', 'northwest', 'north', 'northeast'];

function directions(target: MeetFlag, current: string, self: { x: number; y: number }, reached: string, radius = 2) {
  let area = target.area;
  let next: string | undefined;
  while (area !== current && area !== 'campus') {
    next = area;
    area = getArea(area)?.exit?.area ?? 'campus';
  }
  const map = getArea(current);
  const door = map?.objects.find((obj) =>
    area !== current ? obj.interact === 'exit' : obj.interact === 'door' && obj.target === next);
  const entry = next && getArea(next)?.exit;
  const rect = door?.interact === 'door' ? doorRect(door) : door;
  const destination = target.area === current ? { x: target.localX, y: target.localY }
    : rect ? { x: (rect.x + rect.w / 2) * TILE, y: (rect.y + rect.h / 2) * TILE }
    : entry && entry.area === current ? entry : target;
  const dx = destination.x - self.x;
  const dy = destination.y - self.y;
  const distance = Math.hypot(dx, dy) / TILE;
  if (distance <= (target.area === current ? radius : 2)) {
    if (target.area === current) return reached;
    return area !== current ? `Exit ${map?.name ?? 'this room'}` : `Enter ${getArea(next ?? '')?.name ?? target.areaName}`;
  }
  const angle = (Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) + 8) % 8;
  const arrow = `${flagArrows[angle]} ${flagDirections[angle]} · ${Math.max(1, Math.round(distance))} tiles`;
  return area !== current ? `To the exit · ${arrow}` : arrow;
}

function NavigationGuides({ net }: { net: NetClient | null }) {
  const player = useStore((s) => s.campusPlayers.find((p) => p.id === s.followedFlag));
  const event = useStore((s) => s.event?.endsAt === s.trackedEvent ? s.event : null);
  const self = useStore((s) => s.self);
  const area = useStore((s) => s.area);
  const covered = useStore((s) => s.bigMap || !!s.panel || s.escMenu);
  if (!self || covered || (!player?.flag && !event)) return null;
  return (
    <aside className="flag-guide px-panel-dark" aria-label="Directions">
      {player?.flag && <div className="flex items-center justify-between gap-3">
        <div><strong>{player.name}’s meetup</strong><br />{directions(player.flag, area, self, 'You reached the flag')}</div>
        <button className="min-h-9 underline" onClick={() => net?.followMeetFlag(null)}>Stop following</button>
      </div>}
      {event && <div className="flex items-center justify-between gap-3 text-mustard-400">
        <div><strong>{event.title}</strong><br />{directions({
          area: event.area ?? 'campus', areaName: event.where, x: event.x * TILE, y: event.y * TILE,
          localX: event.localX ?? event.x * TILE, localY: event.localY ?? event.y * TILE,
        }, area, self, 'You’re at the event', event.id === 'football' ? 8 : 4)}</div>
        <button className="min-h-9 underline" onClick={() => store.set({ trackedEvent: null })}>Stop directions</button>
      </div>}
    </aside>
  );
}

export function HUD({ mobile, net }: { mobile: boolean; net: NetClient | null }) {
  const campus = useState(() => buildCampus())[0];
  return (
    <div className="pointer-events-none absolute inset-0 font-pixel mobile-hud">
      <ProfileCard mobile={mobile} />
      <TopRight net={net} />
      <Toasts />
      <Banner />
      {mobile ? <MobileTools net={net} /> : (
        <>
          <ChatBox />
          <EmoteBar />
          {net && <VoiceControls net={net} />}
        </>
      )}
      <Minimap map={campus} mobile={mobile} net={net} />
      <NavigationGuides net={net} />
      <Panels net={net} />
      <EscMenu mobile={mobile} />
    </div>
  );
}
