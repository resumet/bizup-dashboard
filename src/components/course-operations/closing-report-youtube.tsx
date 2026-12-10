import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { ClosingYoutubeRow } from "@/lib/course-operations/closing-report";

const number = new Intl.NumberFormat("ko-KR", { maximumFractionDigits: 2 });

function amount(value: number | null) {
  return value === null ? "미확인" : `${number.format(value)}원`;
}

function percentage(value: number | null) {
  return value === null ? "산정 불가" : `${number.format(value)}%`;
}

export function ClosingReportYoutube({ headingId, headingAs: Heading, channels, unmatchedFees, hasRoster, loadFailed = false }: {
  headingId: string;
  headingAs: "h2" | "h3";
  channels: readonly ClosingYoutubeRow[];
  unmatchedFees: number;
  hasRoster: boolean;
  loadFailed?: boolean;
}) {
  return (
    <section aria-labelledby={headingId} className="min-w-0 space-y-4 rounded-xl border bg-card p-4 sm:p-5">
      <Heading id={headingId} className="text-lg font-semibold">유튜브 채널별 신청·결제 성과</Heading>
      {loadFailed ? (
        <p className="text-sm text-muted-foreground">유튜브 채널 성과를 불러오지 못했습니다. 페이지를 새로고침해 다시 시도해 주세요.</p>
      ) : !hasRoster ? (
        <p className="text-sm text-muted-foreground">무료 신청 명단을 저장하면 채널별 신청자와 결제 성과를 확인할 수 있습니다.</p>
      ) : !channels.some(channel => channel.applicants > 0) ? (
        <p className="text-sm text-muted-foreground">무료 신청 명단에서 유입 경로가 확인된 유튜브 채널이 없습니다.</p>
      ) : null}
      {channels.length > 0 && (
        <Table aria-labelledby={headingId} className="min-w-max tabular-nums">
          <TableHeader>
            <TableRow>
              <TableHead scope="col">채널</TableHead>
              <TableHead scope="col" className="text-right">무료 신청자</TableHead>
              <TableHead scope="col" className="text-right">유료 결제자</TableHead>
              <TableHead scope="col" className="text-right">결제율</TableHead>
              <TableHead scope="col" className="text-right">결제 매출</TableHead>
              <TableHead scope="col" className="text-right">출연료</TableHead>
              <TableHead scope="col" className="text-right">RS 비용</TableHead>
              <TableHead scope="col" className="text-right">총 투입비</TableHead>
              <TableHead scope="col" className="text-right">투입비 대비 매출</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {channels.map(channel => (
              <TableRow key={channel.name}>
                <th scope="row" className="max-w-56 break-words p-2 text-left font-medium">{channel.name}</th>
                <TableCell className="text-right">{hasRoster ? `${number.format(channel.applicants)}명` : "—"}</TableCell>
                <TableCell className="text-right">{hasRoster ? `${number.format(channel.payers)}명` : "—"}</TableCell>
                <TableCell className="text-right">{hasRoster ? percentage(channel.conversionPercent) : "—"}</TableCell>
                <TableCell className="text-right">{hasRoster ? amount(channel.revenue) : "—"}</TableCell>
                <TableCell className="text-right">{amount(channel.appearanceFee)}</TableCell>
                <TableCell className="text-right">{amount(channel.rsFee)}</TableCell>
                <TableCell className="text-right">{channel.spend === null ? "산정 불가" : amount(channel.spend)}</TableCell>
                <TableCell className="text-right">{hasRoster ? percentage(channel.revenueToSpendPercent) : "—"}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      {unmatchedFees > 0 && (
        <p className="text-sm text-muted-foreground">채널을 확인할 수 없는 비용이 {amount(unmatchedFees)} 있어 채널별 투입비 대비 매출을 확정할 수 없습니다.</p>
      )}
      {channels.length > 0 && hasRoster && (
        <p className="text-xs text-muted-foreground">최초 신청 경로를 기준으로 집계하며, 결제 매출에는 환불을 반영합니다. 결제율은 결제자 수 ÷ 무료 신청자 수 × 100입니다. 투입비 대비 매출은 결제 매출을 정산에 기록된 출연료(부가세 포함)와 RS 비용의 합으로 나눈 백분율입니다.</p>
      )}
    </section>
  );
}
