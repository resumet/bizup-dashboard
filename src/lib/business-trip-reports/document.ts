import { z } from "zod";

export const tripPurposes = [
  "릴스촬영",
  "유튜브 촬영",
  "강사미팅",
  "기타",
] as const;
export const tripFooter = "국내출장보고서 작성시 의무사항 : 여비규정에 근거";
export const tripReportTitle = "출장보고서";
const field = (label: string, max = 200) =>
  z.string().trim().min(1, `${label}을(를) 입력해 주세요.`).max(max);
const date = z.iso.date({ error: "날짜를 확인해 주세요." });
export const receiptKeySchema = z
  .tuple([z.uuid(), z.uuid()])
  .transform((parts) => parts.join("/"));
export function validReceiptKey(value: string) {
  return receiptKeySchema.safeParse(value.split("/")).success;
}
export const tripDocumentSchema = z
  .object({
    name: field("이름", 100),
    writtenOn: date,
    companions: z.string().trim().max(400),
    destination: field("출장지"),
    from: date,
    until: date,
    instructor: field("강사"),
    purpose: z.enum(tripPurposes),
    otherPurpose: z.string().trim().max(500),
    receipts: z.array(
      z.object({
        label: field("영수증 항목명", 100),
        amount: z.number({ error: "영수증 금액을 입력해 주세요." }).int().nonnegative(),
        image: z
          .string()
          .refine(value => value === "" || validReceiptKey(value), "영수증 이미지가 올바르지 않습니다."),
      }),
    ),
  })
  .refine((d) => d.from <= d.until, {
    message: "출장 종료일은 시작일 이후여야 합니다.",
    path: ["until"],
  })
  .refine((d) => d.purpose !== "기타" || !!d.otherPurpose, {
    message: "기타 출장목적을 입력해 주세요.",
    path: ["otherPurpose"],
  });
type SavedDocument = z.infer<typeof tripDocumentSchema>;
// Reports saved before itemized costs only contain a report-level total.
type Receipt = Omit<SavedDocument["receipts"][number], "amount"> & { amount?: number };
export type TripDocument = Omit<SavedDocument, "receipts"> & { receipts: Receipt[] };
export function unusedReceiptImages(actorId: string, previous: Receipt[], retained: Receipt[], discarded: string[]) {
  const kept = new Set(retained.map(receipt => receipt.image));
  const candidates = new Set(previous.map(receipt => receipt.image));
  for (const image of discarded) {
    if (image.startsWith(actorId + "/")) candidates.add(image);
  }
  return [...candidates].filter(image => validReceiptKey(image) && !kept.has(image));
}
export function receiptTotal(receipts: { amount?: number }[]) {
  return receipts.reduce((total, receipt) => total + (receipt.amount ?? 0), 0);
}
export function formatTripCost(amount: number) {
  return `${amount.toLocaleString("ko-KR")}원`;
}
export function tripByline(name: string, writtenOn: string, count: number | undefined, cost: number) {
  const countText = count === undefined ? "건수 미기록" : `${count}건`;
  return `${name || "—"} | ${writtenOn || "—"} | ${countText} · ${formatTripCost(cost)}`;
}
export function receiptCaption(receipt: Receipt, index: number) {
  const amount = receipt.amount === undefined ? "" : ` · ${formatTripCost(receipt.amount)}`;
  return `${index + 1}. ${receipt.label}${amount}`;
}
export function purposeText(d: TripDocument) {
  return d.purpose === "기타" ? d.otherPurpose : d.purpose;
}
export function overviewRows(d: TripDocument, finalCost: number) {
  return [
    ["이름", d.name],
    ["작성일", d.writtenOn],
    ["동행자", d.companions || "없음"],
    ["출장지", d.destination],
    ["출장기간", [d.from, d.until].filter(Boolean).join(" ~ ")],
    ["출장목적", [d.instructor, purposeText(d)].filter(Boolean).join(" · ")],
    ["최종 비용", `${d.receipts.length}건 · ${formatTripCost(finalCost)}`],
  ];
}
export function receiptUrl(reportId: string, image: string) {
  return `/api/business-trip-reports/${reportId}/receipts?image=${encodeURIComponent(image)}`;
}
