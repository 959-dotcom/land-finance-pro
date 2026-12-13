import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  REGISTER_COPY,
  asRegisterRecord,
  classifyProfileInsertError,
  createAttemptGate,
  landMemberUserAttributes,
  registerLandMember,
  rejectRegisterEnvelope,
  validateLandRegistration,
  type LandMemberCreateAttributes,
  type ProfileInsert,
} from "./registerMember";

const GOOD = {
  fullName: "สมชาย ใจดี",
  phone: "089-123-4567",
  password: "secret1",
  confirm: "secret1",
  ref: "ab23cd45",
};

describe("ตรวจข้อมูลสมัครให้ตรงกับฟอร์ม", () => {
  it("ปฏิเสธชื่อสั้น เบอร์ผิด รหัสสั้น และรหัสไม่ตรง ก่อนรหัสแนะนำ", () => {
    const name = validateLandRegistration({ ...GOOD, fullName: "ก" });
    assert.equal(name.ok, false);
    if (!name.ok) assert.equal(name.error, "กรอกชื่อ-นามสกุล");

    const phone = validateLandRegistration({ ...GOOD, phone: "123" });
    assert.equal(phone.ok, false);
    if (!phone.ok) assert.match(phone.error, /ไม่ถูกต้อง/);

    const password = validateLandRegistration({ ...GOOD, password: "12345", confirm: "12345" });
    assert.equal(password.ok, false);
    if (!password.ok) assert.equal(password.error, "รหัสผ่านต้องมีอย่างน้อย 6 ตัว");

    const mismatch = validateLandRegistration({ ...GOOD, confirm: "secret2" });
    assert.equal(mismatch.ok, false);
    if (!mismatch.ok) assert.equal(mismatch.error, "รหัสผ่านทั้งสองช่องไม่ตรงกัน");
  });

  it("ปรับเบอร์และรหัสแนะนำ แล้วไม่เรียกสร้างผู้ใช้ถ้ารหัสไม่อยู่ในรูปแบบ", async () => {
    const checked = validateLandRegistration(GOOD);
    assert.equal(checked.ok, true);
    if (checked.ok) {
      assert.equal(checked.value.phone, "0891234567");
      assert.equal(checked.value.email, "0891234567@landfinance.local");
      assert.equal(checked.value.referralCode, "AB23CD45");
    }

    let lookups = 0;
    const result = await registerLandMember({
      input: { ...GOOD, ref: "nope" },
      ...silentDeps(),
      lookupInviter: async () => {
        lookups += 1;
        return "missing";
      },
    });
    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.equal(result.code, "invalid_referral");
      assert.equal(result.error, REGISTER_COPY.invalidReferral);
    }
    assert.equal(lookups, 0);
  });
});

