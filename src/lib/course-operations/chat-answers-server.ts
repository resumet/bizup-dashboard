import "server-only";
import { requireCourseOperationsMembership } from "./server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getAuthenticatedUser } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";
import type { SurveyResponse } from "./chat-answers";

export async function surveyAnswerAccess(courseId: string) {
  const db = await createClient();
  const user = await getAuthenticatedUser(db);
  if (!user) return { status: 401 } as const;
  const member = await requireCourseOperationsMembership(user.id);
  const { data: course, error } = await db.from("courses").select("id,name")
    .eq("workspace_id", member.workspace_id).eq("id", courseId).maybeSingle();
  if (error) throw new Error("강의를 확인하지 못했습니다.");
  if (!course) return { status: 404 } as const;
  const admin = createAdminClient();
  const survey = await admin.from("course_chat_surveys").select("token").eq("course_id", course.id).maybeSingle();
  if (survey.error) throw new Error("설문을 확인하지 못했습니다.");
  if (!survey.data) return { status: 404 } as const;
  const token = survey.data.token;
  const asOf = new Date();
  const cutoff = new Date(asOf);
  cutoff.setUTCFullYear(cutoff.getUTCFullYear() - 1);
  async function load(start: number, size: number) {
    const result = await admin.from("course_chat_answers")
      .select("submission_id,submitted_at,answers", { count: "exact" })
      .eq("survey_token", token).gt("submitted_at", cutoff.toISOString()).lte("submitted_at", asOf.toISOString())
      .order("submitted_at", { ascending: false }).order("submission_id")
      .range(start, start + size - 1);
    if (result.error || result.count === null) throw new Error("응답을 불러오지 못했습니다.");
    return { data: result.data as SurveyResponse[], count: result.count };
  }
  return { status: 200, course, load } as const;
}
