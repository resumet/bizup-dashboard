import { z } from "zod";

import { createAdminClient } from "@/lib/supabase/admin";
import { getAuthenticatedUser } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";

const routeParams = z.object({
  settlementId: z.uuid(),
  source: z.enum(["library", "upload"]),
  fileId: z.uuid(),
});
const privateHeaders = { "Cache-Control": "private, no-store" };
const missing = "정산 엑셀 원본을 찾을 수 없습니다.";

function failure(message: string, status: number) {
  return Response.json({ message }, { status, headers: privateHeaders });
}

export async function GET(_request: Request, { params }: {
  params: Promise<{ settlementId: string; source: string; fileId: string }>;
}) {
  const client = await createClient();
  if (!await getAuthenticatedUser(client)) return failure("로그인이 필요합니다.", 401);
  const input = routeParams.safeParse(await params);
  if (!input.success) return failure(missing, 404);
  const { settlementId, source, fileId } = input.data;

  // The session's RLS policy limits projects to the user's workspaces.
  const project = await client.from("course_settlement_projects").select("workspace_id")
    .eq("id", settlementId).maybeSingle();
  if (project.error) return failure("정산 프로젝트를 조회하지 못했습니다.", 500);
  if (!project.data) return failure(missing, 404);
  const workspaceId = project.data.workspace_id as string;
  const columns = "storage_path,original_filename";
  const file = source === "library"
    ? await createAdminClient().from("settlement_monthly_workbooks").select(columns)
      .eq("workspace_id", workspaceId).eq("version_id", fileId).maybeSingle()
    : await client.from("course_settlement_uploads").select(columns)
      .eq("settlement_id", settlementId).eq("id", fileId)
      .eq("source_type", "workbook").eq("is_active", true).maybeSingle();
  if (file.error) return failure("정산 엑셀을 조회하지 못했습니다.", 500);
  if (!file.data?.storage_path?.startsWith(`${workspaceId}/`)) return failure(missing, 404);

  const { data, error } = await client.storage.from("course-settlement-files")
    .createSignedUrl(file.data.storage_path, 60);
  if (error || !data) return failure("정산 엑셀 원본을 열지 못했습니다.", 502);
  // Set the filename on the finished URL so Unicode and reserved characters are encoded once.
  const url = new URL(data.signedUrl);
  url.searchParams.set("download", file.data.original_filename);
  return new Response(null, { status: 307, headers: { ...privateHeaders, Location: url.href } });
}
