import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { sanitizeAvatar, type AvatarConfig } from '@nsut/shared';

/**
 * Optional Supabase integration. With VITE_SUPABASE_URL and
 * VITE_SUPABASE_ANON_KEY set, players get an anonymous Supabase session and
 * their profile (name + avatar) is persisted in the `profiles` table
 * (see supabase/schema.sql). Without them, profiles live in localStorage.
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

export async function getAccessToken(): Promise<string | undefined> {
  const s = await ensureSession();
  return s?.access_token;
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
