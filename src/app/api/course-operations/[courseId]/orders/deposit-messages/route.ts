import { createHash } from "node:crypto";
import { z } from "zod";
import { authorizeCourseOrders, CourseOrderError, courseOrderErrorResponse } from "@/lib/course-orders/server";
import { prepareDepositMessage, type DepositTemplate } from "@/lib/course-orders/deposit-reminder";
import { isAwaitingDeposit } from "@/lib/course-orders/filter";
import { sendShoongCustomMessage, type ShoongSendResult } from "@/lib/shoong/client";

type Context = { params: Promise<{ courseId: string }> };
type Access = Awaited<ReturnType<typeof authorizeCourseOrders>>;
const headers = { "Cache-Control": "no-store" };
const inputSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("account"), orderId: z.uuid(), revision: z.string().max(60),
    bank: z.string().trim().min(1).max(50), account: z.string().trim().regex(/^(?=(?:\D*\d){6,24}\D*$)\d+(?:-\d+)*$/),
    deadline: z.iso.datetime({ offset: true }) }),
  z.object({ action: z.literal("send"), orderId: z.uuid(), phone: z.string().length(11), name: z.string().max(500),
    body: z.string().min(1).max(30000), code: z.string().min(1).max(250), sendType: z.string().min(1).max(40),
    manual: z.record(z.string().max(150), z.string().max(2000)), bindings: z.record(z.string().max(150), z.string().max(2000)) }),
]);

async function registeredTemplates({ admin, course }: Access, code?: string): Promise<DepositTemplate[]> {
  const templates: DepositTemplate[] = [];
  for (let offset = 0; ; offset += 500) {
    let query = admin.from("message_templates")
      .select("name,template_code,send_type,variable_names,message_template_previews(workspace_id,body)")
      .or(`workspace_id.eq.${course.workspace_id},and(workspace_id.is.null,is_system.eq.true)`)
      .eq("message_template_previews.workspace_id", course.workspace_id).order("name").order("id");
    if (code) query = query.eq("id", code);
    const { data, error } = await query.range(offset, offset + 499);
    if (error) throw new CourseOrderError("등록된 문자 템플릿을 조회하지 못했습니다.", 500);
    templates.push(...data.map(row => ({
      code: row.template_code, name: row.name, sendType: row.send_type, variableNames: row.variable_names,
      body: row.message_template_previews[0]?.body ?? "",
    })));
    if (data.length < 500) return templates;
  }
}

export async function GET(request: Request, { params }: Context) {
  try {
    const access = await authorizeCourseOrders((await params).courseId);
    const search = new URL(request.url).searchParams;
    if (!search.has("history")) return Response.json({ templates: await registeredTemplates(access) }, { headers });
    const page = z.coerce.number().int().min(0).max(100000).parse(search.get("page") ?? 0);
    const { data, error } = await access.admin.from("deposit_message_history")
      .select("id,created_at,recipient,phone,body,status,detail").eq("course_id", access.course.id)
      .order("created_at", { ascending: false }).order("id").range(page * 30, page * 30 + 30);
    if (error) throw new CourseOrderError("발송 이력을 조회하지 못했습니다.", 500);
    return Response.json({ rows: data.slice(0, 30), hasMore: data.length > 30 }, { headers });
  } catch (error) { return courseOrderErrorResponse(error); }
}

