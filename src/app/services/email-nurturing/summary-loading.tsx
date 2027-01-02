export function SummaryLoading() {
  return <section aria-busy="true" aria-label="발송 통계 불러오는 중">
    <h2>이메일 발송 요약</h2>
    <div aria-hidden className="grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-6">
      {Array.from({ length: 12 }, (_, i) => (
        <div key={i} className="h-20 rounded-lg border bg-muted/50 motion-safe:animate-pulse" />
      ))}
    </div>
  </section>;
}
