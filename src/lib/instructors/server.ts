import "server-only";
import { redirect } from "next/navigation";
import { requireCourseDocumentMember } from "@/lib/course-documents/server";
import { COURSE_STATUS_LABELS, type CourseStatus } from "@/lib/course-operations/course-status";
import { toKoreaDate } from "@/lib/course-operations/schedule";
import { sortByNearestWebinar } from "@/lib/course-operations/webinar-proximity";
import { normalizeYoutubeRsMatchValue } from "@/lib/course-costs/youtube-rs";
import { loadChannelSuggestions } from "@/lib/youtube-management/server";
import { sanitizeSettlementStatementDraft } from "@/lib/course-settlements/statement";
import { analyzeCourseChannels, type ChannelFacts, type Expense } from "./performance";
import { organicChannelGroup } from "@/lib/ad-performance/calculation";

type Context = Awaited<ReturnType<typeof requireCourseDocumentMember>>;
type Course = { id: string; name: string; instructor_name: string; instructor_nickname: string; cohort: string; status: CourseStatus; free_webinar_at: string | null; starts_at: string | null };
export const instructorKey = (name: string) => name.normalize("NFKC").trim().replace(/\s+/gu," ").toLocaleLowerCase("ko");
const today = () => toKoreaDate(new Date().toISOString());

export function instructorPageContext() {
  return requireCourseDocumentMember().catch(error=>{
    if (error instanceof Error && error.message==="UNAUTHORIZED") redirect("/login");
    throw error;
  });
}

function hasHistory(course: Course) {
  if (course.status === "canceled") return false;
  if (course.status === "completed") return true;
  const date = course.free_webinar_at || course.starts_at;
  return date ? toKoreaDate(date) <= today() : ["ongoing","encore"].includes(course.status);
}

async function allPages<T>(load: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>) {
  const rows: T[] = [];
  for (let from = 0; ; from += 500) {
    const { data, error } = await load(from,from + 499);
    if (error) throw new Error("강사 관리 자료를 조회하지 못했습니다.", { cause: error });
    rows.push(...data ?? []);
    if (!data || data.length < 500) return rows;
  }
}

export async function directoryCourses({ admin, membership }: Context) {
  const courses = await allPages<Course>((a,b) => admin.from("courses")
    .select("id,name,instructor_name,instructor_nickname,cohort,status,free_webinar_at,starts_at")
    .eq("workspace_id",membership.workspace_id).order("id").range(a,b));
  const groups = new Map<string,Course[]>();
  for (const course of courses) {
    const key = instructorKey(course.instructor_name || "");
    if (!key || !hasHistory(course)) continue;
    const group = groups.get(key) ?? [];
    group.push(course); groups.set(key,group);
  }
  return groups;
}

export async function instructorIndex(ctx: Context) {
  const [groups, profiles] = await Promise.all([directoryCourses(ctx), allPages<{instructor_key: string; name: string | null}>((a,b) =>
    ctx.admin.from("instructor_directory_profiles").select("instructor_key,name").eq("workspace_id",ctx.membership.workspace_id).order("instructor_key").range(a,b))]);
  const names = new Map(profiles.map(p => [p.instructor_key,p.name]));
  return [...groups.entries()].map(([key, courses]) => ({ id: courses[0].id, courseName: courses[0].instructor_name,
    name: names.get(key) || courses[0].instructor_name, count: courses.length }))
    .sort((a,b) => a.name.localeCompare(b.name,"ko"));
}

export async function instructorCourses(ctx: Context, id: string) {
  if (!/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/iu.test(id)) return null;
  const groups = await directoryCourses(ctx);
  for (const [key,courses] of groups) if (courses.some(c => c.id === id)) return { key, courses: sortByNearestWebinar(courses) };
  return null;
}

