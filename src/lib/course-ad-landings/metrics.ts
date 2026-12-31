import { applicantTimestamp, type Applicant } from "@/lib/free-students/model";
import { paidChannel, paidMedia, sourceLabel, type PaidSource } from "./model";

export type Metric = { source:string; visits:number; clicks:number; started_at:string };
export const sources: PaidSource[] = ["naver","kakao","google"];

export function novaSource(row:Pick<Applicant,"inflowPath"|"mediaChannel">) {
  const path = String(row.inflowPath ?? "").trim();
  const media = String(row.mediaChannel ?? "").trim();
  if (!["자체광고","국내매체",paidChannel].includes(path ?? "")) return;
  return sources.find(key=>media === sourceLabel[key] || media === paidMedia[key] ||
    (key === "kakao" && media === "카카오모먼트"));
}

export function landingMetrics(metrics:Metric[],rows:Applicant[]) {
  const bySource = sources.map(source=>{
    const metric = metrics.find(row=>row.source===source);
    const started = metric ? Date.parse(metric.started_at) : Infinity;
    const applicants = rows.filter(row=>novaSource(row)===source);
    return {
      source, visits:metric?.visits ?? 0, clicks:metric?.clicks ?? 0, started:metric?.started_at,
      total:applicants.length,
      conversions:applicants.filter(row=>(applicantTimestamp(row.appliedAt) ?? -Infinity)>=started).length,
    };
  });
  const sum = bySource.reduce((a,b)=>({
    visits:a.visits+b.visits,clicks:a.clicks+b.clicks,total:a.total+b.total,conversions:a.conversions+b.conversions,
  }),{visits:0,clicks:0,total:0,conversions:0});
  return {bySource,sum};
}

export function metricRate(n:number,d:number) {
  return d ? (n/d).toLocaleString("ko-KR",{style:"percent",maximumFractionDigits:2}) : "—";
}
