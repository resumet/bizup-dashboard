import { start } from "workflow/api";
import { emailNurturing } from "@/workflows/email-nurturing";
import { live } from "@/lib/email-nurturing/ses";
export const maxDuration = 120;
export async function GET(request: Request) {
  if (
    !process.env.CRON_SECRET ||
    request.headers.get("authorization") !== "Bearer " + process.env.CRON_SECRET
  )
    return new Response(null, { status: 401 });
  const run = live() ? await start(emailNurturing, [true]) : null;
  return Response.json({run:run?.runId});
}
