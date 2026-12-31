import "server-only";
import {z} from "zod";
import {createClient} from "@/lib/supabase/server";
import {createAdminClient} from "@/lib/supabase/admin";
import {getAuthenticatedUser} from "@/lib/supabase/auth";
import {hasAdminAccess} from "@/lib/admin/access";
import {configuredCourseOperationsWorkspaceId} from "@/lib/course-operations/server";
import {isSelectableCourse} from "@/lib/course-operations/course-status";
import {sortByNearestWebinar} from "@/lib/course-operations/webinar-proximity";
import {loadPaidRosterSnapshot} from "@/lib/course-orders/server";
import {coursePayerContacts} from "@/lib/free-students/unpaid";
import {analyze,type Checkin} from "./report";
import type {Visitor,EventRow} from "./participation";
import {draftSchema,slugSchema,statusAt,snapshot,type Campaign,type Course} from "./model";

export class AdminError extends Error {
  constructor(message:string,readonly status=400){super(message);}
}
export async function access(){
  const user=await getAuthenticatedUser(await createClient());
  if(!user)throw new AdminError("로그인이 필요합니다.",401);
  const db=createAdminClient();
  const workspace=configuredCourseOperationsWorkspaceId();
  const query=db.from("workspace_members").select("workspace_id,role,workspaces!inner(is_primary)").eq("user_id",user.id);
  const {data,error}=await (workspace?query.eq("workspace_id",workspace):query.eq("workspaces.is_primary",true)).maybeSingle();
  if(error)throw new AdminError("접근 권한 조회에 실패했습니다.",500);
  if(!data)throw new AdminError("강의 운영 권한이 필요합니다.",403);
  const admin=hasAdminAccess(user.email,data.role);
  return {db,user,workspace:data.workspace_id as string,permissions:{edit:admin||data.role==="marketer",
    questions:admin||data.role==="operator",export:admin||data.role==="operator"}};
}
type Access=Awaited<ReturnType<typeof access>>;
const courseFields="id,name,instructor_name,cohort,free_webinar_at,status,free_kakao_room_1_short_link,landing_page_link,banner_image_path,updated_at";
export async function courses(a:Access){
  const {data,error}=await a.db.from("courses").select(courseFields).eq("workspace_id",a.workspace);
  if(error)throw error;
  return sortByNearestWebinar(data as Course[]);
}
const campaignFields="id,course_id,slug,draft,published,status,revision,version,published_at,scheduled_at,updated_at";
export async function campaign(a:Access,id:string){
  if(!z.uuid().safeParse(id).success)throw new AdminError("잘못된 캠페인입니다.",404);
  const {data,error}=await a.db.from("warmup_campaigns").select(campaignFields).eq("workspace_id",a.workspace).eq("id",id).maybeSingle();
  if(error)throw error;
  if(!data)throw new AdminError("캠페인을 찾을 수 없습니다.",404);
  return data as Campaign;
}
const input=z.object({course_id:z.uuid(),slug:slugSchema,draft:draftSchema,revision:z.number().int().positive().optional(),
  scheduled_at:z.iso.datetime().optional()});
