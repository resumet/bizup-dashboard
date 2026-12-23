import Image from "next/image";
import { cookies } from "next/headers";
import { surveyLecture } from "@/lib/course-operations/survey-kakao";
import { calendarConfigured, readCalendarResult } from "@/lib/course-operations/survey-kakao-server";
import { loadSurveyForm, surveyPreview } from "@/lib/course-operations/survey-preview-server";
import { SurveyForm } from "./survey-form";

export const dynamic = "force-dynamic";
export async function generateMetadata({ params }: { params: Promise<{ token: string }> }) {
  const { course } = await loadSurveyForm((await params).token);
  return surveyPreview("form", course);
}

export default async function SurveyPage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ calendar?: string }> }) {
  const { token } = await params;
  const { data, course } = await loadSurveyForm(token);
  const result = (await searchParams).calendar === "return"
    ? readCalendarResult((await cookies()).get("survey_calendar_result")?.value) : null;
  return <main className="min-h-dvh bg-slate-50 px-4 py-8 sm:py-12">
    <div className="mx-auto max-w-xl space-y-6">
      <Image src="/brand/bizup-wordmark.png" width={132} height={24} alt="비즈업클래스" />
      <h1 className="break-keep text-2xl font-bold leading-snug">{data.title}</h1>
      {data.accepting || result ? <SurveyForm token={token} lecture={surveyLecture(course)} calendarEnabled={calendarConfigured()}
        calendarResult={result} introduction={course.pre_question_form_introduction} />
        : <p>설문 접수가 마감되었습니다.</p>}
    </div>
  </main>;
}
