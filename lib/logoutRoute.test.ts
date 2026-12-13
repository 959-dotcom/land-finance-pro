import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { NextRequest } from "next/server";
import { GET, POST } from "../app/auth/logout/route";

function cookieNames(response: Response) {
  return response.headers.getSetCookie();
}

describe("เส้นออกจากระบบ", () => {
  it("GET ลบคุกกี้ sb ทั้งสองสโคปแล้วส่งไปหน้าเข้าสู่ระบบ", async () => {
    const request = new NextRequest("https://168.db357.com/auth/logout", {
      headers: {
        cookie: "sb-hub-auth-token.0=chunk-a; sb-hub-auth-token.1=chunk-b; theme=dark",
      },
    });
    const response = await GET(request);
    assert.equal(response.status, 303);
    assert.equal(response.headers.get("location"), "https://168.db357.com/login");
    assert.match(response.headers.get("cache-control") ?? "", /no-store/);
    const setCookies = cookieNames(response);
    assert.deepEqual(setCookies, [
      "sb-hub-auth-token.0=; Path=/; Max-Age=0; SameSite=Lax; Secure",
      "sb-hub-auth-token.0=; Path=/; Max-Age=0; SameSite=Lax; Domain=.db357.com; Secure",
      "sb-hub-auth-token.1=; Path=/; Max-Age=0; SameSite=Lax; Secure",
      "sb-hub-auth-token.1=; Path=/; Max-Age=0; SameSite=Lax; Domain=.db357.com; Secure",
    ]);
  });

  it("POST ของสมาชิกเบอร์โทรยังหมดอายุคุกกี้บนโฮสต์", async () => {
    const request = new NextRequest("http://localhost:3000/auth/logout", {
      method: "POST",
      headers: { cookie: "sb-land-auth-token=phone-session" },
    });
    const response = await POST(request);
    assert.equal(response.status, 303);
    assert.equal(response.headers.get("location"), "http://localhost:3000/login");
    assert.deepEqual(response.headers.getSetCookie(), [
      "sb-land-auth-token=; Path=/; Max-Age=0; SameSite=Lax",
      "sb-land-auth-token=; Path=/; Max-Age=0; SameSite=Lax; Domain=.db357.com",
    ]);
  });
});
