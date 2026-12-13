import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { landAccessDecision, signedOutEntry } from "./landPaths";

describe("ทางเข้าเมื่อยังไม่เข้าสู่ระบบ", () => {
  it("ทุกเส้นทางไปที่เข้าสู่ระบบ Land Finance Pro", () => {
    assert.equal(signedOutEntry("/"), "/login");
    assert.equal(signedOutEntry("/dashboard"), "/login");
    assert.equal(signedOutEntry("/contracts/new"), "/login");
    assert.equal(signedOutEntry("/valuation"), "/login");
    assert.equal(signedOutEntry("/settings/backup"), "/login");
    assert.equal(signedOutEntry("/profile"), "/login");
    assert.equal(signedOutEntry("/receive"), "/login");
    assert.equal(signedOutEntry("/attendance"), "/login");
  });
});

describe("การส่งต่อจาก Hub เข้าแดชบอร์ด", () => {
  it("ผู้ที่มีโปรไฟล์เข้าแดชบอร์ดทันที และหน้าแรกกับหน้ารอสิทธิ์ก็ไปแดชบอร์ด", () => {
    assert.deepEqual(landAccessDecision({ pathname: "/dashboard", signedIn: true, profile: "found" }), { allow: true });
    assert.deepEqual(landAccessDecision({ pathname: "/contracts/new", signedIn: true, profile: "found" }), { allow: true });
    assert.deepEqual(landAccessDecision({ pathname: "/", signedIn: true, profile: "found" }), {
      allow: false,
      redirectTo: "/dashboard",
    });
    assert.deepEqual(landAccessDecision({ pathname: "/pending", signedIn: true, profile: "found" }), {
      allow: false,
      redirectTo: "/dashboard",
    });
  });

  it("ผู้ที่ลงชื่อแล้วแต่ไม่มีโปรไฟล์ไปหน้ารอสิทธิ์ และอยู่หน้านั้นได้", () => {
    assert.deepEqual(landAccessDecision({ pathname: "/dashboard", signedIn: true, profile: "missing" }), {
      allow: false,
      redirectTo: "/pending",
    });
    assert.deepEqual(landAccessDecision({ pathname: "/", signedIn: true, profile: "missing" }), {
      allow: false,
      redirectTo: "/pending",
    });
    assert.deepEqual(landAccessDecision({ pathname: "/pending", signedIn: true, profile: "missing" }), { allow: true });
  });

  it("อ่านโปรไฟล์ไม่สำเร็จไม่ส่งไปหน้ารอสิทธิ์", () => {
    assert.deepEqual(landAccessDecision({ pathname: "/dashboard", signedIn: true, profile: "error" }), { allow: true });
    assert.deepEqual(landAccessDecision({ pathname: "/pending", signedIn: true, profile: "error" }), {
      allow: false,
      redirectTo: "/dashboard",
    });
  });

  it("ผู้ที่ยังไม่ลงชื่อไปหน้าเข้าสู่ระบบ ยกเว้นหน้าตัวอย่างและหน้าสาธารณะ", () => {
    assert.deepEqual(landAccessDecision({ pathname: "/dashboard", signedIn: false, profile: "missing" }), {
      allow: false,
      redirectTo: "/login",
    });
    assert.deepEqual(landAccessDecision({ pathname: "/", signedIn: false, profile: "missing" }), {
      allow: false,
      redirectTo: "/login",
    });
    assert.deepEqual(landAccessDecision({ pathname: "/dashboard", signedIn: false, profile: "missing", preview: true }), {
      allow: true,
    });
    assert.deepEqual(landAccessDecision({ pathname: "/login", signedIn: false, profile: "missing" }), { allow: true });
    assert.deepEqual(landAccessDecision({ pathname: "/auth/hub", signedIn: false, profile: "missing" }), { allow: true });
    assert.deepEqual(landAccessDecision({ pathname: "/api/register", signedIn: false, profile: "missing" }), { allow: true });
    assert.deepEqual(landAccessDecision({ pathname: "/api/register", signedIn: true, profile: "found" }), { allow: true });
    assert.deepEqual(landAccessDecision({ pathname: "/api/other", signedIn: false, profile: "missing" }), {
      allow: false,
      redirectTo: "/login",
    });
    assert.deepEqual(landAccessDecision({ pathname: "/icons/192", signedIn: false, profile: "missing" }), { allow: true });
  });

  it("ผู้ที่มีโปรไฟล์แล้วไม่ค้างหน้าเข้าสู่ระบบ", () => {
    assert.deepEqual(landAccessDecision({ pathname: "/login", signedIn: true, profile: "found" }), {
      allow: false,
      redirectTo: "/dashboard",
    });
    assert.deepEqual(landAccessDecision({ pathname: "/auth/hub", signedIn: true, profile: "found" }), { allow: true });
    assert.deepEqual(landAccessDecision({ pathname: "/auth/logout", signedIn: true, profile: "found" }), { allow: true });
    assert.deepEqual(landAccessDecision({ pathname: "/auth/logout", signedIn: true, profile: "missing" }), { allow: true });
    assert.deepEqual(landAccessDecision({ pathname: "/auth/logout", signedIn: false, profile: "missing" }), { allow: true });
  });
});
