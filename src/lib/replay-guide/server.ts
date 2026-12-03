import "server-only";
import { salesContext } from "@/lib/post-sales/server";
import { guideSchema, initialGuide, replayPath, type GuideState } from "./model";

type StatusRow = { revision: number; token: string; public_enabled: boolean; public_origin: string; has_publication: boolean };
export const statusColumns = "revision,token,public_enabled,public_origin,has_publication";
export function guideState(row: StatusRow | null, shortUrl: string): GuideState {
  return { revision: row?.revision ?? 0, enabled: row?.public_enabled ?? false,
    path: row?.has_publication ? new URL(replayPath(row.token), row.public_origin).href : "", shortUrl: row?.has_publication ? shortUrl : "" };
}

export async function loadGuideEditor(courseId: string) {
  const { course, admin } = await salesContext(courseId);
  const { data, error } = await admin.from("course_replay_guides").select(`draft,${statusColumns}`).eq("course_id", courseId).maybeSingle();
  if (error) throw new Error("다시보기 안내문을 불러오지 못했습니다.");
  const draft = !data || data.draft.removed === true ? initialGuide(course.name) : guideSchema.parse(data.draft);
  return { courseId, draft, state: guideState(data, course.replay_guide_short_link) };
}
