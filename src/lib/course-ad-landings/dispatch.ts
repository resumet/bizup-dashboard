import "server-only";
import { readSheet } from "read-excel-file/node";
import writeXlsxFile from "write-excel-file/node";
import { createAdminClient } from "@/lib/supabase/admin";
import { normalizeOrderStudentPhone } from "@/lib/course-orders/student-roster";
import { completionVariables, messageInfo, MissingChatLink } from "./notification-content";
import { previewCompletion } from "./notification-preview";

type Channel = "alimtalk" | "lms";
type Person = { phone: string; name: string };
type Job = { id: string; action: "send"; channel: Channel; due: string; people: Person[];
  config: Parameters<typeof messageInfo>[0] & { template: string; code: string } };
type Check = { id: string; action: "cancel" | "history"; group: string };

async function shoong(path: string, body: object) {
  const response = await fetch("https://api.shoong.kr/send/" + path, {
    method: "POST", cache: "no-store", signal: AbortSignal.timeout(10000),
    headers: { Authorization: "Bearer " + process.env.SHOONG_API_KEY, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const result = await response.json();
  if (!response.ok || !result.success) throw new Error("슝 " + path + " 요청 실패");
  return result.data;
}

function fileUrl(url: string) {
  const target = new URL(url);
  if (target.protocol !== "https:" || !target.hostname.endsWith(".amazonaws.com")) throw new Error("슝 파일 주소 확인 필요");
  return target;
}

export async function notificationSheet(channel: Channel, templateCode: string, info: ReturnType<typeof messageInfo>, people: Person[]) {
  const { downloadUrl } = await shoong("template/download", {
    senderKey: process.env.SHOONG_SENDER_KEY, sendType: channel === "alimtalk" ? "at" : "lms", templateCode,
  });
  const response = await fetch(fileUrl(downloadUrl), { redirect: "error", signal: AbortSignal.timeout(10000), cache: "no-store" });
  if (!response.ok) throw new Error("슝 양식 다운로드 실패");
  const [cells] = await readSheet(Buffer.from(await response.arrayBuffer()));
  const header = cells.map(String);
  if (!header.includes("#{링크명}")) throw new MissingChatLink(channel, templateCode);
  if (header[0] !== "연락처") throw new Error("연락처 열을 확인하세요.");
  const rows = people.map(person => {
    const vars: Record<string,string> = completionVariables(channel, person.name, info);
    const phone = normalizeOrderStudentPhone(person.phone);
    if (!phone) throw new Error("신청자 전화번호 오류");
    return [phone, ...header.slice(1).map(label => {
      const key = /^#\{([^}]+)\}$/u.exec(label)?.[1];
      if (!key || !Object.hasOwn(vars,key)) throw new Error("지원하지 않는 템플릿 변수 " + label);
      return vars[key];
    })];
  });
  return writeXlsxFile([header,...rows], { sheet: "발송 데이터" }).toBuffer();
}

async function processJob(job: Job | Check) {
  const admin = createAdminClient();
  async function save(fields: Record<string,unknown>) {
    const { error } = await admin.from("ad_notice_batches").update({ ...fields, checked_at: new Date().toISOString() }).eq("id", job.id);
    if (error) throw new Error("예약 처리 상태 저장 실패");
  }
  if (job.action !== "send") {
    try {
      if (job.action === "cancel") {
        await shoong("cancel", { groupId: job.group });
        const { error } = await admin.rpc("release_cancelled_ad_notice", { batch: job.id });
        if (error) throw new Error("취소 저장 실패");
        return;
      }
      const detail = await shoong("history/detail", { groupId: job.group });
      const state = detail.status === "COMPLETED" ? "done" : ["FAILED","CANCELLED"].includes(detail.status) ? "failed" : "reserved";
      const { data: batch } = await admin.from("ad_notice_batches").select("recipients").eq("id",job.id).single();
      const sent = detail.sentCount ?? 0;
      const failed = Math.max(detail.failedCount ?? 0,
        batch && (state === "done" || state === "failed") ? batch.recipients - sent : 0);
      await save({ state, sent, failed });
    } catch {
      await save({ state: "reserved" });
      console.error("슝 예약 확인 실패", job.id);
    }
    return;
  }
  let uploading = false;
  try {
    const { config, channel } = job;
    const valid = job.people.filter(person => normalizeOrderStudentPhone(person.phone));
    if (!valid.length) throw new Error("유효한 수신번호 없음");
    const info = messageInfo(config,config.code);
    await previewCompletion(channel, info, config.template);
    const sheet = await notificationSheet(channel, config.template, info, valid);
    // A stop can arrive while the Shoong template is downloading.
    const batch = await admin.from("ad_notice_batches").select("course_id,created_at").eq("id",job.id).single();
    if (batch.error) throw new Error("예약 상태 확인 실패");
    const run = await admin.from("course_ad_notice_settings").select("course_id")
      .eq("course_id",batch.data.course_id).lte("started_at",batch.data.created_at).maybeSingle();
    if (run.error) throw new Error("자동 발송 상태 확인 실패");
    if (!run.data) {
      await save({ state: "checking" });
      const released = await admin.rpc("release_cancelled_ad_notice", { batch: job.id });
      if (released.error) throw new Error("중지된 예약 해제 실패");
      return;
    }
    const talk = channel === "alimtalk";
    const callbackNumber = process.env.SHOONG_CALLBACK_NUMBER?.replace(/\D/g,"");
    if (!talk && !callbackNumber) throw new Error("발신번호 누락");
    const { groupId, uploadUrl } = await shoong("bulk", bulkRequest(talk, config.template, valid.length, job.due, callbackNumber));
    if (!groupId || !uploadUrl) throw new Error("예약 그룹 누락");
    await save({ group_id: groupId, failed: job.people.length - valid.length });
    uploading = true;
    const upload = await fetch(fileUrl(uploadUrl), { method: "PUT", body: new Uint8Array(sheet),
      headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" },
      redirect: "error", signal: AbortSignal.timeout(20000) });
    if (!upload.ok) throw new Error("슝 파일 등록 실패");
    await save({ state: "reserved" });
  } catch (error) {
    await save(uploading ? { state: "unknown" } : { state: "failed", failed: job.people.length,
      template_error: error instanceof MissingChatLink ? error.message : null });
    console.error("슝 예약 등록 확인 필요", job.id);
  }
}

export function bulkRequest(talk: boolean, template: string, count: number, due: string, callbackNumber?: string) {
  if (!Number.isFinite(Date.parse(due))) throw new Error("예약 일시 오류");
  return {
    sendType: talk ? "at" : "lms", excelRowCount: count,
    channelConfig: { senderkey: process.env.SHOONG_SENDER_KEY, [talk ? "templatecode" : "templateCode"]: template },
    ...(!talk && { callbackNumber }), ...(Date.parse(due) > Date.now() && { scheduledAt: due }),
  };
}

export async function dispatchNotices() {
  const admin = createAdminClient();
  const deadline = Date.now() + 45000;
  let count = 0;
  while (count < 16 && Date.now() < deadline) {
    const { data, error } = await admin.rpc("claim_ad_notice");
    if (error) throw new Error("예약 조회 실패");
    if (!data) break;
    await processJob(data);
    count++;
  }
  return count;
}
