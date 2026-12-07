import { io, type Socket } from 'socket.io-client';
import type { ClientToServer, JoinRequest, JoinResponse, SavedProgress, ServerToClient } from '@nsut/shared';
import { bus } from '../state/bus';
import { store, toast } from '../state/store';
import { getJoinIdentity, mergeProgress, readProgress, remoteProgress } from './auth';

type Sock = Socket<ServerToClient, ClientToServer>;

const PROGRESS_KEY = 'nsutworld.progress.v1';
const TOKEN_KEY = 'nsutworld.session';

/**
 * Socket.IO wrapper. Handles initial join, automatic reconnection (re-joins
 * with the session token so the server restores the same player within its
 * grace window) and exposes the raw socket for event wiring.
 */
export class NetClient {
  readonly socket: Sock;
  private joined = false;
  private progressKey = PROGRESS_KEY;
  private profileId?: string;
  private sync = Promise.resolve();
  onJoined: ((res: JoinResponse, resumed: boolean) => void) | null = null;

  constructor() {
    const url = import.meta.env.VITE_SERVER_URL || undefined;
    this.socket = io(url, { autoConnect: false, transports: ['polling', 'websocket'], reconnectionDelay: 600, reconnectionDelayMax: 4000 });
    this.socket.on('connect', () => this.join());
    this.socket.on('progress', (progress) => this.saveProgress(progress));
    this.socket.on('campusPlayers', (campusPlayers) => {
      const self = campusPlayers.find((p) => p.id === store.get().selfId);
      if (self) store.set({ campusPlayers, followedFlag: self.followingFlag ?? null });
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
    const { accessToken, profileId } = await getJoinIdentity();
    this.progressKey = `${PROGRESS_KEY}.${profileId ?? 'guest'}`;
    this.profileId = profileId;
    const local = this.loadProgress();
    const remote = profileId ? await remoteProgress(profileId).catch(() => undefined) : undefined;
    const progress = local ? mergeProgress(local, remote) : remote;
    const req: JoinRequest = { name: profile.name, avatar: profile.avatar, token, accessToken, campus, progress, snapshotDeltas: true };
    this.socket.timeout(8000).emit('join', req, (err: Error | null, res: JoinResponse) => {
      if (err || !res?.ok) {
        store.set({ connection: 'error', connError: res?.error ?? 'The server did not respond.' });
        return;
      }
      const resumed = this.joined;
      this.joined = true;
      if (res.progress) this.saveProgress(res.progress);
      try {
        if (res.token) sessionStorage.setItem(TOKEN_KEY, res.token);
      } catch {
        /* ignore */
      }
      store.set({ connection: 'connected', selfId: res.selfId!, instance: res.instance!, online: res.online ?? 1 });
      if (resumed) toast('Reconnected to campus.');
      this.onJoined?.(res, resumed);
      bus.emit('joined');
    });
  }

  followMeetFlag(host: string | null, done?: () => void) {
    this.socket.timeout(5000).emit('followMeetFlag', host, (err, ok) => {
      if (err || !ok) return toast('Could not update the meetup. Try again.');
      done?.();
    });
  }

  private loadProgress(): SavedProgress | undefined {
    try {
      return readProgress(JSON.parse(localStorage.getItem(this.progressKey) ?? 'null'));
    } catch {
      return undefined;
    }
  }

  private saveProgress(progress: SavedProgress) {
    const previous = this.loadProgress();
    progress = mergeProgress(progress, previous);
    if (JSON.stringify(previous) === JSON.stringify(progress)) return;
    const profile = this.profileId;
    if (profile) this.sync = this.sync.then(() => remoteProgress(profile, progress)).then(() => undefined, () => undefined);
    try {
      localStorage.setItem(this.progressKey, JSON.stringify(progress));
    } catch {
      // Playing remains possible with browser storage disabled.
    }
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
