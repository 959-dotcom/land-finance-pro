import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { copyAuthCookies, sessionCookiesIssued, type SessionCookie } from "./authCookies";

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
