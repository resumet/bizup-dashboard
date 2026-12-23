import "server-only";
import { cache } from "react";
import { notFound } from "next/navigation";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { COURSE_BANNER_BUCKET } from "./banner";
import { surveyMetadata } from "./survey-preview";

export const loadSurveyForm = cache(async (token: string) => {
  if (!z.uuid().safeParse(token).success) notFound();
  const { data, error } = await createAdminClient().from("course_chat_surveys")
    .select("title,accepting,courses!inner(name,instructor_name,banner_image_path,pre_question_form_introduction,pre_question_form_link,free_webinar_at,landing_page_link,landing_page_qr_link)")
    .eq("token", token).maybeSingle();
  if (error) throw new Error("설문을 불러오지 못했습니다.");
  const course = Array.isArray(data?.courses) ? data.courses[0] : data?.courses;
  if (!data || !course?.pre_question_form_link?.endsWith("/survey/" + token)) notFound();
  return { data, course };
});

export async function surveyPreview(kind: "form" | "answers", course: {
  name: string; instructor_name: string | null; banner_image_path: string | null;
}) {
  const image = course.banner_image_path
    ? (await createAdminClient().storage.from(COURSE_BANNER_BUCKET)
        .createSignedUrl(course.banner_image_path, 7 * 86400)).data?.signedUrl
    : undefined;
  return surveyMetadata(kind, course, image);
}

// Only return the public sharing fields of a linked survey. Never read answers here.
export async function answersMetadata({ params }: { params: Promise<{ courseId: string }> }) {
  const { courseId } = await params;
  if (!z.uuid().safeParse(courseId).success) notFound();
  const { data, error } = await createAdminClient().from("course_chat_surveys")
    .select("courses!inner(name,instructor_name,banner_image_path,pre_question_responses_link)")
    .eq("course_id", courseId).maybeSingle();
  if (error) throw new Error("답변지 공유 정보를 불러오지 못했습니다.");
  const course = Array.isArray(data?.courses) ? data.courses[0] : data?.courses;
  if (!course?.pre_question_responses_link?.endsWith("/services/course-operations/" + courseId + "/chat-room-info/responses")) {
    return { title: "사전질문 답변지 | 비즈업클래스", robots: { index: false, follow: false } };
  }
  return surveyPreview("answers", course);
}
