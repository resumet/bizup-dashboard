import Link from "next/link";
import { instructorIndex, instructorPageContext } from "@/lib/instructors/server";
import { Table,TableHeader,TableRow,TableHead,TableBody,TableCell } from "@/components/ui/table";

export default async function InstructorsPage() {
  const rows = await instructorIndex(await instructorPageContext());
  return <main className="mx-auto max-w-5xl space-y-5 px-5 py-8">
    <div className="flex items-baseline justify-between"><h1 className="text-2xl font-semibold">강사 관리</h1>
      <span className="text-sm text-muted-foreground">{rows.length.toLocaleString("ko-KR")}명</span></div>
    <div className="rounded-xl border"><Table><TableHeader><TableRow><TableHead>강사명</TableHead><TableHead>진행 강의</TableHead></TableRow></TableHeader>
      <TableBody>{rows.map(row=><TableRow key={row.id}><TableCell><Link className="font-medium underline underline-offset-4" href={`/services/instructors/${row.id}`}>{row.name}</Link>
        {row.name!==row.courseName && <span className="ml-2 text-muted-foreground">{row.courseName}</span>}</TableCell><TableCell>{row.count.toLocaleString("ko-KR")}개</TableCell></TableRow>)}
        {!rows.length && <TableRow><TableCell colSpan={2} className="py-8 text-center">진행 이력이 있는 강사가 없습니다.</TableCell></TableRow>}
      </TableBody></Table></div>
  </main>;
}
