import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { copyAuthCookies, expiredAuthCookieHeaders, sessionCookiesIssued, type SessionCookie } from "./authCookies";

describe("คุกกี้เซสชันบนคำตอบ 303", () => {
  it("คัดลอกทุกก้อนพร้อม options ไปยังคำตอบปลายทาง", () => {
    const issued: SessionCookie[] = [
      { name: "sb-hub-auth-token.0", value: "chunk-a", options: { path: "/", httpOnly: false, sameSite: "lax", secure: true } },
      { name: "sb-hub-auth-token.1", value: "chunk-b", options: { path: "/", httpOnly: false, sameSite: "lax", secure: true, maxAge: 400 * 24 * 60 * 60 } },
    ];
    const copied: SessionCookie[] = [];
    copyAuthCookies(issued, (cookie) => copied.push(cookie));
    assert.deepEqual(copied, issued);
  });

  it("ไม่มีคุกกี้ที่มีค่า แปลว่ายังเขียนเซสชันไม่สำเร็จ", () => {
    assert.equal(sessionCookiesIssued([]), false);
    assert.equal(sessionCookiesIssued([{ value: "" }]), false);
    assert.equal(sessionCookiesIssued([{ value: "" }, { value: "token" }]), true);
  });
});

describe("ออกจากระบบเมื่อคุกกี้ Hub อยู่บนโดเมนแม่", () => {
  it("หมดอายุคุกกี้ sb ทั้งบนโฮสต์และโดเมน .db357.com", () => {
    const headers = expiredAuthCookieHeaders(
      ["sb-hub-auth-token.0", "theme", "sb-hub-auth-token.1", "sb-hub-auth-token.0"],
      { secure: true },
    );
    assert.deepEqual(headers, [
      "sb-hub-auth-token.0=; Path=/; Max-Age=0; SameSite=Lax; Secure",
      "sb-hub-auth-token.0=; Path=/; Max-Age=0; SameSite=Lax; Domain=.db357.com; Secure",
      "sb-hub-auth-token.1=; Path=/; Max-Age=0; SameSite=Lax; Secure",
      "sb-hub-auth-token.1=; Path=/; Max-Age=0; SameSite=Lax; Domain=.db357.com; Secure",
    ]);
  });

  it("ไม่เขียนคุกกี้ที่ไม่ได้ขึ้นต้นด้วย sb-", () => {
    assert.deepEqual(expiredAuthCookieHeaders(["theme", ""]), []);
  });

  it("บน http ไม่ใส่ Secure เพื่อให้ลบคุกกี้ของสมาชิกเบอร์โทรบนเครื่องพัฒนาได้", () => {
    assert.deepEqual(expiredAuthCookieHeaders(["sb-hub-auth-token"]), [
      "sb-hub-auth-token=; Path=/; Max-Age=0; SameSite=Lax",
      "sb-hub-auth-token=; Path=/; Max-Age=0; SameSite=Lax; Domain=.db357.com",
    ]);
  });
});
