import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { landUserId, readLandProfile, type LandAuthClient, type LandProfileClient } from "./landSession";

function authClient(options: {
  claims?: string | null;
  claimsError?: string;
  claimsThrows?: boolean;
  userId?: string;
  userError?: string;
  onGetUser?: () => void;
}): LandAuthClient {
  return {
    auth: {
      async getClaims() {
        if (options.claimsThrows) throw new Error("claims unavailable");
        return {
          data: options.claims ? { claims: { sub: options.claims } } : null,
          error: options.claimsError ? { message: options.claimsError } : null,
        };
      },
      async getUser() {
        options.onGetUser?.();
        return {
          data: { user: options.userId ? { id: options.userId } : null },
          error: options.userError ? { message: options.userError } : null,
        };
      },
    },
  };
}

function profileClient(result: { id?: string | null; error?: { message: string; code: string } | null }): LandProfileClient {
  return {
    schema(name) {
      assert.equal(name, "land");
      return {
        from(table) {
          assert.equal(table, "profiles");
          return {
            select() {
              return {
                eq(_column, _value) {
                  return {
                    async maybeSingle() {
                      return {
                        data: result.id ? { id: result.id } : null,
                        error: result.error ?? null,
                      };
                    },
                  };
                },
              };
            },
          };
        },
      };
    },
  };
}

describe("รหัสผู้ใช้หลังส่งต่อจาก Hub", () => {
  it("ใช้ sub จาก getClaims และไม่เรียก getUser ซ้ำ", async () => {
    let userCalls = 0;
    const id = await landUserId(authClient({ claims: "owner-1", onGetUser: () => { userCalls += 1; } }));
    assert.equal(id, "owner-1");
    assert.equal(userCalls, 0);
  });

  it("ถ้า getClaims ไม่คืน sub จึงใช้ getUser", async () => {
    const id = await landUserId(authClient({ claims: null, userId: "owner-2" }));
    assert.equal(id, "owner-2");
  });

  it("ถ้า getClaims ล้มเหลวจึงใช้ getUser", async () => {
    const id = await landUserId(authClient({ claimsThrows: true, userId: "owner-3" }));
    assert.equal(id, "owner-3");
  });

  it("ไม่มีทั้ง claims และ user ถือว่ายังไม่ลงชื่อ", async () => {
    const id = await landUserId(authClient({ claims: null }));
    assert.equal(id, "");
  });
});

describe("การอ่าน land.profiles", () => {
  it("พบแถวเมื่อมีรหัสโปรไฟล์", async () => {
    assert.equal(await readLandProfile(profileClient({ id: "owner-1" }), "owner-1"), "found");
  });

  it("ไม่มีแถวจริงจึงเป็น missing", async () => {
    assert.equal(await readLandProfile(profileClient({ id: null }), "owner-1"), "missing");
  });

  it("ข้อผิดพลาดถูกบันทึกและไม่กลายเป็นไม่มีสิทธิ์", async () => {
    const original = console.error;
    const lines: unknown[][] = [];
    console.error = (...args: unknown[]) => {
      lines.push(args);
    };
    try {
      const status = await readLandProfile(
        profileClient({ error: { message: "Invalid schema: land", code: "PGRST106" } }),
        "owner-1",
      );
      assert.equal(status, "error");
      assert.equal(lines.length, 1);
      assert.equal(lines[0]?.[0], "land.profiles lookup failed");
      assert.deepEqual(lines[0]?.[1], {
        message: "Invalid schema: land",
        code: "PGRST106",
        details: "",
        hint: "",
      });
    } finally {
      console.error = original;
    }
  });
});
