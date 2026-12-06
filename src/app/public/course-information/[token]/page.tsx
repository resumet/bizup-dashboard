import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { CourseInformationEditor } from "@/components/course-operations/course-information-editor";
import { toKoreaDate } from "@/lib/course-operations/schedule";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "강의 정보 입력", robots: { index: false, follow: false }, referrer: "no-referrer",
};

export default async function PublicCourseInformationPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!z.uuid().safeParse(token).success) notFound();
  const { data, error } = await createAdminClient().from("courses")
    .select("name,starts_at,course_info_revision,paid_course_sessions,paid_course_gifts,paid_course_gift_folder_link,course_information_shares!inner()")
    .eq("course_information_shares.token", token).eq("course_information_shares.enabled", true).maybeSingle();
  if (error) throw new Error("강의 정보를 불러오지 못했습니다.");
  if (!data) notFound();
  const endpoint = `/api/public/course-information/${token}`;
  return <main className="mx-auto max-w-7xl space-y-6 px-5 py-8">
    <h1 className="text-2xl font-semibold">{data.name} · 강의 정보 입력</h1>
    <CourseInformationEditor key={token} courseName={data.name} saveEndpoint={endpoint} folderCheckEndpoint={endpoint}
      startDate={toKoreaDate(data.starts_at)} initialRevision={data.course_info_revision}
      initialSessions={data.paid_course_sessions} initialGifts={data.paid_course_gifts} initialGiftFolder={data.paid_course_gift_folder_link} />
  </main>;
}
