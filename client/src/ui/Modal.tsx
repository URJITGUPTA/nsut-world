import { useEffect, type ReactNode } from 'react';

export function Modal({ title, onClose, children, wide = false }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);
  return (
    <div className="pointer-events-auto fixed inset-0 z-50 grid place-items-center bg-ink-900/60 p-4" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`px-panel w-full ${wide ? 'max-w-lg' : 'max-w-md'} max-h-[85vh] overflow-hidden`} role="dialog" aria-label={title}>
        <div className="flex items-center justify-between bg-maroon-700 px-4 py-2 text-cream-50">
          <h2 className="font-display text-sm uppercase tracking-wider">{title}</h2>
          <button className="font-display text-sm leading-none hover:text-mustard-400" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>
        <div className="scroll-thin max-h-[calc(85vh-44px)] overflow-y-auto p-4">{children}</div>
      </div>
    </div>
  );
}
