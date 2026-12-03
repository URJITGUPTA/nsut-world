import { createClient, type SupabaseClient } from '@supabase/supabase-js';

/**
 * Optional Supabase verification. When SUPABASE_URL and
 * SUPABASE_SERVICE_ROLE_KEY are set, a client's access token is verified and
 * the user id attached to the player. Without them the server runs in guest
 * mode (anyone can join with a display name).
 */
let client: SupabaseClient | null = null;
const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (url && key) client = createClient(url, key, { auth: { persistSession: false } });

export const authMode = client ? 'supabase' : 'guest';
export const requireAuth = process.env.REQUIRE_AUTH === '1' && !!client;

export async function verifyAccessToken(token: string | undefined): Promise<string | null> {
  if (!client || !token) return null;
  try {
    const { data, error } = await client.auth.getUser(token);
    if (error || !data.user) return null;
    return data.user.id;
  } catch {
    return null;
  }
}