export async function POST(request: Request, { params }: Context) {
  try {
    const access = await authorizeCourseOrders((await params).courseId);
    const { course, admin, user } = access;
    const parsed = inputSchema.safeParse(await request.json());
    if (!parsed.success) throw new CourseOrderError("입력값을 확인해 주세요. 계좌번호는 숫자 6~24자리와 하이픈을 사용할 수 있습니다.");
    const input = parsed.data;
    const { data: row, error } = await admin.from("course_orders")
      .select("id,status,member_name,phone,payment_amount,payment_id,refund_amount,deposit_bank,deposit_account,deposit_deadline,updated_at")
      .eq("course_id", course.id).eq("id", input.orderId).maybeSingle();
    if (error) throw new CourseOrderError("주문을 확인하지 못했습니다.", 500);
    if (!row || !isAwaitingDeposit(row)) throw new CourseOrderError("현재 입금대기 주문이 아닙니다. 목록을 갱신해 주세요.", 409);
    if (input.action === "account") {
      if (Date.parse(input.deadline) <= Date.now()) throw new CourseOrderError("앞으로 남은 입금 기한을 입력해 주세요.");
      const { data, error: saveError } = await admin.from("course_orders")
        .update({ deposit_bank: input.bank, deposit_account: input.account, deposit_deadline: input.deadline, updated_at: new Date().toISOString() })
        .eq("id", row.id).eq("course_id", course.id).eq("updated_at", input.revision).eq("status", row.status).select("updated_at").maybeSingle();
      if (saveError) throw new CourseOrderError("입금 계좌를 저장하지 못했습니다.", 500);
      if (!data) throw new CourseOrderError("주문이 변경되었습니다. 목록을 갱신한 뒤 다시 입력해 주세요.", 409);
      return Response.json({ updatedAt: data.updated_at }, { headers });
    }

    const [template] = await registeredTemplates(access, input.code);
    if (!template) throw new CourseOrderError("선택한 문자 템플릿을 찾을 수 없습니다.");
    const deposit = { bank: row.deposit_bank, account: row.deposit_account, deadline: row.deposit_deadline };
    const prepared = prepareDepositMessage({ id: row.id, status: row.status, phone: row.phone, memberName: row.member_name, deposit,
      paymentAmount: Number(row.payment_amount), paymentId: row.payment_id, refundAmount: Number(row.refund_amount) }, course.name, template, Date.now(), input.manual);
    if (!prepared.message) throw new CourseOrderError(prepared.error, 409);
    const { message, bindings } = prepared;
    if (message.phone !== input.phone || message.body !== input.body || message.name !== input.name ||
        template.sendType !== input.sendType || Object.keys(bindings).length !== Object.keys(input.bindings).length ||
        Object.entries(bindings).some(([key, value]) => input.bindings[key] !== value)) {
      throw new CourseOrderError("수신자 또는 문구가 변경되었습니다. 미리보기를 다시 열어 주세요.", 409);
    }
    const fingerprint = createHash("sha256").update(JSON.stringify([message.phone, message.body])).digest("hex");
    const { data: id, error: reserveError } = await admin.rpc("reserve_registered_deposit_message", {
      p_course: course.id, p_order: row.id, p_actor: user.id,
      p_snapshot: { ...deposit, phone: row.phone, name: row.member_name, course: course.name, status: row.status, template: template.body,
        revision: row.updated_at, variableNames: template.variableNames },
      p_message: { ...message, fingerprint },
    });
    if (reserveError) throw new CourseOrderError("현재 주문과 발송 정보를 다시 확인해 주세요. 발송을 시작하지 못했습니다.", 409);
    if (!id) return Response.json({ status: "duplicate", detail: "같은 번호와 문구의 발송 이력이 있습니다." }, { headers });
    let result: ShoongSendResult;
    try {
      result = await sendShoongCustomMessage(message.phone, template.code, template.sendType, bindings, { retry: false });
    } catch {
      result = { ok: false, status: null, reason: "슝 발신번호 또는 API 연동 설정을 확인해 주세요." };
    }
    const status = result.ok ? "accepted" : result.unknown ? "unknown" : "failed";
    const detail = result.ok ? null : result.reason?.slice(0, 300) ?? "슝 발송 결과를 확인해 주세요.";
    const { error: logError } = await admin.from("deposit_message_history")
      .update({ status, detail, provider_id: result.messageId ?? result.groupId ?? null }).eq("id", id).eq("course_id", course.id);
    if (logError) throw new CourseOrderError("접수 결과 저장을 확인하지 못했습니다. 재발송 전에 발송 이력을 확인해 주세요.", 503);
    return Response.json({ status, detail }, { headers });
  } catch (error) { return courseOrderErrorResponse(error); }
}
