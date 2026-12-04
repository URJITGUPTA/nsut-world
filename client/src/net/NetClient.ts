import { io, type Socket } from 'socket.io-client';
import type { ClientToServer, JoinRequest, JoinResponse, ServerToClient } from '@nsut/shared';
import { store, toast } from '../state/store';
import { getAccessToken } from './auth';

type Sock = Socket<ServerToClient, ClientToServer>;

const TOKEN_KEY = 'nsutworld.session';

/**
 * Socket.IO wrapper. Handles initial join, automatic reconnection (re-joins
 * with the session token so the server restores the same player within its
 * grace window) and exposes the raw socket for event wiring.
 */
export class NetClient {
  readonly socket: Sock;
  private joined = false;
  onJoined: ((res: JoinResponse, resumed: boolean) => void) | null = null;

  constructor() {
    const url = import.meta.env.VITE_SERVER_URL || undefined;
    this.socket = io(url, { autoConnect: false, transports: ['polling', 'websocket'], reconnectionDelay: 600, reconnectionDelayMax: 4000 });
    this.socket.on('connect', () => this.join());
    this.socket.on('campusPlayers', (campusPlayers) => {
      store.set((s) => ({
        campusPlayers,
        followedFlag: campusPlayers.some((p) => p.id === s.followedFlag && p.flag) ? s.followedFlag : null,
      }));
    });
    this.socket.on('disconnect', (reason) => {
      if (reason === 'io client disconnect') return;
      store.set({ connection: 'reconnecting' });
    });
    this.socket.io.on('reconnect_attempt', () => store.set({ connection: 'reconnecting' }));
    this.socket.on('connect_error', (err) => {
      if (!this.joined) store.set({ connection: 'error', connError: `Cannot reach the campus server (${err.message}).` });
    });
  }

  connect() {
    store.set({ connection: 'connecting', connError: null });
    this.socket.connect();
  }

  private async join() {
    const { profile } = store.get();
    let token: string | undefined;
    try {
      token = sessionStorage.getItem(TOKEN_KEY) ?? undefined;
    } catch {
      /* ignore */
    }
    const campus = new URLSearchParams(location.search).get('campus') ?? undefined;
    const req: JoinRequest = { name: profile.name, avatar: profile.avatar, token, accessToken: await getAccessToken(), campus };
    this.socket.timeout(8000).emit('join', req, (err: Error | null, res: JoinResponse) => {
      if (err || !res?.ok) {
        store.set({ connection: 'error', connError: res?.error ?? 'The server did not respond.' });
        return;
      }
      const resumed = this.joined;
      this.joined = true;
      try {
        if (res.token) sessionStorage.setItem(TOKEN_KEY, res.token);
      } catch {
        /* ignore */
      }
      store.set({ connection: 'connected', selfId: res.selfId!, instance: res.instance!, online: res.online ?? 1 });
      if (resumed) toast('Reconnected to campus.');
      this.onJoined?.(res, resumed);
    });
  }

  disconnect() {
    this.joined = false;
    this.socket.disconnect();
    try {
      sessionStorage.removeItem(TOKEN_KEY);
    } catch {
      /* ignore */
    }
    store.set({ connection: 'idle' });
  }
}
