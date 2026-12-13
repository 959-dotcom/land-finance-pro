import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { copyAuthCookies, type SessionCookie } from "../authCookies";
import { landAccessDecision, type LandProfileState } from "../landPaths";
import { landUserId, readLandProfile, type LandAuthClient, type LandProfileClient } from "../landSession";
import { LAND_SCHEMA, LAND_SUPABASE_URL, landAnonKey, landAuthConfigured } from "./land";

const CACHE_HEADERS = ["cache-control", "expires", "pragma"];

function redirectTo(request: NextRequest, pathname: string, state: { response: NextResponse; jar: Map<string, SessionCookie> }) {
  const url = request.nextUrl.clone();
  url.pathname = pathname;
  url.search = "";
  const response = NextResponse.redirect(url);
  copyAuthCookies([...state.jar.values()], (cookie) => {
    response.cookies.set(cookie.name, cookie.value, cookie.options);
  });
  for (const header of CACHE_HEADERS) {
    const value = state.response.headers.get(header);
    if (value) response.headers.set(header, value);
  }
  return response;
}

function bindCookies(request: NextRequest, state: { response: NextResponse; jar: Map<string, SessionCookie> }) {
  return {
    getAll() {
      return request.cookies.getAll();
    },
    setAll(cookiesToSet: SessionCookie[], headers?: Record<string, string>) {
      cookiesToSet.forEach((cookie) => {
        request.cookies.set(cookie.name, cookie.value);
        state.jar.set(cookie.name, cookie);
      });
      const next = NextResponse.next({ request });
      copyAuthCookies([...state.jar.values()], (cookie) => {
        next.cookies.set(cookie.name, cookie.value, cookie.options);
      });
      if (headers) {
        for (const [key, value] of Object.entries(headers)) next.headers.set(key, value);
      }
      state.response = next;
    },
  };
}

export async function updateSession(request: NextRequest) {
  const path = request.nextUrl.pathname;
  // เส้นนี้ออกจากระบบเอง ห้ามต่ออายุคุกกี้ sb ไม่เช่นนั้นเซสชัน Hub ถูกเขียนกลับ
  if (path === "/auth/logout") return NextResponse.next({ request });

  const state = { response: NextResponse.next({ request }), jar: new Map<string, SessionCookie>() };
  const preview = request.nextUrl.searchParams.get("preview") === "1";

  let signedIn = false;
  let profile: LandProfileState = "missing";

  if (landAuthConfigured()) {
    const land = createServerClient(LAND_SUPABASE_URL, landAnonKey(), {
      db: { schema: LAND_SCHEMA },
      cookies: bindCookies(request, state),
    });
    const userId = await landUserId(land as unknown as LandAuthClient);
    signedIn = Boolean(userId);
    if (userId) {
      try {
        profile = await readLandProfile(land as unknown as LandProfileClient, userId);
      } catch (error) {
        console.error("land.profiles lookup failed", error instanceof Error ? error.message : error);
        profile = "error";
      }
    }
  }

  const decision = landAccessDecision({ pathname: path, signedIn, profile, preview });
  if (!decision.allow) return redirectTo(request, decision.redirectTo, state);
  return state.response;
}
