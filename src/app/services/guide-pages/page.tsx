import Link from "next/link";
import { LinkActions } from "@/components/course-operations/link-actions";
import { NewGuideButton } from "@/components/guide-pages/new-guide-button";
import { DeleteGuideButton } from "@/components/guide-pages/delete-guide-button";
import { Badge } from "@/components/ui/badge";
import { guidePageContext, guideTable } from "@/lib/guide-pages/server";

export default async function GuidePages({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const { admin, workspaceId } = await guidePageContext();
  const index = Math.max(0, (Number.parseInt((await searchParams).page ?? "1", 10) || 1) - 1);
  const size = 30;
  const { data, error } = await admin.from(guideTable).select("id,title,share_enabled,share_token,share_revision,created_by_name,updated_by_name,updated_at")
    .eq("workspace_id", workspaceId).order("updated_at", { ascending: false }).order("id").range(index * size, (index + 1) * size);
  if (error) throw error;
  const rows = data ?? [];
  return <main className="mx-auto max-w-6xl space-y-6 p-5 sm:p-8">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-2xl font-semibold">안내 페이지 만들기</h1>
      <NewGuideButton />
    </header>
    {rows.length ? <div className="overflow-x-auto rounded-xl border bg-background">
      <table className="w-full text-left text-sm"><thead className="border-b bg-muted/40"><tr>
        <th className="p-3">제목</th><th className="whitespace-nowrap p-3">공개 상태</th><th className="whitespace-nowrap p-3">공개 링크</th>
        <th className="whitespace-nowrap p-3">작성자</th><th className="whitespace-nowrap p-3">최종 수정자</th><th className="whitespace-nowrap p-3">최종 수정일</th><th className="p-3">삭제</th>
      </tr></thead><tbody>{rows.slice(0, size).map(row => <tr key={row.id} className="border-b last:border-0">
        <td className="p-3"><Link className="font-medium hover:underline" href={`/services/guide-pages/${row.id}`}>{row.title}</Link></td>
        <td className="p-3"><Badge variant={row.share_enabled ? "default" : "secondary"}>{row.share_enabled ? "공개" : "비공개"}</Badge></td>
        <td className="p-3">
          <div className="flex gap-1">
            <LinkActions label={`${row.title} 공개 링크`}
              localPath={row.share_enabled && row.share_token ? `/public/guide-pages/${row.share_token}` : null} />
          </div>
        </td>
        <td className="p-3">{row.created_by_name ?? "기록 없음"}</td><td className="p-3">{row.updated_by_name ?? "기록 없음"}</td>
        <td className="whitespace-nowrap p-3">{new Date(row.updated_at).toLocaleDateString("ko-KR", { timeZone: "Asia/Seoul" })}</td>
        <td className="p-3"><DeleteGuideButton id={row.id} title={row.title} published={row.share_enabled} updatedAt={row.updated_at} shareRevision={row.share_revision} /></td>
      </tr>)}</tbody></table></div> : <p className="rounded-xl border p-6 text-muted-foreground">등록된 안내 문서가 없습니다.</p>}
    <nav className="flex gap-4 text-sm" aria-label="안내 문서 목록 페이지">
      {index > 0 && <Link href={`?page=${index}`}>이전</Link>}
      {rows.length > size && <Link href={`?page=${index + 2}`}>다음</Link>}
    </nav>
  </main>;
}
