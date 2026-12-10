import { isPaidCourseOrder } from "@/lib/course-orders/student-roster";
import type { CourseCostCalculationDetails } from "@/lib/course-costs/types";
import { appearanceFeeWithVat } from "@/lib/youtube-management/appearance-fees";
import { normalizeYoutubeRsMatchValue } from "@/lib/course-costs/youtube-rs";

type Tag = { source: string; medium: string };
export type ChannelFacts = {
  hasLeads: boolean; hasOrders: boolean;
  leads: (Tag & { count: number })[];
  orders: { id: string; status: string; payment_amount: number; refund_amount: number; current_amount: number;
    rs: string; inflow_type: string; ad_media: string; lead: [string, string] | null }[];
};
export type Expense = { name: string; categoryCode: string; managerName: string; grossAmount: number; calculationDetails?: CourseCostCalculationDetails | null };
export type AdResult = { spend: number; leads: number };
type Medium = "유튜브" | "광고" | "기타";
type Channel = { key: string; name: string; medium: Medium };
export type ChannelResult = Channel & {
  spend: number | null; leads: number | null; orders: number | null; revenue: number | null;
  appearance: boolean; canCompare: boolean;
};
type CourseInput = {
  facts: ChannelFacts; costs: Expense[]; appearances: string[]; closed: boolean;
  ads: { google: AdResult; meta: AdResult } | null;
  ledgerLeads?: ReadonlyMap<string, number>;
  aliases: Map<string, string>; // Unique catalog names and aliases, normalized for exact matching.
};
const normalize = normalizeYoutubeRsMatchValue;
const unknown = new Set(["", "유입정보없음", "미기재", "미확인", "없음", "unknown"]);
const adNames: Record<string,string> = { google: "구글", 구글: "구글", meta: "메타", 메타: "메타" };

const isYoutube = (value: string) => ["유튜브", "youtube"].includes(normalize(value));

