import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { copyAuthCookies, sessionCookiesIssued, type SessionCookie } from "@/lib/authCookies";
import { accountStop, handoffStopPage, isLandSupabaseUrl, type HandoffStop } from "@/lib/handoffPage";
import { consumeHandoffJti, readHandoffSecret, verifyLandHandoff } from "@/lib/hubHandoff";
import { findAuthUserByEmail, recoveryHashForExistingUser } from "@/lib/landAccount";
import { LAND_SCHEMA, LAND_SUPABASE_URL, landAnonKey } from "@/lib/supabase/land";

const STATUS: Record<HandoffStop, number> = {
  direct: 200,
  invalid: 401,
  missing: 404,
  ambiguous: 409,
  unavailable: 503,
  session: 502,
};

function stop(reason: HandoffStop) {
  return new NextResponse(handoffStopPage(reason), {
    status: STATUS[reason],
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
      "referrer-policy": "no-referrer",
      "x-robots-tag": "noindex",
    },
  });
}

function serviceRoleKey() {
  return (process.env.SUPABASE_SERVICE_ROLE_KEY || "").replace(/\s+/g, "");
}

export function GET() {
  return stop("direct");
}

export async function POST(request: NextRequest) {
  const secret = readHandoffSecret();
  if (!secret) return stop("unavailable");

  let token = "";
  try {
    const form = await request.formData();
    const value = form.get("token");
    token = typeof value === "string" ? value : "";
  } catch {
    return stop("invalid");
  }

  const claims = verifyLandHandoff(token, secret);
  if (!claims) return stop("invalid");
  if (!isLandSupabaseUrl(LAND_SUPABASE_URL)) return stop("unavailable");

  const key = serviceRoleKey();
  const anonKey = landAnonKey();
  if (!key || !anonKey) return stop("unavailable");
  if (!consumeHandoffJti(claims.jti, claims.exp)) return stop("invalid");

  const found = await findAuthUserByEmail({
    supabaseUrl: LAND_SUPABASE_URL,
    serviceRoleKey: key,
    email: claims.email,
  });
  if (found.status !== "found") return stop(accountStop(found.status));

  const admin = createClient(LAND_SUPABASE_URL, key, {
    auth: { autoRefreshToken: false, persistSession: false },
    db: { schema: LAND_SCHEMA },
  });
  const link = await recoveryHashForExistingUser({
    expectedUserId: found.id,
    email: found.email,
    generate: async (email) => {
      const result = await admin.auth.admin.generateLink({ type: "recovery", email });
      const tokenHash = result.data?.properties?.hashed_token;
      const userId = result.data?.user?.id;
      if (result.error || !tokenHash || !userId) {
        return { error: result.error && isMissingUser(result.error) ? "missing" : "unavailable" };
      }
      return { userId, tokenHash };
    },
  });
  if (link.status === "missing") return stop("missing");
  if (link.status !== "ok") return stop("session");

  const response = NextResponse.redirect(new URL("/dashboard", request.url), 303);
  response.headers.set("referrer-policy", "no-referrer");
  const issued: SessionCookie[] = [];
  const supabase = createServerClient(LAND_SUPABASE_URL, anonKey, {
    db: { schema: LAND_SCHEMA },
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        issued.splice(0, issued.length, ...cookiesToSet);
        copyAuthCookies(cookiesToSet, (cookie) => {
          response.cookies.set(cookie.name, cookie.value, cookie.options);
        });
        for (const [key, value] of Object.entries(headers ?? {})) response.headers.set(key, value);
      },
    },
  });
  // แฮช recovery เปิดเซสชันของบัญชีเดิม โดยไม่ตั้งรหัสผ่านใหม่
  const verified = await supabase.auth.verifyOtp({ type: "recovery", token_hash: link.tokenHash });
  if (verified.error || !verified.data.session) return stop("session");
  // ใส่คุกกี้ชุดล่าสุดลง 303 อีกครั้ง กันชุดที่ถูกเขียนระหว่างทางหายจากคำตอบ
  copyAuthCookies(issued, (cookie) => {
    response.cookies.set(cookie.name, cookie.value, cookie.options);
  });
  if (!sessionCookiesIssued(issued)) return stop("session");
  return response;
}

function isMissingUser(error: { message?: string; status?: number; code?: string }): boolean {
  const message = (error.message || "").toLowerCase();
  const code = (error.code || "").toLowerCase();
  return error.status === 404 || code.includes("user_not_found") || message.includes("not found");
}
