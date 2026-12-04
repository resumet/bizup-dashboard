import "server-only";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { defaultPaidOptions } from "./pricing";
import { invalidateCourseOperationsList } from "./list-cache";

const resetRequest = z.object({ resetSection: z.enum(["sessions", "gifts", "options"]), revision: z.int().nonnegative() });

export async function resetInformation(body: unknown, access: { courseId: string; workspaceId: string } | { token: string }) {
  const input = resetRequest.safeParse(body);
  if (!input.success) return Response.json({ message: "리셋할 섹션을 확인해 주세요." }, { status: 400 });
  const { revision, resetSection } = input.data;
  if ("token" in access && resetSection === "options") {
    return Response.json({ message: "강의 옵션을 리셋할 권한이 없습니다." }, { status: 403 });
  }
  const { data, error } = await createAdminClient().rpc("reset_course_information_section", {
    p_token: "token" in access ? access.token : null, p_course: "courseId" in access ? access.courseId : null,
    p_workspace: "workspaceId" in access ? access.workspaceId : null, p_revision: revision,
    p_section: resetSection, p_options: resetSection === "options" ? defaultPaidOptions : null,
  });
  if (error) return Response.json({ message: "섹션을 리셋하지 못했습니다." }, { status: 500 });
  if (data?.unavailable) return Response.json({ message: "강의 정보에 접근할 수 없습니다." }, { status: 404 });
  if (!data) return Response.json({ message: "강의 정보가 변경되었습니다. 새로고침 후 다시 시도해 주세요." }, { status: 409 });
  if (resetSection === "options") invalidateCourseOperationsList();
  return Response.json(data);
}
