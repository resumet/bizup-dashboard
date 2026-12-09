import { z } from "zod";

export const refundTypes = {
  card_cancel: "카드결제 → 취소",
  virtual_account_refund: "가상계좌 → 환불",
  cash_deposit_refund: "현금입금 → 환불",
} as const;

const refundTypeSchema = z.enum(["card_cancel", "virtual_account_refund", "cash_deposit_refund"]);
type RefundType = keyof typeof refundTypes | "";

export function needsRefundAccount(type: RefundType) {
  return type === "virtual_account_refund" || type === "cash_deposit_refund";
}

const commonFields = {
  reason: z.string().trim().max(2000),
  bank: z.string().trim().max(100),
  date: z.union([z.literal(""), z.iso.date()]),
};

const legacyDetailsSchema = z.strictObject({ ...commonFields, method: z.string().trim().max(100) });
export const refundProcessingSchema = z.strictObject({
  ...commonFields,
  reason: commonFields.reason.regex(/^[^\r\n]*$/u),
  refundType: z.union([z.literal(""), refundTypeSchema]),
  accountNumber: z.string().trim().max(50),
}).superRefine((details, ctx) => {
  if (needsRefundAccount(details.refundType)) {
    if (!details.bank) ctx.addIssue({ code: "custom", path: ["bank"], message: "입금은행을 입력해 주세요." });
    if (!/^[0-9 -]+$/u.test(details.accountNumber) || !/[0-9]/u.test(details.accountNumber)) {
      ctx.addIssue({ code: "custom", path: ["accountNumber"], message: "계좌번호를 숫자로 입력해 주세요. 공백과 하이픈도 사용할 수 있습니다." });
    }
  } else if (details.bank || details.accountNumber) {
    ctx.addIssue({ code: "custom", path: ["bank"], message: "계좌 정보는 계좌 환불에만 입력할 수 있습니다." });
  } else if (!details.refundType && (details.reason || details.date)) {
    ctx.addIssue({ code: "custom", path: ["refundType"], message: "환불타입을 선택해 주세요." });
  }
});

export const storedRefundProcessingSchema = z.union([refundProcessingSchema, legacyDetailsSchema]);
export type RefundProcessingDetails = z.infer<typeof storedRefundProcessingSchema>;

export function refundProcessingForm(stored?: RefundProcessingDetails): z.infer<typeof refundProcessingSchema> {
  return {
    reason: (stored?.reason ?? "").replace(/[\r\n]+/gu, " "),
    date: stored?.date ?? "",
    refundType: stored && "refundType" in stored ? stored.refundType : "",
    bank: stored?.bank ?? "",
    accountNumber: stored && "accountNumber" in stored ? stored.accountNumber : "",
  };
}
