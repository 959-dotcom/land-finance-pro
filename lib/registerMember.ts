import { generateInviteCode, landAuthError, landPasswordError, normalizeThaiPhone, phoneAuthError, phoneToAuthEmail } from "@/lib/phoneAuth";

/**
 * สมัครสมาชิกจากลิงก์แนะนำบนเซิร์ฟเวอร์
 * Hub จะปิด public sign-up ดังนั้นต้องสร้างผู้ใช้ด้วย service role
 * แล้วให้ทริกเกอร์ land.handle_land_profile สร้างแถว land.profiles
 */

export const REGISTER_BODY_LIMIT = 4096;

export const REGISTER_COPY = {
  name: "กรอกชื่อ-นามสกุล",
  nameLong: "ชื่อยาวเกินไป",
  passwordLong: "รหัสผ่านยาวเกินไป",
  mismatch: "รหัสผ่านทั้งสองช่องไม่ตรงกัน",
  invalidReferral: "ลิงก์แนะนำไม่ถูกต้อง",
  duplicatePhone: "เบอร์นี้ถูกใช้สมัครแล้ว",
  unavailable: "ยังเชื่อมต่อฐานข้อมูล Land ไม่ได้",
  lookup: "ยังตรวจรหัสแนะนำไม่ได้ ลองอีกครั้ง",
  profile: "สมัครแล้ว แต่ยังบันทึกโปรไฟล์ไม่ได้",
  rate: "ทำรายการถี่เกินไป รอสักครู่แล้วลองใหม่",
  generic: "ทำรายการไม่สำเร็จ",
  session: "สมัครแล้ว แต่ยังเข้าสู่ระบบไม่ได้ ลองเข้าสู่ระบบด้วยเบอร์นี้",
} as const;

const MAX_NAME_LENGTH = 120;
const MAX_PASSWORD_LENGTH = 72;
const INVITE_CODE = /^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{8}$/;

export type RegisterFailureCode =
  | "validation"
  | "invalid_referral"
  | "duplicate_phone"
  | "rate_limited"
  | "unavailable"
  | "profile"
  | "session"
  | "generic";

export type RegisterFailure = {
  ok: false;
  status: number;
  error: string;
  code: RegisterFailureCode;
};

export type RegisterSuccess = {
  ok: true;
  userId: string;
};

export type RegisterResult = RegisterSuccess | RegisterFailure;

export type AttemptGate = {
  allow(key: string): boolean;
};

type AuthLike = {
  message?: string;
  code?: string;
  status?: number;
  details?: string;
};

export type LandMemberCreateAttributes = {
  email: string;
  password: string;
  email_confirm: true;
  user_metadata: {
    account_kind: "land_member";
    phone: string;
    full_name: string;
    invite_code: string;
    referral_code: string;
  };
};

export type ProfileInsert = {
  id: string;
  phone: string;
  full_name: string;
  invite_code: string;
  referred_by: string;
  role: "member";
};

type NormalizedRegistration = {
  fullName: string;
  phone: string;
  email: string;
  password: string;
  referralCode: string;
};

function failure(status: number, code: RegisterFailureCode, error: string): RegisterFailure {
  return { ok: false, status, error, code };
}

/** จำกัดความถี่ในหน่วยความจำของอินสแตนซ์นี้ พอใช้กันยิงซ้ำ ไม่ใช่เพดานทั้งระบบ */
export function createAttemptGate(limit: number, windowMs: number, now: () => number = () => Date.now()): AttemptGate {
  const hits = new Map<string, number[]>();
  return {
    allow(key: string) {
      const time = now();
      const recent = (hits.get(key) ?? []).filter((stamp) => time - stamp < windowMs);
      if (recent.length >= limit) {
        hits.set(key, recent);
        return false;
      }
      recent.push(time);
      hits.set(key, recent);
      if (hits.size > 5000) {
        for (const [name, stamps] of hits) {
          if (stamps.every((stamp) => time - stamp >= windowMs)) hits.delete(name);
        }
      }
      return true;
    },
  };
}

export function landMemberUserAttributes(input: {
  email: string;
  password: string;
  phone: string;
  fullName: string;
  inviteCode: string;
  referralCode: string;
}): LandMemberCreateAttributes {
  return {
    email: input.email,
    password: input.password,
    email_confirm: true,
    user_metadata: {
      account_kind: "land_member",
      phone: input.phone,
      full_name: input.fullName,
      invite_code: input.inviteCode,
      referral_code: input.referralCode,
    },
  };
}

