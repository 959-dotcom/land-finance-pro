import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { expiredAuthCookieHeaders, isSupabaseAuthCookie } from "@/lib/authCookies";
import { LAND_SCHEMA, LAND_SUPABASE_URL, landAnonKey } from "@/lib/supabase/land";

function requestIsSecure(request: NextRequest) {
  const host = request.nextUrl.hostname;
  if (host === "db357.com" || host.endsWith(".db357.com")) return true;
  return request.nextUrl.protocol === "https:";
}

async function endSession(request: NextRequest) {
  const login = new URL("/login", request.url);
  const response = NextResponse.redirect(login, 303);
  response.headers.set("cache-control", "private, no-cache, no-store, must-revalidate, max-age=0");
  response.headers.set("pragma", "no-cache");

  const names = new Set(
    request.cookies
      .getAll()
      .map((cookie) => cookie.name)
      .filter((name) => isSupabaseAuthCookie(name)),
  );

  const anonKey = landAnonKey();
  if (anonKey) {
    try {
      const supabase = createServerClient(LAND_SUPABASE_URL, anonKey, {
        db: { schema: LAND_SCHEMA },
        cookies: {
          getAll() {
            return request.cookies.getAll();
          },
          setAll(cookiesToSet) {
            // ไม่เขียนผ่าน response.cookies เพราะ Next เก็บได้ชื่อละก้อน
            // หัวข้อหมดอายุทั้งสองสโคปถูกต่อท้ายหลัง signOut
            for (const cookie of cookiesToSet) {
              if (isSupabaseAuthCookie(cookie.name)) names.add(cookie.name);
            }
          },
        },
      });
      const { error } = await supabase.auth.signOut();
      if (error) console.error("land auth signOut failed", error.message);
    } catch (error) {
      console.error("land auth signOut failed", error instanceof Error ? error.message : error);
    }
  }

  for (const header of expiredAuthCookieHeaders([...names], { secure: requestIsSecure(request) })) {
    response.headers.append("Set-Cookie", header);
  }
  return response;
}

export function GET(request: NextRequest) {
  return endSession(request);
}

export function POST(request: NextRequest) {
  return endSession(request);
}
