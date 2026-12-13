import { LAND_SCHEMA } from "./supabase/land";
import type { LandProfileState } from "./landPaths";

type ClaimsResult = {
  data: { claims?: { sub?: unknown } } | null;
  error: { message?: string } | null;
};

type UserResult = {
  data: { user: { id?: string } | null };
  error: { message?: string } | null;
};

export type LandAuthClient = {
  auth: {
    getClaims: () => Promise<ClaimsResult>;
    getUser: () => Promise<UserResult>;
  };
};

type ProfileError = { message?: string; code?: string; details?: string; hint?: string };

type ProfileResult = {
  data: { id?: unknown } | null;
  error: ProfileError | null;
};

export type LandProfileClient = {
  schema: (name: string) => {
    from: (table: string) => {
      select: (columns: string) => {
        eq: (column: string, value: string) => {
          maybeSingle: () => PromiseLike<ProfileResult>;
        };
      };
    };
  };
};

export function logLandProfileError(error: ProfileError) {
  console.error("land.profiles lookup failed", {
    message: error.message ?? "",
    code: error.code ?? "",
    details: error.details ?? "",
    hint: error.hint ?? "",
  });
}

/**
 * รหัสผู้ใช้จาก getClaims ก่อน
 * ถ้า getClaims ไม่คืน sub หรือโยนข้อผิดพลาด จึงค่อยถาม getUser
 * เพื่อไม่หมุน refresh token สองครั้งในคำขอเดียวกัน
 */
export async function landUserId(client: LandAuthClient): Promise<string> {
  try {
    const claims = await client.auth.getClaims();
    if (claims.error) console.error("land auth getClaims failed", claims.error.message ?? "");
    const sub = claims.data?.claims?.sub;
    if (typeof sub === "string" && sub) return sub;
  } catch (error) {
    console.error("land auth getClaims failed", error instanceof Error ? error.message : error);
  }

  try {
    const user = await client.auth.getUser();
    if (user.error) console.error("land auth getUser failed", user.error.message ?? "");
    return user.data.user?.id ?? "";
  } catch (error) {
    console.error("land auth getUser failed", error instanceof Error ? error.message : error);
    return "";
  }
}

/** อ่าน land.profiles ด้วย schema land โดยไม่กลืนข้อผิดพลาด */
export async function readLandProfile(client: LandProfileClient, userId: string): Promise<LandProfileState> {
  const result = await client.schema(LAND_SCHEMA).from("profiles").select("id").eq("id", userId).maybeSingle();
  if (result.error) {
    logLandProfileError(result.error);
    return "error";
  }
  return typeof result.data?.id === "string" && result.data.id ? "found" : "missing";
}
