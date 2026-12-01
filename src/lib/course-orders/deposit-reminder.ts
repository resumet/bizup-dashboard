import { renderMessagePreview } from "@/lib/messages/preview";
import { isAwaitingDeposit } from "./filter";
import { normalizeOrderStudentPhone } from "./student-roster";

export const defaultDepositCode = "request-deposit";
export type DepositTemplate = { code: string; name: string; sendType: string; body: string; variableNames: string[] };
export type DepositAccount = { bank: string; account: string; deadline: string };
export type DepositOrder = { id: string; memberName: string; phone: string; status: string; deposit?: DepositAccount;
  paymentAmount?: number; refundAmount?: number; paymentId?: string };
export type DepositMessage = { orderId: string; name: string; phone: string; body: string; code: string; sendType: string;
  bindings: Record<string, string>; manual: Record<string, string> };

export function koreaMinute(instant: string) {
  return new Date(Date.parse(instant) + 9 * 3600000).toISOString().slice(0, 16);
}

function orderVariable(key: string, order: DepositOrder, course: string) {
  switch (key) {
    case "신청자": case "이름": case "고객명": return { source: "회원명", value: order.memberName };
    case "강의명": case "신청강좌": case "강좌명": return { source: "강의명", value: course };
    case "은행이름": case "은행명": case "입금은행": return { source: "입금은행", value: order.deposit?.bank };
    case "계좌번호": return { source: "입금 계좌번호", value: order.deposit?.account };
    case "입금기한": return { source: "입금 기한", value: order.deposit?.deadline ? koreaMinute(order.deposit.deadline).replace("T", " ") : "" };
    case "입금액": case "입금금액": case "금액": {
      const single = !order.status.includes("/") && !order.paymentId?.includes("/") && !order.refundAmount;
      if (single && order.paymentAmount && order.paymentAmount > 0) return { source: "주문 결제금액", value: String(order.paymentAmount), amount: true };
      return { source: "미입금액 직접 입력", amount: true, manual: true };
    }
    default: return { source: "직접 입력", manual: true };
  }
}

export function prepareDepositMessage(order: DepositOrder, courseName: string, template: DepositTemplate, now = Date.now(), manual: Record<string, string> = {}) {
  const bindings: Record<string, string> = Object.create(null);
  const fields = template.variableNames.map(key => {
    const field = orderVariable(key, order, courseName);
    const raw = field.manual ? (Object.hasOwn(manual, key) ? manual[key].trim() : "") : field.value?.trim() ?? "";
    let value = raw;
    if (field.amount) {
      const digits = raw.replaceAll(",", "");
      const valid = /^\d+(?:\.\d{1,2})?$/.test(digits) && Number(digits) > 0 && Number(digits) <= 1e12;
      const unit = template.body.includes(`#{${key}}원`) || template.body.includes(`#{${key}} 원`) ? "" : "원";
      value = valid ? Number(digits).toLocaleString("ko-KR") + unit : "";
    }
    bindings[key] = value;
    return { key, source: field.source, value, manual: !!field.manual, amount: !!field.amount };
  });
  const phone = normalizeOrderStudentPhone(order.phone);
  const rendered = renderMessagePreview(template.body, bindings);
  const missing = [...new Set([...fields.filter(field => !field.value).map(field => field.key), ...rendered.missingVariables])];
  let error = "";
  if (!isAwaitingDeposit(order)) error = "입금대기 주문이 아닙니다.";
  else if (!phone) error = "수신자를 특정할 수 있는 국내 휴대전화번호가 필요합니다.";
  else if (!order.deposit?.bank || !order.deposit.account || !Number.isFinite(Date.parse(order.deposit.deadline))) error = "계좌와 입금 기한을 입력해 주세요.";
  else if (Date.parse(order.deposit.deadline) <= now) error = "입금 기한이 지났습니다.";
  else if (!template.body.trim()) error = "문자보내기에서 이 템플릿의 미리보기 본문을 등록해 주세요.";
  else if (missing.length) error = `필수 변수 확인: ${missing.join(", ")}`;
  const message: DepositMessage | undefined = error ? undefined : { orderId: order.id, name: order.memberName, phone,
    body: rendered.content, code: template.code, sendType: template.sendType, manual, bindings };
  return { message, error, fields, bindings };
}
export const depositStatuses = { sending: "접수 확인 중", accepted: "슝 접수 완료", failed: "발송 실패", unknown: "결과 확인 필요" } as const;
export type DepositHistory = { id: string; created_at: string; recipient: string; phone: string; body: string; status: keyof typeof depositStatuses; detail: string | null };