export function classifyProfileInsertError(error: { message?: string; code?: string; details?: string }): "phone" | "id" | "invite" | "other" {
  const message = `${error.message || ""} ${error.details || ""} ${error.code || ""}`.toLowerCase();
  const unique = error.code === "23505" || message.includes("duplicate") || message.includes("unique") || message.includes("23505");
  if (!unique) return "other";
  if (message.includes("phone")) return "phone";
  if (message.includes("invite")) return "invite";
  return "id";
}

function fromAuthError(error: AuthLike | null | undefined, fallback: RegisterFailure): RegisterFailure {
  const text = landAuthError(error);
  if (text === REGISTER_COPY.invalidReferral) return failure(400, "invalid_referral", text);
  if (text === REGISTER_COPY.duplicatePhone) return failure(409, "duplicate_phone", text);
  if (text === REGISTER_COPY.rate) return failure(429, "rate_limited", text);
  if (text.startsWith("รหัสผ่าน")) return failure(400, "validation", text);
  if (text === REGISTER_COPY.generic) return fallback;
  return failure(fallback.status, fallback.code, text);
}

export function validateLandRegistration(input: {
  fullName: unknown;
  phone: unknown;
  password: unknown;
  confirm: unknown;
  ref: unknown;
}): { ok: true; value: NormalizedRegistration } | RegisterFailure {
  const fullName = typeof input.fullName === "string" ? input.fullName.trim() : "";
  if (fullName.length < 2) return failure(400, "validation", REGISTER_COPY.name);
  if (fullName.length > MAX_NAME_LENGTH) return failure(400, "validation", REGISTER_COPY.nameLong);

  const phoneRaw = typeof input.phone === "string" ? input.phone : "";
  const phoneProblem = phoneAuthError(phoneRaw);
  if (phoneProblem) return failure(400, "validation", phoneProblem);
  const phone = normalizeThaiPhone(phoneRaw);
  if (!phone) return failure(400, "validation", "เบอร์โทรศัพท์ไม่ถูกต้อง ใช้รูปแบบ 0891234567");

  const password = typeof input.password === "string" ? input.password : "";
  const passwordProblem = landPasswordError(password);
  if (passwordProblem) return failure(400, "validation", passwordProblem);
  if (password.length > MAX_PASSWORD_LENGTH) return failure(400, "validation", REGISTER_COPY.passwordLong);

  const confirm = typeof input.confirm === "string" ? input.confirm : "";
  if (password !== confirm) return failure(400, "validation", REGISTER_COPY.mismatch);

  const referralCode = typeof input.ref === "string" ? input.ref.trim().toUpperCase() : "";
  if (!INVITE_CODE.test(referralCode)) return failure(400, "invalid_referral", REGISTER_COPY.invalidReferral);

  return {
    ok: true,
    value: {
      fullName,
      phone,
      email: phoneToAuthEmail(phone),
      password,
      referralCode,
    },
  };
}

/** ปฏิเสธคำขอที่ไม่มีทางเป็นฟอร์มสมัคร ก่อนแตะฐานข้อมูล */
export function rejectRegisterEnvelope(input: {
  origin: string | null;
  host: string;
  contentType: string | null;
  secFetchSite: string | null;
  body: string;
  ipAllowed: boolean;
}): { ok: true; json: unknown } | RegisterFailure {
  if (!input.ipAllowed) return failure(429, "rate_limited", REGISTER_COPY.rate);
  if (input.secFetchSite === "cross-site") return failure(403, "generic", REGISTER_COPY.generic);
  if (input.origin) {
    let originHost = "";
    try {
      originHost = new URL(input.origin).host;
    } catch {
      return failure(403, "generic", REGISTER_COPY.generic);
    }
    if (originHost !== input.host) return failure(403, "generic", REGISTER_COPY.generic);
  }
  const contentType = (input.contentType || "").toLowerCase();
  if (!contentType.includes("application/json")) return failure(415, "generic", REGISTER_COPY.generic);
  if (input.body.length > REGISTER_BODY_LIMIT) return failure(413, "generic", REGISTER_COPY.generic);
  try {
    return { ok: true, json: JSON.parse(input.body) as unknown };
  } catch {
    return failure(400, "generic", REGISTER_COPY.generic);
  }
}

export function asRegisterRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

