import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { checked } from "@/lib/email-nurturing/worker";
import { link } from "@/lib/email-nurturing/model";
type Context = { params: Promise<{ parts: string[] }> };
const headers = {
  "Cache-Control": "no-store, private",
  "Referrer-Policy": "no-referrer",
  "X-Robots-Tag": "noindex",
};
function page(body: string) {
  return new Response(
    '<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>비즈업클래스</title><main style="margin:10vh auto;max-width:32rem;font-family:sans-serif"><h2>비즈업클래스</h2>' +
      body +
      "</main></html>",
    {
      headers: {
        ...headers,
        "Content-Type": "text/html; charset=utf-8",
        "Content-Security-Policy":
          "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'",
      },
    },
  );
}
const missing = () => new Response(null, { status: 404 });
async function find(token: string) {
  if (!z.uuid().safeParse(token).success) return null;
  return checked(
    await createAdminClient()
      .from("email_jobs")
      .select("id,links")
      .eq("token", token)
      .maybeSingle(),
  );
}
export async function GET(_req: Request, ctx: Context) {
  const [token, kind, index] = (await ctx.params).parts;
  if (token === "preview")
    return page("테스트 이메일에서는 수신거부가 처리되지 않습니다.");
  const job = await find(token);
  if (!job) return missing();
  if (kind === "unsubscribe")
    return page(
      '<form method="post"><button type="submit">광고 이메일 수신거부</button></form>',
    );
  const db = createAdminClient();
  if (kind === "open") {
    checked(await db.from("email_events").insert({ job_id: job.id, kind }));
    return new Response(
      Buffer.from("R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==", "base64"),
      { headers: { ...headers, "Content-Type": "image/gif" } },
    );
  }
  if (kind !== "click" || !/^\d+$/.test(index) || !job.links[Number(index)])
    return missing();
  const url = new URL(link(job.links[Number(index)]));
  const id = crypto.randomUUID();
  checked(
    await db
      .from("email_events")
      .insert({ job_id: job.id, kind, link: url.href, id }),
  );
  if (["bizupclass.com", "www.bizupclass.com"].includes(url.hostname))
    url.searchParams.set("bizup_click_id", id);
  return new Response(null, {
    status: 302,
    headers: { ...headers, Location: url.href },
  });
}
export async function POST(request: Request, ctx: Context) {
  const [token, kind] = (await ctx.params).parts;
  const db = createAdminClient();
  if (token === "ses") {
    const secret = process.env.EMAIL_EVENT_SECRET;
    if (
      !secret ||
      secret.length < 32 ||
      request.headers.get("x-bizup-event-key") !== secret
    )
      return new Response(null, { status: 403 });
    const event = z
      .object({
        source: z.literal("aws.ses"),
        id: z.string().min(1),
        time: z.iso.datetime(),
        detail: z.object({
          eventType: z.string(),
          mail: z.object({
            messageId: z.string().min(1),
            tags: z.object({ job: z.array(z.string()) }).passthrough(),
          }),
          bounce: z.object({ bounceType: z.string() }).optional(),
        }),
      })
      .safeParse(await request.json());
    if (!event.success) return new Response(null, { status: 400 });
    const { detail, id, time } = event.data;
    const job = detail.mail.tags.job[0];
    const status: Record<string, string> = {
      Send: "accepted",
      Delivery: "delivered",
      Bounce: "bounced",
      Complaint: "complained",
      Reject: "failed",
      RenderingFailure: "failed",
      "Rendering Failure": "failed",
    };
    if (
      job !== "test" &&
      z.uuid().safeParse(job).success &&
      Object.hasOwn(status, detail.eventType)
    ) {
      checked(
        await db.rpc("email_event", {
          job,
          event_kind: status[detail.eventType],
          event_time: time,
          event_key: id,
          message_id: detail.mail.messageId,
          hard: detail.bounce?.bounceType === "Permanent",
        }),
      );
    }
    return new Response(null, { status: 204 });
  }
  if (kind !== "unsubscribe") return missing();
  const job = await find(token);
  if (!job) return missing();
  checked(
    await db.rpc("email_event", {
      job: job.id,
      event_kind: "unsubscribed",
      event_time: new Date().toISOString(),
      event_key: "unsubscribe:" + job.id,
      message_id: null,
      hard: false,
    }),
  );
  return page("광고 이메일 수신거부가 완료되었습니다.");
}