describe("สร้างสมาชิกเมื่อรหัสแนะนำถูกต้อง", () => {
  it("ไม่สร้างผู้ใช้เมื่อรหัสไม่มีในระบบ หรือเบอร์ซ้ำ", async () => {
    let created = 0;
    const missing = await registerLandMember({
      input: GOOD,
      ...silentDeps(),
      lookupInviter: async () => "missing",
      createUser: async () => {
        created += 1;
        return { id: "user-1" };
      },
    });
    assert.equal(missing.ok, false);
    if (!missing.ok) assert.equal(missing.error, "ลิงก์แนะนำไม่ถูกต้อง");

    const duplicate = await registerLandMember({
      input: GOOD,
      ...silentDeps(),
      phoneTaken: async () => "yes",
      createUser: async () => {
        created += 1;
        return { id: "user-1" };
      },
    });
    assert.equal(duplicate.ok, false);
    if (!duplicate.ok) {
      assert.equal(duplicate.code, "duplicate_phone");
      assert.equal(duplicate.error, "เบอร์นี้ถูกใช้สมัครแล้ว");
    }
    assert.equal(created, 0);
  });

  it("ยืนยันอีเมลและใส่ metadata ชุดเดิม แล้วเข้าสู่ระบบเมื่อทริกเกอร์สร้างโปรไฟล์แล้ว", async () => {
    let attributes: LandMemberCreateAttributes | null = null;
    let inserts = 0;
    let signed = 0;
    const result = await registerLandMember({
      input: GOOD,
      ...silentDeps(),
      createUser: async (value) => {
        attributes = value;
        return { id: "user-1" };
      },
      readProfile: async () => "found",
      insertProfile: async () => {
        inserts += 1;
        return "ok";
      },
      signIn: async (email, password) => {
        assert.equal(email, "0891234567@landfinance.local");
        assert.equal(password, "secret1");
        signed += 1;
        return "ok";
      },
      nextInviteCode: () => "CD45EF67",
    });
    assert.deepEqual(result, { ok: true, userId: "user-1" });
    assert.equal(inserts, 0);
    assert.equal(signed, 1);
    assert.deepEqual(attributes, landMemberUserAttributes({
      email: "0891234567@landfinance.local",
      password: "secret1",
      phone: "0891234567",
      fullName: "สมชาย ใจดี",
      inviteCode: "CD45EF67",
      referralCode: "AB23CD45",
    }));
    assert.equal(landMemberUserAttributes({
      email: "0891234567@landfinance.local",
      password: "secret1",
      phone: "0891234567",
      fullName: "สมชาย ใจดี",
      inviteCode: "CD45EF67",
      referralCode: "AB23CD45",
    }).email_confirm, true);
  });

  it("แทรกโปรไฟล์เองเมื่อทริกเกอร์ไม่ได้สร้าง และลบผู้ใช้ถ้าเบอร์ชน", async () => {
    const inserted: ProfileInsert[] = [];
    const created = await registerLandMember({
      input: GOOD,
      ...silentDeps(),
      readProfile: async () => "missing",
      insertProfile: async (row) => {
        inserted.push(row);
        return "ok";
      },
    });
    assert.equal(created.ok, true);
    assert.equal(inserted.length, 1);
    assert.equal(inserted[0]?.role, "member");
    assert.equal(inserted[0]?.referred_by, "11111111-1111-4111-8111-111111111111");
    assert.equal(inserted[0]?.phone, "0891234567");

    let removed = 0;
    let signed = 0;
    const conflict = await registerLandMember({
      input: GOOD,
      ...silentDeps(),
      readProfile: async () => "missing",
      insertProfile: async () => ({
        error: { code: "23505", message: 'duplicate key value violates unique constraint "profiles_phone_key"' },
      }),
      deleteUser: async () => {
        removed += 1;
        return true;
      },
      signIn: async () => {
        signed += 1;
        return "ok";
      },
    });
    assert.equal(conflict.ok, false);
    if (!conflict.ok) assert.equal(conflict.error, "เบอร์นี้ถูกใช้สมัครแล้ว");
    assert.equal(removed, 1);
    assert.equal(signed, 0);

    let removedWhenUnreadable = 0;
    const uncertain = await registerLandMember({
      input: GOOD,
      ...silentDeps(),
      readProfile: async () => "unavailable",
      insertProfile: async () => ({
        error: { code: "23505", message: 'duplicate key value violates unique constraint "profiles_phone_key"' },
      }),
      deleteUser: async () => {
        removedWhenUnreadable += 1;
        return true;
      },
    });
    assert.equal(uncertain.ok, false);
    if (!uncertain.ok) assert.equal(uncertain.error, REGISTER_COPY.profile);
    assert.equal(removedWhenUnreadable, 0);
  });

  it("สุ่มรหัสเชิญใหม่เมื่อรหัสที่ส่งไปชน และแปลอีเมลซ้ำเป็นเบอร์ซ้ำ", async () => {
    const codes: string[] = [];
    let attempts = 0;
    const result = await registerLandMember({
      input: GOOD,
      ...silentDeps(),
      readProfile: async () => "missing",
      insertProfile: async (row) => {
        codes.push(row.invite_code);
        attempts += 1;
        if (attempts === 1) {
          return { error: { message: 'duplicate key value violates unique constraint "profiles_invite_code_key"' } };
        }
        return "ok";
      },
      nextInviteCode: () => (attempts === 0 ? "CD45EF67" : "GH67JK89"),
    });
    assert.equal(result.ok, true);
    assert.deepEqual(codes, ["CD45EF67", "GH67JK89"]);

    const duplicate = await registerLandMember({
      input: GOOD,
      ...silentDeps(),
      createUser: async () => ({ error: { code: "email_exists", message: "A user with this email address has already been registered" } }),
    });
    assert.equal(duplicate.ok, false);
    if (!duplicate.ok) assert.equal(duplicate.error, "เบอร์นี้ถูกใช้สมัครแล้ว");
    assert.equal(classifyProfileInsertError({ message: "permission denied" }), "other");
  });
});

describe("กันคำขอที่ไม่ได้มาจากฟอร์ม", () => {
  it("จำกัดความถี่ และปฏิเสธคนละโดเมนหรือเนื้อหาที่ไม่ใช่ JSON", () => {
    let time = 0;
    const gate = createAttemptGate(2, 1000, () => time);
    assert.equal(gate.allow("0891234567"), true);
    assert.equal(gate.allow("0891234567"), true);
    assert.equal(gate.allow("0891234567"), false);
    time = 1000;
    assert.equal(gate.allow("0891234567"), true);

    const cross = rejectRegisterEnvelope({
      origin: "https://evil.test",
      host: "168.db357.com",
      contentType: "application/json",
      secFetchSite: "same-origin",
      body: "{}",
      ipAllowed: true,
    });
    assert.equal(cross.ok, false);

    const site = rejectRegisterEnvelope({
      origin: null,
      host: "168.db357.com",
      contentType: "application/json",
      secFetchSite: "cross-site",
      body: "{}",
      ipAllowed: true,
    });
    assert.equal(site.ok, false);

    const limited = rejectRegisterEnvelope({
      origin: "https://168.db357.com",
      host: "168.db357.com",
      contentType: "application/json",
      secFetchSite: null,
      body: "{}",
      ipAllowed: false,
    });
    assert.equal(limited.ok, false);
    if (!limited.ok) assert.equal(limited.error, REGISTER_COPY.rate);

    const accepted = rejectRegisterEnvelope({
      origin: "https://168.db357.com",
      host: "168.db357.com",
      contentType: "application/json; charset=utf-8",
      secFetchSite: "same-origin",
      body: JSON.stringify(GOOD),
      ipAllowed: true,
    });
    assert.equal(accepted.ok, true);
    if (accepted.ok) assert.equal(asRegisterRecord(accepted.json)?.ref, "ab23cd45");
    assert.equal(asRegisterRecord(["nope"]), null);
  });
});

function silentDeps() {
  return {
    lookupInviter: async () => ({ id: "11111111-1111-4111-8111-111111111111" }) as const,
    phoneTaken: async () => "no" as const,
    createUser: async () => ({ id: "user-1" }),
    readProfile: async () => "found" as const,
    insertProfile: async () => "ok" as const,
    deleteUser: async () => true,
    signIn: async () => "ok" as const,
    nextInviteCode: () => "CD45EF67",
  };
}
