import "server-only";
import { createHash } from "node:crypto";
import { authorizeFreeStudents, FreeStudentsError, loadFreeStudents } from "@/lib/free-students/server";
import { normalizePhoneForStorage } from "@/lib/import/roster";
import { getPhoneSendError } from "@/lib/messages/phone";
import { getMessageProvider } from "@/lib/messages/provider";
import { messageValues, previewMessage, slots, type Channel, type Dispatch, type Draft, type Schedule, type Session, type Template } from "./model";

export type Access = Awaited<ReturnType<typeof authorizeFreeStudents>>;
export async function registeredTemplates({ admin, course }: Access) {
  const templates: Template[] = [];
  for (let from = 0; ; from += 500) {
    const { data, error } = await admin.from("message_templates")
      .select("id,name,template_code,send_type,variable_names,message_template_previews(workspace_id,body)")
      .or(`workspace_id.eq.${course.workspace_id},and(workspace_id.is.null,is_system.eq.true)`)
      .eq("message_template_previews.workspace_id", course.workspace_id)
      .in("send_type", ["sms","lms","at","ai"]).order("name").order("id").range(from, from + 499);
    if (error) throw new FreeStudentsError("메시지 템플릿을 불러오지 못했습니다.", 500);
    for (const row of data) templates.push({ id: row.id, name: row.name, code: row.template_code, type: row.send_type,
      keys: row.variable_names ?? [], body: row.message_template_previews[0]?.body ?? "" });
    if (data.length < 500) return templates;
  }
}
export async function dispatches({ admin, course }: Access) {
  const { data, error } = await admin.from("address_book_message_jobs")
    .select("webinar_slot,webinar_channel,status,requested_count,success_count,failed_count,created_at,webinar_start_unconfirmed").eq("webinar_course_id",course.id);
  if (error) throw new FreeStudentsError("발송 이력을 불러오지 못했습니다.", 500);
  return data.map(job => ({...job,status: job.status === "processing" && job.webinar_start_unconfirmed && !job.success_count && !job.failed_count ? "unconfirmed" : job.status})) as Dispatch[];
}
export async function loadPlanner(access: Access) {
  const { admin, course } = access;
  const [settings, drafts, templates, history, snapshot] = await Promise.all([
    admin.from("webinar_message_sessions").select("session_key,starts_at,ends_at,live_link,revision").eq("course_id",course.id),
    admin.from("webinar_message_drafts").select("slot,channel,template_id,variables,revision").eq("course_id",course.id),
    registeredTemplates(access), dispatches(access), loadFreeStudents(admin, course.id),
  ]);
  if (settings.error || drafts.error) throw new FreeStudentsError("웨비나 메시지 설정을 불러오지 못했습니다.", 500);
  const schedules = {} as Record<Session, Schedule>;
  for (const key of ["webinar","encore1","encore2"] as const) {
    const row = settings.data.find(r => r.session_key === key);
    schedules[key] = { starts_at: key === "webinar" ? course.free_webinar_at : row?.starts_at ?? null,
      ends_at: row?.ends_at ?? null, live_link: row?.live_link ?? (key === "webinar" ? course.webinar_youtube_live_url ?? "" : ""), revision: row?.revision ?? 0 };
  }
  const contacts = new Map<string,string>();
  for (const person of snapshot?.rows ?? []) {
    const phone = normalizePhoneForStorage(person.phone);
    if (!phone || getPhoneSendError(phone)) continue;
    if (!contacts.get(phone)) contacts.set(phone, String(person.username || "").trim());
  }
  const state = { course: { id: course.id, name: course.name, instructor_name: course.instructor_name, freeChatLink:course.free_kakao_room_1_link ?? "" }, schedules, templates, history,
    drafts: Object.fromEntries(drafts.data.map(r => [r.slot + "/" + r.channel, r as Draft])) as Record<string,Draft>,
    targetCount: contacts.size, excluded: (snapshot?.rows.length ?? 0) - contacts.size, sample: contacts.values().next().value || "신청자" };
  return { state, contacts, rosterVersion: snapshot?.updated_at };
}
export type Planner = Awaited<ReturnType<typeof loadPlanner>>["state"];
export async function prepareDispatch(access: Access, slotId: string, channel: Channel) {
  const { state, contacts, rosterVersion } = await loadPlanner(access);
  const slot = slots.find(s => s.id === slotId);
  const draft = state.drafts[slotId + "/" + channel];
  const template = state.templates.find(t => t.id === draft?.template_id);
  if (!slot || !draft || !template) throw new FreeStudentsError("발송할 문구를 먼저 저장해 주세요.");
  if (state.history.some(j => j.webinar_slot === slotId && j.webinar_channel === channel)) throw new FreeStudentsError("이미 발송을 요청한 항목입니다.", 409);
  if (!contacts.size || !rosterVersion) throw new FreeStudentsError("발송 가능한 무료수강생이 없습니다. 무료 명단을 업데이트해 주세요.");
  const schedule = state.schedules[slot.session];
  if (!schedule.starts_at) throw new FreeStudentsError("회차의 시작 일정을 먼저 입력해 주세요.");
  const { names, variables } = messageValues(template, state.course, slot.session, schedule, draft.variables);
  const missing = Object.keys(variables).filter(key => !variables[key]);
  if (missing.length) throw new FreeStudentsError("입력이 필요한 항목: " + missing.join(", "));
  const recipients = Array.from(contacts, ([phone,name]) => ({phone,name: name || "신청자"}));
  const provider = getMessageProvider(channel === "text" ? "shoong" : undefined);
  provider.validateCustomSendType(template.type);
  const preview = previewMessage(template, variables, names, state.sample);
  const content = preview.content;
  const token = createHash("sha256").update(JSON.stringify([state.course.id,slotId,channel,template.id,template.code,template.type,
    draft.revision,schedule,rosterVersion,recipients,variables,content,provider.name])).digest("hex");
  return { token, content, recipients, rosterVersion, template, variables, names, provider: provider.name, draft, schedule };
}
