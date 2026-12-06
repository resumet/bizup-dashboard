import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createAdminClient } from "@/lib/supabase/admin";
import { RemoveGuideButton } from "./remove-guide-button";

export async function loadCourseReplayGuide(courseId: string, workspaceId: string) {
  const { data, error } = await createAdminClient().from("course_replay_guides")
    .select("public_enabled,has_publication,revision,removed:draft->removed,courses!inner(workspace_id)")
    .eq("course_id", courseId).eq("courses.workspace_id", workspaceId).maybeSingle();
  return {
    data: data ? { public_enabled: Boolean(data.public_enabled), has_publication: Boolean(data.has_publication), revision: Number(data.revision), removed: data.removed === true } : null,
    error: Boolean(error),
  };
}

export type CourseReplayGuideState = Awaited<ReturnType<typeof loadCourseReplayGuide>>;

export function CourseReplayLink({ courseId, original, guide }: { courseId: string; original: string; guide: CourseReplayGuideState }) {
  const { data, error } = guide;
  const hasGuide = data && !data.removed;
  return <div className="grid min-w-0 gap-2">
    <Label htmlFor="replay-guide-original-url">강의 다시보기 안내문</Label>
    <div className="flex min-w-0 items-center gap-2">
      <Input id="replay-guide-original-url" readOnly value={original} placeholder="안내문을 공개하면 생성됩니다."
        className="min-w-0 flex-1 bg-slate-100 dark:bg-slate-800" />
      {original && data?.public_enabled ? <Button asChild variant="outline"><a href={original} target="_blank" rel="noopener noreferrer">바로가기</a></Button>
        : <Button type="button" variant="outline" disabled>{data?.has_publication ? "공개 중지" : "바로가기"}</Button>}
    </div>
    <div className="flex flex-wrap items-center gap-2">
      {error && <span className="text-sm text-destructive">안내 링크를 불러오지 못했습니다.</span>}
      <Button asChild variant="outline"><Link href={`/services/course-operations/${courseId}/replay-guide`}>{hasGuide ? "안내문 편집" : "안내문 작성"}</Link></Button>
      {hasGuide && <RemoveGuideButton courseId={courseId} revision={data.revision} />}
    </div>
  </div>;
}
