import { start } from "workflow/api";
import { emailNurturing } from "@/workflows/email-nurturing";
import { live } from "@/lib/email-nurturing/ses";
import { dispatchNotices } from "@/lib/course-ad-landings/dispatch";
export const maxDuration = 120;
export async function GET(request: Request) {
  if (
    !process.env.CRON_SECRET ||
    request.headers.get("authorization") !== "Bearer " + process.env.CRON_SECRET
  )
    return new Response(null, { status: 401 });
  const [email, notices] = await Promise.allSettled([
    live() ? start(emailNurturing, [true]) : Promise.resolve(null),
    dispatchNotices(),
  ]);
  const failed = email.status === "rejected" || notices.status === "rejected";
  if (failed) console.error("예약 작업 오류", email.status, notices.status);
  return Response.json({
    run: email.status === "fulfilled" ? email.value?.runId : undefined,
    notices: notices.status === "fulfilled" ? notices.value : null,
  }, { status: failed ? 500 : 200 });
}
