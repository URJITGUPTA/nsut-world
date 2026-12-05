import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { sanitizeAvatar, type AvatarConfig, type SavedProgress } from '@nsut/shared';

/**
 * Optional Supabase integration. With VITE_SUPABASE_URL and
 * VITE_SUPABASE_ANON_KEY set, players get an anonymous Supabase session and
 * their profile (name + avatar) is persisted in the Supabase `profiles` table. Without them, profiles live in localStorage.
 */
const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anon = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const supabase: SupabaseClient | null = url && anon ? createClient(url, anon) : null;
export const authMode = supabase ? 'supabase' : 'guest';

async function ensureSession() {
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  if (data.session) return data.session;
  const { data: signed, error } = await supabase.auth.signInAnonymously();
  if (error) {
    console.warn('[auth] anonymous sign-in failed', error.message);
    return null;
  }
  return signed.session;
}

export async function getJoinIdentity() {
  const s = await ensureSession();
  return { accessToken: s?.access_token, profileId: s?.user.id };
}

export async function loadRemoteProfile(): Promise<{ name: string; avatar: AvatarConfig } | null> {
  const s = await ensureSession();
  if (!supabase || !s) return null;
  const { data, error } = await supabase.from('profiles').select('username, avatar').eq('id', s.user.id).maybeSingle();
  if (error || !data) return null;
  return { name: data.username ?? '', avatar: sanitizeAvatar(data.avatar) };
}

export async function saveRemoteProfile(p: { name: string; avatar: AvatarConfig }) {
  const s = await ensureSession();
  if (!supabase || !s) return;
  const { error } = await supabase.from('profiles').upsert({ id: s.user.id, username: p.name, avatar: p.avatar, updated_at: new Date().toISOString() });
  if (error) console.warn('[auth] profile save failed', error.message);
}

const PROGRESS_FIELD = 'nsut_progress_v1';

export function readProgress(value: unknown): SavedProgress | undefined {
  if (!value || typeof value !== 'object') return;
  const save = value as SavedProgress;
  if (save.version !== 1 || !Number.isInteger(save.stamps) || !Number.isInteger(save.mess) ||
    !Array.isArray(save.discoveries) || !save.discoveries.every((id) => typeof id === 'string')) return;
  return save;
}

export function mergeProgress(save: SavedProgress, previous?: SavedProgress): SavedProgress {
  if (!previous) return save;
  const ranks = ['fountain', 'canteen', 'return', 'complete'];
  let showtime = save.showtime ?? previous.showtime;
  if (previous.showtime?.stage === 'complete' || (previous.showtime && showtime &&
    (previous.showtime.endsAt > showtime.endsAt ||
      (previous.showtime.endsAt === showtime.endsAt && ranks.indexOf(previous.showtime.stage) > ranks.indexOf(showtime.stage))))) {
    showtime = save.showtime?.stage === 'complete' ? save.showtime : previous.showtime;
  }
  return {
    ...save, showtime,
    stamps: Math.max(save.stamps, previous.stamps),
    mess: Math.max(save.mess, previous.mess),
    goal: save.goal || previous.goal,
    ride: save.ride || previous.ride,
    discoveries: [...new Set([...previous.discoveries, ...save.discoveries])].sort(),
  };
}

export async function remoteProgress(profileId: string, save?: SavedProgress) {
  if (!supabase) return;
  const { data, error } = await supabase.auth.getUser();
  if (error || data.user?.id !== profileId) return;
  const previous = readProgress(data.user.user_metadata[PROGRESS_FIELD]);
  if (!save) return previous;
  const merged = mergeProgress(save, previous);
  if (JSON.stringify(previous) === JSON.stringify(merged)) return;
  const updated = await supabase.auth.updateUser({ data: { [PROGRESS_FIELD]: merged } });
  if (updated.error) console.warn('[auth] progress sync failed', updated.error.message);
}
