import { z } from "zod";
import { randomUUID } from "node:crypto";
import { salesContext } from "@/lib/post-sales/server";
import { courseDocumentErrorResponse } from "@/lib/course-documents/server";
import { messageInfo, sendCompletion } from "@/lib/course-ad-landings/notifications";
import { previewCompletion } from "@/lib/course-ad-landings/notification-preview";
import { channels, scheduleInput, slots, stampSchedule, templateCode } from "@/lib/course-ad-landings/schedule";
import { notificationSheet } from "@/lib/course-ad-landings/dispatch";

const input = z.object({
  action: z.enum(["save", "alimtalk", "lms", "preview-alimtalk", "preview-lms"]),
  revision: z.uuid().nullable(),
  code: z.string().trim().max(30),
  alimtalk: z.boolean(),
  lms: z.boolean(),
  immediate: z.object({ alimtalk: templateCode, lms: templateCode }),
  schedule: scheduleInput.optional(),
  slot: z.enum(slots).optional(),
}).strict();

const conflict = () => Response.json({ message: "발송 설정이 변경되었습니다. 새로고침 후 다시 확인해 주세요." }, { status: 409 });

export async function PATCH(request: Request, { params }: { params: Promise<{ courseId: string }> }) {
  try {
    if (!request.headers.get("content-type")?.startsWith("application/json")) return new Response(null, { status: 415 });
    const { courseId } = await params;
    const { admin } = await salesContext(courseId);
    const { action, revision } = z.object({ action: z.enum(["start","stop"]), revision: z.uuid() }).strict().parse(await request.json());
    const table = admin.from("course_ad_notice_settings");
    const current = await table.select("started_at,notify_alimtalk,notify_lms,notification_schedule,free_chat_code,courses!inner(name,free_webinar_at,free_kakao_room_1_short_link)")
      .eq("course_id",courseId).eq("revision",revision).maybeSingle();
    if (current.error) throw new Error("자동 발송 상태를 확인하지 못했습니다.");
    const row = current.data;
    if (!row || Boolean(row.started_at) === (action === "start")) return conflict();
    if (action === "start") {
      if (!row.notify_alimtalk && !row.notify_lms && !row.notification_schedule.some((r: { alimtalkSince?: string; lmsSince?: string }) => r.alimtalkSince || r.lmsSince)) {
        throw new Error("발송할 시점과 채널을 선택하고 설정을 저장해 주세요.");
      }
      messageInfo(Array.isArray(row.courses) ? row.courses[0] : row.courses,row.free_chat_code);
    }
    const result = await table.update({ started_at: action === "start" ? new Date().toISOString() : null, revision: randomUUID() })
      .eq("course_id",courseId).eq("revision",revision).select("revision").maybeSingle();
    if (result.error) throw new Error("자동 발송 상태 변경에 실패했습니다.");
    if (!result.data) return conflict();
    return Response.json({ running: action === "start", revision: result.data.revision });
  } catch (error) { return courseDocumentErrorResponse(error); }
}

export async function GET(request: Request, { params }: { params: Promise<{ courseId: string }> }) {
  try {
    const { courseId } = await params;
    const { admin } = await salesContext(courseId);
    const offset = z.coerce.number().int().min(0).parse(new URL(request.url).searchParams.get("offset") ?? 0);
    const [counts, history] = await Promise.all([
      admin.from("ad_notice_counts").select("slot,channel,pending").eq("course_id",courseId),
      admin.from("ad_notice_batches").select("slot,channel,state,due_at,recipients,sent,failed,group_id,template_error")
        .eq("course_id",courseId).order("created_at",{ascending:false}).order("id").range(offset,offset+25),
    ]);
    if (counts.error || history.error) throw new Error("발송 내역을 조회하지 못했습니다.");
    return Response.json({ counts: counts.data, history: history.data.slice(0,25), more: history.data.length > 25 },
      { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return courseDocumentErrorResponse(error); }
}

export async function POST(request: Request, { params }: { params: Promise<{ courseId: string }> }) {
  try {
    if (!request.headers.get("content-type")?.startsWith("application/json")) return new Response(null, { status: 415 });
    const { courseId } = await params;
    const { admin, course } = await salesContext(courseId);
    const { action, code, alimtalk, lms, schedule, slot, immediate, revision } = input.parse(await request.json());
    const active = schedule?.some(row => row.alimtalkEnabled || row.lmsEnabled);
    if (action !== "save" || alimtalk || lms || active) {
      const { data, error } = await admin.from("courses").select("free_webinar_at").eq("id", courseId).single();
      if (error) throw new Error("웨비나 일시를 확인할 수 없습니다.");
      const preview = action === "preview-alimtalk" || action === "preview-lms";
      const info = messageInfo({ ...course, ...data }, code || (preview ? "[입장코드 미입력]" : ""));
      if (action !== "save") {
        const channel = action.endsWith("alimtalk") ? "alimtalk" : "lms";
        const template = slot ? schedule?.find(row => row.slot === slot)?.[channel] : immediate[channel];
        if (!template) throw new Error("슝 템플릿 코드를 입력해 주세요.");
        if (preview) return Response.json(await previewCompletion(channel, info, template));
        const status = await sendCompletion(channel, { applicant_name: "테스트", phone: "01023787490" }, info, template);
        if (status !== "accepted") throw new Error(status === "unknown"
          ? "접수 여부가 불확실합니다. 재발송 전에 슝 내역을 확인하세요."
          : "슝 테스트 발송에 실패했습니다. 템플릿과 발신 설정을 확인하세요.");
        return Response.json({ status });
      }
      await Promise.all(channels.map(async channel => {
        if (channel === "alimtalk" ? alimtalk : lms) {
          if (!immediate[channel]) throw new Error("신청 직후 템플릿 코드를 입력해 주세요.");
          const content = await previewCompletion(channel, info, immediate[channel]);
          if ((content.title + content.body).includes("#{")) throw new Error("신청 직후 템플릿에 지원하지 않는 변수가 있습니다.");
        }
        const codes = new Set(schedule?.filter(row => row[`${channel}Enabled`]).map(row => row[channel]));
        for (const template of codes) {
          if (!template) throw new Error("활성화한 시점의 템플릿 코드를 입력해 주세요.");
          const content = await previewCompletion(channel, info, template);
          if ((content.title + content.body).includes("#{")) throw new Error("지원하지 않는 템플릿 변수가 있습니다.");
          await notificationSheet(channel, template, info, [{ name: "테스트", phone: "01000000000" }]);
        }
      }));
    }
    const current = await admin.from("course_ad_notice_settings").select("notification_schedule").eq("course_id",courseId).maybeSingle();
    if (current.error) throw new Error("기존 예약 정보를 확인하지 못했습니다.");
    const rules = schedule && stampSchedule(schedule, current.data?.notification_schedule ?? [], new Date().toISOString());
    const values = {
      started_at: null, revision: randomUUID(),
      course_id: courseId, notify_alimtalk: alimtalk, notify_lms: lms, free_chat_code: code,
      alimtalk_template: immediate.alimtalk, lms_template: immediate.lms, ...(rules && { notification_schedule: rules }),
    };
    const table = admin.from("course_ad_notice_settings");
    const saved = await (revision ? table.update(values).eq("course_id",courseId).eq("revision",revision) : table.insert(values))
      .select("revision").maybeSingle();
    if (saved.error?.code === "23505" || (!saved.error && !saved.data)) return conflict();
    if (saved.error) throw new Error("발송 설정을 저장하지 못했습니다.");
    return Response.json({ saved: true, running: false, revision: values.revision });
  } catch (error) { return courseDocumentErrorResponse(error); }
}