export type Contact = { name: string; phone: string; address: string; email: string };
export async function instructorContact(ctx: Context, key: string, courses: Course[]) {
  const { admin, membership: { workspace_id: ws } } = ctx;
  const [profile, intakes] = await Promise.all([
    admin.from("instructor_directory_profiles").select("name,phone,address,email,revision").eq("workspace_id",ws).eq("instructor_key",key).maybeSingle(),
    allPages<{ realName: string; phone: string; email: string }>((a,b) => admin.from("instructor_intakes")
      .select("realName:answers->>realName,phone:answers->>phone,email:answers->>email").eq("workspace_id",ws).in("course_id",courses.map(c=>c.id)).order("updated_at",{ascending:false}).order("id").range(a,b)),
  ]);
  if (profile.error) throw new Error("강사 연락처를 불러오지 못했습니다.");
  const realName = intakes.find(i=>i.realName?.trim())?.realName;
  const candidates = [...new Set([realName,...courses.flatMap(c=>[c.instructor_name,c.instructor_nickname])].filter((v): v is string => Boolean(v?.trim())))];
  const [parties, contracts] = await Promise.all([
    admin.from("instructor_contract_instructors").select("name,phone,address,email").eq("workspace_id",ws).eq("party_type","instructor").in("name",candidates).order("updated_at",{ascending:false}),
    admin.from("instructor_contracts").select("name:instructor_name,phone:contract_values->>phone,address:contract_values->>address,email:contract_values->>email,customPhone:contract_values->customValues->>phone,customAddress:contract_values->customValues->>address,customEmail:contract_values->customValues->>email")
      .eq("workspace_id",ws).in("instructor_name",candidates).order("created_at",{ascending:false}),
  ]);
  if (parties.error || contracts.error) throw new Error("계약서 강사 정보를 불러오지 못했습니다.");
  const sources = [...intakes.map(i=>({ ...i, name:i.realName, address:"" })), ...(parties.data ?? []),
    ...(contracts.data ?? []).map(c=>({name:c.name,phone:c.customPhone ?? c.phone,address:c.customAddress ?? c.address,email:c.customEmail ?? c.email}))];
  const fallback = (field: keyof Contact) => sources.find(item=>item[field]?.trim())?.[field]?.trim() ?? "";
  const p = profile.data;
  return { revision: Number(p?.revision ?? 0), contact: {
    name: p?.name ?? (fallback("name") || courses[0].instructor_name), phone:p?.phone ?? fallback("phone"),
    address:p?.address ?? fallback("address"), email:p?.email ?? fallback("email"),
  } as Contact };
}

async function settlementCosts(ctx: Context, courseId: string) {
  const { admin, membership } = ctx;
  const project = await admin.from("course_settlement_projects").select("id,statement_draft")
    .eq("workspace_id",membership.workspace_id).eq("course_id", courseId).order("updated_at",{ascending:false}).limit(1).maybeSingle();
  if (project.error) throw new Error("강의 정산서를 불러오지 못했습니다.");
  if (project.data) {
    const id = project.data.id;
    const snapshots = await allPages<{cost_snapshot: Expense}>((a,b)=>admin.from("settlement_cost_snapshots").select("cost_snapshot").eq("settlement_id",id).order("id").range(a,b));
    if (snapshots.length) return snapshots.map(row=>row.cost_snapshot);
    const legacy = sanitizeSettlementStatementDraft(project.data.statement_draft,"");
    if (legacy.confirmedAt) return legacy.costs.map(cost=>({ name:cost.name, categoryCode:"LEGACY", managerName:cost.manager,grossAmount:cost.amount }));
  }
  return allPages<Expense>((a,b)=>admin.from("course_costs")
    .select("name,categoryCode:category_code,managerName:manager_name,grossAmount:gross_amount,calculationDetails:calculation_details")
    .eq("course_id",courseId).eq("status","PAID").eq("include_in_settlement",true).is("deleted_at",null).order("id").range(a,b));
}

