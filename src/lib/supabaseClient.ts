import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() ?? '';
const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() ?? '';

/**
 * Safety guard ensuring a Supabase service_role or secret key is never accidentally
 * bundled or used in client-side browser code.
 */
export function isForbiddenServiceKey(key: string): boolean {
  const trimmed = key.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('sb_secret_')) return true;
  const parts = trimmed.split('.');
  if (parts.length === 3) {
    try {
      const normalized = parts[1].replace(/-/g, '+').replace(/_/g, '/');
      const padded = normalized.padEnd(normalized.length + ((4 - (normalized.length % 4)) % 4), '=');
      const decoded = atob(padded);
      const payload = JSON.parse(decoded) as { role?: string };
      if (payload.role === 'service_role') return true;
    } catch {
      // Non-JWT anon/publishable key or malformed token; ignore decode failure
    }
  }
  return false;
}

export const supabaseConfigError: string | null = isForbiddenServiceKey(supabaseAnonKey)
  ? 'Security error: VITE_SUPABASE_ANON_KEY appears to be a Supabase service_role or secret key. Replace it with the public anon key.'
  : null;

export const isSupabaseConfigured = Boolean(
  !supabaseConfigError &&
    supabaseUrl &&
    supabaseAnonKey &&
    supabaseUrl.startsWith('http'),
);

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
      realtime: {
        params: {
          eventsPerSecond: 10,
        },
      },
    })
  : null;
