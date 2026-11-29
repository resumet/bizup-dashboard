import { previewChatEntries, type ChatMemberBaseline } from "@/lib/ad-performance/chat-member-preview";

const display = (value: number | null, missing: string) => value === null ? missing : `${value.toLocaleString("ko-KR")}명`;

export function ChatMemberPreview({ baseline, value }: { baseline: ChatMemberBaseline; value: string }) {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const current = baseline.metricDate === today;
  return <div className="space-y-2">
    <dl className="grid grid-cols-2 gap-3 rounded-md bg-muted/40 p-3 text-sm">
      <div><dt className="text-muted-foreground">{current ? "어제" : "전날"} 누적 인원</dt><dd className="mt-1 font-medium tabular-nums">{display(baseline.previousCumulative, "미입력")}</dd></div>
      <div><dt className="text-muted-foreground">{current ? "어제" : "전날"} 입장 수</dt><dd className="mt-1 font-medium tabular-nums">{display(baseline.previousEntries, "계산 불가")}</dd></div>
      <div className="col-span-2" aria-live="polite" aria-atomic="true"><dt className="text-muted-foreground">{current ? "오늘" : "선택일"} 입장 수</dt><dd className="mt-1 font-semibold tabular-nums">{display(previewChatEntries(value, baseline.previousCumulative), "계산 불가")}</dd></div>
    </dl>
    <p className="text-xs text-muted-foreground">{baseline.metricDate} 누적 인원 − {baseline.previousDate} 누적 인원으로 계산합니다. 누적 인원이 줄면 음수로 표시됩니다.</p>
  </div>;
}
