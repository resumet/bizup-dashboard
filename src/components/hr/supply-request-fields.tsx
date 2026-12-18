import type { SupplyApprovalStatus, SupplyRequest } from "@/lib/supply-requests/types";

export const supplyDateFormatter = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
export const supplyPriceFormatter = new Intl.NumberFormat("ko-KR");

export const supplyApprovalLabel: Record<SupplyApprovalStatus, string> = {
  pending: "승인 대기",
  approved: "승인",
  rejected: "거부",
};

export function SupplyRequestFields({ item }: { item: SupplyRequest }) {
  const fields = [
    ["신청 날짜", supplyDateFormatter.format(new Date(item.requestedAt))], ["신청자", item.requesterName], ["담당자", item.assigneeName || "미지정"],
    ["가격", supplyPriceFormatter.format(item.priceKrw) + "원"], ["승인 여부", supplyApprovalLabel[item.approvalStatus]], ["구매 여부", item.purchased ? "구매 완료" : "미구매"],
    ["신청 목적", item.purpose], ["비고", item.note || "-"],
  ];
  return <dl className="grid grid-cols-[5rem_minmax(0,1fr)] gap-x-3 gap-y-2 text-sm">
    {fields.map(([label, value]) => <div className="contents" key={label}>
      <dt className="text-muted-foreground">{label}</dt><dd className="whitespace-pre-wrap break-words">{value}</dd>
    </div>)}
    <dt className="text-muted-foreground">구매링크</dt>
    <dd>{item.purchaseUrl ? <a className="break-all text-primary underline" href={item.purchaseUrl} target="_blank" rel="noopener noreferrer">{item.purchaseUrl}</a> : "-"}</dd>
  </dl>;
}
