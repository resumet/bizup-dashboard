import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { InstructorContractDocument } from "@/components/contracts/instructor-contract-document";
import { loadPublicInstructorContract } from "@/lib/contracts/instructor-contract-template-server";

export const dynamic = "force-dynamic";
const createdDateTime = new Intl.DateTimeFormat("ko-KR", {
  dateStyle: "full",
  timeStyle: "short",
  timeZone: "Asia/Seoul",
});
export const metadata: Metadata = {
  title: "공유 계약서 | 비즈업",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function PublicContractPage({ params }: { params: Promise<{ code: string }> }) {
  const contract = await loadPublicInstructorContract((await params).code);
  if (!contract) notFound();
  return (
    <main className="min-h-screen bg-slate-100 px-2 py-6 sm:px-6 sm:py-10">
      <div className="mx-auto max-w-[760px] space-y-4">
        <header className="space-y-1 px-2">
          <h1 className="break-words text-xl font-semibold sm:text-2xl">{contract.title}</h1>
          <p className="text-sm text-slate-600">본 계약서는 검토를 위한 임시버전입니다.</p>
          <p className="text-xs text-slate-600">
            작성 일시 <time dateTime={contract.createdAt}>{createdDateTime.format(new Date(contract.createdAt))}</time>
          </p>
        </header>
        <div className="overflow-x-auto rounded-xl border bg-white shadow-sm">
          <InstructorContractDocument content={contract.content} />
        </div>
      </div>
    </main>
  );
}
