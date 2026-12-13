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