async function adResults(ctx: Context, courseId: string) {
  const dashboard = await ctx.admin.from("ad_performance_dashboards").select("id").eq("course_id",courseId)
    .eq("workspace_id",ctx.membership.workspace_id).eq("service_scope","bizup").maybeSingle();
  if (dashboard.error) throw new Error("내부광고 연결 정보를 조회하지 못했습니다.");
  if (!dashboard.data) return null;
  const id = dashboard.data.id;
  const metrics = await allPages<{google_spend:number;meta_spend:number;google_landing_leads:number;meta_landing_leads:number}>((a,b)=>ctx.admin
    .from("ad_performance_dashboard_metrics").select("google_spend,meta_spend,google_landing_leads,meta_landing_leads")
    .eq("dashboard_id",id).lt("metric_date",today()).order("metric_date").range(a,b));
  if (!metrics.length) return { dashboardId: id, paid: null };
  const data = { google:{spend:0,leads:0},meta:{spend:0,leads:0} };
  for (const m of metrics) {
    data.google.spend += Number(m.google_spend); data.meta.spend += Number(m.meta_spend);
    data.google.leads += Number(m.google_landing_leads); data.meta.leads += Number(m.meta_landing_leads);
  }
  return { dashboardId: id, paid: data };
}

async function youtubeLedgerLeads(ctx: Context, dashboardId: string) {
  const [channels, dailyCounts] = await Promise.all([
    allPages<{ id: string; name: string }>((from, to) => ctx.admin.from("ad_performance_organic_channels")
      .select("id,name").eq("dashboard_id", dashboardId).order("id").range(from, to)),
    allPages<{ channel_id: string; lead_count: number }>((from, to) => ctx.admin.from("ad_performance_organic_metric_values")
      .select("channel_id,lead_count").eq("dashboard_id", dashboardId).lt("metric_date", today())
      .order("metric_date").order("channel_id").range(from, to)),
  ]);
  const names = new Map(channels.filter(ch => organicChannelGroup(ch.name) === "youtube").map(ch => [ch.id, ch.name]));
  const totals = new Map<string, number>();
  for (const day of dailyCounts) {
    const name = names.get(day.channel_id);
    if (name) totals.set(name, (totals.get(name) ?? 0) + Number(day.lead_count));
  }
  return totals;
}

export async function instructorPerformance(ctx: Context, courses: Course[]) {
  const channels = await loadChannelSuggestions(ctx.admin,ctx.membership.workspace_id);
  const catalog = new Map<string,Set<string>>();
  for (const ch of channels) for (const text of [ch.channelName,ch.alias]) {
    if (!text) continue;
    const key = normalizeYoutubeRsMatchValue(text);
    const names = catalog.get(key) ?? new Set<string>(); names.add(ch.channelName); catalog.set(key,names);
  }
  const aliases = new Map([...catalog].filter(([,names])=>names.size===1).map(([key,names])=>[key,[...names][0]]));
  const results = [];
  for (let from=0;from<courses.length;from+=4) {
    const batch = await Promise.all(courses.slice(from,from+4).map(async course=>{
      const id = course.id;
      const [facts, costs, ads, appearances] = await Promise.all([
        ctx.admin.rpc("instructor_channel_facts",{p_workspace_id:ctx.membership.workspace_id,p_course_id:id}),
        settlementCosts(ctx,id), adResults(ctx,id),
        allPages<{channel_name:string;video_url:string;upload_date:string|null;filming_date:string|null;filming_confirmed:boolean}>((a,b)=>ctx.admin.from("course_youtube_appearances")
          .select("channel_name,video_url,upload_date,filming_date,filming_confirmed").eq("course_id",id).eq("request_status","confirmed").order("id").range(a,b)),
      ]);
      if (facts.error || !facts.data) throw new Error("강의 신청·결제 자료를 불러오지 못했습니다.");
      const roster = facts.data as ChannelFacts;
      const ledgerLeads = !roster.hasLeads && ads ? await youtubeLedgerLeads(ctx, ads.dashboardId) : undefined;
      const date = today();
      const appeared = appearances.filter(ch=>ch.video_url || (ch.upload_date && ch.upload_date <= date) || (ch.filming_confirmed && ch.filming_date && ch.filming_date<=date));
      return { id, name:course.name, cohort:course.cohort, status:COURSE_STATUS_LABELS[course.status], webinar:course.free_webinar_at,
        hasRoster: roster.hasLeads,
        ...analyzeCourseChannels({ facts:roster,costs,ads:ads?.paid ?? null,ledgerLeads,aliases,appearances:appeared.map(ch=>ch.channel_name),
          closed:course.status==="completed" || Boolean(course.free_webinar_at && toKoreaDate(course.free_webinar_at)<date) }) };
    }));
    results.push(...batch);
  }
  return results;
}
