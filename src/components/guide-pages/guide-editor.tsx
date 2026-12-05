"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { CourseDocumentEditor } from "@/components/course-documents/document-editor";
import { PublicInputShareDialog, type ShareState } from "@/components/ui/public-input-share-dialog";
import { Button } from "@/components/ui/button";
import type { CourseDocumentBlock } from "@/lib/course-documents/types";

type Guide = { title: string; content: CourseDocumentBlock[]; version: number; share: ShareState };

export function GuideEditor({ id, page }: { id: string; page?: Guide }) {
  const [version, setVersion] = useState(page?.version ?? 0);
  const pending = useRef(false);
  const share = page?.share ?? { token: "", enabled: false, revision: 0 };

  async function save(title: string, content: CourseDocumentBlock[]) {
    if (pending.current) throw new Error("저장 중입니다.");
    pending.current = true;
    try {
      const response = await fetch(`/api/guide-pages/${id}`, {
        method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title, content, version }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message ?? "문서를 저장하지 못했습니다.");
      setVersion(result.version);
      if (!version) window.history.replaceState(null, "", `/services/guide-pages/${id}`);
    } finally { pending.current = false; }
  }

  return <main className="mx-auto max-w-6xl space-y-5 px-4 py-6 sm:px-8">
    <header className="flex items-center gap-3">
      <Button variant="ghost" size="icon" asChild><Link href="/services/guide-pages" aria-label="안내 문서 목록"><ArrowLeft /></Link></Button>
      <h1 className="flex-1 text-2xl font-semibold">안내 문서 편집</h1>
      {version > 0 ? <PublicInputShareDialog {...share} triggerLabel="외부 공개" dialogTitle="안내 문서 외부 공개" addressLabel="공개 주소"
        endpoint={`/api/guide-pages/${id}/share`} publicPath="/public/guide-pages" description="공개 링크로 마지막으로 저장한 안내 문서를 읽을 수 있습니다." />
        : <Button disabled title="안내 문서를 저장한 후 공개할 수 있습니다.">외부 공개</Button>}
    </header>
    <CourseDocumentEditor mode="guide" courseName="안내 문서" guide={{ id, title: page?.title ?? "", save }}
      initialContent={page?.content} />
  </main>;
}