async function ensureLandProfile(options: {
  userId: string;
  phone: string;
  fullName: string;
  inviteCode: string;
  referredBy: string;
  readProfile: (id: string) => Promise<"found" | "missing" | "unavailable">;
  insertProfile: (row: ProfileInsert) => Promise<"ok" | { error: AuthLike }>;
  nextInviteCode: () => string;
}): Promise<"ok" | "duplicate_phone" | "missing" | "uncertain"> {
  const existing = await options.readProfile(options.userId);
  if (existing === "found") return "ok";

  let inviteCode = options.inviteCode;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const inserted = await options.insertProfile({
      id: options.userId,
      phone: options.phone,
      full_name: options.fullName,
      invite_code: inviteCode,
      referred_by: options.referredBy,
      role: "member",
    });
    if (inserted === "ok") return "ok";
    const kind = classifyProfileInsertError(inserted.error);
    const again = await options.readProfile(options.userId);
    if (again === "found") return "ok";
    if (kind === "phone" && again === "missing") return "duplicate_phone";
    if (kind === "invite" && again === "missing") {
      inviteCode = options.nextInviteCode();
      continue;
    }
    if (again === "missing") return "missing";
    return "uncertain";
  }
  return existing === "missing" ? "missing" : "uncertain";
}

export async function registerLandMember(options: {
  input: {
    fullName: unknown;
    phone: unknown;
    password: unknown;
    confirm: unknown;
    ref: unknown;
  };
  phoneGate?: AttemptGate;
  codeGate?: AttemptGate;
  lookupInviter: (code: string) => Promise<"missing" | "unavailable" | { id: string }>;
  phoneTaken: (phone: string) => Promise<"no" | "yes" | "unavailable">;
  createUser: (attributes: LandMemberCreateAttributes) => Promise<{ id: string } | { error: AuthLike }>;
  readProfile: (id: string) => Promise<"found" | "missing" | "unavailable">;
  insertProfile: (row: ProfileInsert) => Promise<"ok" | { error: AuthLike }>;
  deleteUser: (id: string) => Promise<boolean>;
  signIn: (email: string, password: string) => Promise<"ok" | { message?: string }>;
  nextInviteCode?: () => string;
}): Promise<RegisterResult> {
  const checked = validateLandRegistration(options.input);
  if (!checked.ok) return checked;
  const value = checked.value;

  if (options.phoneGate && !options.phoneGate.allow(value.phone)) return failure(429, "rate_limited", REGISTER_COPY.rate);
  if (options.codeGate && !options.codeGate.allow(value.referralCode)) return failure(429, "rate_limited", REGISTER_COPY.rate);

  const inviter = await options.lookupInviter(value.referralCode);
  if (inviter === "unavailable") return failure(503, "unavailable", REGISTER_COPY.lookup);
  if (inviter === "missing") return failure(400, "invalid_referral", REGISTER_COPY.invalidReferral);

  const taken = await options.phoneTaken(value.phone);
  if (taken === "unavailable") return failure(503, "unavailable", REGISTER_COPY.lookup);
  if (taken === "yes") return failure(409, "duplicate_phone", REGISTER_COPY.duplicatePhone);

  const nextInviteCode = options.nextInviteCode ?? generateInviteCode;
  const inviteCode = nextInviteCode();
  const created = await options.createUser(
    landMemberUserAttributes({
      email: value.email,
      password: value.password,
      phone: value.phone,
      fullName: value.fullName,
      inviteCode,
      referralCode: value.referralCode,
    }),
  );
  if ("error" in created) {
    const mapped = fromAuthError(created.error, failure(503, "unavailable", REGISTER_COPY.generic));
    if (mapped.code === "unavailable") {
      const again = await options.phoneTaken(value.phone);
      if (again === "yes") return failure(409, "duplicate_phone", REGISTER_COPY.duplicatePhone);
    }
    return mapped;
  }

  const profile = await ensureLandProfile({
    userId: created.id,
    phone: value.phone,
    fullName: value.fullName,
    inviteCode,
    referredBy: inviter.id,
    readProfile: options.readProfile,
    insertProfile: options.insertProfile,
    nextInviteCode,
  });
  if (profile !== "ok") {
    // ลบเฉพาะตอนที่ยืนยันว่าไม่มีแถวโปรไฟล์ของผู้ใช้นี้ กันไม่ให้ลบบัญชีที่ทริกเกอร์สร้างไว้แล้ว
    if (profile === "duplicate_phone" || profile === "missing") {
      const removed = await options.deleteUser(created.id);
      if (profile === "duplicate_phone") return failure(409, "duplicate_phone", REGISTER_COPY.duplicatePhone);
      if (!removed) return failure(500, "profile", REGISTER_COPY.profile);
      return failure(500, "profile", REGISTER_COPY.generic);
    }
    return failure(500, "profile", REGISTER_COPY.profile);
  }

  const signed = await options.signIn(value.email, value.password);
  if (signed !== "ok") return fromAuthError(signed, failure(502, "session", REGISTER_COPY.session));
  return { ok: true, userId: created.id };
}
