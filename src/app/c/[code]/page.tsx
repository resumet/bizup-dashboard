import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { InstructorContractDocument } from "@/components/contracts/instructor-contract-document";
import { ContractInquiries } from "@/components/contracts/contract-inquiries";
import { listContractInquiries } from "@/lib/contracts/inquiries-server";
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
  const { code } = await params;
  const contract = await loadPublicInstructorContract(code);
  if (!contract) notFound();
  const inquiries = await listContractInquiries({ code });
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
          <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3 text-sm print:hidden">
            <p className="text-muted-foreground">본문에서 문구를 선택하면 해당 부분을 문의할 수 있습니다.</p>
            <a href="#contract-inquiries" className="font-medium underline underline-offset-4">문의 내역 보기</a>
          </div>
          <InstructorContractDocument content={contract.content} />
        </div>
        <ContractInquiries code={code} rows={inquiries} />
      </div>
    </main>
  );
}
