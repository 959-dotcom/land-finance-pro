import { createBrowserClient } from "@supabase/ssr";
import { LAND_SCHEMA, LAND_SUPABASE_URL, landAnonKey } from "./land";

/** Land Desk session. Tables resolve in schema land on the hub project. */
export function createLandClient() {
  return createBrowserClient(LAND_SUPABASE_URL, landAnonKey(), {
    db: { schema: LAND_SCHEMA },
  });
}

/** Same Land Desk browser client. */
export function createClient() {
  return createLandClient();
}
