/** Land Desk data lives in schema land on the Singapore hub. Air stays on its own project. */
export const LAND_SCHEMA = "land" as const;

/** Singapore hub (ref ugtwqpfqnvbdcgvkftht). Used when the land URL env is unset. */
export const LAND_SUPABASE_FALLBACK_URL = "https://ugtwqpfqnvbdcgvkftht.supabase.co";

function clean(value: string | undefined) {
  return (value || "").replace(/\s+/g, "");
}

/**
 * Public hub URL for the Land client.
 * NEXT_PUBLIC_LAND_SUPABASE_URL overrides the Singapore fallback.
 * Air shop reads NEXT_PUBLIC_SUPABASE_URL from lib/supabase/public.ts.
 */
export function landSupabaseUrl(configured = process.env.NEXT_PUBLIC_LAND_SUPABASE_URL) {
  return clean(configured) || LAND_SUPABASE_FALLBACK_URL;
}

export const LAND_SUPABASE_URL = landSupabaseUrl();

export function landAnonKey() {
  return (
    clean(process.env.NEXT_PUBLIC_LAND_SUPABASE_ANON_KEY) ||
    clean(process.env.NEXT_PUBLIC_LAND_SUPABASE_PUBLISHABLE_KEY)
  );
}

export function landAuthConfigured() {
  return landAnonKey().length > 0;
}
