import { createClient, SupabaseClient } from "@supabase/supabase-js";

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const SUPABASE_JWT_SECRET = process.env.SUPABASE_JWT_SECRET;

let client: SupabaseClient | null = null;

/**
 * Admin (service-role) Supabase client used by the Next.js API routes.
 * It bypasses RLS, so all row-level ownership checks live in the routes.
 * Environment variables are loaded automatically by Next.js from .env*.
 */
function getSupabase(): SupabaseClient {
  return client ??= createAuthClient();
}

// signIn, signUp e refresh mutano la sessione del client anche senza
// persistenza. Ogni richiesta di autenticazione deve avere il proprio client.
export function createAuthClient(recoveryStorage?: Map<string, string>): SupabaseClient {
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error(
      "Supabase non configurato: imposta SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY nel file .env",
    );
  }
  return createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: {
      persistSession: !!recoveryStorage,
      autoRefreshToken: false,
      detectSessionInUrl: false,
      ...(recoveryStorage && {
        flowType: "pkce",
        storageKey: "recovery",
        storage: {
          getItem: (key: string) => recoveryStorage.get(key) ?? null,
          setItem: (key: string, value: string) => { recoveryStorage.set(key, value); },
          removeItem: (key: string) => { recoveryStorage.delete(key); },
        },
      }),
    },
  });
}

export { getSupabase, SUPABASE_URL, SUPABASE_JWT_SECRET };
