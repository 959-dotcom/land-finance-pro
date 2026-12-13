import { Suspense } from "react";
import { redirect } from "next/navigation";
import LandScreen from "@/app/components/LandScreen";
import { previewContracts, PREVIEW_PROFILE } from "@/lib/dashboardData";
import { asLandProfile, type LandProfile } from "@/lib/landProfile";
import { logLandProfileError } from "@/lib/landSession";
import { loadContractCards, type ScopeClient } from "@/lib/landScope";
import { LAND_SCHEMA, landAuthConfigured } from "@/lib/supabase/land";
import { createLandClient } from "@/lib/supabase/server";
import DashboardScreen from "./land-screen";

export default function Page({ searchParams }: { searchParams: Promise<{ preview?: string | string[]; focus?: string | string[] }> }) {
  return (
    <Suspense fallback={<main className="bg-slate-950 p-8 text-center text-slate-200">กำลังโหลดแดชบอร์ด</main>}>
      <DashboardContent searchParams={searchParams} />
    </Suspense>
  );
}

async function DashboardContent({ searchParams }: { searchParams: Promise<{ preview?: string | string[]; focus?: string | string[] }> }) {
  const query = await searchParams;
  const previewFlag = (Array.isArray(query.preview) ? query.preview[0] : query.preview) === "1";
  const focusSearch = (Array.isArray(query.focus) ? query.focus[0] : query.focus) === "search";

  if (!landAuthConfigured()) {
    if (previewFlag) {
      const sample = previewContracts();
      return <DashboardScreen profile={PREVIEW_PROFILE} owned={sample.owned} incoming={sample.incoming} preview loadError="" focusSearch={focusSearch} />;
    }
    redirect("/login");
  }

  const land = await createLandClient();
  const { data: authData, error: authError } = await land.auth.getUser();
  if (authError) console.error("land auth getUser failed", authError.message);
  const landUser = authData.user;

  if (!landUser && previewFlag) {
    const sample = previewContracts();
    return <DashboardScreen profile={PREVIEW_PROFILE} owned={sample.owned} incoming={sample.incoming} preview loadError="" focusSearch={focusSearch} />;
  }
  if (!landUser) redirect("/login");

  const profileRes = await land
    .schema(LAND_SCHEMA)
    .from("profiles")
    .select("id, full_name, phone, invite_code, referred_by, role")
    .eq("id", landUser.id)
    .maybeSingle();
  if (profileRes.error) {
    logLandProfileError(profileRes.error);
    return (
      <LandScreen title="ยังโหลดโปรไฟล์ไม่ได้" lede="ระบบบันทึกข้อผิดพลาดของการอ่านโปรไฟล์ไว้แล้ว">
        <p className="text-sm leading-6 text-slate-300">ลองเปิดแดชบอร์ดอีกครั้งสักครู่</p>
      </LandScreen>
    );
  }

  const profile: LandProfile | null = asLandProfile(profileRes.data);
  if (!profile) redirect("/pending");

  const client = land as unknown as ScopeClient;
  const [owned, incoming] = await Promise.all([
    loadContractCards(client, profile.role === "owner" ? "all" : "owner_id", profile.id),
    loadContractCards(client, "shared_with_upline_id", profile.id),
  ]);
  return (
    <DashboardScreen
      profile={profile}
      owned={owned.cards}
      incoming={incoming.cards}
      preview={false}
      loadError={owned.error || incoming.error}
      focusSearch={focusSearch}
    />
  );
}
