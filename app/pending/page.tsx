import type { Metadata } from "next";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import LandScreen from "@/app/components/LandScreen";
import { LAND_BRAND } from "@/lib/brand";
import { landUserId, readLandProfile, type LandAuthClient, type LandProfileClient } from "@/lib/landSession";
import { landAuthConfigured } from "@/lib/supabase/land";
import { createLandClient } from "@/lib/supabase/server";
import PendingSignOut from "./sign-out";

export const metadata: Metadata = {
  title: "ยังไม่มีสิทธิ์ใช้งาน",
};

export default function PendingPage() {
  return (
    <Suspense
      fallback={
        <LandScreen title="กำลังตรวจสิทธิ์" lede="กำลังตรวจว่าบัญชีนี้มีโปรไฟล์ในระบบหรือยัง">
          <p className="text-sm leading-6 text-slate-300">รอสักครู่</p>
        </LandScreen>
      }
    >
      <PendingContent />
    </Suspense>
  );
}

async function PendingContent() {
  if (!landAuthConfigured()) redirect("/login");
  const supabase = await createLandClient();
  const userId = await landUserId(supabase as unknown as LandAuthClient);
  if (!userId) redirect("/login");

  let profile: "found" | "missing" | "error" = "missing";
  try {
    profile = await readLandProfile(supabase as unknown as LandProfileClient, userId);
  } catch (error) {
    console.error("land.profiles lookup failed", error instanceof Error ? error.message : error);
    profile = "error";
  }
  if (profile === "found") redirect("/dashboard");

  const title = profile === "error" ? "ยังตรวจสิทธิ์ไม่ได้" : "ยังไม่มีสิทธิ์ใช้งาน";
  const lede =
    profile === "error"
      ? "ลงชื่อเข้าใช้แล้ว แต่ยังอ่านโปรไฟล์ Land Finance Pro ไม่สำเร็จ ระบบบันทึกข้อผิดพลาดไว้แล้ว"
      : "บัญชีนี้ลงชื่อเข้าใช้แล้ว แต่ยังไม่มีโปรไฟล์ใน Land Finance Pro";

  return (
    <LandScreen title={title} lede={lede}>
      <p className="text-sm leading-6 text-slate-300">
        {profile === "error"
          ? "ลองเปิดแดชบอร์ดอีกครั้งสักครู่ หากยังไม่ได้ ให้ผู้ดูแลตรวจการเชื่อมต่อฐานข้อมูล"
          : `${LAND_BRAND} จะเปิดแดชบอร์ดให้เมื่อบัญชีนี้มีโปรไฟล์แล้ว ผู้ดูแลระบบต้องเปิดสิทธิ์ให้ก่อน`}
      </p>
      <div className="mt-5">
        <PendingSignOut />
      </div>
      <a href="/login" className="mt-3 block text-center text-sm font-medium text-amber-200">
        ไปหน้าเข้าสู่ระบบ
      </a>
    </LandScreen>
  );
}
