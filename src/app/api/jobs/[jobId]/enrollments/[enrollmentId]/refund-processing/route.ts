import { z } from "zod";
import { refundProcessingSchema, storedRefundProcessingSchema } from "@/lib/jobs/refund-processing";
import { createAdminClient } from "@/lib/supabase/admin";
import { getAuthenticatedUser } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";

const bodySchema = z.object({
  refundedAt: z.string().min(1),
  expected: storedRefundProcessingSchema.nullable(),
  details: refundProcessingSchema,
});

export async function PATCH(request: Request, { params }: {
  params: Promise<{ jobId: string; enrollmentId: string }>;
}) {
  const user = await getAuthenticatedUser(await createClient());
  if (!user) return Response.json({ message: "로그인이 필요합니다." }, { status: 401 });

  const { jobId, enrollmentId } = await params;
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success || !z.uuid().safeParse(jobId).success || !z.uuid().safeParse(enrollmentId).success) {
    return Response.json({ message: "환불 정보와 날짜를 확인해 주세요." }, { status: 400 });
  }

  const { refundedAt, expected, details } = parsed.data;
  const { data: values, error } = await createAdminClient().rpc("save_roster_refund_processing", {
    p_job_id: jobId,
    p_enrollment_id: enrollmentId,
    p_actor_id: user.id,
    p_refunded_at: refundedAt,
    p_expected: expected,
    p_details: Object.values(details).some(Boolean) ? details : null,
  });
  if (error) {
    if (error.code === "40001") return Response.json({ message: "환불 내역이 변경되었습니다. 명단을 새로고침한 뒤 다시 입력해 주세요." }, { status: 409 });
    if (error.code === "P0002") return Response.json({ message: "명단을 찾을 수 없거나 접근 권한이 없습니다." }, { status: 404 });
    return Response.json({ message: "환불 정보를 저장하지 못했습니다." }, { status: 500 });
  }
  return Response.json({ values });
}