export async function change(a:Access,body:unknown,old:Campaign|null,action:string){
  if(!a.permissions.edit)throw new AdminError("편집 권한이 필요합니다.",403);
  const parsed=input.safeParse(body);
  if(!parsed.success){
    const issue=parsed.error.issues[0];
    if(issue.path.includes("readings"))throw new AdminError("추가 글을 확인해 주세요. "+issue.message);
    throw new AdminError("캠페인명, 영문 소문자·숫자·하이픈 주소, HTTPS 링크와 각 입력 항목을 확인해 주세요.");
  }
  const {course_id,slug,draft,revision,scheduled_at}=parsed.data;
  draft.cover="";
  if(Buffer.byteLength(JSON.stringify(draft))>1_800_000)throw new AdminError("추가 글을 포함한 캠페인 용량을 1.8MB 이내로 줄여 주세요.");
  if(old?.version&&(old.course_id!==course_id||old.slug!==slug))throw new AdminError("게시한 캠페인의 강의와 주소는 바꿀 수 없습니다. 복제를 이용해 주세요.");
  const c=(await courses(a)).find(item=>item.id===course_id);
  if(!c||(!isSelectableCourse(c)&&old?.course_id!==course_id))throw new AdminError("강의를 확인해 주세요.");
  const now=new Date().toISOString();
  const common={course_id,slug,draft,updated_at:now,
    ...(old&&old.course_id!==course_id?{ai_key_hash:null,ai_issued_by:null,ai_expires_at:null}:{})};
  const updates:Partial<Campaign>&{published_by?:string}={...common};
  if(action==="publish"){
    if(scheduled_at&&old&&statusAt(old)==="published")throw new AdminError("게시 중인 캠페인은 즉시 다시 게시할 수 있습니다.");
    if(scheduled_at&&Date.parse(scheduled_at)<=Date.now())throw new AdminError("예약 시각은 현재보다 늦어야 합니다.");
    try {updates.published=snapshot(draft,c);}catch(e){throw new AdminError((e as Error).message);}
    if(Date.parse(updates.published.eventAt)<=Date.parse(scheduled_at??now))throw new AdminError("특강 시작 전에 게시해 주세요.");
    Object.assign(updates,{version:(old?.version??0)+1,published_by:a.user.id,published_at:scheduled_at||now,
      status:scheduled_at?"scheduled":"published",scheduled_at:scheduled_at||null});
  }else if(action==="archive"||action==="unpublish"){
    updates.status=action==="archive"?"archived":"draft";
    updates.scheduled_at=null;
  }else if(action!=="save")throw new AdminError("지원하지 않는 동작입니다.");
  if(old&&revision!==old.revision)throw new AdminError("다른 곳에서 수정했습니다. 새로고침해 주세요.",409);
  const table=a.db.from("warmup_campaigns");
  const query=old?table.update({...updates,revision:old.revision+1}).eq("workspace_id",a.workspace).eq("id",old.id).eq("revision",old.revision):
    table.insert({...common,workspace_id:a.workspace,created_by:a.user.id});
  const {data,error}=await query.select(campaignFields).maybeSingle();
  if(error?.code==="23505")throw new AdminError("이미 사용 중인 주소입니다.",409);
  if(error)throw error;
  if(!data)throw new AdminError("캠페인이 변경되었습니다. 새로고침해 주세요.",409);
  return data as Campaign;
}
async function pages<T>(load:(start:number,end:number)=>PromiseLike<{data:unknown[]|null;error:unknown}>){
  const rows:T[]=[];
  for(;;){
    const {data,error}=await load(rows.length,rows.length+499);
    if(error||!data)throw error||new Error();
    rows.push(...data as T[]);
    if(data.length<500)return rows;
  }
}
export async function report(a:Access,c:Pick<Campaign,"id"|"course_id">){
  const db=a.db;
  const visitors=await pages<Visitor & {history:EventRow[]}>((i,j)=>db.from("warmup_activity").select("*").eq("campaign_id",c.id).order("first_seen_at").order("id").range(i,j));
  if(!visitors.length)return analyze([],[],[],[]);
  const identified=visitors.some(v=>v.kakao_id);
  const [checkins,payments]=await Promise.all([
    identified?pages<Checkin>((i,j)=>db.from("course_attendance_entries")
      .select("kakao_id,phone,attended_at,course_attendance_books!inner(course_id)").eq("course_attendance_books.course_id",c.course_id)
      .order("entry_id").range(i,j)):[],
    identified?loadPaidRosterSnapshot(db,c.course_id,a.user.id).then(coursePayerContacts):[],
  ]);
  const result=analyze(visitors,visitors.flatMap(v=>v.history),checkins,payments);
  if(!a.permissions.export){
    for(const p of result.people){p.phone="";p.user=p.user?"카카오":"";}
  }
  return result;
}
