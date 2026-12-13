import { redirect } from "next/navigation";
import { PublicInputShareDialog } from "@/components/ui/public-input-share-dialog";
import { CourseExtraMenu } from "@/components/course-operations/course-extra-menu";
import { WebinarBrief } from "@/components/course-operations/webinar-brief";
import { requireCourseOperationsMembership } from "@/lib/course-operations/server";
import { getCurrentUser } from "@/lib/supabase/current-user";
import { createAdminClient } from "@/lib/supabase/admin";

export default async function WebinarBriefPage({ params }: { params: Promise<{ courseId: string }> }) {
  const { courseId } = await params;
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const member = await requireCourseOperationsMembership(user.id);
  const { data: share, error } = await createAdminClient().from("webinar_brief_shares")
    .select("token,enabled,revision,courses!inner(workspace_id)").eq("course_id", courseId)
    .eq("courses.workspace_id", member.workspace_id).maybeSingle();
  if (error) throw new Error("통합 진행정보 공유 상태를 불러오지 못했습니다.");
  return <WebinarBrief access={{ courseId, workspaceId: member.workspace_id }} controls={<>
    <PublicInputShareDialog key={courseId} {...(share ?? { token: "", enabled: false, revision: 0 })}
      triggerLabel="공개하기" dialogTitle="통합 진행정보 공개" addressLabel="공개 주소"
      description="주소를 받은 사람은 로그인 없이 이 강의의 진행정보와 운영 링크를 볼 수 있습니다."
      endpoint={`/api/course-operations/${courseId}/webinar-brief/share`} publicPath="/public/webinar-brief" />
    <CourseExtraMenu courseId={courseId} compact />
  </>} />;
}
