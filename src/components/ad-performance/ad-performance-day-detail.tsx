import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { AdPerformanceDailyMetric, AdPerformanceOrganicChannel } from "@/lib/ad-performance/types";

type Props = {
  metrics: AdPerformanceDailyMetric[];
  channels: AdPerformanceOrganicChannel[];
  date?: string | string[];
  medium?: string | string[];
};

export function AdPerformanceDayDetail({ metrics, channels, date, medium }: Props) {
  if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/u.test(date)) return null;
  const metric = metrics.find(row => row.metricDate === date);
  const paid = (["google", "meta"] as const).map(id => ({
    id, name: id === "google" ? "구글" : "메타",
    spend: metric?.[`${id}Spend`], impressions: metric?.[`${id}Impressions`], clicks: metric?.[`${id}Clicks`],
    adLeads: metric?.[`${id}AdLeads`], leads: metric?.[`${id}LandingLeads`],
  }));
  const organic = channels.filter(channel => metric && Object.hasOwn(metric.organicLeads, channel.id)).map(channel => ({
    id: channel.id, name: channel.name, spend: undefined, impressions: undefined, clicks: undefined, adLeads: undefined,
    leads: metric?.organicLeads[channel.id],
  }));
  function value(n: number | undefined, unit: string) {
    return n === undefined ? "—" : n.toLocaleString("ko-KR") + unit;
  }
  return <section aria-labelledby="ad-metric-day" className="my-5 rounded-xl border p-4">
    <h2 id="ad-metric-day" className="mb-3 font-semibold">{date} 일별 광고성과</h2>
    {metric ? <Table>
      <TableHeader><TableRow>{["매체", "광고비", "노출", "클릭", "광고 DB", "랜딩·오가닉 DB"].map((label, i) =>
        <TableHead key={label} className={i ? "text-right whitespace-nowrap" : "whitespace-nowrap"}>{label}</TableHead>
      )}</TableRow></TableHeader>
      <TableBody>{[...paid, ...organic].map(row =>
        <TableRow key={row.id} data-state={medium === row.id ? "selected" : undefined} aria-current={medium === row.id || undefined}>
          <TableCell className="font-medium">{row.name}</TableCell>
          {[value(row.spend,"원"), value(row.impressions,"회"), value(row.clicks,"회"), value(row.adLeads,"명"), value(row.leads,"명")].map((cell, i) =>
            <TableCell key={i} className="text-right whitespace-nowrap tabular-nums">{cell}</TableCell>
          )}
        </TableRow>
      )}</TableBody>
    </Table> : <p className="text-sm text-muted-foreground">해당 날짜에 저장된 광고성과가 없습니다.</p>}
  </section>;
}
