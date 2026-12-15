import {createClient, type SupabaseClient, type SupportedStorage} from '@supabase/supabase-js';

const env =
  typeof import.meta !== 'undefined'
    ? (import.meta as unknown as {env?: Record<string, string | undefined>}).env
    : undefined;

const supabaseUrl = (env?.VITE_SUPABASE_URL || '').trim();
const supabaseAnonKey = (env?.VITE_SUPABASE_ANON_KEY || '').trim();

export const isSupabaseClientConfigured = Boolean(supabaseUrl && supabaseAnonKey);

const memoryFallbackStore = new Map<string, string>();
let lastNormalizedToken = '';

/**
 * Resilient storage adapter:
 * - Falls back cleanly to in-memory storage if localStorage is blocked in embedded WebViews/Safari ITP.
 * - Normalizes client-side expires_at when a fresh access_token is written under local device clock skew,
 *   preventing GoTrueClient from prematurely treating a newly issued session as expired seconds after login.
 */
function normalizeSessionClockSkew(key: string, rawValue: string): string {
  if (!key.endsWith('-auth-token')) return rawValue;
  try {
    const parsed = JSON.parse(rawValue) as Record<string, unknown>;
    const accessToken = typeof parsed?.access_token === 'string' ? parsed.access_token : '';
    const expiresIn = typeof parsed?.expires_in === 'number' ? parsed.expires_in : 0;
    const expiresAt = typeof parsed?.expires_at === 'number' ? parsed.expires_at : 0;

    if (accessToken && expiresIn > 0 && expiresAt > 0 && accessToken !== lastNormalizedToken) {
      const nowSec = Math.floor(Date.now() / 1000);
      if (expiresAt - nowSec < Math.min(300, Math.floor(expiresIn / 2))) {
        parsed.expires_at = nowSec + expiresIn;
        lastNormalizedToken = accessToken;
        return JSON.stringify(parsed);
      }
      lastNormalizedToken = accessToken;
    }
  } catch {
    // Non-JSON auth payload (e.g. PKCE verifier); store untouched
  }
  return rawValue;
}

const resilientAuthStorage: SupportedStorage | undefined =
  typeof window !== 'undefined'
    ? {
        getItem(key: string): string | null {
          try {
            const val = window.localStorage.getItem(key);
            if (val !== null) return val;
          } catch {
            // Fall through to memory store
          }
          return memoryFallbackStore.get(key) ?? null;
        },
        setItem(key: string, value: string): void {
          const normalized = normalizeSessionClockSkew(key, value);
          memoryFallbackStore.set(key, normalized);
          try {
            window.localStorage.setItem(key, normalized);
          } catch {
            // Memory fallback keeps session alive for this session
          }
        },
        removeItem(key: string): void {
          memoryFallbackStore.delete(key);
          try {
            window.localStorage.removeItem(key);
          } catch {
            // Ignore storage errors
          }
        },
      }
    : undefined;

export const supabase: SupabaseClient = createClient(
  supabaseUrl || 'https://placeholder.supabase.co',
  supabaseAnonKey || 'placeholder-anon-key',
  {
    auth: {
      persistSession: typeof window !== 'undefined',
      autoRefreshToken: typeof window !== 'undefined',
      detectSessionInUrl: false,
      ...(resilientAuthStorage ? {storage: resilientAuthStorage} : {}),
    },
  },
);
