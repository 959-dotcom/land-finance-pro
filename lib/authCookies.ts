export type SessionCookie = {
  name: string;
  value: string;
  options?: {
    domain?: string;
    expires?: Date;
    httpOnly?: boolean;
    maxAge?: number;
    path?: string;
    priority?: "low" | "medium" | "high";
    sameSite?: boolean | "lax" | "strict" | "none";
    secure?: boolean;
    partitioned?: boolean;
  };
};

/** คัดลอกทุกคุกกี้ที่ verifyOtp เขียน รวม options ของแต่ละก้อน */
export function copyAuthCookies(cookies: readonly SessionCookie[], setCookie: (cookie: SessionCookie) => void) {
  for (const cookie of cookies) setCookie(cookie);
}

/** ต้องมีคุกกี้ที่มีค่า จึงจะถือว่าเซสชันถูกเขียนลงคำตอบ 303 */
export function sessionCookiesIssued(cookies: readonly { value: string }[]) {
  return cookies.some((cookie) => cookie.value.length > 0);
}

/** คุกกี้เซสชันของ Hub อยู่บนโดเมนแม่ จึงถูกส่งมาที่ 168.db357.com ด้วย */
export const SHARED_AUTH_COOKIE_DOMAIN = ".db357.com";

/** ชื่อคุกกี้ auth ของ Supabase ทั้งก้อนหลักและก้อนที่ถูกแบ่ง */
export function isSupabaseAuthCookie(name: string) {
  return name.startsWith("sb-");
}

/**
 * ทำให้คุกกี้ auth หมดอายุทั้งแบบโฮสต์ (ไม่มี Domain) และบนโดเมนแม่
 * Next เก็บ Set-Cookie ตามชื่อได้ก้อนเดียว จึงต้องเป็นคนละหัวข้อ
 */
export function expiredAuthCookieHeaders(names: readonly string[], options?: { secure?: boolean; domain?: string }) {
  const domain = options?.domain ?? SHARED_AUTH_COOKIE_DOMAIN;
  const unique = [...new Set(names.filter((name) => isSupabaseAuthCookie(name)))];
  const headers: string[] = [];
  for (const name of unique) {
    headers.push(serializeExpiredAuthCookie(name, { secure: options?.secure }));
    headers.push(serializeExpiredAuthCookie(name, { secure: options?.secure, domain }));
  }
  return headers;
}

function serializeExpiredAuthCookie(name: string, options: { secure?: boolean; domain?: string }) {
  const parts = [`${name}=`, "Path=/", "Max-Age=0", "SameSite=Lax"];
  if (options.domain) parts.push(`Domain=${options.domain}`);
  if (options.secure) parts.push("Secure");
  return parts.join("; ");
}
