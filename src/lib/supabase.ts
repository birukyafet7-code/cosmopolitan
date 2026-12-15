import {createClient, type SupabaseClient} from '@supabase/supabase-js';

const env =
  typeof import.meta !== 'undefined'
    ? (import.meta as unknown as {env?: Record<string, string | undefined>}).env
    : undefined;

const supabaseUrl = (env?.VITE_SUPABASE_URL || '').trim();
const supabaseAnonKey = (env?.VITE_SUPABASE_ANON_KEY || '').trim();

export const isSupabaseClientConfigured = Boolean(supabaseUrl && supabaseAnonKey);

export const supabase: SupabaseClient = createClient(
  supabaseUrl || 'https://placeholder.supabase.co',
  supabaseAnonKey || 'placeholder-anon-key',
  {
    auth: {
      persistSession: typeof window !== 'undefined',
      autoRefreshToken: typeof window !== 'undefined',
      detectSessionInUrl: false,
    },
  },
);
