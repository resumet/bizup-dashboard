import type { RosterRow } from "./types";
import { isCashPaymentMethod } from "@/lib/course-orders/student-roster";
import { refundAmount, refundDate } from "./refund";
import { isPartialRefundRosterRow } from "./partial-refund";

export type PaidRosterSummary = {
  payerCount: number;
  cashPayerCount: number;
  cashReceiptMissingCount: number;
  cashPaymentAmount: number;
  refundedPayerCount: number;
  refundAmount: number;
  missingRefundAmountCount: number;
  partialRefundPayerCount: number;
  partialRefundAmount: number;
  paymentAmount: number;
  options: Array<{ optionName: string; payerCount: number }>;
};

function payerKey(row: RosterRow) {
  const phone = row.normalizedPhone.replace(/\D/gu, "");
  if (phone) return `phone:${phone}`;

  const email = (row.values.email ?? "").normalize("NFKC").trim().toLocaleLowerCase("ko-KR");
  if (email) return `email:${email}`;

  // A contact-less row still represents one saved payer and must not disappear.
  return `row:${row.id}`;
}

export function summarizePaidRoster(rows: RosterRow[]): PaidRosterSummary {
  const payers = new Set<string>();
  const cashPayers = new Set<string>();
  const missingCashReceipts = new Set<string>();
  const refundedPayers = new Set<string>();
  const partialRefundPayers = new Set<string>();
  const optionPayers = new Map<string, Set<string>>();
  let paymentCents = 0;
  let cashPaymentCents = 0;
  let refundCents = 0;
  let missingRefundAmountCount = 0;
  let partialRefundCents = 0;

  for (const row of rows) {
    const partialRefund = isPartialRefundRosterRow(row);
    const payer = payerKey(row);
    const archived = Boolean(refundDate(row.values));
    if (partialRefund || archived) {
      const amount = refundAmount(row.values);
      // Order review also archives exclusions that did not result in a refund.
      const source = row.values.refundSource;
      if (partialRefund || (source !== "before_webinar_payment" && (source !== "order_roster_review" || amount !== null))) {
        refundedPayers.add(payer);
        if (amount === null) missingRefundAmountCount++;
        else refundCents += Math.round(amount * 100);
      }
    }
    if (archived && !partialRefund) continue;
    const optionName = row.values.optionName.trim() || "옵션 없음";
    const amount = Number(row.values.paymentAmount);
    const cents = Number.isFinite(amount) ? Math.round(amount * 100) : 0;

    payers.add(payer);
    if (isCashPaymentMethod(row.values.paymentMethod)) {
      cashPayers.add(payer);
      if (!row.values.cashReceiptIssued) missingCashReceipts.add(payer);
      cashPaymentCents += cents;
    }
    paymentCents += cents;
    if (partialRefund) {
      partialRefundPayers.add(payer);
      partialRefundCents += cents;
    }

    const option = optionPayers.get(optionName) ?? new Set<string>();
    option.add(payer);
    optionPayers.set(optionName, option);
  }

  return {
    payerCount: payers.size,
    cashPayerCount: cashPayers.size,
    cashReceiptMissingCount: missingCashReceipts.size,
    cashPaymentAmount: cashPaymentCents / 100,
    refundedPayerCount: refundedPayers.size,
    refundAmount: refundCents / 100,
    missingRefundAmountCount,
    partialRefundPayerCount: partialRefundPayers.size,
    partialRefundAmount: partialRefundCents / 100,
    paymentAmount: paymentCents / 100,
    options: [...optionPayers]
      .map(([optionName, option]) => ({
        optionName,
        payerCount: option.size,
      }))
      .sort(
        (left, right) =>
          right.payerCount - left.payerCount ||
          left.optionName.localeCompare(right.optionName, "ko-KR"),
      ),
  };
}