export function analyzeCourseChannels({ facts, costs, appearances, closed, ads, aliases, ledgerLeads }: CourseInput) {
  const rows = new Map<string, ChannelResult>();
  const known = new Map<string,string>();
  const rsOrders = new Map<string,Set<string>>();
  const rsFallback = new Map<string,{key: string; amount: number}>();
  let unmatchedFees = 0;
  let unknownOrders = 0;
  let unknownRevenue = 0;
  function row(name: string, medium: Medium) {
    const key = medium + "/" + normalize(name);
    let item = rows.get(key);
    if (!item) {
      item = { key, name, medium, appearance: false, canCompare: false, spend: null,
        leads: facts.hasLeads ? 0 : null, orders: facts.hasOrders ? 0 : null, revenue: facts.hasOrders ? 0 : null };
      rows.set(key, item);
    }
    return item;
  }
  function youtube(name: string) {
    if (normalize(name) === "현장속으로자체mcn") name = "현장속으로";
    if (isYoutube(name)) name = "채널 미확인";
    const canonical = aliases.get(normalize(name)) || known.get(normalize(name)) || name.trim();
    known.set(normalize(name), canonical);
    known.set(normalize(canonical), canonical);
    return row(canonical, "유튜브");
  }
  function addCost(item: ChannelResult, amount: number) { item.spend = (item.spend ?? 0) + amount; }
  for (const name of appearances) youtube(name).appearance = true;
  for (const tag of facts.leads) {
    if (isYoutube(tag.medium) && !unknown.has(normalize(tag.source))) youtube(tag.source);
  }
  if (!facts.hasLeads && ledgerLeads) {
    for (const [channel, count] of ledgerLeads) {
      const item = youtube(channel);
      item.leads = (item.leads ?? 0) + count;
    }
  }
  for (const cost of costs) {
    const detail = cost.calculationDetails;
    if (detail?.kind === "YOUTUBE_APPEARANCE_FEE") {
      for (const ch of detail.channels.filter(c => c.included && c.appearanceFee !== null)) {
        const item = youtube(ch.channelName);
        item.appearance = true;
        addCost(item, appearanceFeeWithVat(ch.appearanceFee!));
      }
    } else if (detail?.kind === "YOUTUBE_RS") {
      for (const ch of detail.channels) {
        const payers = ch.payers.filter(payer => payer.included);
        if (!payers.length) continue;
        const item = youtube(ch.channelName);
        item.appearance = true;
        addCost(item, payers.reduce((sum, p) => sum + p.feeAmount, 0));
        for (const p of payers) {
          const keys = rsOrders.get(p.orderId) ?? new Set<string>();
          keys.add(item.key);
          rsOrders.set(p.orderId, keys);
          rsFallback.set(p.orderId, { key: item.key, amount: p.paymentAmount });
        }
      }
    } else if (cost.categoryCode === "YOUTUBE_FIXED" || cost.categoryCode === "YOUTUBE_RS" || /유튜브.*(?:출연료|RS)/iu.test(cost.name)) {
      const explicit = /[（(]([^()（）]+)[)）]\s*$/u.exec(cost.name)?.[1] ?? cost.name.split(" · ")[1];
      const channel = explicit || known.get(normalize(cost.managerName)) || aliases.get(normalize(cost.managerName));
      if (channel) {
        const item = youtube(channel);
        item.appearance = true;
        addCost(item, cost.grossAmount);
      } else unmatchedFees += cost.grossAmount;
    } else if (cost.categoryCode === "GOOGLE_AD" || cost.categoryCode === "META_AD" || /^(구글|메타)광고비$/u.test(cost.name.replace(/\s/gu, ""))) {
      addCost(row(cost.categoryCode === "GOOGLE_AD" || cost.name.includes("구글") ? "구글" : "메타", "광고"), cost.grossAmount);
    }
  }
  if (ads) {
    for (const [label, data] of [["구글", ads.google], ["메타", ads.meta]] as const) {
      const item = row(label, "광고");
      item.spend = Math.max(data.spend, item.spend ?? 0);
      if (!facts.hasLeads) item.leads = data.leads;
    }
  }
  function attributed(source: string, medium: string, rs = ""): ChannelResult | null {
    const s = normalize(source), m = normalize(medium), r = normalize(rs);
    if (known.has(r) || aliases.has(r)) return youtube(rs);
    if (Object.hasOwn(adNames,m)) return row(adNames[m], "광고");
    if (isYoutube(medium)) return youtube(unknown.has(s) ? "채널 미확인" : source);
    if (isYoutube(source)) return youtube(unknown.has(m) ? "채널 미확인" : medium);
    if (unknown.has(m) && (known.has(s) || aliases.has(s))) return youtube(source);
    if (unknown.has(s) && unknown.has(m)) return null;
    return row([source, medium].filter(v => !unknown.has(normalize(v))).join(" · "), "기타");
  }
  for (const lead of facts.leads) {
    const item = attributed(lead.source, lead.medium) ?? row("유입 미확인","기타");
    item.leads = (item.leads ?? 0) + lead.count;
  }
  for (const order of facts.orders) {
    if (!isPaidCourseOrder({ status: order.status, paymentAmount: order.payment_amount, refundAmount: order.refund_amount }) || order.current_amount <= 0) continue;
    const keys = rsOrders.get(order.id);
    let item = keys?.size === 1 ? rows.get([...keys][0]) : null;
    item ??= attributed(order.inflow_type, order.ad_media, order.rs);
    if (!item && order.lead) item = attributed(...order.lead);
    if (!item) { unknownOrders++; unknownRevenue += order.current_amount; item = row("유입 미확인","기타"); }
    item.orders = (item.orders ?? 0) + 1;
    item.revenue = (item.revenue ?? 0) + order.current_amount;
  }
  if (!facts.hasOrders) {
    for (const [id, payment] of rsFallback) {
      if (rsOrders.get(id)?.size !== 1) continue;
      const item = rows.get(payment.key)!;
      item.orders = (item.orders ?? 0) + 1;
      item.revenue = (item.revenue ?? 0) + payment.amount;
    }
  }
  for (const item of rows.values()) {
    item.canCompare = closed && facts.hasOrders && item.spend !== null && item.spend > 0 && item.revenue !== null &&
      (item.medium === "광고" || (item.medium === "유튜브" && item.appearance && unmatchedFees === 0)) &&
      !(unknownOrders > 0 && (item.orders === 0 || (item.revenue < item.spend && item.revenue + unknownRevenue >= item.spend)));
  }
  return { rows: [...rows.values()], unknownOrders, unmatchedFees };
}

export function summarizeChannels(courses: ReturnType<typeof analyzeCourseChannels>[]) {
  const results = new Map<string, ChannelResult & { courses: number; comparableCourses: number; comparableSpend: number; comparableRevenue: number; partial: boolean }>();
  for (const course of courses) for (const row of course.rows) {
    const summary = results.get(row.key);
    const item = summary ?? { ...row, courses: 0, comparableCourses: 0, comparableSpend: 0, comparableRevenue: 0, partial: false };
    if (summary) for (const field of ["spend","leads","orders","revenue"] as const) {
      if ((summary[field] === null) !== (row[field] === null)) item.partial = true;
      if (row[field] !== null) item[field] = (item[field] ?? 0) + row[field];
    }
    item.courses++;
    item.appearance ||= row.appearance;
    if (row.canCompare) {
      item.comparableCourses++;
      item.comparableSpend += row.spend!;
      item.comparableRevenue += row.revenue!;
    }
    results.set(row.key,item);
  }
  return [...results.values()].map(item => ({ ...item, multiple: item.comparableSpend > 0 ? item.comparableRevenue / item.comparableSpend : null }))
    .sort((a,b) => (b.multiple ?? -1) - (a.multiple ?? -1) || (b.revenue ?? 0) - (a.revenue ?? 0) || a.name.localeCompare(b.name,"ko"));
}
