import { Suspense } from "react";
import type { Metadata } from "next";
import LandNav from "@/app/components/LandNav";
import ContractWizard from "./wizard";

export const metadata: Metadata = {
  title: "สร้างสัญญา",
};

export default function NewContractPage({ searchParams }: { searchParams: Promise<{ preview?: string | string[] }> }) {
  return (
    <Suspense fallback={<main className="min-h-screen bg-[#0c1210] px-4 py-6 text-white">กำลังเปิดแบบฟอร์มสัญญา</main>}>
      <NewContractContent searchParams={searchParams} />
    </Suspense>
  );
}

async function NewContractContent({ searchParams }: { searchParams: Promise<{ preview?: string | string[] }> }) {
  const query = await searchParams;
  const preview = (Array.isArray(query.preview) ? query.preview[0] : query.preview) === "1";
  return (
    <LandNav preview={preview}>
      <ContractWizard />
    </LandNav>
  );
}
