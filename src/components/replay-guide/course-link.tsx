import Link from "next/link";
import { ExternalLink, Pencil } from "lucide-react";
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

export function publishedReplayGuideUrl(original: string, guide: CourseReplayGuideState) {
  const data = guide.data;
  return data?.public_enabled && data.has_publication && !data.removed ? original : "";
}

export function CourseReplayLink({ courseId, original, guide }: { courseId: string; original: string; guide: CourseReplayGuideState }) {
  const { data, error } = guide;
  const hasGuide = data && !data.removed;
  const publicUrl = publishedReplayGuideUrl(original, guide);
  const paused = !publicUrl && data?.has_publication;
  const editLabel = hasGuide ? "안내문 편집" : "안내문 작성";
  return <div className="grid min-w-0 content-start gap-2">
    <div className="flex items-center gap-2">
      <Label htmlFor="replay-guide-original-url">강의 다시보기 안내문</Label>
      {paused && <span className="text-xs text-muted-foreground">공개 중지</span>}
    </div>
    <div className="flex min-w-0 items-center gap-2">
      <Input id="replay-guide-original-url" readOnly value={original} placeholder="안내문을 공개하면 생성됩니다."
        className="min-w-0 flex-1 bg-slate-100 dark:bg-slate-800" />
      {publicUrl ? (
        <Button asChild variant="outline" size="icon" className="size-10">
          <a href={publicUrl} target="_blank" rel="noopener noreferrer" aria-label="안내문 바로가기 (새 탭)" title="안내문 바로가기 (새 탭)">
            <ExternalLink aria-hidden="true" />
          </a>
        </Button>
      ) : (
        <Button type="button" variant="outline" size="icon" className="size-10" disabled aria-label="안내문 바로가기" title="안내문 바로가기">
          <ExternalLink aria-hidden="true" />
        </Button>
      )}
      <Button asChild variant="outline" size="icon" className="size-10">
        <Link href={`/services/course-operations/${courseId}/replay-guide`} aria-label={editLabel} title={editLabel}>
          <Pencil aria-hidden="true" />
        </Link>
      </Button>
      {hasGuide && <RemoveGuideButton courseId={courseId} revision={data.revision} />}
    </div>
    {error && <span className="text-sm text-destructive">안내 링크를 불러오지 못했습니다.</span>}
  </div>;
}
