import { z } from "zod";
import { start } from "workflow/api";
import { authorizeFreeStudents, FreeStudentsError } from "@/lib/free-students/server";
import { dispatches, prepareDispatch, registeredTemplates } from "@/lib/webinar-messages/server";
import { slots } from "@/lib/webinar-messages/model";
import { sendAddressBookMessagesWorkflow } from "@/workflows/address-book-message";

type Context = { params: Promise<{ courseId: string }> };
const channel = z.literal("talk");
const slot = z.string().refine(value => slots.some(s => s.id === value));
const revision = z.number().int().nonnegative();
const date = z.iso.datetime({ offset: true }).nullable();
const input = z.discriminatedUnion("action", [
  z.object({ action: z.literal("schedule"), session: z.enum(["webinar","encore1","encore2"]), revision,
    start: date }),
  z.object({ action: z.literal("saveText"), slot, revision, body: z.string().max(30000) }),
  z.object({ action: z.literal("save"), slot, channel, revision, template: z.string().min(1),
    variables: z.record(z.string().max(150),z.string().trim().max(3000)) }),
  z.object({ action: z.literal("preview"), slot, channel }),
  z.object({ action: z.literal("send"), slot, channel, token: z.string().regex(/^[a-f0-9]{64}$/) }),
]);
function failure(error: unknown) {
  return Response.json({ message: error instanceof FreeStudentsError ? error.message : "요청을 처리하지 못했습니다. 화면을 새로고침해 확인해 주세요." },
    { status: error instanceof FreeStudentsError ? error.status : 500 });
}
export async function GET(_: Request, { params }: Context) {
  try { return Response.json(await dispatches(await authorizeFreeStudents((await params).courseId)), { headers: { "Cache-Control": "no-store" } }); }
  catch (error) { return failure(error); }
}
export async function POST(request: Request, { params }: Context) {
  try {
    if (request.headers.get("origin") && request.headers.get("origin") !== new URL(request.url).origin) throw new FreeStudentsError("요청 출처를 확인해 주세요.",403);
    const access = await authorizeFreeStudents((await params).courseId);
    const { admin, course, user } = access;
    const parsed = input.safeParse(await request.json().catch(() => null));
    if (!parsed.success) throw new FreeStudentsError("일정, 링크 및 입력값을 확인해 주세요.");
    const body = parsed.data;
    if (body.action === "schedule" || body.action === "save" || body.action === "saveText") {
      let write;
      if (body.action === "schedule") {
        const values = { starts_at: body.session === "webinar" ? null : body.start, ends_at: null, revision: body.revision + 1 };
        const db = admin.from("webinar_message_sessions");
        write = body.revision ? db.update(values).eq("course_id",course.id).eq("session_key",body.session).eq("revision",body.revision)
          : db.insert({ ...values, course_id: course.id, session_key: body.session });
      } else if (body.action === "saveText") {
        const db = admin.from("webinar_message_drafts");
        const values = { text_body: body.body, template_id: null, variables: {}, revision: body.revision + 1 };
        write = body.revision ? db.update(values).eq("course_id",course.id).eq("slot",body.slot).eq("channel","text").eq("revision",body.revision)
          : db.insert({...values, course_id:course.id, slot:body.slot, channel:"text"});
      } else {
        const [templates, history] = await Promise.all([registeredTemplates(access), dispatches(access)]);
        if (history.some(job => job.webinar_slot === body.slot && job.webinar_channel === body.channel)) throw new FreeStudentsError("이미 발송을 요청한 항목입니다.",409);
        const t = templates.find(t => t.id === body.template);
        if (!t || (["at","ai"].includes(t.type) ? "talk" : "text") !== body.channel) throw new FreeStudentsError("채널에 맞는 등록 템플릿을 선택해 주세요.");
        const values = { template_id: t.id, variables: Object.fromEntries(Object.entries(body.variables).filter(([key]) => t.keys.includes(key))), revision: body.revision + 1 };
        const db = admin.from("webinar_message_drafts");
        write = body.revision ? db.update(values).eq("course_id",course.id).eq("slot",body.slot).eq("channel",body.channel).eq("revision",body.revision)
          : db.insert({ ...values, course_id: course.id, slot: body.slot, channel: body.channel });
      }
      const { data, error } = await write.select("revision").maybeSingle();
      if (error?.code === "23505" || (!error && !data)) throw new FreeStudentsError("다른 운영자가 먼저 저장했습니다. 새로고침 후 다시 시도해 주세요.",409);
      if (error) throw error;
      return Response.json(data);
    }
    const prepared = await prepareDispatch(access, body.slot, body.channel);
    if (body.action === "preview") return Response.json({ token: prepared.token, content: prepared.content, count: prepared.recipients.length });
    if (body.token !== prepared.token) throw new FreeStudentsError("명단 또는 문구가 변경되었습니다. 미리보기를 다시 확인해 주세요.",409);
    const { data: id, error } = await admin.rpc("reserve_webinar_message", {
      p_course: course.id, p_slot: body.slot, p_channel: body.channel, p_actor: user.id, p_draft_revision: prepared.draft.revision,
      p_session_revision: prepared.schedule.revision, p_roster_version: prepared.rosterVersion, p_provider: prepared.provider, p_contacts: prepared.recipients,
    });
    if (error || !id) throw new FreeStudentsError(error?.code === "23505" ? "이미 발송을 요청한 항목입니다." : "발송 대상을 확보하지 못했습니다. 명단과 일정을 다시 확인해 주세요.",409);
    try {
      await start(sendAddressBookMessagesWorkflow, [{ messageJobId: id, bookId: course.id, webinarRoster: true, provider: prepared.provider,
        templateCode: prepared.template.code, sendType: prepared.template.type, recipientNameVariables: prepared.names,
        inputVariables: prepared.variables, scope: "all", keyword: "", selectedIds: [] }]);
    } catch {
      // A lost acknowledgement can follow a successful enqueue. Preserve the unique reservation.
      await admin.from("address_book_message_jobs").update({webinar_start_unconfirmed:true}).eq("id",id).eq("status","processing");
      throw new FreeStudentsError("발송 작업의 접수 여부를 확인 중입니다. 발송 이력을 확인해 주세요.",503);
    }
    return Response.json({ id }, { status: 202 });
  } catch (error) { return failure(error); }
}
