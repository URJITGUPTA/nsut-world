import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { bus, touchInput } from '../state/bus';
import { useStore } from '../state/store';

const directions = [
  { label: 'Up', symbol: '▲', x: 0, y: -1 },
  { label: 'Left', symbol: '◀', x: -1, y: 0 },
  { label: 'Down', symbol: '▼', x: 0, y: 1 },
  { label: 'Right', symbol: '▶', x: 1, y: 0 },
];

function clearMovement() {
  Object.assign(touchInput, { x: 0, y: 0, active: false });
}

function Movement({ dpad }: { dpad: boolean }) {
  const owner = useRef<number | null>(null);
  const [knob, setKnob] = useState({ x: 0, y: 0 });

  function end() {
    owner.current = null;
    clearMovement();
    setKnob({ x: 0, y: 0 });
  }

  useEffect(() => {
    window.addEventListener('blur', end);
    document.addEventListener('visibilitychange', end);
    return () => {
      window.removeEventListener('blur', end);
      document.removeEventListener('visibilitychange', end);
      clearMovement();
    };
  }, []);

  function move(e: PointerEvent<HTMLDivElement>) {
    if (owner.current !== e.pointerId) return;
    const { left, top, width, height } = e.currentTarget.getBoundingClientRect();
    const dx = e.clientX - left - width / 2;
    const dy = e.clientY - top - height / 2;
    const distance = Math.hypot(dx, dy);
    const radius = width / 3;
    const scale = Math.min(1, radius / (distance || 1));
    setKnob({ x: dx * scale, y: dy * scale });
    Object.assign(touchInput, {
      x: distance < 5 ? 0 : dx * scale / radius,
      y: distance < 5 ? 0 : dy * scale / radius,
      active: true,
    });
  }

  function start(e: PointerEvent<HTMLElement>) {
    if (owner.current !== null || e.button !== 0) return false;
    owner.current = e.pointerId;
    e.currentTarget.setPointerCapture(e.pointerId);
    return true;
  }

  function release(e: PointerEvent<HTMLElement>) {
    if (owner.current === e.pointerId) end();
  }

  const releaseEvents = { onPointerUp: release, onPointerCancel: release, onLostPointerCapture: release };

  return dpad ? (
    <div className="mobile-move mobile-dpad" role="group" aria-label="Directional pad">
      {directions.map(({ label, symbol, x, y }) => (
        <button
          key={label}
          className="px-panel-dark"
          aria-label={`Move ${label.toLowerCase()}`}
          onPointerDown={(e) => {
            if (start(e)) Object.assign(touchInput, { x: x * 0.85, y: y * 0.85, active: true });
          }}
          onKeyDown={(e) => {
            if (e.key !== ' ' && e.key !== 'Enter') return;
            e.preventDefault();
            Object.assign(touchInput, { x: x * 0.85, y: y * 0.85, active: true });
          }}
          onKeyUp={(e) => (e.key === ' ' || e.key === 'Enter') && end()}
          onBlur={end}
          {...releaseEvents}
        >
          {symbol}
        </button>
      ))}
    </div>
  ) : (
    <div
      className="mobile-move mobile-stick"
      role="group"
      aria-label="Movement joystick"
      onPointerDown={(e) => { if (start(e)) move(e); }}
      onPointerMove={move}
      {...releaseEvents}
    >
      <div className="mobile-knob" style={{ translate: `calc(-50% + ${knob.x}px) calc(-50% + ${knob.y}px)` }} />
    </div>
  );
}

export function TouchControls({ toolsOpen }: { toolsOpen: boolean }) {
  const prompt = useStore((s) => s.prompt);
  const driver = useStore((s) => s.driverVehicle);
  const passenger = useStore((s) => s.passenger);
  const blocked = useStore((s) => s.interactionBlocked);
  const dpad = useStore((s) => s.settings.touchDpad);
  const overlay = useStore((s) => !!s.panel || s.escMenu || s.bigMap || s.chatFocused);
  if (overlay || toolsOpen) return null;

  return (
    <>
      {!passenger && <Movement key={String(dpad)} dpad={dpad} />}
      <div className="mobile-actions">
        {driver && <button className="px-btn alt" onClick={() => bus.emit('honk')}>{driver === 'cycle' ? 'Bell' : 'Horn'}</button>}
        {prompt && <button className="px-btn gold" disabled={blocked} onClick={() => bus.emit('interact')}>{prompt}</button>}
      </div>
    </>
  );
}
