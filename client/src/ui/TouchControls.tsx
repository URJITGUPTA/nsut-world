import { useEffect, useRef, useState } from 'react';
import { bus, touchInput } from '../state/bus';
import { useStore } from '../state/store';

/** Virtual joystick + action button, shown on touch devices only. */
export function TouchControls() {
  const prompt = useStore((s) => s.prompt);
  const [touch, setTouch] = useState(false);
  const base = useRef<HTMLDivElement>(null);
  const [knob, setKnob] = useState({ x: 0, y: 0 });

  useEffect(() => {
    setTouch(matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window);
  }, []);

  if (!touch) return null;

  const R = 44;
  const move = (e: React.PointerEvent) => {
    const r = base.current!.getBoundingClientRect();
    let dx = e.clientX - (r.left + r.width / 2),
      dy = e.clientY - (r.top + r.height / 2);
    const d = Math.hypot(dx, dy);
    if (d > R) (dx = (dx / d) * R), (dy = (dy / d) * R);
    setKnob({ x: dx, y: dy });
    touchInput.x = dx / R;
    touchInput.y = dy / R;
    touchInput.active = true;
  };
  const end = () => {
    setKnob({ x: 0, y: 0 });
    touchInput.x = touchInput.y = 0;
    touchInput.active = false;
  };

  return (
    <>
      <div
        ref={base}
        className="pointer-events-auto absolute bottom-24 left-6 z-20 h-28 w-28 rounded-full bg-ink-900/40 ring-4 ring-ink-800/70"
        style={{ touchAction: 'none' }}
        onPointerDown={(e) => {
          (e.target as HTMLElement).setPointerCapture(e.pointerId);
          move(e);
        }}
        onPointerMove={(e) => touchInput.active && move(e)}
        onPointerUp={end}
        onPointerCancel={end}
      >
        <div className="absolute left-1/2 top-1/2 h-12 w-12 -translate-x-1/2 -translate-y-1/2 rounded-full bg-cream-100/80 ring-4 ring-ink-800" style={{ transform: `translate(calc(-50% + ${knob.x}px), calc(-50% + ${knob.y}px))` }} />
      </div>
      <button
        className="px-btn gold pointer-events-auto absolute bottom-28 right-6 z-20 h-16 w-16 rounded-none p-0 text-lg"
        style={{ opacity: prompt ? 1 : 0.45, touchAction: 'none' }}
        onPointerDown={(e) => {
          e.preventDefault();
          bus.emit('interact');
        }}
        aria-label={prompt ?? 'Interact'}
      >
        E
      </button>
    </>
  );
}
