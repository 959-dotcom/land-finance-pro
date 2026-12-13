import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { copyAuthCookies, sessionCookiesIssued, type SessionCookie } from "@/lib/authCookies";
import { asUuid } from "@/lib/landProfile";
import {
  REGISTER_COPY,
  asRegisterRecord,
  createAttemptGate,
  registerLandMember,
  rejectRegisterEnvelope,
  validateLandRegistration,
  type RegisterFailure,
} from "@/lib/registerMember";
import { LAND_SCHEMA, LAND_SUPABASE_URL, landAnonKey } from "@/lib/supabase/land";

const globalGate = createAttemptGate(60, 60_000);
const ipGate = createAttemptGate(10, 15 * 60_000);
const phoneGate = createAttemptGate(5, 60 * 60_000);
const codeGate = createAttemptGate(30, 10 * 60_000);

function serviceRoleKey() {
  return (process.env.SUPABASE_SERVICE_ROLE_KEY || "").replace(/\s+/g, "");
}

function jsonFailure(result: RegisterFailure) {
  const response = NextResponse.json({ ok: false, error: result.error, code: result.code }, { status: result.status });
  response.headers.set("cache-control", "no-store");
  return response;
}

function clientKey(request: NextRequest) {
  const forwarded = request.headers.get("x-forwarded-for");
  const raw = forwarded?.split(",")[0]?.trim() || request.headers.get("x-real-ip")?.trim() || "unknown";
  return raw.slice(0, 80);
}

function publicHost(request: NextRequest) {
  const forwarded = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  return forwarded || request.headers.get("host") || request.nextUrl.host;
}

export function GET() {
  return jsonFailure({ ok: false, status: 405, error: REGISTER_COPY.generic, code: "generic" });
}

export async function POST(request: NextRequest) {
  const ipAllowed = globalGate.allow("all") && ipGate.allow(clientKey(request));
  let body = "";
  try {
    body = await request.text();
  } catch {
    return jsonFailure({ ok: false, status: 400, error: REGISTER_COPY.generic, code: "generic" });
  }

  const envelope = rejectRegisterEnvelope({
    origin: request.headers.get("origin"),
    host: publicHost(request),
    contentType: request.headers.get("content-type"),
    secFetchSite: request.headers.get("sec-fetch-site"),
    body,
    ipAllowed,
  });
  if (!envelope.ok) return jsonFailure(envelope);

  const record = asRegisterRecord(envelope.json);
  if (!record) return jsonFailure({ ok: false, status: 400, error: REGISTER_COPY.generic, code: "generic" });

  const checked = validateLandRegistration({
    fullName: record.fullName,
    phone: record.phone,
    password: record.password,
    confirm: record.confirm,
    ref: record.ref,
  });
  if (!checked.ok) return jsonFailure(checked);

  const key = serviceRoleKey();
  const anonKey = landAnonKey();
  if (!key || !anonKey) {
    return jsonFailure({ ok: false, status: 503, error: REGISTER_COPY.unavailable, code: "unavailable" });
  }

  const admin = createClient(LAND_SUPABASE_URL, key, {
    auth: { autoRefreshToken: false, persistSession: false },
    db: { schema: LAND_SCHEMA },
  });

  let success: NextResponse | null = null;
  try {
    const result = await registerLandMember({
      input: {
        fullName: record.fullName,
        phone: record.phone,
        password: record.password,
        confirm: record.confirm,
        ref: record.ref,
      },
      phoneGate,
      codeGate,
      lookupInviter: async (code) => {
        const { data, error } = await admin.from("profiles").select("id").eq("invite_code", code).maybeSingle();
        if (error) return "unavailable";
        const id = asUuid(data?.id);
        return id ? { id } : "missing";
      },
      phoneTaken: async (phone) => {
        const { data, error } = await admin.from("profiles").select("id").eq("phone", phone).maybeSingle();
        if (error) return "unavailable";
        return data ? "yes" : "no";
      },
      createUser: async (attributes) => {
        // email_confirm เพราะโดเมนสังเคราะห์ไม่มีกล่องจดหมาย และ public sign-up กำลังถูกปิด
        // user_metadata ลง raw_user_meta_data ให้ทริกเกอร์ on_auth_user_created_land เห็น account_kind
        const { data, error } = await admin.auth.admin.createUser(attributes);
        if (error || !data.user?.id) return { error: error ?? { message: "missing user" } };
        return { id: data.user.id };
      },
      readProfile: async (id) => {
        const { data, error } = await admin.from("profiles").select("id").eq("id", id).maybeSingle();
        if (error) return "unavailable";
        return data ? "found" : "missing";
      },
      insertProfile: async (row) => {
        console.error("land.profiles insert after auth trigger", row.id);
        const { error } = await admin.from("profiles").insert(row);
        if (!error) return "ok";
        return { error: { message: error.message, code: error.code, details: error.details || undefined } };
      },
      deleteUser: async (id) => {
        const { error } = await admin.auth.admin.deleteUser(id);
        return !error;
      },
      signIn: async (email, password) => {
        const pending = NextResponse.json({ ok: true });
        pending.headers.set("cache-control", "no-store");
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
                pending.cookies.set(cookie.name, cookie.value, cookie.options);
              });
              for (const [header, value] of Object.entries(headers ?? {})) pending.headers.set(header, value);
            },
          },
        });
        const signed = await supabase.auth.signInWithPassword({ email, password });
        if (signed.error || !signed.data.session) return { message: signed.error?.message };
        copyAuthCookies(issued, (cookie) => {
          pending.cookies.set(cookie.name, cookie.value, cookie.options);
        });
        if (!sessionCookiesIssued(issued)) return { message: "" };
        success = pending;
        return "ok";
      },
    });
    if (!result.ok) return jsonFailure(result);
  } catch (error) {
    console.error("land register failed", error instanceof Error ? error.message : "error");
    return jsonFailure({ ok: false, status: 500, error: REGISTER_COPY.generic, code: "generic" });
  }

  if (!success) {
    return jsonFailure({ ok: false, status: 502, error: REGISTER_COPY.session, code: "session" });
  }
  return success;
}
