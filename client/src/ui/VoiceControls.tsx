import { useEffect, useRef, useState } from 'react';
import type { VoicePeer } from '@nsut/shared';
import type { NetClient } from '../net/NetClient';
import { VoiceClient } from '../net/VoiceClient';

export function VoiceControls({ net, compact, onMicLive }: { net: NetClient; compact?: boolean; onMicLive?: (live: boolean) => void }) {
  const voice = useRef<VoiceClient | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [starting, setStarting] = useState(false);
  const [micMuted, setMicMuted] = useState(false);
  const [peers, setPeers] = useState<VoicePeer[]>([]);
  const [muteListOpen, setMuteListOpen] = useState(false);
  const [muted, setMuted] = useState(new Set<string>());
  const [error, setError] = useState('');

  useEffect(() => () => {
    voice.current?.dispose();
    voice.current = null;
  }, []);

  const micLive = enabled && !micMuted && peers.length > 0;
  useEffect(() => onMicLive?.(micLive), [micLive, onMicLive]);

  async function toggle() {
    setError('');
    if (voice.current) {
      voice.current.dispose();
      voice.current = null;
      setEnabled(false);
      setMicMuted(false);
      setPeers([]);
      setMuted(new Set());
      setMuteListOpen(false);
      return;
    }
    const connection = new VoiceClient(net, setPeers);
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

  function toggleMic() {
    voice.current?.setMicMuted(!micMuted);
    setMicMuted(!micMuted);
  }

  function toggleMute(id: string) {
    const next = new Set(muted);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    voice.current?.setMuted(id, next.has(id));
    setMuted(next);
  }

  return (
    <div className={compact ? 'space-y-1.5 text-sm' : 'pointer-events-auto px-panel-dark absolute bottom-48 right-3 z-30 max-w-[200px] space-y-1.5 p-2 text-sm text-cream-100 sm:bottom-36'}>
      <div className="flex flex-wrap gap-1.5">
        <button className="px-btn alt px-2 text-[10px]" disabled={starting} onClick={() => void toggle()}>
          {starting ? 'Requesting mic…' : enabled ? 'Turn voice off' : 'Enable voice'}
        </button>
        {enabled && (
          <button className="px-btn alt px-2 text-[10px]" onClick={toggleMic}>
            {micMuted ? 'Unmute mic' : 'Mute mic'}
          </button>
        )}
      </div>
      {enabled && (
        <button className="underline" onClick={() => void voice.current?.testSound().catch(() => setError('Audio is blocked. Check your browser sound settings.'))}>
          Test sound
        </button>
      )}
      {!enabled && !starting && <p>Your mic opens near other players on voice.</p>}
      {enabled && (
        <p role="status" className={!micMuted && peers.length ? 'text-green-300' : ''}>
          {micMuted ? 'Mic muted' : peers.length ? 'Mic live' : 'Mic paused · nobody nearby on voice'}
        </p>
      )}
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
