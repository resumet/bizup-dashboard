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
  if (token?.startsWith("test-")) {
    const id = token.slice(5);
    if (!z.uuid().safeParse(id).success) return null;
    return checked(await createAdminClient().from("email_test_runs").select("id,links")
      .eq("id",id).is("reset_at",null).maybeSingle());
  }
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
  if (token === "letter") {
    if (!z.uuid().safeParse(kind).success || index) return missing();
    const snapshot = checked(await createAdminClient().from("email_letter_snapshots")
      .select("html").eq("id",kind).maybeSingle());
    if (!snapshot) return missing();
    return new Response(snapshot.html,{headers:{...headers,
      "Content-Type":"text/html; charset=utf-8",
      "Content-Security-Policy":"default-src 'none'; img-src https:; media-src https:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
    }});
  }
  if (token === "preview")
    return page("테스트 이메일에서는 수신거부가 처리되지 않습니다.");
  const job = await find(token);
  if (!job) return missing();
  if (kind === "unsubscribe")
    return page(
      (token.startsWith("test-") ? "테스트 주소에만 적용됩니다. 고객 수신 설정은 변경되지 않습니다." : "") +
      '<form method="post"><button type="submit">광고 이메일 수신거부</button></form>',
    );
  const db = createAdminClient();
  if (kind === "open") {
    if (token.startsWith("test-"))
      checked(await db.from("email_test_runs").update({opened_at:new Date().toISOString()}).eq("id",job.id).is("opened_at",null));
    else checked(await db.from("email_events").insert({ job_id: job.id, kind }));
    return new Response(
      Buffer.from("R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==", "base64"),
      { headers: { ...headers, "Content-Type": "image/gif" } },
    );
  }
  if (kind !== "click" || !/^\d+$/.test(index) || !job.links[Number(index)])
    return missing();
  const url = new URL(link(job.links[Number(index)]));
  if (token.startsWith("test-")) {
    checked(await db.from("email_test_runs").update({clicked_at:new Date().toISOString()}).eq("id",job.id).is("clicked_at",null));
    return new Response(null,{status:302,headers:{...headers,Location:url.href}});
  }
  const id = crypto.randomUUID();
  checked(
    await db
      .from("email_events")
      .insert({ job_id: job.id, kind, link: url.href, id }),
  );
  if (["bizupclass.com", "www.bizupclass.com"].includes(url.hostname) || (url.origin === new URL(_req.url).origin && url.pathname.startsWith("/public/letters/")))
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
          bounce: z.object({
            bounceType: z.string().min(1),
            bounceSubType: z.string().nullish(),
            bouncedRecipients: z.array(z.object({
              emailAddress: z.string().nullish(),
              status: z.string().nullish(),
              diagnosticCode: z.string().nullish(),
            })).optional(),
          }).optional(),
        }),
      })
      .safeParse(await request.json());
    if (!event.success) return new Response(null, { status: 400 });
    const { detail, id, time } = event.data;
    const job = detail.mail.tags.job[0];
    if (detail.eventType === "Bounce") {
      if (!detail.bounce) return new Response(null, { status: 400 });
      if (job === "test" || z.uuid().safeParse(job?.replace(/^test-/, "")).success) {
        checked(await db.rpc("record_ses_bounce", {
          p_tag: job, p_event: id, p_time: time,
          p_message: detail.mail.messageId, p_bounce: detail.bounce,
        }));
      }
      return new Response(null, { status: 204 });
    }
    const status: Record<string, string> = {
      Send: "accepted",
      Delivery: "delivered",
      Complaint: "complained",
      Reject: "failed",
      RenderingFailure: "failed",
      "Rendering Failure": "failed",
    };
    if (job?.startsWith("test-") && z.uuid().safeParse(job.slice(5)).success && Object.hasOwn(status,detail.eventType)) {
      const state = status[detail.eventType];
      const patch = state === "accepted" ? {accepted_at:time}
        : state === "delivered" ? {delivered_at:time} : {failure:state};
      checked(await db.from("email_test_runs").update(patch).eq("id",job.slice(5)));
    } else if (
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
          hard: false,
        }),
      );
    }
    return new Response(null, { status: 204 });
  }
  if (kind !== "unsubscribe") return missing();
  const job = await find(token);
  if (!job) return missing();
  if (token.startsWith("test-")) {
    checked(await db.from("email_test_runs").update({unsubscribed_at:new Date().toISOString()})
      .eq("id",job.id).is("reset_at",null).is("unsubscribed_at",null));
    return page("테스트 수신거부가 완료되었습니다. 고객 수신 설정은 변경되지 않았습니다.");
  }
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
