import Image from "next/image";
import { notFound } from "next/navigation";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { SurveyForm } from "./survey-form";

export const dynamic = "force-dynamic";
export const metadata = { title: "무료특강 사전질문 | 비즈업클래스", robots: { index: false, follow: false } };

export default async function SurveyPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!z.uuid().safeParse(token).success) notFound();
  const { data, error } = await createAdminClient().from("course_chat_surveys")
    .select("title,accepting,courses!inner(name,pre_question_form_introduction,pre_question_form_link)")
    .eq("token", token).maybeSingle();
  if (error) throw new Error("설문을 불러오지 못했습니다.");
  const course = Array.isArray(data?.courses) ? data.courses[0] : data?.courses;
  if (!data || !course?.pre_question_form_link?.endsWith("/survey/" + token)) notFound();
  return <main className="min-h-dvh bg-slate-50 px-4 py-8 sm:py-12">
    <div className="mx-auto max-w-xl space-y-6">
      <Image src="/brand/bizup-wordmark.png" width={132} height={24} alt="비즈업클래스" />
      <h1 className="break-keep text-2xl font-bold leading-snug">{data.title}</h1>
      {data.accepting ? <SurveyForm token={token} courseName={course.name} introduction={course.pre_question_form_introduction} />
        : <p>설문 접수가 마감되었습니다.</p>}
    </div>
  </main>;
}
