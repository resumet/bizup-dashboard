import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { listNotes, noteContext, NoteError } from "@/lib/notes/server";
import { noteCourseLabel, noteDate } from "@/lib/notes/model";

export default async function NotesPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const ctx = await noteContext().catch((error) => {
    if (error instanceof NoteError && error.status === 401) redirect("/login");
    throw error;
  });
  const page = Math.max(0, Number.parseInt((await searchParams).page ?? "1", 10) - 1 || 0);
  const notes = await listNotes(ctx, "", page);
  return <main className="mx-auto max-w-5xl space-y-5 p-5 sm:p-8">
    <Button variant="ghost" size="sm" asChild><Link href="/services/tools"><ArrowLeft />유용한 도구들</Link></Button>
    <div className="flex items-center justify-between"><h1 className="text-2xl font-semibold">메모</h1><Button asChild><Link href="/services/tools/notes/new"><Plus />메모 작성</Link></Button></div>
    {notes.length ? <div className="overflow-x-auto rounded-xl border bg-background"><table className="w-full text-left text-sm">
      <thead className="border-b bg-muted/40"><tr>{["내용", "관련 강의", "작성자", "작성일", "최종 수정일"].map((s) => <th key={s} className="whitespace-nowrap p-3">{s}</th>)}</tr></thead>
      <tbody>{notes.slice(0, 30).map((note) => <tr className="border-b last:border-0" key={note.id}>
        <td className="max-w-xs p-3"><Link className="line-clamp-2 font-medium hover:underline" href={`/services/tools/notes/${note.id}`}>{note.summary}</Link></td>
        <td className="p-3">{note.course ? noteCourseLabel(note.course) : "연결 안 함"}</td>
        <td className="p-3">{note.author_name}</td><td className="p-3">{noteDate(note.created_at)}</td><td className="p-3">{noteDate(note.updated_at)}</td>
      </tr>)}</tbody></table></div> : <p className="rounded-xl border p-6 text-muted-foreground">등록된 메모가 없습니다.</p>}
    <nav aria-label="메모 목록 페이지" className="flex gap-3 text-sm">{page > 0 && <Link href={`?page=${page}`}>이전</Link>}{notes.length > 30 && <Link href={`?page=${page + 2}`}>다음</Link>}</nav>
  </main>;
}
