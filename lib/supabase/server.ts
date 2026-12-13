import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { LAND_SCHEMA, LAND_SUPABASE_URL, landAnonKey } from "./land";

/** Land Desk session. Tables resolve in schema land on the hub project. */
export async function createLandClient() {
  const cookieStore = await cookies();

  return createServerClient(LAND_SUPABASE_URL, landAnonKey(), {
    db: { schema: LAND_SCHEMA },
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
        } catch {
          // Called from a Server Component. The proxy refreshes the session.
        }
      },
    },
  });
}

/** Same Land Desk server client. */
export async function createClient() {
  return createLandClient();
}
