import { useEffect, useRef, useState } from 'react';
import type { VoicePeer } from '@nsut/shared';
import type { NetClient } from '../net/NetClient';
import { VoiceClient } from '../net/VoiceClient';
import { useStore } from '../state/store';

export function VoiceControls({ net }: { net: NetClient }) {
  const area = useStore((s) => s.area);
  const voice = useRef<VoiceClient | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [starting, setStarting] = useState(false);
  const [talking, setTalking] = useState(false);
  const [peers, setPeers] = useState<VoicePeer[]>([]);
  const [muteListOpen, setMuteListOpen] = useState(false);
  const [muted, setMuted] = useState(new Set<string>());
  const [error, setError] = useState('');

  function release() {
    voice.current?.setTalking(false);
    setTalking(false);
  }

  useEffect(() => {
    const onVisibility = () => { if (document.hidden) release(); };
    window.addEventListener('blur', release);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('blur', release);
      document.removeEventListener('visibilitychange', onVisibility);
      voice.current?.dispose();
      voice.current = null;
    };
  }, []);

  useEffect(() => {
    release();
  }, [area]);

  async function toggle() {
    setError('');
    if (voice.current) {
      voice.current.dispose();
      voice.current = null;
      setEnabled(false);
      setTalking(false);
      setPeers([]);
      setMuted(new Set());
      setMuteListOpen(false);
      return;
    }
    const connection = new VoiceClient(net, (nearby) => {
      setPeers(nearby);
      if (!nearby.length) setTalking(false);
    });
    voice.current = connection;
    setStarting(true);
    try {
      await connection.enable();
      if (voice.current === connection) setEnabled(true);
    } catch (err) {
      if (voice.current !== connection) return;
      voice.current = null;
      setError(err instanceof Error && err.name === 'NotAllowedError' ? 'Allow microphone access in your browser to use voice.' : 'Voice could not start. Check your microphone and browser.');
    } finally {
      setStarting(false);
    }
  }

  function startTalking() {
    if (!enabled || !peers.length) return;
    voice.current?.setTalking(true);
    setTalking(true);
  }

  function toggleMute(id: string) {
    const next = new Set(muted);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    voice.current?.setMuted(id, next.has(id));
    setMuted(next);
  }

  return (
    <div className="px-panel-dark absolute bottom-48 right-3 z-30 max-w-[200px] space-y-1.5 p-2 text-sm text-cream-100 sm:bottom-36">
      <div className="flex flex-wrap gap-1.5">
        <button className="px-btn alt px-2 text-[10px]" disabled={starting} onClick={() => void toggle()}>
          {starting ? 'Requesting mic…' : enabled ? 'Turn voice off' : 'Enable voice'}
        </button>
        {enabled && peers.length > 0 && (
          <button
            className={`px-btn ${talking ? 'gold' : 'alt'} touch-none px-2 text-[10px]`}
            aria-pressed={talking}
            onPointerDown={(event) => {
              if (event.button !== 0) return;
              event.currentTarget.setPointerCapture(event.pointerId);
              startTalking();
            }}
            onPointerUp={release}
            onPointerCancel={release}
            onLostPointerCapture={release}
            onBlur={release}
            onKeyDown={(event) => {
              if (event.key !== ' ' && event.key !== 'Enter') return;
              event.preventDefault();
              event.stopPropagation();
              if (!event.repeat) startTalking();
            }}
            onKeyUp={(event) => {
              if (event.key !== ' ' && event.key !== 'Enter') return;
              event.preventDefault();
              event.stopPropagation();
              release();
            }}
          >
            {talking ? 'Talking…' : 'Hold to talk'}
          </button>
        )}
      </div>
      {enabled && (
        <button className="underline" onClick={() => void voice.current?.testSound().catch(() => setError('Audio is blocked. Check your browser sound settings.'))}>
          Test sound
        </button>
      )}
      {enabled && !peers.length && <p>No voice-enabled players nearby.</p>}
      {enabled && peers.length > 0 && (
        <button className="underline" aria-expanded={muteListOpen} onClick={() => setMuteListOpen(!muteListOpen)}>
          {peers.length} nearby on voice
        </button>
      )}
      {muteListOpen && peers.length > 0 && (
        <ul className="max-h-32 space-y-1 overflow-y-auto">
          {peers.map((peer) => (
            <li key={peer.id} className="flex items-center justify-between gap-2">
              <span className="truncate">{peer.name}</span>
              <button className="underline" onClick={() => toggleMute(peer.id)} aria-label={`${muted.has(peer.id) ? 'Unmute' : 'Mute'} ${peer.name}`}>
                {muted.has(peer.id) ? 'Unmute' : 'Mute'}
              </button>
            </li>
          ))}
        </ul>
      )}
      {error && <p role="status">{error}</p>}
    </div>
  );
}
