import { start } from "workflow/api";
import { emailNurturing } from "@/workflows/email-nurturing";
import { live } from "@/lib/email-nurturing/ses";
export async function GET(request: Request) {
  if (
    !process.env.CRON_SECRET ||
    request.headers.get("authorization") !== "Bearer " + process.env.CRON_SECRET
  )
    return new Response(null, { status: 401 });
  if (!live()) return Response.json({ enabled: false });
  const run = await start(emailNurturing, [true]);
  return Response.json({ run: run.runId });
}
