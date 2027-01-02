import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { type Campaign, type Settings, type Course, approvedReceipt, validEmail } from "./model";
import { capacity, origin, sendMail } from "./ses";
import { renderMail } from "./render";
import { DeliveryBlocked, safetyCheck } from "./safety";

export function checked<T>(result: {
  data: T;
  error: { message: string } | null;
}) {
  if (result.error) throw new Error(result.error.message);
  return result.data;
}
export async function enqueue() {
  if ((await safetyCheck()) !== "allow") return;
  const db = createAdminClient();
  for (let i = 0; i < 12; i++)
    if (!checked(await db.rpc("email_enqueue"))) break;
}
type Claim = {
  recipient_name: string | null;
  id: string;
  course_id: string;
  campaign_id: string;
  email: string;
  lease: string;
  token: string;
  attempts: number;
};
export async function dispatch(limit: number) {
  if ((await safetyCheck()) !== "allow") return 0;
  const db = createAdminClient();
  const jobs = checked(
    await db.rpc("email_claim", { batch_size: limit }),
  ) as Claim[];
  const contexts = new Map<
    string,
    Promise<Awaited<ReturnType<typeof context>>>
  >();
  async function context(courseId: string) {
    const [course, settings, campaigns] = await Promise.all([
      db
        .from("courses")
        .select("id,name,instructor_name,free_webinar_at")
        .eq("id", courseId)
        .single(),
      db.from("email_settings").select("*").eq("course_id", courseId).single(),
      db
        .from("email_campaigns")
        .select("id,step,content,template_id,days,at_time,due,enabled,activated")
        .eq("course_id", courseId)
        .in("id", [...new Set(jobs.map((j) => j.campaign_id))]),
    ]);
    return {
      course: checked(course) as Course,
      settings: checked(settings) as Settings,
      campaigns: checked(campaigns) as Campaign[],
    };
  }
  await Promise.all(
    jobs.map(async (job) => {
      if (!contexts.has(job.course_id))
        contexts.set(job.course_id, context(job.course_id));
      const { course, settings, campaigns } = await contexts.get(
        job.course_id,
      )!;
      const c = campaigns.find((item) => item.id === job.campaign_id);
      if (!c) return;
      let mail;
      try {
        if (c.step === "welcome" && !approvedReceipt(c.content))
          throw new Error("신청 완료 안내의 정보성 문구를 확인하고 다시 승인하세요.");
        if (!validEmail(job.email)) throw new Error("신청자 정보 확인 필요");
        mail = await renderMail(
          c.content,
          course,
          settings,
          job.recipient_name ?? "",
          origin(),
          c.step !== "welcome",
          job.token,
        );
      } catch (err) {
        checked(
          await db
            .from("email_jobs")
            .update({
              status: "failed",
              error:
                err instanceof Error
                  ? err.message.slice(0, 240)
                  : "본문 확인 필요",
            })
            .eq("id", job.id)
            .eq("lease", job.lease)
            .eq("status", "queued"),
        );
        return;
      }
      if (
        !checked(
          await db.rpc("email_begin", {
            job: job.id,
            claim: job.lease,
            urls: mail.links,
            webinar: course.free_webinar_at,
            approved: c.activated,
            subject_line: mail.subject.replaceAll(
              mail.unsubscribe,
              "[수신거부]",
            ),
            body_copy: mail.text
              .replaceAll(mail.unsubscribe, "[수신거부]")
              .replace(
                /https:\/\/[^\s\]]+\/api\/email-public\/[\da-f-]+\/click\/(\d+)/gi,
                (_, index: string) => mail.links[Number(index)] ?? "[링크]",
              ),
          }),
        )
      )
        return;
      let message: string;
      try {
        message = await sendMail(job.email, mail, job.id);
      } catch (err) {
        const code = err instanceof Error ? err.name : "";
        const retry = code === "TooManyRequestsException" && job.attempts < 3;
        checked(
          await db
            .from("email_jobs")
            .update({
              status: err instanceof DeliveryBlocked ? err.status : retry ? "queued" : "failed",
              error:
                err instanceof DeliveryBlocked ? err.message : code === "TooManyRequestsException"
                  ? "SES 한도 초과"
                  : code + " · SES 이벤트 대조 필요",
              lease: null,
              leased_until: retry ? new Date(Date.now() + 60000).toISOString() : null,
            })
            .eq("id", job.id)
            .eq("status", "sending"),
        );
        return;
      }
      checked(
        await db.rpc("email_event", {
          job: job.id,
          event_kind: "accepted",
          event_time: new Date().toISOString(),
          event_key: "request:" + message,
          message_id: message,
          hard: false,
        }),
      );
    }),
  );
  return jobs.length;
}
export { capacity };
