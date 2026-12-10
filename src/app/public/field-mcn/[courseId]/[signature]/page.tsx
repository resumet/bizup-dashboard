import type { Metadata } from "next";
import Image from "next/image";
import { notFound } from "next/navigation";
import { FieldMcnRoster } from "@/components/course-operations/field-mcn-roster";
import { verifyCourseRosterShareSignature } from "@/lib/course-orders/public-share";
import { fieldMcnRows } from "@/lib/free-students/field-mcn";
import type { Applicant } from "@/lib/free-students/model";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "현장속으로 신청자",
  robots: { index: false, follow: false, nocache: true },
  referrer: "no-referrer",
};

export default async function SharedFieldMcnPage({ params }: { params: Promise<{ courseId: string; signature: string }> }) {
  const { courseId, signature } = await params;
  if (!verifyCourseRosterShareSignature(courseId, signature, process.env.COURSE_INTAKE_SESSION_SECRET?.trim() ?? "", "field-mcn")) notFound();
  const { data, error } = await createAdminClient().from("course_free_students")
    .select("rows,field_mcn_share_masked,courses!inner(name)")
    .eq("course_id", courseId).eq("field_mcn_share_enabled", true)
    .maybeSingle<{ rows: Applicant[]; field_mcn_share_masked: boolean; courses: { name: string } }>();
  if (error) throw new Error("공유 명단을 불러오지 못했습니다.");
  if (!data) notFound();
  const rows = fieldMcnRows(data.rows, data.field_mcn_share_masked !== false);
  if (!rows.length) notFound();
  return <main className="mx-auto max-w-7xl space-y-6 px-5 py-8 lg:px-8">
    <header className="space-y-4">
      <Image src="/brand/bizup-wordmark.png" alt="비즈업클래스" width={1887} height={339}
        unoptimized loading="eager" className="h-auto w-44 max-w-full sm:w-56 dark:rounded dark:bg-white dark:p-2" />
      <h1 className="text-2xl font-semibold">{data.courses.name} · 현장속으로 신청자</h1>
    </header>
    <FieldMcnRoster rows={rows} />
  </main>;
}
