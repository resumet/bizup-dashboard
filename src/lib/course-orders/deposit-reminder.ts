import { z } from "zod";
import { isAwaitingDeposit } from "./filter";
import { normalizeOrderStudentPhone } from "./student-roster";

export const defaultDepositBody = "[비즈업클래스] #{고객명}님, #{강좌명} 입금 안내입니다. #{입금기한}까지 #{입금은행} #{계좌번호}로 입금해 주세요.";
const variables = ["고객명", "강좌명", "입금은행", "계좌번호", "입금기한"];
export const depositTemplateSchema = z.object({
  code: z.string().trim().regex(/^[\w.-]{1,120}$/, "슝에 등록한 템플릿 코드를 입력해 주세요."),
  sendType: z.enum(["sms", "lms"]),
  body: z.string().trim().min(1).max(2000),
}).superRefine(({ body }, ctx) => {
  const names = Array.from(body.matchAll(/#\{([^}]+)\}/gu), match => match[1]);
  if (names.some(name => !variables.includes(name)) || variables.slice(2).some(name => !names.includes(name))) {
    ctx.addIssue({ code: "custom", message: "입금은행, 계좌번호, 입금기한 변수를 포함하고 표시된 변수만 사용해 주세요." });
  }
});
export type DepositTemplate = z.infer<typeof depositTemplateSchema>;
export type DepositAccount = { bank: string; account: string; deadline: string };
export type DepositOrder = { id: string; memberName: string; phone: string; status: string; deposit?: DepositAccount };
export type DepositMessage = { orderId: string; name: string; phone: string; body: string; code: string; sendType: "sms" | "lms" };

export function koreaMinute(instant: string) {
  return new Date(Date.parse(instant) + 9 * 3600000).toISOString().slice(0, 16);
}

export function prepareDepositMessage(order: DepositOrder, courseName: string, template: DepositTemplate, now = Date.now()) {
  if (!isAwaitingDeposit(order)) return { error: "입금대기 주문이 아닙니다." } as const;
  const phone = normalizeOrderStudentPhone(order.phone);
  if (!phone) return { error: "수신자를 특정할 수 있는 국내 휴대전화번호가 필요합니다." } as const;
  const info = order.deposit;
  if (!info?.bank || !info.account || !Number.isFinite(Date.parse(info.deadline))) return { error: "계좌와 입금 기한을 입력해 주세요." } as const;
  if (Date.parse(info.deadline) <= now) return { error: "입금 기한이 지났습니다." } as const;
  const values: Record<string, string> = { 고객명: order.memberName, 강좌명: courseName, 입금은행: info.bank, 계좌번호: info.account,
    입금기한: koreaMinute(info.deadline).replace("T", " ") };
  const bindings: Record<string, string> = {};
  const body = template.body.replace(/#\{([^}]+)\}/gu, (_, key: string) => {
    bindings[key] = values[key];
    return values[key];
  });
  const message: DepositMessage = { orderId: order.id, name: order.memberName, phone, body, code: template.code, sendType: template.sendType };
  return { message, bindings } as const;
}

export const depositStatuses = { sending: "접수 확인 중", accepted: "슝 접수 완료", failed: "발송 실패", unknown: "결과 확인 필요" } as const;
export type DepositHistory = { id: string; created_at: string; recipient: string; phone: string; body: string; status: keyof typeof depositStatuses; detail: string | null };
