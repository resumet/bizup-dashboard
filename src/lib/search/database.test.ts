import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import type { SearchHit } from "./model";
import { testShortRosterTerms } from "./short-roster-terms.test-fixture";
import { testCourseCohortSearch } from "./course-cohort-search.test-fixture";
import { testTextNormalization } from "./text-normalization.test-fixture";
import { guideHtmlSearchFields } from "./document-input";
import { summarizePaidRoster } from "../jobs/paid-roster-summary";
import type { RosterRow } from "../jobs/types";
import { jobFields, privateProfileMarkers, profileAnswers } from "./instructor-intake.test-fixture";
import { compareSearchQueryPlans } from "./query-plans.test-fixture";
import { testCurriculumKeywords } from "./curriculum-search.test-fixture";
import { testAddressBookSearch } from "./address-book-search.test-fixture";
import { testWebinarDraftSearch } from "./webinar-drafts.test-fixture";
import { testDailyAdSearch } from "./daily-ad-search.test-fixture";

const id = (n: number) => "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
const workspace = id(1), otherWorkspace = id(2), user = id(3), otherUser = id(4);
const course = id(5), guide = id(6), note = id(7), event = id(8);

test("키워드 검색 마이그레이션과 PostgreSQL 원본 동기화", async (t) => {
  const db = new PGlite({ extensions: { pg_trgm } });
  t.after(() => db.close());
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; create schema extensions; create schema storage;
    create table storage.objects(id uuid primary key,bucket_id text,name text,updated_at timestamptz);
    grant usage on schema storage to service_role;
    grant select on storage.objects to service_role;
    create table auth.users(id uuid primary key, raw_app_meta_data jsonb, banned_until timestamptz);
    create table workspaces(id uuid primary key, is_primary boolean default false);
    create table workspace_members(workspace_id uuid, user_id uuid, role text);
    create table guide_readers(workspace_id uuid, user_id uuid);
    create function personnel_access(w uuid,u uuid) returns boolean language sql stable as $$
      select exists(select from public.guide_readers where workspace_id=w and user_id=u)
    $$;
    create table fixture_people(workspace_id uuid, user_id uuid, name text);
    create function personnel_directory(ws uuid) returns jsonb language sql stable as $$
      select coalesce(jsonb_agg(jsonb_build_object('user_id',user_id,'name',name)),'[]'::jsonb)
      from public.fixture_people where workspace_id=ws
    $$;
    create table dashboard_menu_search_settings(workspace_id uuid primary key, keywords jsonb not null default '{}');
    create table courses(id uuid primary key, workspace_id uuid, name text, instructor_name text, instructor_nickname text, updated_at timestamptz default now(),
      status text, cohort text, free_webinar_at timestamptz, starts_at timestamptz, course_differentiation text, paid_course_sessions jsonb, paid_course_gifts jsonb,
      free_kakao_room_1_link text, free_kakao_room_2_link text, basic_payment_page_link text, payment_link text, landing_page_link text,
      communication_room_link text, course_viewing_link text, webinar_youtube_live_url text, free_gift_link text, pre_question_form_link text,
      inquiry_link text, course_canva_link text, course_materials_link text, free_gift_folder_link text, paid_kakao_room_link text,
      free_kakao_room_1_short_link text, free_kakao_room_2_short_link text, encore_zoom_url text, paid_kakao_room_2_link text,
      paid_kakao_room_entry_code text, paid_kakao_room_2_entry_code text, pre_question_responses_link text,
      paid_chat_question_form_link text, paid_chat_question_responses_link text, communication_room_short_link text,
      google_landing_page_link text, google_landing_page_qr_link text, landing_page_qr_link text, curriculum_link text,
      pre_blog_link_1 text, pre_blog_link_2 text, free_gift_short_link text, payment_guide_short_link text, replay_guide_link text, replay_guide_short_link text,
      google_ad_short_link text, kakao_ad_short_link text, naver_ad_short_link text, custom_links jsonb);
    create table course_ad_landings(course_id uuid,variant text,published boolean);
    create table course_post_sales_pages(course_id uuid,public_url text,public_enabled boolean);
    create table course_options(id uuid, course_id uuid, name text, list_price numeric, sale_price numeric);
    create table instructor_intakes(id uuid primary key, workspace_id uuid, course_id uuid, answers jsonb, updated_at timestamptz,
      title text,photo_paths text[],access_token text,share_enabled boolean default false);
    create table course_free_students(course_id uuid primary key, rows jsonb);
    create table course_phrase_templates(id uuid primary key,workspace_id uuid,title text,body text,revision integer default 1);
    create table workspace_guide_pages(id uuid primary key, workspace_id uuid, title text, editor_mode text, html_source text, content jsonb);
    create table course_documents(id uuid primary key, workspace_id uuid, title text, content jsonb, deleted_at timestamptz);
    create table workspace_notes(id uuid primary key, workspace_id uuid, summary text, search_text text);
    create table shared_calendar_meeting_types(id uuid primary key, name text);
    create table shared_calendar_events(id uuid primary key, workspace_id uuid, meeting_type_id uuid, course_id uuid,
      title text, event_date date, notes text, location_text text, participant_ids uuid[]);
    create table instructor_directory_profiles(workspace_id uuid, instructor_key text, name text, email text, phone text);
    create table course_youtube_appearances(id uuid, course_id uuid, channel_name text, request_status text, video_url text, sort_order integer default 0);
    create table youtube_analyzed_channels(workspace_id uuid, channel_id text, channel jsonb, alias text, memo text,
      excluded_from_updates boolean default false, primary key(workspace_id,channel_id));
    create table youtube_channel_videos(workspace_id uuid,channel_id text,video_id text,data jsonb,primary key(workspace_id,channel_id,video_id));
    create table course_live_videos(id uuid primary key, course_id uuid references courses(id), name text, video_url text, note text, sort_order integer);
    create table course_costs(id uuid, course_id uuid, name text, category_code text, gross_amount numeric, paid_date date);
    create table instructor_contracts(id uuid, workspace_id uuid, title text, instructor_name text, lecture_name text, template_name text, rendered_content jsonb);
    create table business_trip_reports(id uuid primary key, workspace_id uuid, title text, author_name text, final_cost bigint, payment_completed boolean, document jsonb, created_at timestamptz default now());
    create table course_wbs(course_id uuid primary key, workspace_id uuid, items jsonb);
    create table course_schedule_drafts(id uuid primary key, workspace_id uuid, instructor_name text, topic text, memo text, course_size text, scheduled_date date);
    create table course_jobs(id uuid, workspace_id uuid, name text, is_order_roster boolean, course_id uuid, latest_version integer);
    create table job_enrollments(id uuid primary key, job_id uuid, normalized_values jsonb, normalized_phone text, version integer);
    grant select on all tables in schema public to service_role;
  `);
  await db.query("insert into workspaces(id,is_primary) values ($1,true),($2,false)", [workspace, otherWorkspace]);
  await db.query("insert into auth.users(id) values ($1),($2)", [user, otherUser]);
  await db.query("insert into workspace_members values ($1,$2,'operator'),($3,$4,'operator')", [workspace, user, otherWorkspace, otherUser]);
  await db.query("insert into guide_readers values ($1,$2)", [workspace, user]);
  await db.query("insert into courses(id,workspace_id,name,instructor_name,status) values ($1,$2,'숏폼 대행 사례','김해준','ongoing')", [course, workspace]);
  await db.query("insert into course_free_students values ($1,$2::jsonb)", [course, JSON.stringify([
    { username: "합성신청자", email: "qa-student@example.invalid", phone: "010-0000-0123" },
  ])]);
  await db.query("insert into workspace_guide_pages values ($1,$2,'가이드','html',$3,null)", [
    guide, workspace, "<p>게시물본문 https://example.invalid/privatechatfixture</p>",
  ]);
  const migration = await readFile("supabase/migrations/20261217192212_integrated_keyword_search.sql", "utf8");
  await db.exec(migration);
  await db.exec(await readFile("supabase/migrations/20261217193553_dashboard_search_request.sql", "utf8"));
  await db.query("insert into instructor_contracts(id,workspace_id,title,rendered_content) values ($1,$2,'저장된계약서',$3)",
    [id(46),workspace,JSON.stringify([{id:id(56),type:"paragraph",content:"마이그레이션이전본문"}])]);
  await db.query("insert into business_trip_reports(id,workspace_id,title,payment_completed,final_cost,document) values ($1,$2,'기존출장보고서',true,765432,null)",[id(47),workspace]);
  await db.exec(await readFile("supabase/migrations/20261217194951_search_operational_records.sql", "utf8"));
  await db.exec(await readFile("supabase/migrations/20261217200534_search_refund_ranking.sql", "utf8"));
  const paidJob = id(450), paidEnrollment = id(451);
  await db.query("insert into course_jobs values ($1,$2,'합성 유료명단',true,$3,1)",[paidJob,workspace,course]);
  await db.query("insert into job_enrollments values ($1,$2,$3,'010-0000-4918',1)",[paidEnrollment,paidJob,
    {studentName:"윤결%표본",customerName:"윤결_신청",studentPhone:"010-0000-7139",email:"qa-enroll@example.invalid"}]);
  await db.exec(await readFile("supabase/migrations/20261217202818_search_keyword_performance.sql","utf8"));
  await db.exec(await readFile("supabase/migrations/20261217204616_search_youtube_records.sql","utf8"));
  await db.exec(await readFile("supabase/migrations/20261217205429_search_question_context.sql","utf8"));
  await db.exec(await readFile("supabase/migrations/20261217210147_search_course_link_fields.sql","utf8"));
  const legacyRefund = id(803), legacyName = "환불수강표본";
  await db.query("insert into job_enrollments values ($1,$2,$3,'010-0000-1203',1)",[legacyRefund,paidJob,{
    customerName:"구형결제표본",email:"qa-legacy@example.invalid",refundedAt:"2026-12-01",
    refundStudentName:legacyName,refundStudentPhone:"010-0000-1204",
  }]);
  await db.exec(await readFile("supabase/migrations/20261217211030_search_roster_destinations.sql","utf8"));
  await db.exec(await readFile("supabase/migrations/20261217211839_search_embedding_name_mask.sql","utf8"));
  const previousMask = await db.query<{definition:string}>(
    "select pg_get_functiondef('public.search_embedding_mask_names(uuid,text)'::regprocedure) definition");
  await db.exec(previousMask.rows[0].definition.replace("public.search_embedding_mask_names(","search_private.fixture_previous_mask_names("));
  await db.exec("revoke all on function search_private.fixture_previous_mask_names(uuid,text) from public; grant execute on function search_private.fixture_previous_mask_names(uuid,text) to service_role");
  await db.exec(await readFile("supabase/migrations/20261217212804_search_mask_name_lookup.sql","utf8"));
  const existingPhrase = id(970);
  await db.query("insert into course_phrase_templates(id,workspace_id,title,body) values ($1,$2,$3,$4)",
    [existingPhrase,workspace,"마이그레이션전문구","사전등록본문"]);
  await db.exec(await readFile("supabase/migrations/20261217213232_search_shared_resources.sql","utf8"));
  const oldIntake = id(980);
  await db.query("insert into instructor_intakes(id,workspace_id,title,answers,photo_paths,access_token,share_enabled) values ($1,$2,$3,$4,$5,$6,false)",
    [oldIntake,workspace,"가상강사이력서",profileAnswers,["private-photo-fixture"],"private-token-fixture"]);
  await db.exec(await readFile("supabase/migrations/20261217214245_search_instructor_intakes.sql","utf8"));
  await db.exec(await readFile("supabase/migrations/20261217214317_search_intake_keywords.sql","utf8"));
  const planMigration = await readFile("supabase/migrations/20261217215112_search_query_plans.sql","utf8");
  await t.test("검색 실행계획 변경 전후 유형·권한·원문·점수·순위·바로가기 동등성",
    () => compareSearchQueryPlans(db,planMigration));
  await db.exec(planMigration);
  await db.exec(await readFile("supabase/migrations/20261217221620_search_link_purpose_questions.sql","utf8"));
  await t.test("수업 정보 키워드는 표시할 회차·혜택 필드만 검색한다",()=>testCurriculumKeywords(db));
  await t.test("주소록 연락처 권한·변경·키워드·임베딩 이름 사전",()=>testAddressBookSearch(db));
  await t.test("웨비나 문자·알림톡 회차와 예열 초안의 원본 검색",()=>testWebinarDraftSearch(db));
  await t.test("광고성과의 일자·매체·금액과 대시보드 열람 범위",()=>testDailyAdSearch(db));
  async function search(q: string, type: string, actor = user, team = workspace) {
    return db.transaction(async tx => {
      await tx.exec("set local role service_role");
      return (await tx.query<SearchHit>("select * from public.search_dashboard_keywords($1,$2,$3,$4,20)", [actor, team, q, [type]])).rows;
    });
  }
  await t.test("외부 임베딩 이름 사전은 서버에서 작업공간의 현재 원본만 조회한다",async () => {
    const team = id(901), foreign = id(902), localCourse = id(903), remoteCourse = id(904), job = id(905), pupil = id(906);
    await db.query("insert into workspaces values ($1,false),($2,false)",[team,foreign]);
    await db.query("insert into courses(id,workspace_id,name,instructor_name,instructor_nickname) values ($1,$2,'가상수업','표본강사','QA 튜터'),($3,$4,'타사수업','타사강사','타사별칭')",
      [localCourse,team,remoteCourse,foreign]);
    await db.query("insert into instructor_directory_profiles values ($1,'프로필별칭','프로필표본','not-in-dictionary@example.invalid','010-0000-4500')",[team]);
    await db.query("insert into instructor_intakes values ($1,$2,$3,$4,now())",[id(907),team,localCourse,{realName:"인테이크표본"}]);
    await db.query("insert into fixture_people values ($1,$2,'직원표본')",[team,id(908)]);
    await db.query("insert into course_free_students values ($1,$2::jsonb)",[localCourse,JSON.stringify([{username:"무료표본"}])]);
    await db.query("insert into course_jobs values ($1,$2,'검증 명단',true,$3,2)",[job,team,localCourse]);
    const current = {customerName:"결제표본",studentName:"실수강표본",refundStudentName:"환불실수강표본",refundedAt:"2026-12-01"};
    await db.query("insert into job_enrollments values ($1,$2,$3,'',2),($4,$2,$5,'',1)",
      [pupil,job,current,id(909),{customerName:"과거명단표본"}]);
    async function names(text:string|null,ws=team) {
      return db.transaction(async tx=>{
        await tx.exec("set local role service_role");
        return (await tx.query<{names:string[]}>("select public.search_embedding_mask_names($1,$2) names",[ws,text])).rows[0].names;
      });
    }
    const compact = (value:string) => value.normalize("NFKC").replace(/\s+/gu,"").toLowerCase();
    const all = (await names(null)).map(compact);
    assert.deepEqual(all.sort(),["표본강사","QA 튜터","프로필별칭","프로필표본","인테이크표본","직원표본","무료표본","결제표본","실수강표본","환불실수강표본"].map(compact).sort());
    assert.deepEqual((await names("ＱＡ튜터 정산과 직 원\u200B표 본의 일정")).map(compact).sort(),["qa튜터","직원표본"].sort());
    assert.deepEqual(await names("타사강사와 과거명단표본의 행사"),[]);
    assert.deepEqual((await names(null,foreign)).sort(),["타사강사","타사별칭"].sort());
    await db.query("update course_free_students set rows=$1 where course_id=$2",[JSON.stringify([{username:"개정무료표본"}]),localCourse]);
    await db.query("delete from instructor_directory_profiles where workspace_id=$1",[team]);
    await db.query("update course_jobs set latest_version=1 where id=$1",[job]);
    const changed = (await names(null)).map(compact);
    for (const removed of ["무료표본","프로필표본","결제표본","실수강표본","환불실수강표본"]) assert.ok(!changed.includes(removed));
    for (const added of ["개정무료표본","과거명단표본"]) assert.ok(changed.includes(added));
    await db.query("update course_jobs set latest_version=2 where id=$1",[job]);
    await db.query("update job_enrollments set normalized_values=normalized_values-'refundedAt' where id=$1",[pupil]);
    assert.ok(!(await names(null)).includes("환불실수강표본"));
    for (const role of ["anon","authenticated"]) {
      await assert.rejects(db.transaction(async tx=>{
        await tx.exec("set local role "+role);
        await tx.query("select public.search_embedding_mask_names($1,null)",[team]);
      }),/permission denied/i);
    }
  });
  await t.test("강사 정보 수집 원본은 소속 작업공간의 강사 검색에서만 내부 상세로 연결된다",async()=>{
    await db.exec("delete from search_private.request_windows");
    const remote = id(981), created = id(982);
    await db.query("insert into instructor_intakes(id,workspace_id,title,answers) values ($1,$2,'타사강사이력서',$3),($4,$5,'신규강사이력서',$6)",
      [remote,otherWorkspace,profileAnswers,created,workspace,{...jobFields,lectureItem:"신규수업분야"}]);
    async function lookup(q:string,types:string[]|null=["teacher"],actor=user,ws=workspace) {
      return db.transaction(async tx=>{
        await tx.exec("set local role service_role");
        const reply = (await tx.query<{reply:{status:number;results:SearchHit[]}}>(
          "select public.run_dashboard_search($1,$2,$3,$4,20,'[]') reply",[actor,ws,q,types])).rows[0].reply;
        assert.equal(reply.status,200);
        assert.doesNotMatch(JSON.stringify(reply.results),privateProfileMarkers);
        return reply.results;
      });
    }
    const path = "/services/instructor-intakes/"+oldIntake;
    for (const q of ["가상강사이력서",profileAnswers.realName,profileAnswers.nickname,"3901","010-0000-3901","QA-PROFILE@EXAMPLE.INVALID",
      ...Object.values(jobFields)]) {
      const hits = await lookup(q);
      assert.equal(hits.filter(hit=>hit.source_type==="teacher" && hit.source_id==="intake:"+oldIntake && hit.url===path).length,1,q);
      assert.ok(hits.every(hit=>hit.source_id!=="intake:"+remote));
    }
    assert.deepEqual((await lookup("실무도구소개",null,otherUser,otherWorkspace)).map(h=>h.url),["/services/instructor-intakes/"+remote]);
    assert.deepEqual(await lookup("가상강사이력서",["course_info","document"]),[]);
    assert.ok((await lookup("신규수업분야")).some(hit=>hit.url==="/services/instructor-intakes/"+created));
    for (const q of ["후보실명표본","3902",profileAnswers.residence,profileAnswers.instagramAccountId,profileAnswers.instagramAccountPassword,
      "private-material-fixture","private-photo-fixture","private-token-fixture","미포함희망표본"]) assert.deepEqual(await lookup(q),[],q);
    await db.query("update instructor_intakes set answers=$1,title='개정강사이력서' where id=$2",[
      {...profileAnswers,lectureItem:"개정업무분야",email:"qa-updated@example.invalid"},oldIntake]);
    for (const q of ["가상강사이력서","실무도구소개",profileAnswers.email]) assert.deepEqual(await lookup(q),[]);
    for (const q of ["개정업무분야","개정강사이력서","QA-UPDATED@EXAMPLE.INVALID"]) {
      assert.deepEqual((await lookup(q)).map(hit=>hit.url),[path]);
    }
    await db.query("delete from instructor_intakes where id=$1",[oldIntake]);
    assert.deepEqual(await lookup("개정업무분야"),[]);
  });
  await t.test("공통문구 제목과 본문은 작업공간의 상세 페이지에 연결되고 원본 변경을 반영한다",async () => {
    const local = id(971), remote = id(972);
    const title = "교육문구검증", content = "마지막안내표본";
    const raw = "https://example.invalid/sharedphraseprivate";
    await db.query(`insert into course_phrase_templates(id,workspace_id,title,body) values
        ($1,$2,$3,$4),($5,$6,$3,$4)`,[local,workspace,title,"일반 문구. ".repeat(850)+content+" "+raw,remote,otherWorkspace]);
    async function query(q:string,types:string[]|null=["document"],actor=user,ws=workspace) {
      return db.transaction(async tx=>{
        await tx.exec("set local role service_role");
        return (await tx.query<{reply:{status:number;results?:SearchHit[]}}>(
          "select public.run_dashboard_search($1,$2,$3,$4,20,'[]') reply",[actor,ws,q,types])).rows[0].reply;
      });
    }
    const path = (phraseId:string)=>"/services/tools/links/phrases/"+phraseId;
    for (const q of [title,content]) {
      const reply = await query(q);
      assert.equal(reply.status,200);
      assert.deepEqual(reply.results?.map(h=>[h.source_type,h.source_id,h.title,h.url]),[["document","phrase:"+local,title,path(local)]]);
      assert.doesNotMatch(JSON.stringify(reply.results),/sharedphraseprivate|https?:/);
      assert.deepEqual((await query(q,null,otherUser,otherWorkspace)).results?.map(h=>h.url),[path(remote)]);
      assert.deepEqual((await query(q,["link"])).results,[]);
    }
    assert.deepEqual((await query("사전등록본문")).results?.map(h=>h.url),[path(existingPhrase)]);
    assert.deepEqual((await query("sharedphraseprivate")).results,[]);
    assert.equal((await query(content,null,otherUser,workspace)).status,403);
    await db.query("update course_phrase_templates set title='개정교육문구',body='변경된안내표본',revision=revision+1 where id=$1",[local]);
    for (const q of [title,content]) assert.deepEqual((await query(q)).results,[]);
    for (const q of ["개정교육문구","변경된안내표본"]) assert.deepEqual((await query(q)).results?.map(h=>h.url),[path(local)]);
    await db.query("delete from course_phrase_templates where id=$1",[local]);
    assert.deepEqual((await query("변경된안내표본")).results,[]);
  });
  await t.test("공통링크 저장 버전은 허용된 검색에서만 제공되고 원본 교체 시 변경된다",async()=>{
    await db.exec("delete from search_private.request_windows");
    async function version(types:string[]|null,actor=user,ws=workspace,q="공통링크표본") {
      return db.transaction(async tx=>{
        await tx.exec("set local role service_role");
        return (await tx.query<{reply:{status:number;common_link_revision?:string|null}}>(
          "select public.run_dashboard_search($1,$2,$3,$4,20,'[]') reply",[actor,ws,q,types])).rows[0].reply;
      });
    }
    const object = id(973);
    await db.query(`insert into storage.objects values ($1,'other-bucket','common-links.json',now()),
      ($2,'admin-settings','unrelated.json',now())`,[id(974),id(975)]);
    assert.equal((await version(["link"])).common_link_revision,"default");
    await db.query("insert into storage.objects values ($1,'admin-settings','common-links.json',now())",[object]);
    const first = (await version(null)).common_link_revision;
    assert.ok(first && first!=="default");
    assert.equal((await version(["link"])).common_link_revision,first);
    assert.equal((await version(["link"],otherUser,otherWorkspace)).common_link_revision,first);
    for (const types of [["course"],["document"],["teacher"],[]]) assert.ok(!(await version(types)).common_link_revision);
    assert.ok(!(await version(["link"],user,workspace,"")).common_link_revision);
    const denied = await version(null,otherUser,workspace);
    assert.equal(denied.status,403);
    assert.ok(!denied.common_link_revision);
    await db.query("update storage.objects set updated_at=updated_at + interval '1 second' where id=$1",[object]);
    const second = (await version(null)).common_link_revision;
    assert.ok(second && second!=="default" && second!==first);
    await db.query("update storage.objects set id=$1 where id=$2",[id(976),object]);
    assert.notEqual((await version(null)).common_link_revision,second);
    await db.query("delete from storage.objects where id=$1",[id(976)]);
    assert.equal((await version(null)).common_link_revision,"default");
    await db.query("update search_private.request_windows set requests=90,started=now() where user_id=$1",[user]);
    const throttled = await version(null);
    assert.equal(throttled.status,429);
    assert.ok(!throttled.common_link_revision);
    await db.exec("delete from search_private.request_windows");
  });
  await t.test("무료 명단 접두어 색인과 이전 이름 사전이 원본 변경 전후에 같은 배열을 반환한다",async () => {
    const team = id(940), foreign = id(941), localCourse = id(942), remoteCourse = id(943);
    const formattingOnly = "\u200B\u2060", historic = "이전등록", added = "신규등록";
    const baseNames = ["샘","샘플","샘플러","샘플검증","샘다른이름",formattingOnly,"　","",
      " ＡＢ합성 ","AB합성","에\u200B이","𠮷","𠮷별","별𠮷달","𝔸이름","가나", "홍\u{E0001}길"];
    const jsonNames = (names:string[])=>JSON.stringify(names.map(username=>({username})));
    await db.query("insert into workspaces values ($1,false),($2,false)",[team,foreign]);
    await db.query("insert into courses(id,workspace_id,name,instructor_name) values ($1,$2,'색인용 강의','샘플'),($3,$4,'타사 강의',null)",
      [localCourse,team,remoteCourse,foreign]);
    await db.query("insert into course_free_students values ($1,$2),($3,$4)",[
      localCourse,jsonNames([...baseNames,historic,historic]),remoteCourse,jsonNames(["분리작업공간","외부샘플"]),
    ]);
    const inputs = [null,""," ","\u200B","샘","플","샘플","샘플러","샘플 검증","샘플실패","샘다 상이",
      "AB합성","뒤 Ａ \u200BB 합 성 앞","AB불일치","에이","𠮷","𠮷별","별 𠮷 달","𝔸이름","가 나","홍길",
      "분리작업공간",historic,added,"업무 ".repeat(70)+"𠮷별"];
    async function compare(ws:string) {
      return db.transaction(async tx=>{
        await tx.exec("set local role service_role");
        const {rows} = await tx.query<{query:string|null;actual:string[];previous:string[]}>(
          `select q as query,public.search_embedding_mask_names($1,q) actual,
            search_private.fixture_previous_mask_names($1,q) previous
            from unnest($2::text[]) with ordinality queries(q,n) order by n`,[ws,inputs]);
        for (const {actual,previous,query} of rows) assert.deepEqual(actual,previous,"query "+JSON.stringify(query));
        return new Map(rows.map(({query,actual})=>[query,actual]));
      });
    }
    const initial = await compare(team);
    assert.ok(initial.get(null)?.includes(historic));
    assert.ok(initial.get("")?.includes(formattingOnly));
    assert.ok(initial.get("샘플실패")?.includes("샘플"));
    assert.ok(!initial.get("샘플실패")?.includes("샘플검증"));
    assert.ok(initial.get("뒤 Ａ \u200BB 합 성 앞")?.includes("ＡＢ합성"));
    assert.ok(initial.get("별 𠮷 달")?.includes("별𠮷달"));
    assert.ok(!initial.get(null)?.includes("분리작업공간"));
    const other = await compare(foreign);
    assert.ok(other.get("분리작업공간")?.includes("분리작업공간"));
    assert.ok(!other.get(null)?.includes(historic));
    await db.query("update course_free_students set rows=$1 where course_id=$2",[jsonNames([...baseNames,added]),localCourse]);
    const afterEdit = await compare(team);
    assert.ok(!afterEdit.get(historic)?.includes(historic));
    assert.ok(afterEdit.get(added)?.includes(added));
    await db.query("delete from course_free_students where course_id=$1",[localCourse]);
    assert.deepEqual((await compare(team)).get(null),["샘플"]);
    assert.deepEqual((await compare(foreign)).get(null),other.get(null));
  });
  await t.test("초기 메뉴 RPC는 허용된 워크스페이스 내 강의·설정만 반환하고 소속을 만들지 않는다",async () => {
    const missing = id(470), pending = id(471), held = id(472), elsewhere = id(473);
    await db.query(`insert into courses(id,workspace_id,name,status) values ($1,$4,'준비 표본','preparing'),
      ($2,$4,'보류 표본','on_hold'),($3,$5,'다른 강의','ongoing')`,[pending,held,elsewhere,workspace,otherWorkspace]);
    await db.query("insert into auth.users(id) values($1)",[missing]);
    async function menu(actor: string, team: string | null) {
      return db.transaction(async tx => {
        await tx.exec("set local role service_role");
        type Menu = {status:number; courses?:Array<{id:string; name:string}>; keywords?:Record<string,string[]>};
        const { rows } = await tx.query<{reply: Menu}>(
          "select public.load_dashboard_search_menu($1,$2,$3) reply",[actor,team,["ongoing","preparing"]]);
        return rows[0].reply;
      });
    }
    const result = await menu(user,null);
    assert.equal(result.status,200);
    assert.deepEqual(result.courses?.map(c=>c.id).sort(),[course,pending].sort());
    assert.ok(result.courses?.some(c=>c.id===pending && c.name==="준비 표본"));
    assert.deepEqual(result.keywords,{});
    const keywords = {"/calendar":["팀일정"]};
    await db.query("insert into dashboard_menu_search_settings values($1,$2),($3,$4)",[workspace,keywords,otherWorkspace,{"/calendar":["타사 키워드"]}]);
    assert.deepEqual((await menu(user,workspace)).keywords,keywords);
    const outsider = await menu(otherUser,workspace);
    assert.equal(outsider.status,403);
    assert.equal(outsider.courses?.length ?? 0,0);
    for (const team of [null,workspace]) assert.equal((await menu(missing,team)).status,403);
    assert.equal((await db.query("select from workspace_members where user_id=$1",[missing])).rows.length,0);
    await db.query("insert into workspace_members values ($1,$2,'unknown')",[workspace,missing]);
    assert.equal((await menu(missing,workspace)).status,403);
    assert.deepEqual((await menu(otherUser,otherWorkspace)).courses?.map(c=>c.id),[elsewhere]);
  });

  await t.test("띄어쓰기가 다른 일정과 강사명·강의명 복합 입력", async () => {
    await db.query("insert into shared_calendar_meeting_types values ($1,'미팅')", [id(9)]);
    await db.query("insert into shared_calendar_events(id,workspace_id,meeting_type_id,title,event_date) values ($1,$2,$3,'말쌤미팅','2026-12-17')", [event, workspace, id(9)]);
    for (const q of ["말쌤 미팅", "말쌤미팅"]) {
      assert.deepEqual((await search(q,"schedule")).map(hit => hit.source_id), [event]);
    }
    assert.deepEqual((await search("김해준 숏폼대행","course")).map(hit => hit.source_id), [course]);
  });
  await t.test("날짜로 같은 한국 날짜의 일정을 찾는다", async () => {
    assert.deepEqual((await search("2026-12-17","schedule")).map(hit => hit.source_id), [event]);
  });
  await t.test("일정 참여자 이름은 해당 워크스페이스의 참여 일정에만 연결된다",async () => {
    const person = id(455);
    await db.query("insert into fixture_people values ($1,$2,'합성참여직원'),($3,$2,'다른팀별칭')",[workspace,person,otherWorkspace]);
    await db.query("update shared_calendar_events set participant_ids=array[$1::uuid] where id=$2",[person,event]);
    assert.deepEqual((await search("합성참여직원","schedule")).map(hit=>hit.source_id),[event]);
    assert.deepEqual(await search("다른팀별칭","schedule"),[]);
  });
  await t.test("검색 RPC가 결제자·실수강생·과거 환불 정보를 권한 있는 명단의 해당 행으로 연결한다",async () => {
    await db.exec("delete from search_private.request_windows");
    const generalJob = id(800), general = id(801), rowId = id(802), unrelatedCourse = id(804), unrelatedJob = id(805), unrelated = id(806);
    const nextVersion = id(807);
    const payer = {customerName:"결제검증표본",studentName:"실수강검증표본",hasDifferentStudent:true,
      studentPhone:"010-0000-1202",email:"qa-payer@example.invalid"};
    const targetUrl = (row:string)=>"/services/course-operations/students-settlements/"+course+"?tab=paid-students#enrollment-"+row;
    await db.query("insert into courses(id,workspace_id,name) values ($1,$2,'타사 검증 강의')",[unrelatedCourse,otherWorkspace]);
    await db.query("insert into course_jobs values ($1,$2,'일반 검증명단',false,null,1),($3,$4,'다른 워크스페이스',true,$5,1)",
      [generalJob,workspace,unrelatedJob,otherWorkspace,unrelatedCourse]);
    await db.query("insert into job_enrollments values ($1,$2,$3,'010-0000-1201',1),($4,$5,$3,'010-0000-1201',1),($6,$7,$8,'010-0000-1205',1),($9,$2,$3,'010-0000-1201',9)",
      [rowId,paidJob,payer,unrelated,unrelatedJob,general,generalJob,{customerName:"일반검증표본",refundedAt:"2026-12-01",partialRefunded:true},nextVersion]);
    async function hits(q:string,types=["student"],actor=user,ws=workspace) {
      return db.transaction(async tx=>{
        await tx.exec("set local role service_role");
        const reply = (await tx.query<{reply:{status:number;results:SearchHit[]}}>(
          "select public.run_dashboard_search($1,$2,$3,$4,20,'[]') reply",[actor,ws,q,types])).rows[0].reply;
        assert.equal(reply.status,200);
        assert.doesNotMatch(JSON.stringify(reply.results),/010-?0000|qa-(?:payer|legacy)@|example\.invalid/);
        for (const h of reply.results) assert.doesNotMatch(h.title+" "+h.snippet,/120[1-5]/);
        return reply.results;
      });
    }
    async function checkRow(q:string,row:string,status:string) {
      const result = await hits(q);
      assert.deepEqual(result.map(h=>[h.source_type,h.source_id,h.url]),[["student","enrollment:"+row,targetUrl(row)]],q);
      assert.ok(result[0].snippet.includes(status),q+" / "+status);
      return result[0];
    }
    for (const q of ["결제검증표본","실수강검증표본","1201","1202","QA-PAYER@EXAMPLE.INVALID"]) {
      await checkRow(q,rowId,"결제자");
    }
    assert.deepEqual(await hits("결제검증표본",["document"]),[]);
    assert.deepEqual((await hits("결제검증표본",["student"],otherUser,otherWorkspace)).map(h=>h.url),
      ["/services/course-operations/students-settlements/"+unrelatedCourse+"?tab=paid-students#enrollment-"+unrelated]);
    const generic = await hits("일반검증표본");
    assert.deepEqual(generic.map(h=>h.url),["/services/course-roster/"+generalJob+"#enrollment-"+general]);
    assert.match(generic[0].snippet,/환불자/);
    assert.doesNotMatch(generic[0].snippet,/부분환불/);
    await db.query("update job_enrollments set normalized_values=$1 where id=$2",[{...payer,partialRefunded:true},rowId]);
    await checkRow("결제검증표본",rowId,"부분환불");
    for (const key of ["partialRefunded","refundSource"]) {
      await db.query("update job_enrollments set normalized_values=$1 where id=$2",[
        {...payer,refundedAt:"2026-12-10",[key]:key==="partialRefunded"?true:"partial_refund"},rowId]);
      await checkRow("실수강검증표본",rowId,"부분환불");
    }
    await db.query("update job_enrollments set normalized_values=$1 where id=$2",[{...payer,refundedAt:"2026-12-10"},rowId]);
    const refunded = await checkRow("실수강검증표본",rowId,"환불자");
    assert.doesNotMatch(refunded.snippet,/부분환불/);
    await db.query("update job_enrollments set normalized_values=$1 where id=$2",[payer,rowId]);
    assert.doesNotMatch((await checkRow("실수강검증표본",rowId,"결제자")).snippet,/환불/);
    for (const q of [legacyName,"1204","구형결제표본","1203","qa-legacy@example.invalid"]) {
      assert.equal((await checkRow(q,legacyRefund,"환불자")).title,legacyName);
    }
    await db.query("update job_enrollments set normalized_values=normalized_values || $1::jsonb where id=$2",
      [{refundSource:"order_roster_review"},legacyRefund]);
    for (const q of [legacyName,"1204"]) assert.deepEqual(await hits(q),[]);
    await db.query("update job_enrollments set normalized_values=normalized_values-'refundSource'-'refundedAt' where id=$1",[legacyRefund]);
    for (const q of [legacyName,"1204"]) assert.deepEqual(await hits(q),[]);
    await checkRow("구형결제표본",legacyRefund,"결제자");
    await db.query("update course_jobs set latest_version=9 where id=$1",[paidJob]);
    await checkRow("실수강검증표본",nextVersion,"결제자");
    assert.deepEqual(await hits("구형결제표본"),[]);
    await db.query("update course_jobs set latest_version=1 where id=$1",[paidJob]);
  });
  await t.test("유료 명단의 짧은 이름·전화·이메일·리터럴 기호, 버전 교체와 원본 변경 반영",async () => {
    const next = id(452), blank = id(453);
    const enrollmentId = (row: string) => "enrollment:" + row;
    const paidUrl = "/services/course-operations/students-settlements/"+course+"?tab=paid-students";
    for (const q of ["윤","윤결","윤결%표본","윤결_신청","%","_","4918","010-0000-4918","7139","010-0000-7139","QA-ENROLL@EXAMPLE.INVALID"]) {
      const hits = await search(q,"student");
      assert.deepEqual(hits.map(hit => hit.source_id),[enrollmentId(paidEnrollment)],q);
      assert.equal(hits[0].title,"윤결%표본");
      assert.equal(hits[0].url,paidUrl+"#enrollment-"+paidEnrollment);
    }
    assert.deepEqual(await search("윤결","student",otherUser,otherWorkspace),[]);
    assert.deepEqual(await search("윤결","student",otherUser,workspace),[]);
    await db.query("insert into job_enrollments values ($1,$2,$3,'010-0000-6262',2),($4,$2,'{}','',2)",
      [next,paidJob,{studentName:"새명단",customerName:"새명단",email:"qa-old@example.invalid",studentPhone:"010-0000-8484"},blank]);
    assert.deepEqual(await search("새명단","student"),[]);
    await db.query("update course_jobs set latest_version=2 where id=$1",[paidJob]);
    assert.deepEqual(await search("윤결","student"),[]);
    assert.deepEqual((await search("새명단","student")).map(hit=>hit.source_id),[enrollmentId(next)]);
    assert.ok((await search("수강생","student")).some(hit => hit.source_id===enrollmentId(blank) && hit.title==="수강생"));
    assert.ok((await search("qa-old@example.invalid","student")).some(hit=>hit.source_id===enrollmentId(next)));
    await db.query("update job_enrollments set normalized_phone='010-0000-3939',normalized_values=$1 where id=$2",
      [{studentName:"새명단",studentPhone:"010-0000-4949",email:"qa-new@example.invalid"},next]);
    for (const q of ["6262","8484","qa-old@example.invalid"]) assert.deepEqual(await search(q,"student"),[]);
    for (const q of ["3939","4949","QA-NEW@EXAMPLE.INVALID"]) {
      assert.deepEqual((await search(q,"student")).map(hit=>hit.source_id),[enrollmentId(next)]);
    }
    await db.query("update job_enrollments set normalized_values=$1 where id=$2",[{studentName:"새명단"},blank]);
    const scoped = await db.query<{results:SearchHit[]}>(
      "select public.run_dashboard_search($1,$2,'새명단',array['student'],1,'[]')->'results' results",[user,workspace]);
    assert.equal(scoped.rows[0].results.length,1);
    assert.equal((await search("새명단","student")).length,2);
    await db.query("delete from job_enrollments where id=$1",[next]);
    assert.deepEqual(await search("qa-new@example.invalid","student"),[]);
    assert.equal((await db.query("select from search_private.enrollment_terms where enrollment_id=$1",[next])).rows.length,0);
    assert.deepEqual((await search("새명단","student")).map(hit=>hit.source_id),[enrollmentId(blank)]);
    await db.query("insert into courses(id,workspace_id,name) values($1,$2,'타사강의')",[id(457),otherWorkspace]);
    await db.query("update course_jobs set course_id=$1 where id=$2",[id(457),paidJob]);
    assert.deepEqual(await search("새명단","student"),[]);
  });
  await t.test("동점 강의의 한국 날짜 기준 웨비나 정렬과 와일드카드 처리", async () => {
    await db.query(`insert into courses(id,workspace_id,name,status,free_webinar_at)
      select item.id,$1,'동점표본','completed',
        (((now() at time zone 'Asia/Seoul')::date + item.days) + time '19:30') at time zone 'Asia/Seoul'
      from (values($2::uuid,7),($3::uuid,0),($4::uuid,-1),($5::uuid,-7),($6::uuid,null)) item(id,days)`,
      [workspace,id(13),id(14),id(15),id(16),id(17)]);
    assert.deepEqual((await search("동점표본","course")).map(hit => hit.source_id), [id(14),id(13),id(15),id(16),id(17)]);
    for (const special of ["%","_"]) assert.equal((await search(special,"document")).length, 0);
  });
  await t.test("링크·옵션·강사 원본 정보 검색", async () => {
    await db.query("update courses set webinar_youtube_live_url='https://example.invalid/privatewebinarfixture' where id=$1", [course]);
    await db.query("insert into course_options values ($1,$2,'검증반',1000000,950000)", [id(10),course]);
    await db.query("insert into instructor_intakes values ($1,$2,$3,$4,now())", [
      id(11),workspace,course,JSON.stringify({realName: "실명표본", phone: "010-0000-0404", email: "qa-instructor@example.invalid"}),
    ]);
    const links = await search("웨비나 링크", "link");
    assert.equal(links.length, 1);
    assert.equal(links[0].url, "/services/course-operations/" + course + "#switch-destination-youtube");
    assert.doesNotMatch(JSON.stringify(links), /privatewebinarfixture/);
    assert.equal((await search("privatewebinarfixture", "link")).length, 0);
    assert.equal((await search("검증반","course_info"))[0].snippet, "950,000원");
    assert.equal((await search("950,000","course_info"))[0].snippet, "950,000원");
    for (const q of ["실명표본", "010-0000-0404", "QA-INSTRUCTOR@EXAMPLE.INVALID"]) {
      const hits = await search(q, "teacher");
      assert.equal(hits.length, 1);
      assert.equal(hits[0].url, "/services/instructors/" + course);
      assert.doesNotMatch(JSON.stringify(hits), /qa-instructor|0000-0404/);
    }
  });
  await t.test("통합 RPC에서 소속·한도 확인 후 등록·미등록 무료단톡방을 강의 내부 경로로 찾는다", async () => {
    const courseA = id(18), courseB = id(19);
    const privateUrl = "https://example.invalid/private-chat-fixture";
    await db.query(`insert into courses(id,workspace_id,name,instructor_name,cohort,status,free_kakao_room_1_link)
      values ($1,$2,'합성 강의','조은정','1','completed',$5),($3,$4,'별도 강의','조은정','1','completed',$5)`,
      [courseA,workspace,courseB,otherWorkspace,privateUrl]);
    const links = [
      {col:"free_kakao_room_1_link",label:"무료 단톡방 링크",subject:"조은정",cohort:null},
      {col:"free_kakao_room_2_link",label:"무료 단톡방2 링크",subject:"조은정",cohort:null},
    ];
    async function run(actor: string, team: string | null, query: string, types: string[] | null) {
      return db.transaction(async tx => {
        await tx.exec("set local role service_role");
        type Reply = {status:number; workspace_id?:string; role?:string; results?: SearchHit[]};
        const {rows} = await tx.query<{reply:Reply}>(
          "select public.run_dashboard_search($1,$2,$3,$4,20,$5::jsonb) reply",
          [actor,team,query,types,JSON.stringify(links)]);
        return rows[0].reply;
      });
    }
    const reply = await run(user,null,"조은정 무료단톡방",["link"]);
    assert.equal(reply.status,200);
    assert.equal(reply.workspace_id,workspace);
    assert.equal(reply.role,"operator");
    assert.equal(reply.results?.length,2);
    for (const hit of reply.results!) {
      assert.equal(hit.source_type,"link");
      const anchor = hit.source_id.endsWith("free_kakao_room_2_link") ? "#course-link-freeKakaoRoom2Link" : "#switch-destination-chat";
      assert.equal(hit.url,"/services/course-operations/"+courseA+anchor);
    }
    assert.ok(reply.results?.some(hit => hit.source_id.endsWith("free_kakao_room_2_link") && hit.snippet.includes("미등록")));
    assert.ok(reply.results?.some(hit => hit.source_id.endsWith("free_kakao_room_1_link") && !hit.snippet.includes("미등록")));
    assert.equal(JSON.stringify(reply).includes(privateUrl),false);
    assert.equal((await run(otherUser,workspace,"조은정 무료단톡방",["link"])).status,403);
    assert.equal((await run(otherUser,null,"",null)).status,403);
    assert.deepEqual((await run(user,null,"",null)).results,[]);
    assert.deepEqual((await run(user,null,"조은정 무료단톡방",["student"])).results,[]);
    await db.query("update search_private.request_windows set requests=90 where user_id=$1", [user]);
    assert.equal((await run(user,workspace,"조은정 무료단톡방",["link"])).status,429);
    await db.query("delete from search_private.request_windows where user_id=$1", [user]);
    for (const role of ["anon","authenticated"]) {
      assert.equal((await db.query<{access:boolean}>(
        "select has_function_privilege($1,'public.run_dashboard_search(uuid,uuid,text,text[],integer,jsonb)','execute') access", [role])).rows[0].access,false);
    }
  });
  await t.test("주어가 없는 링크 질문은 등록된 강의만 웨비나 근접 순으로, 강사·기수가 있으면 미등록도 반환한다",async()=>{
    const team = id(1100), remote = id(1101), actor = id(1102), outsider = id(1103);
    const near = id(1104), far = id(1105), past = id(1106), unscheduled = id(1107), missing = id(1108), inaccessible = id(1109);
    await db.query("insert into workspaces(id) values ($1),($2)",[team,remote]);
    await db.query("insert into auth.users(id) values ($1),($2)",[actor,outsider]);
    await db.query("insert into workspace_members values ($1,$2,'operator'),($3,$4,'operator')",[team,actor,remote,outsider]);
    for (const [courseId,ws,days,cohort] of [[far,team,9,"1"],[past,team,-1,"1"],[unscheduled,team,null,"3"],
      [near,team,1,"2"],[missing,team,0,"2"],[inaccessible,remote,1,"2"]] as const) {
      await db.query(`insert into courses(id,workspace_id,name,instructor_name,cohort,status,free_webinar_at,course_viewing_link,inquiry_link)
        values ($1,$2,'웨비나 표본','합성강사',$3,'ongoing',((now() at time zone 'Asia/Seoul')::date+$4::int+time '19:30') at time zone 'Asia/Seoul',$5,$6)`,
        [courseId,ws,cohort,days,courseId===missing?null:"https://example.invalid/live-fixture","https://example.invalid/inquiry-fixture"]);
    }
    type Intent = {col:string;label:string;subject?:string|null;cohort?:string};
    const intent = {col:"course_viewing_link",label:"유튜브 라이브"};
    const q = "라이브를 어디서 보나요?";
    const run = (links:Intent[],types:string[]|null=["link"],limit=20,userId=actor,workspaceId=team) => db.transaction(async tx=>{
      await tx.exec("set local role service_role");
      return (await tx.query<{reply:{status:number;results?:SearchHit[]}}>(
        "select public.run_dashboard_search($1,$2,$3,$4,$5,$6::jsonb) reply",[userId,workspaceId,q,types,limit,JSON.stringify(links)])).rows[0].reply;
    });
    const global = {...intent,subject:""};
    const expected = [near,far,past,unscheduled].map(c=>"/services/course-operations/"+c+"#switch-destination-youtube");
    const list = await run([global]);
    assert.equal(list.status,200);
    assert.deepEqual(list.results?.map(h=>h.url),expected);
    assert.ok(list.results?.every(h=>h.source_type==="link" && !h.snippet.includes("미등록")));
    assert.doesNotMatch(JSON.stringify(list.results),/example\.invalid|https?:\/\//);
    assert.deepEqual((await run([global],null,2)).results?.map(h=>h.url),expected.slice(0,2));
    assert.deepEqual((await run([{...intent,subject:"합성강사",cohort:"2기"}])).results?.map(h=>[h.source_id,h.snippet.includes("미등록")]),
      [[missing+":course_viewing_link",true],[near+":course_viewing_link",false]]);
    for (const value of [intent,{...intent,subject:null}]) assert.deepEqual((await run([value])).results,[]);
    assert.deepEqual((await run([global],["document"])).results,[]);
    assert.equal((await run([global],null,20,outsider,team)).status,403);
    assert.deepEqual((await run([global],null,20,outsider,remote)).results?.map(h=>h.source_id),[inaccessible+":course_viewing_link"]);
  });
  await t.test("강의 링크 필드 및 사용자 추가 링크는 입력 위치로 연결하고 주소·입장코드를 노출하지 않는다",async () => {
    await db.exec("delete from search_private.request_windows");
    const local = id(720), remote = id(721), blank = id(722);
    const privateUrl = "https://example.invalid/private-link-marker";
    const entryCode = "8401";
    const name = "링크항목표본";
    const fields = [
      ["free_kakao_room_1_link","무료 단톡방 링크","#switch-destination-chat"],
      ["free_kakao_room_2_link","무료 단톡방2 링크","#course-link-freeKakaoRoom2Link"],
      ["course_viewing_link","유튜브 라이브","#switch-destination-youtube"],
      ["encore_zoom_url","앵콜 줌","#switch-destination-zoom"],
      ["free_kakao_room_1_short_link","무료 단톡방 짧은 주소","#free-chat-short-url"],
      ["paid_kakao_room_2_link","추가 유료 단톡방","#course-link-paidKakaoRoom2Link"],
      ["pre_question_responses_link","사전질문 응답지","#course-link-preQuestionResponsesLink"],
      ["paid_chat_question_form_link","유료 질문폼","#course-link-paidChatQuestionFormLink"],
      ["paid_chat_question_responses_link","유료 질문 응답지","#course-link-paidChatQuestionResponsesLink"],
      ["basic_payment_page_link","결제 링크","#course-link-basicPaymentPageLink"],
      ["payment_guide_link","결제 및 할부 안내","#course-payment-guide-url"],
      ["replay_guide_link","다시보기 안내문 주소","#replay-guide-original-url"],
      ["google_ad_link","구글 광고 랜딩","#course-link-googleAdLink"],
      ["google_ad_short_link","구글 광고 단축주소","#course-link-googleAdShortLink"],
      ["kakao_ad_link","카카오 광고 랜딩","#course-link-kakaoAdLink"],
      ["naver_ad_link","네이버 광고 랜딩","#course-link-naverAdLink"],
    ];
    const values = Object.fromEntries(fields.map(([col])=>[col,privateUrl]));
    const custom = [{name:"매체자료실",url:privateUrl},{name:"두번째자료실",url:privateUrl+"2"},{name:"빈주소자료실",url:" "}];
    for (const [courseId,ws,cohort] of [[local,workspace,"1"],[remote,otherWorkspace,"1"],[blank,workspace,"2"]]) {
      await db.query("insert into courses select * from jsonb_populate_record(null::courses,$1::jsonb)",[{
        id:courseId,workspace_id:ws,name,instructor_name:name,cohort,status:"ongoing",paid_kakao_room_2_entry_code:entryCode,
        ...(courseId!==blank && {...values,webinar_youtube_live_url:privateUrl,custom_links:[null,custom[0],{url:""},...custom.slice(1)]}),
      }]);
    }
    await db.query("insert into course_ad_landings values ($1,'google',true),($1,'domestic',true),($2,'google',false)",[local,blank]);
    await db.query("insert into course_post_sales_pages values ($1,$3,true),($2,$3,false)",[local,blank,privateUrl]);
    type Intent = {col:string;label:string;subject:string;cohort:string};
    async function lookup(q:string,intents:Intent[]=[],types:string[]|null=["link"],actor=user,ws=workspace) {
      return db.transaction(async tx=>{
        await tx.exec("set local role service_role");
        const {rows} = await tx.query<{reply:{status:number;results:SearchHit[]}}>(
          "select public.run_dashboard_search($1,$2,$3,$4,50,$5) reply",[actor,ws,q,types,JSON.stringify(intents)]);
        assert.equal(rows[0].reply.status,200);
        const found = rows[0].reply.results;
        assert.doesNotMatch(JSON.stringify(found),/https?:\/\/|private-link-marker|8401/);
        return found;
      });
    }
    const base = (courseId:string)=>"/services/course-operations/"+courseId;
    for (const [q,anchor] of [["결제 및 할부 안내","#course-payment-guide-url"],["구글 광고 단축주소","#course-link-googleAdShortLink"]]) {
      const registered = await lookup(q);
      assert.ok(registered.some(hit=>hit.url===base(local)+anchor));
      assert.ok(registered.every(hit=>hit.url!==base(blank)+anchor));
    }
    const webinarLinks = await lookup("웨비나 링크");
    assert.equal(webinarLinks.filter(hit=>hit.url===base(local)+"#switch-destination-youtube").length,1);
    assert.ok(webinarLinks.every(hit=>!hit.url.startsWith(base(blank)) && !hit.url.startsWith(base(remote))));
    for (const [col,label,anchor] of fields) {
      for (const [cohort,courseId,missing] of [["1기",local,false],["2기",blank,true]] as const) {
        const query = name+" "+cohort+" "+label;
        const results = await lookup(query,[{col,label,subject:name,cohort}]);
        const targeted = results.filter(hit=>hit.url===base(courseId)+anchor);
        assert.equal(targeted.length,1,col);
        assert.equal(targeted[0].snippet.includes("미등록"),missing,col);
      }
    }
    for (const [index,q] of ["매체자료실","두번째자료실"].entries()) {
      const expected = "#custom-link-url-"+index;
      assert.deepEqual((await lookup(q)).map(h=>[h.source_type,h.url]),[["link",base(local)+expected]]);
      assert.deepEqual((await lookup(q,[],null,otherUser,otherWorkspace)).map(h=>h.url),[base(remote)+expected]);
      assert.deepEqual(await lookup(q,[],["document"]),[]);
    }
    assert.deepEqual(await lookup("빈주소자료실"),[]);
    for (const q of [entryCode,"private-link-marker"]) assert.deepEqual(await lookup(q),[]);
    const forbidden = ["paid_kakao_room_2_entry_code","paid_kakao_room_entry_code","custom_links"];
    for (const col of forbidden) {
      assert.deepEqual(await lookup(name+" 입력코드",[{col,label:"입력코드",subject:name,cohort:"1기"}]),[]);
    }
    await db.query("update courses set custom_links=$1 where id=$2",[JSON.stringify([custom[1]]),local]);
    assert.deepEqual(await lookup("매체자료실"),[]);
    assert.deepEqual((await lookup("두번째자료실")).map(h=>h.url),[base(local)+"#custom-link-url-0"]);
    await db.query("update course_ad_landings set published=false where course_id=$1",[local]);
    await db.query("update course_post_sales_pages set public_enabled=false where course_id=$1",[local]);
    for (const [q,anchor] of [["결제 및 할부 안내","#course-payment-guide-url"],["구글 광고 단축주소","#course-link-googleAdShortLink"]]) {
      assert.ok((await lookup(q)).every(hit=>hit.url!==base(local)+anchor));
    }
  });
  await t.test("기존 무료 명단의 전화번호·이메일 정규화 및 검색 결과 원문 제외", async () => {
    for (const q of ["0123", "01000000123", "010-0000-0123", "QA-STUDENT@EXAMPLE.INVALID"]) {
      const hits = await search(q, "student");
      assert.equal(hits.length, 1);
      assert.equal(hits[0].title, "합성신청자");
      assert.doesNotMatch(JSON.stringify(hits), /example\.invalid|0100000|010-0000/i);
    }
  });
  await t.test("서식과 청크 경계를 넘는 본문 검색, 기존 문서 재색인 및 변경·삭제", async () => {
    const documentId = id(993), guideId = id(994), contractId = id(995);
    const rich = JSON.stringify([{ id: id(996), type: "rich_text", content: {
      type: "paragraph", content: [
        { type: "text", text: "가".repeat(3069) + "서식경계" },
        { type: "text", text: "너머의문구", marks: [{ type: "bold" }] },
        { type: "text", text: " https://private.example/" },
        { type: "text", text: "hiddenlinkfixture", marks: [{ type: "italic" }] },
      ],
    } }, { id: id(997), type: "rich_text", content: { type: "linkPreview", attrs: { title: "카드표시제목", description: "카드설명표본", image: "https://private.example/hiddenimagefixture" } } }]);
    await db.query("insert into course_documents(id,workspace_id,title,content) values($1,$2,'편집문서',$3)", [documentId,workspace,rich]);
    await db.query("insert into workspace_guide_pages(id,workspace_id,title,editor_mode,content) values($1,$2,'편집안내','rich',$3)", [guideId,workspace,rich]);
    await db.query("insert into instructor_contracts(id,workspace_id,title,rendered_content) values($1,$2,'편집계약',$3)", [contractId,workspace,rich]);
    // The exact-search fixture omits the vector schema. Load the shared extractor from its migration.
    const original = await readFile("supabase/migrations/20261217203629_search_semantic_documents.sql", "utf8");
    const extractor = original.match(/create function search_private\.editor_text\(node jsonb\)[\s\S]*?grant execute on function search_private\.editor_text\(jsonb\) to service_role;/);
    assert.ok(extractor);
    await db.exec(extractor[0]);
    await db.exec(await readFile("supabase/migrations/20261218003000_search_visible_editor_chunks.sql","utf8"));
    async function titles(phrase: string) {
      return db.transaction(async tx => {
        await tx.exec("set local role service_role");
        const { rows } = await tx.query<{reply:{status:number; results:SearchHit[]}}>(
          "select public.run_dashboard_search($1,$2,$3,$4,20,'[]') reply", [user,workspace,phrase,["document"]]);
        assert.equal(rows[0].reply.status,200);
        return rows[0].reply.results.map(hit => hit.title).sort();
      });
    }
    for (const term of ["서식경계너머의문구","카드설명표본"]) {
      assert.deepEqual(await titles(term), ["편집계약","편집문서","편집안내"]);
    }
    for (const term of ["hiddenlinkfixture","hiddenimagefixture"]) {
      assert.deepEqual(await titles(term), []);
      assert.equal((await db.query("select from search_private.chunks where strpos(keywords,$1)>0",[term])).rows.length, 0);
    }
    await db.query("update course_documents set content=$2 where id=$1", [documentId, JSON.stringify([{type:"paragraph",content:"수정된문서문구"}])]);
    await db.query("delete from workspace_guide_pages where id=$1",[guideId]);
    await db.query("delete from instructor_contracts where id=$1",[contractId]);
    assert.deepEqual(await titles("서식경계너머의문구"), []);
    assert.deepEqual(await titles("수정된문서문구"), ["편집문서"]);
    await db.query("update course_documents set deleted_at=now() where id=$1",[documentId]);
    assert.deepEqual(await titles("수정된문서문구"), []);
  });
  await t.test("HTML 안내문 가시본문 저장·복구와 검색 권한", async () => {
    const fresh = id(998);
    await db.exec("alter table workspace_guide_pages add column version int default 1, add column html_search_fingerprint text; grant update on workspace_guide_pages to service_role");
    const original = (await db.query<{html_source:string}>("select html_source from workspace_guide_pages where id=$1",[guide])).rows[0].html_source;
    const projection = guideHtmlSearchFields(original);
    await db.query("update workspace_guide_pages set html_search_fingerprint=$1 where id=$2",[projection.html_search_fingerprint,guide]);
    await db.exec(await readFile("supabase/migrations/20261218004000_search_html_guide_body.sql","utf8"));
    const matches = async (term: string,actor=user) => (await search(term,"document",actor)).map(hit => hit.title);
    async function repair(key: string, version: number, html: string) {
      const fields = guideHtmlSearchFields(html);
      return db.transaction(async tx => {
        await tx.exec("set local role service_role");
        return (await tx.query<{ok:boolean}>("select public.repair_guide_search_body($1,$2,$3,$4) ok",
          [key,version,fields.html_search_fingerprint,fields.html_visible_text])).rows[0].ok;
      });
    }
    assert.deepEqual(await matches("게시물본문"), []);
    assert.ok(await repair(guide,1,original));
    assert.equal(await repair(guide,1,original),false);

    const html = '<p>A &amp; B &lt;표시라벨&gt;</p><p>' + '가'.repeat(3050) +
      '경계<b>가시문구</b></p><div hidden>숨김검증</div><script>스크립트검증</script>' +
      '<span style="display:none">스타일숨김</span><a href="https://example.invalid/속성주소">링크제목</a> https://example.invalid/본문주소';
    const fields = guideHtmlSearchFields(html);
    await db.query("insert into workspace_guide_pages(id,workspace_id,title,editor_mode,html_source,html_search_fingerprint,html_visible_text) values($1,$2,'새 HTML','html',$3,$4,$5)",
      [fresh,workspace,html,fields.html_search_fingerprint,fields.html_visible_text]);
    for (const term of ["A & B","<표시라벨>","경계가시문구","링크제목"]) assert.deepEqual(await matches(term),["새 HTML"]);
    for (const term of ["숨김검증","스크립트검증","스타일숨김","속성주소","본문주소","&amp;"]) {
      assert.deepEqual(await matches(term),[]);
      assert.equal((await db.query("select from search_private.chunks where parent_id=$1 and strpos(keywords,$2)>0",[fresh,term])).rows.length,0);
    }
    assert.deepEqual(await matches("경계가시문구",otherUser),[]);
    await db.query("update workspace_guide_pages set title='바뀐 제목' where id=$1",[fresh]);
    assert.deepEqual(await matches("경계가시문구"),["바뀐 제목"]);
    // Legacy edit that does not increment version, followed by a repair based on the stale read.
    await db.query("update workspace_guide_pages set html_source='<p hidden>숨긴새본문</p>' where id=$1",[fresh]);
    assert.equal(await repair(fresh,1,html),false);
    assert.deepEqual(await matches("경계가시문구"),[]);
    assert.deepEqual(await matches("숨긴새본문"),[]);
    assert.ok(await repair(fresh,1,"<p hidden>숨긴새본문</p>"));
    assert.equal((await db.query<{body:string}>("select html_visible_text body from workspace_guide_pages where id=$1",[fresh])).rows[0].body,"");
    await db.query("delete from workspace_guide_pages where id=$1",[fresh]);
    assert.deepEqual(await matches("바뀐 제목"),[]);
    for (const role of ["anon","authenticated"]) {
      assert.equal((await db.query<{allowed:boolean}>("select has_function_privilege($1,'public.repair_guide_search_body(uuid,integer,text,text)','execute') allowed",[role])).rows[0].allowed,false);
    }
  });
  await t.test("원본 열람 권한과 워크스페이스 범위", async () => {
    assert.equal((await search("게시물본문", "document")).length, 1);
    assert.equal((await search("게시물본문", "document", otherUser, workspace)).length, 0);
    assert.equal((await search("게시물본문", "document", otherUser, otherWorkspace)).length, 0);
    await db.query("delete from guide_readers where workspace_id=$1 and user_id=$2", [workspace,user]);
    assert.equal((await search("게시물본문", "document")).length, 0);
    assert.equal((await search("합성신청자", "student", otherUser, workspace)).length, 0);
    assert.equal((await search("privatechatfixture", "document")).length, 0);
    assert.equal((await db.query("select from search_private.chunks where keywords like '%privatechatfixture%'")).rows.length, 0);
    for (const role of ["anon", "authenticated"]) {
      const access = await db.query<{rpc: boolean; schema: boolean}>(
        "select has_function_privilege($1,'public.search_dashboard_keywords(uuid,uuid,text,text[],integer)','execute') as rpc, has_schema_privilege($1,'search_private','usage') as schema", [role]
      );
      assert.deepEqual(access.rows[0], {rpc: false, schema: false});
    }
  });
  await t.test("검색어 청크 경계·중복 병합·재색인·본문 축소·원본 삭제", async () => {
    const text = "가".repeat(1019) + "경계에서일치하는검색어" + "가".repeat(1200) + "후반표본";
    await db.query("insert into workspace_notes values ($1,$2,'검증노트',$3)", [note, workspace, text]);
    for (const q of ["경계에서일치하는검색어", "후반표본", "검증노트"]) assert.equal((await search(q,"document")).length, 1);
    await db.query("select search_private.refresh_source('note',$1)", [note]);
    assert.equal((await search("검증노트", "document")).length, 1);
    await db.query("delete from search_private.chunks where parent_id=$1 and chunk>0", [note]);
    await db.query("update search_private.chunks set keywords='stale' where parent_id=$1", [note]);
    await db.query("insert into search_private.chunks values ($1,'note',$2,0,0,'orphan','orphan')", [workspace,id(12)]);
    await db.exec("select search_private.reconcile(); select search_private.reconcile()");
    assert.equal((await search("후반표본","document")).length, 1);
    assert.equal((await db.query("select from search_private.chunks where parent_id=$1", [id(12)])).rows.length, 0);
    await db.query("update workspace_notes set search_text='교체본문' where id=$1", [note]);
    assert.equal((await search("후반표본","document")).length, 0);
    assert.equal((await search("교체본문","document")).length, 1);
    assert.equal((await db.query("select from search_private.chunks where parent_id=$1", [note])).rows.length, 1);
    await db.query("delete from workspace_notes where id=$1", [note]);
    assert.equal((await search("교체본문","document")).length, 0);
    assert.equal((await db.query("select from search_private.chunks where parent_id=$1", [note])).rows.length, 0);
  });
  await t.test("정규화 후 길어진 검색어가 원본의 청크 경계에서도 일치한다", async () => {
    const sampleId = id(999);
    const ligatures = "ﬃ".repeat(75);
    const longQuery = "ﷺ".repeat(150);
    // The Arabic fixture exercises an already normalized source as well as a compact keyboard query.
    const source = "바".repeat(1000) + ligatures + "끝" + "바".repeat(2869)
      + longQuery.normalize("NFKC") + "뒷문구" + "바".repeat(5000);
    await db.query("insert into workspace_notes values ($1,$2,'경계검증문서',$3)",[sampleId,workspace,source]);
    assert.deepEqual(await search(ligatures,"document"),[]);
    await db.exec(await readFile("supabase/migrations/20261218005000_search_normalized_query_overlap.sql","utf8"));
    const limit = await db.query<{maximum:number}>(`select max(length(lower(normalize(chr(n),NFKC)))) maximum
      from generate_series(1,1114111) n where n not between 55296 and 57343`);
    assert.equal(limit.rows[0].maximum,18);
    const chunks = (await db.query<{chunk:number;keywords:string}>(
      "select chunk,keywords from search_private.chunks where parent_id=$1 order by chunk",[sampleId])).rows;
    assert.equal(chunks.length,3);
    const normalized = (await db.query<{value:string}>("select search_private.compact($1) value",[longQuery])).rows[0].value;
    assert.ok(normalized.length>2000 && chunks[0].keywords.includes(normalized));
    for (const query of [ligatures,longQuery,"뒷문구"]) {
      assert.deepEqual((await search(query,"document")).map(hit=>hit.title),["경계검증문서"]);
    }
    assert.deepEqual(await search(longQuery,"document",otherUser,otherWorkspace),[]);
    await db.query("update workspace_notes set search_text='짧은문서' where id=$1",[sampleId]);
    assert.deepEqual(await search(longQuery,"document"),[]);
    assert.equal((await db.query("select from search_private.chunks where parent_id=$1",[sampleId])).rows.length,1);
    await db.query("delete from workspace_notes where id=$1",[sampleId]);
  });
  await t.test("서버 측 호출 제한은 사용자별로 동작하고 시간이 지나면 갱신된다", async () => {
    await db.exec("delete from search_private.request_windows");
    const consume = (actor: string) => db.query<{allowed: boolean}>(
      "select public.consume_dashboard_search_request($1) allowed", [actor]);
    for (let i = 0; i < 90; i++) assert.equal((await consume(user)).rows[0].allowed,true);
    assert.equal((await consume(user)).rows[0].allowed,false);
    assert.equal((await consume(otherUser)).rows[0].allowed,true);
    await db.query("update search_private.request_windows set started=now()-interval '2 minutes' where user_id=$1", [user]);
    assert.equal((await consume(user)).rows[0].allowed,true);
  });
  await t.test("운영 원본 검색에서 본문·날짜·종류·권한·상한·변경을 반영한다", async () => {
    await db.exec("delete from search_private.request_windows");
    async function results(q: string, types: string[] | null = null, actor = user, team = workspace, limit = 20) {
      return db.transaction(async tx => {
        await tx.exec("set local role service_role");
        const {rows} = await tx.query<{reply:{status:number; results:SearchHit[]}}>(
          "select public.run_dashboard_search($1,$2,$3,$4,$5,'[]') reply", [actor,team,q,types,limit]);
        assert.equal(rows[0].reply.status,200);
        return rows[0].reply.results;
      });
    }
    const trip = id(41), oldTrip = id(42), contract = id(43), draft = id(44), task = id(45);
    const tripUrl = "/services/business-trip-reports/" + trip;
    const contractUrl = "/services/contracts/" + contract;
    const draftUrl = "/services/course-schedule-planner?draft=" + draft;
    const wbsUrl = "/services/course-wbs?courseId=" + course + "&task=" + task;
    const contractContent = [
      {id:id(51),type:"paragraph",content:"공통원본 계약서일반문단 https://example.invalid/privatecontracttoken"},
      {id:id(52),type:"unordered_list",items:["계약목록항목"]},
      {id:id(53),type:"rich_text",content:{type:"paragraph",attrs:{class:"attributeonlytoken"},content:[
        {type:"text",text:"계약서리치텍스트",marks:[{type:"link",attrs:{href:"https://example.invalid/privatemarktoken"}}]},
      ]}},
    ];
    const document = {name:"합성작성",writtenOn:"2026-05-10",from:"2026-05-12",until:"2026-05-14",destination:"합성출장지",
      instructor:"합성강사",purpose:"기타",otherPurpose:"특별촬영목적",companions:"",receipts:[]};
    await db.query(`insert into business_trip_reports(id,workspace_id,title,author_name,final_cost,payment_completed,document)
      values ($1,$2,'공통원본 출장','합성작성',123456,false,$3),($4,$2,'구형출장문서','이전작성',234567,true,null)`,
      [trip,workspace,document,oldTrip]);
    await db.query("insert into instructor_contracts(id,workspace_id,title,instructor_name,lecture_name,template_name,rendered_content) values ($1,$2,'계약서표본','합성','표본강의','기본',$3)",
      [contract,workspace,JSON.stringify(contractContent)]);
    const item = {id:task,title:"공통원본 작업검증",owner:"특정담당",description:"작업내용표본",stakeholders:"",
      startDate:"2026-05-09",dueDate:"2026-05-11",completed:false,position:0};
    await db.query("insert into course_wbs values ($1,$2,$3)", [course,workspace,JSON.stringify([item])]);
    await db.query("insert into course_schedule_drafts values ($1,$2,'예비강사','공통원본 예비주제','예비메모','small','2026-05-15')", [draft,workspace]);
    const expected = [
      {type:"document",url:tripUrl,queries:["합성출장지","특별촬영목적","123,456","2026-05-12","2026-05-14"]},
      {type:"document",url:"/services/business-trip-reports/"+oldTrip,queries:["구형출장문서","234,567"]},
      {type:"document",url:contractUrl,queries:["계약서일반문단","계약목록항목","계약서리치텍스트"]},
      {type:"course_info",url:wbsUrl,queries:["작업검증","특정담당","2026-05-09","2026-05-11"]},
      {type:"schedule",url:draftUrl,queries:["예비주제","예비강사","예비메모","2026-05-15"]},
      {type:"document",url:"/services/contracts/"+id(46),queries:["마이그레이션이전본문"]},
      {type:"document",url:"/services/business-trip-reports/"+id(47),queries:["765,432"]},
    ];
    for (const {type,url,queries} of expected) {
      for (const q of queries) {
        const hits = await results(q,[type]);
        assert.ok(hits.some(hit => hit.url===url), q);
      }
    }
    for (const token of ["privatecontracttoken","attributeonlytoken","privatemarktoken"]) {
      assert.equal((await results(token)).length,0,token);
      assert.equal((await db.query("select from search_private.chunks where kind='contract' and strpos(keywords,$1)>0",[token])).rows.length,0);
    }
    assert.equal((await results("공통원본",null,otherUser,otherWorkspace)).length,0);
    await db.query("insert into course_schedule_drafts values ($1,$2,'다른강사','공통원본 예비주제','타사메모','small','2026-05-15')", [id(48),otherWorkspace]);
    assert.deepEqual((await results("공통원본",["schedule"],otherUser,otherWorkspace)).map(hit => hit.url),
      ["/services/course-schedule-planner?draft="+id(48)]);
    assert.deepEqual((await results("공통원본",["schedule"])).map(hit => hit.url),[draftUrl]);
    assert.equal((await results("공통원본",["student"])).length,0);
    assert.equal((await results("공통원본",null,user,workspace,2)).length,2);
    assert.equal((await results("공통원본",["document"])).length,2);
    assert.ok((await results("숏폼 대행",["course_info"])).some(hit => hit.url===wbsUrl));
    await db.query("update business_trip_reports set document=jsonb_set(document,'{destination}',to_jsonb('변경출장지'::text)) where id=$1",[trip]);
    await db.query("update course_wbs set items=$1 where course_id=$2",[JSON.stringify([{...item,title:"변경작업명"}]),course]);
    await db.query("update course_schedule_drafts set memo='변경예비메모' where id=$1",[draft]);
    for (const [q,url] of [["변경출장지",tripUrl],["변경작업명",wbsUrl],["변경예비메모",draftUrl]]) {
      assert.equal((await results(q))[0]?.url,url);
    }
    for (const q of ["합성출장지","작업검증"]) assert.equal((await results(q)).length,0,q);
    await db.query("update instructor_contracts set rendered_content=$1 where id=$2",[JSON.stringify([{id:id(55),type:"paragraph",content:"개정된조항"}]),contract]);
    assert.equal((await results("계약서일반문단")).length,0);
    assert.equal((await results("개정된조항"))[0]?.url,contractUrl);
    await db.query("delete from instructor_contracts where id=$1",[contract]);
    await db.query("delete from business_trip_reports where id=$1",[trip]);
    await db.query("delete from course_wbs where course_id=$1",[course]);
    await db.query("delete from course_schedule_drafts where id=$1",[draft]);
    for (const q of ["개정된조항","변경출장지","변경작업명","변경예비메모"]) assert.equal((await results(q)).length,0,q);
    assert.deepEqual((await results("말쌤 미팅",["schedule"])).map(hit=>hit.source_id),[event]);
  });
  await t.test("유튜브 채널·라이브 영상의 원본 검색, 내부 주소, 워크스페이스 격리 및 변경 반영",async () => {
    await db.exec("delete from search_private.request_windows");
    const localCourse = id(510), remoteCourse = id(511), video = id(512), remoteVideo = id(513);
    const channel = "UC_qa-local", remoteChannel = "UC_qa-other";
    const channelUrl = "/services/youtube-channels?channel="+channel;
    const videoUrl = "/services/youtube-management/"+localCourse+"#live-video-"+video;
    const rawUrl = "https://example.invalid/privatewatchfixture";
    await db.query("insert into courses(id,workspace_id,name,instructor_name) values ($1,$2,'합성방송강의','합성방송강사'),($3,$4,'외부방송강의','외부방송강사')",
      [localCourse,workspace,remoteCourse,otherWorkspace]);
    await db.query("insert into youtube_analyzed_channels(workspace_id,channel_id,channel,alias,memo) values ($1,$2,$3,$4,$5),($6,$7,$3,$4,$5),($1,'unsafe&id',$8,null,null)",
      [workspace,channel,{name:"검증채널제목",url:rawUrl},"채널별칭표본","채널내부메모",otherWorkspace,remoteChannel,{name:"무효식별채널"}]);
    await db.query("insert into course_live_videos(id,course_id,name,video_url,note) values ($1,$2,$3,$4,$5),($6,$7,$3,$4,$5)",
      [video,localCourse,"검색용라이브영상",rawUrl,"제작메모표본 https://example.invalid/memofixture",remoteVideo,remoteCourse]);
    const appearance = id(515), youtubeVideoId = "Qa1vF4xL9k2", foreignOnlyId = "AbcQAFx1234", spoofId = "01234QaVide";
    const appearanceUrl = "/services/youtube-management/"+localCourse+"#appearance-"+appearance;
    await db.query(`insert into youtube_channel_videos values ($1,$2,$3,$4),($1,$2,'Qa1vF4xL9k3',$5),($1,$2,$6,$7),
      ($8,$9,$3,$10),($8,$9,$11,$12)`,[workspace,channel,youtubeVideoId,{title:"합성출연영상제목",description:"출연비공개설명",url:rawUrl},
      {title:"비출연영상제목"},spoofId,{title:"위장주소영상제목"},otherWorkspace,remoteChannel,{title:"타워크스페이스동일영상"},
      foreignOnlyId,{title:"타워크스페이스단독영상"}]);
    await db.query(`insert into course_youtube_appearances(id,course_id,channel_name,request_status,video_url) values
      ($1,$2,'출연채널','confirmed',$3),($4,$2,'다른 출연채널','confirmed',$5),($6,$2,'다른 서비스','confirmed',$7)`,
      [appearance,localCourse,"https://www.youtube.com/watch?v="+youtubeVideoId,id(516),"https://youtu.be/"+foreignOnlyId,
        id(517),"https://example.invalid/watch?v="+spoofId]);
    async function run(q: string, types: string[] | null = ["course_info"], actor = user, team = workspace) {
      return db.transaction(async tx => {
        await tx.exec("set local role service_role");
        return (await tx.query<{reply:{status:number;results?:SearchHit[]}}>(
          "select public.run_dashboard_search($1,$2,$3,$4,20,'[]') reply",[actor,team,q,types])).rows[0].reply;
      });
    }
    async function hits(q: string, types: string[] | null = ["course_info"], actor = user, team = workspace) {
      const reply = await run(q,types,actor,team);
      assert.equal(reply.status,200);
      assert.ok(reply.results);
      return reply.results;
    }
    for (const [q,url] of [["검증채널제목",channelUrl],["채널별칭표본",channelUrl],["검색용라이브영상",videoUrl],["제작메모표본",videoUrl],
      ["합성방송강의",videoUrl],["합성방송강사",videoUrl]]) {
      const result = await hits(q);
      assert.ok(result.some(hit=>hit.url===url && hit.source_type==="course_info"),q);
      assert.doesNotMatch(JSON.stringify(result),/example\.invalid|privatewatchfixture|채널내부메모|제작메모표본/);
    }
    assert.deepEqual((await hits("검증채널제목",null)).map(hit=>hit.url),[channelUrl]);
    assert.deepEqual((await hits("검색용라이브영상",null)).map(hit=>hit.url),[videoUrl]);
    const appeared = await hits("합성출연영상제목",null);
    assert.deepEqual(appeared.map(hit=>[hit.source_type,hit.url]),[["course_info",appearanceUrl]]);
    assert.doesNotMatch(JSON.stringify(appeared),/https?:|출연비공개설명|privatewatchfixture/);
    assert.deepEqual(await hits("합성출연영상제목",["document"]),[]);
    for (const q of ["비출연영상제목","타워크스페이스동일영상","타워크스페이스단독영상","위장주소영상제목","출연비공개설명"]) {
      assert.deepEqual(await hits(q),[],q);
    }
    assert.deepEqual((await hits("검증채널제목",null,otherUser,otherWorkspace)).map(hit=>hit.url),["/services/youtube-channels?channel="+remoteChannel]);
    assert.deepEqual((await hits("검색용라이브영상",null,otherUser,otherWorkspace)).map(hit=>hit.url),
      ["/services/youtube-management/"+remoteCourse+"#live-video-"+remoteVideo]);
    assert.equal((await run("채널별칭표본",null,otherUser,workspace)).status,403);
    for (const q of ["검증채널제목","검색용라이브영상"]) assert.deepEqual(await hits(q,["schedule"]),[]);
    for (const q of ["무효식별채널","채널내부메모","privatewatchfixture"]) assert.deepEqual(await hits(q),[]);
    await db.query("update youtube_analyzed_channels set excluded_from_updates=true where workspace_id=$1 and channel_id=$2",[workspace,channel]);
    assert.deepEqual(await hits("채널별칭표본"),[]);
    assert.deepEqual(await hits("합성출연영상제목"),[]);
    await db.query("update youtube_analyzed_channels set excluded_from_updates=false,channel=$3,alias=$4 where workspace_id=$1 and channel_id=$2",
      [workspace,channel,{name:"변경채널제목"},"변경채널별칭"]);
    await db.query("update youtube_channel_videos set data=$1 where workspace_id=$2 and channel_id=$3 and video_id=$4",
      [{title:"변경출연영상제목"},workspace,channel,youtubeVideoId]);
    assert.deepEqual(await hits("합성출연영상제목"),[]);
    assert.deepEqual((await hits("변경출연영상제목")).map(hit=>hit.url),[appearanceUrl]);
    await db.query("delete from course_youtube_appearances where id=$1",[appearance]);
    assert.deepEqual(await hits("변경출연영상제목"),[]);
    await db.query("update course_live_videos set name='수정방송영상',note='수정메모검색어' where id=$1",[video]);
    for (const q of ["검증채널제목","채널별칭표본","검색용라이브영상","제작메모표본"]) assert.deepEqual(await hits(q),[]);
    for (const [q,url] of [["변경채널제목",channelUrl],["변경채널별칭",channelUrl],["수정방송영상",videoUrl],["수정메모검색어",videoUrl]]) {
      assert.deepEqual((await hits(q)).map(hit=>hit.url),[url]);
    }
    await db.query("delete from youtube_analyzed_channels where workspace_id=$1 and channel_id=$2",[workspace,channel]);
    await db.query("delete from course_live_videos where id=$1",[video]);
    for (const q of ["변경채널별칭","수정메모검색어"]) assert.deepEqual(await hits(q),[]);
  });
  await t.test("질문 검색은 허용된 강의 12개와 전체 매칭 강사를 같은 작업공간에서 선별한다",async () => {
    await db.exec("delete from search_private.request_windows");
    const fixtureIds = Array.from({length:15},(_,index)=>id(600+index));
    // Two webinars have the same date and update time. Another pair differs only by update time.
    const offsets = [3,0,0,3,-1,-5,null,1,2,4,5,6,7,8,9];
    for (const [i,courseId] of fixtureIds.entries()) {
      await db.query(`insert into courses(id,workspace_id,name,instructor_name,instructor_nickname,cohort,status,free_webinar_at,updated_at)
        values ($1,$2,$3,$4,$5,$6,'ongoing',((now() at time zone 'Asia/Seoul')::date+$7::integer+time '19:00') at time zone 'Asia/Seoul',
          timestamptz '2026-01-10 10:00+09' + $8::int * interval '1 day')`,
        [courseId,workspace,"질문 표본 강의 "+i,"후보강사"+i,"검색별명 "+i,i%2?"2기":"2",offsets[i],i===3?1:0]);
    }
    const held = id(620), remote = id(621), unrelated = id(622), otherCohort = id(623);
    await db.query(`insert into courses(id,workspace_id,name,instructor_name,cohort,status) values
      ($1,$5,'질문 표본 보류','보류강사','2기','on_hold'),($2,$6,'질문 표본 타사','타사강사','2기','ongoing'),
      ($3,$5,'다른 주제','무관강사','2기','ongoing'),($4,$5,'질문 표본 다른기수','기수강사','12기','ongoing')`,
      [held,remote,unrelated,otherCohort,workspace,otherWorkspace]);
    await db.query(`insert into course_youtube_appearances(id,course_id,channel_name,request_status,sort_order) values
      ($1,$5,'세번째채널','declined',2),($2,$5,'둘째채널','requested',1),($3,$5,'첫채널','confirmed',1),
      ($4,$6,'다른강의채널','confirmed',0)`,[id(633),id(632),id(631),id(634),fixtureIds[1],unrelated]);
    type ContextCourse = {id:string;name:string;instructor_name:string;cohort:string;
      free_webinar_at:string|null;channels:{channel_name:string;request_status:string}[]};
    type ContextReply = {status:number;results?:SearchHit[];matched_courses?:ContextCourse[];matched_instructors?:string[]};
    async function context({subject="질문표본",cohort="2기" as string|null,statuses=["ongoing"],channels=true,instructors=true,
      actor=user,team=workspace as string|null,q="질문표본 2기 유튜브 출연 채널"}={}) {
      return db.transaction(async tx=>{
        await tx.exec("set local role service_role");
        return (await tx.query<{reply:ContextReply}>(
          "select public.run_dashboard_search_with_context($1,$2,$3,null,20,'[]',$4,$5,$6,$7,$8) reply",
          [actor,team,q,subject,cohort,statuses,channels,instructors])).rows[0].reply;
      });
    }
    const all = await context({team:null});
    assert.equal(all.status,200);
    assert.deepEqual(all.matched_courses?.map(c=>c.id),[1,2,7,8,3,0,9,10,11,12,13,14].map(i=>fixtureIds[i]));
    assert.deepEqual([...(all.matched_instructors??[])].sort(),fixtureIds.map((_,i)=>"후보강사"+i).sort());
    const first = all.matched_courses![0];
    assert.equal(first.name,"질문 표본 강의 1");
    assert.equal(first.instructor_name,"후보강사1");
    assert.equal(first.cohort,"2기");
    assert.ok(first.free_webinar_at);
    assert.deepEqual(first.channels,[{channel_name:"첫채널",request_status:"confirmed"},{channel_name:"둘째채널",request_status:"requested"},
      {channel_name:"세번째채널",request_status:"declined"}]);
    assert.ok(all.matched_courses!.slice(1).every(c=>c.channels.length===0));
    const counter = await db.query<{requests:number}>("select requests from search_private.request_windows where user_id=$1",[user]);
    assert.equal(counter.rows[0].requests,1);
    const nickname = await context({subject:"검색별명6",channels:false,instructors:false});
    assert.deepEqual(nickname.matched_courses?.map(c=>c.id),[fixtureIds[6]]);
    assert.deepEqual(nickname.matched_instructors,[]);
    assert.deepEqual((await context({subject:"후보강사1",channels:false})).matched_courses?.[0].channels,[]);
    for (const subject of ["질문표본x","질문_표본","질문%표본"]) {
      assert.deepEqual((await context({subject})).matched_courses,[],subject);
    }
    assert.deepEqual((await context({cohort:"12기"})).matched_courses?.map(c=>c.id),[otherCohort]);
    assert.deepEqual((await context({statuses:["on_hold"]})).matched_courses?.map(c=>c.id),[held]);
    assert.deepEqual((await context({actor:otherUser,team:otherWorkspace})).matched_courses?.map(c=>c.id),[remote]);
    const special = [1,12,4,5,6].map(i=>fixtureIds[i]);
    await db.query("update courses set instructor_name='Qa 단계 검증' where id=any($1::uuid[])",[special]);
    const normalized = await context({subject:"ＱＡ단계 검",cohort:null});
    assert.deepEqual(normalized.matched_courses?.map(c=>c.id),special);
    assert.deepEqual(normalized.matched_instructors,["Qa 단계 검증"]);
    const query = "질문 표본 강의 10";
    const withContext = await context({q:query});
    const base = await db.query<{reply:ContextReply}>(
      "select public.run_dashboard_search($1,$2,$3,null,20,'[]') reply",[user,workspace,query]);
    assert.ok(base.rows[0].reply.results?.some(hit=>hit.source_id===fixtureIds[10]));
    assert.deepEqual(withContext.results,base.rows[0].reply.results);
    assert.deepEqual(await context({actor:otherUser}),{status:403});
    await db.query("update search_private.request_windows set requests=90,started=now() where user_id=$1",[user]);
    assert.deepEqual(await context(),{status:429});
    for (const role of ["anon","authenticated"]) {
      const privilege = await db.query<{allowed:boolean}>(
        "select has_function_privilege($1,'public.run_dashboard_search_with_context(uuid,uuid,text,text[],integer,jsonb,text,text,text[],boolean,boolean)','execute') allowed",[role]);
      assert.equal(privilege.rows[0].allowed,false);
    }
  });
  await t.test("환불자 수 순위가 현재 유료 명단 집계와 일치하고 동점 강의는 웨비나 순이다", async () => {
    await db.exec("delete from search_private.request_windows");
    const top = id(101), later = id(102), today = id(103), past = id(104), zero = id(105), outside = id(106);
    for (const [index, courseId] of [top,later,today,past,zero,outside].entries()) {
      const days = [12,5,0,-2,1,1][index];
      await db.query(`insert into courses(id,workspace_id,name,status,free_webinar_at) values ($1,$2,$3,'ongoing',
        (((now() at time zone 'Asia/Seoul')::date + $4::int) + time '19:30') at time zone 'Asia/Seoul')`,
        [courseId,courseId===outside ? otherWorkspace : workspace,"순위 표본 "+index,days]);
    }
    const archived = {refundedAt:"2026-12-15"};
    function payer(n: number, phone: string, extra: Partial<RosterRow["values"]>): RosterRow {
      return {id:id(n),sourceRowNumber:n,normalizedPhone:phone,isDuplicate:false,isExtraParticipant:false,
        isManuallyAdded:false,groupChatJoined:false,memo:"",values:{
          customerName:"명단 표본",courseName:"강의",optionName:"기본",email:"",phone,referrer:"",source:"",adMedia:"",
          paymentAmount:"100000",...extra,
        }};
    }
    const rows: RosterRow[] = [
      payer(201,"010-0000-0001",archived),
      payer(202,"01000000001",{partialRefunded:true,refundAmount:"1000"}),
      payer(203,"",{...archived,email:"QA-PAYER@EXAMPLE.INVALID",refundSource:"order_roster_review",refundAmount:"100.50"}),
      payer(204,"",{refundSource:"partial_refund",email:" qa-payer@example.invalid "}),
      payer(205,"",archived), payer(206,"",archived),
      payer(207,"01000000007",{...archived,refundSource:"before_webinar_payment",refundAmount:"900"}),
      payer(208,"01000000008",{...archived,refundSource:"order_roster_review"}),
      payer(209,"01000000009",{...archived,refundSource:"order_roster_review",refundAmount:"1,000"}),
      payer(210,"01000000010",{}),
      payer(211,"01000000011",{...archived,refundSource:"order_roster_review",refundAmount:"0"}),
    ];
    const expectedCount = summarizePaidRoster(rows).refundedPayerCount;
    assert.equal(expectedCount,5);
    async function addJob(jobNumber: number, courseId: string, paid: boolean, enrollmentRows: RosterRow[], version = 2) {
      const jobId = id(jobNumber);
      await db.query("insert into course_jobs(id,workspace_id,name,is_order_roster,course_id,latest_version) values ($1,$2,'명단',$3,$4,2)",
        [jobId,courseId===outside ? otherWorkspace : workspace,paid,courseId]);
      for (const row of enrollmentRows) {
        await db.query("insert into job_enrollments(id,job_id,normalized_values,normalized_phone,version) values ($1,$2,$3,$4,$5)",
          [row.id,jobId,row.values,row.normalizedPhone,version]);
      }
    }
    await addJob(301,top,true,rows.slice(0,3));
    await addJob(302,top,true,rows.slice(3));
    await addJob(303,later,true,[payer(212,"",archived)]);
    await addJob(304,today,true,[payer(213,"",{refundSource:"partial_refund"})]);
    await addJob(305,past,true,[payer(214,"",{partialRefunded:true})]);
    await addJob(306,zero,true,[payer(215,"",archived)],1);
    await addJob(307,zero,false,[payer(216,"",archived)]);
    await addJob(308,outside,true,[payer(217,"",archived)]);
    await db.query("insert into workspace_notes values ($1,$2,'환불 절차','일반 문의')",[id(309),workspace]);
    async function ranking(q:string, types:string[] | null, limit = 20, actor = user, team = workspace) {
      return db.transaction(async tx => {
        await tx.exec("set local role service_role");
        return (await tx.query<{reply:{status:number; results?:SearchHit[]}}>(
          "select public.run_dashboard_search($1,$2,$3,$4,$5,'[]') reply",[actor,team,q,types,limit])).rows[0].reply;
      });
    }
    for (const [q,types] of [["환불 많은 강의",null],["환불자 수가 많은 강의",["course"]]] as const) {
      const reply = await ranking(q,types ? [...types] : null);
      assert.equal(reply.status,200);
      const hits = reply.results ?? [];
      assert.deepEqual(hits.map(hit => hit.source_id),[top,today,later,past]);
      for (const hit of hits) {
        assert.equal(hit.source_type,"course");
        assert.ok(hit.snippet.includes(`환불자 ${hit.source_id===top ? expectedCount : 1}명`));
        assert.equal(hit.url,"/services/course-operations/students-settlements/"+hit.source_id+"?tab=paid-students");
      }
    }
    assert.deepEqual((await ranking("환불 많은 강의",["course"],2)).results?.map(hit=>hit.source_id),[top,today]);
    assert.ok(!(await ranking("환불 많은 강의",["student"])).results?.some(hit=>hit.source_type==="course"));
    const ordinary = (await ranking("환불",null)).results ?? [];
    assert.ok(ordinary.some(hit=>hit.title==="환불 절차"));
    assert.ok(!ordinary.some(hit=>hit.source_type==="course" && hit.snippet.includes("환불자 ")));
    assert.equal((await ranking("환불 많은 강의",null,20,otherUser,workspace)).status,403);
    assert.deepEqual((await ranking("환불 많은 강의",null,20,otherUser,otherWorkspace)).results?.map(hit=>hit.source_id),[outside]);
  });
  await t.test("무료 신청자 키워드 검색은 동명이인도 명단 버전·행으로 구분하며 변경 후에는 이전 링크를 무효화한다", async () => {
    const applicantCourse = id(8621);
    await db.query("insert into courses(id,workspace_id,name) values ($1,$2,'합성 대상 강의')", [applicantCourse,workspace]);
    const rows = Array.from({length:118}, (_, i)=>({
      username: i === 2 || i === 114 ? "합성동명신청인" : "합성기타",
      email: "candidate-" + i + "@fixture.invalid",
    }));
    await db.query("insert into course_free_students(course_id,rows) values ($1,$2)", [applicantCourse,JSON.stringify(rows)]);
    await db.exec(await readFile("supabase/migrations/20261217232900_search_free_applicant_destinations.sql","utf8"));
    const snapshot = async () => (await db.query<{rows:typeof rows; search_revision:string}>(
      "select rows,search_revision from course_free_students where course_id=$1",[applicantCourse],
    )).rows[0];
    const initial = await snapshot();
    assert.match(initial.search_revision, /^[0-9a-f-]{36}$/i);
    const lookup = (query: string) => search(query,"student");
    const twins = await lookup("합성동명신청인");
    assert.equal(twins.length,2);
    const verify = (hit:SearchHit, index:number, version:string) => {
      assert.equal(hit.source_id, "free:" + applicantCourse + ":" + (index+1));
      const link = new URL(hit.url,"https://fixture.invalid");
      assert.equal(link.pathname, "/services/course-operations/" + applicantCourse + "/free-students");
      assert.deepEqual([...link.searchParams],[["applicant",String(index+1)],["revision",version]]);
      assert.doesNotMatch(hit.url,/합성|candidate|fixture\.invalid|@/);
    };
    verify(twins.find(h=>h.source_id.endsWith(":3"))!, 2, initial.search_revision);
    verify(twins.find(h=>h.source_id.endsWith(":115"))!, 114, initial.search_revision);
    const [late] = await lookup(rows[114].email);
    verify(late,114,initial.search_revision);
    assert.deepEqual(await search(rows[114].email,"student",otherUser,otherWorkspace),[]);
    await db.query("update course_free_students set rows=$1 where course_id=$2",[JSON.stringify(rows),applicantCourse]);
    assert.equal((await snapshot()).search_revision, initial.search_revision);
    await db.query("update course_free_students set rows=$1 where course_id=$2",[JSON.stringify(rows.slice().reverse()),applicantCourse]);
    const reordered = await snapshot();
    assert.notEqual(reordered.search_revision,initial.search_revision);
    const [moved] = await lookup(rows[114].email);
    verify(moved,3,reordered.search_revision);
    await db.query("delete from course_free_students where course_id=$1",[applicantCourse]);
    assert.deepEqual(await lookup(rows[114].email),[]);
    await db.query("insert into course_free_students(course_id,rows) values ($1,$2)",[applicantCourse,JSON.stringify([rows[114]])]);
    const replacement = await snapshot();
    assert.notEqual(replacement.search_revision, reordered.search_revision);
    verify((await lookup(rows[114].email))[0],0,replacement.search_revision);
  });
  await t.test("명단 강의명·반·비고 검색이 최신 행을 찾고 비공개 입력을 검색 결과에서 제외한다", async () => {
    const team = id(8651), outside = id(8652), actor = id(8653), outsider = id(8654);
    const localJob = id(8655), remoteJob = id(8656), localRow = id(8657), remoteRow = id(8658), futureRow = id(8659);
    await db.query("insert into workspaces values ($1,false),($2,false)",[team,outside]);
    await db.query("insert into auth.users values ($1),($2)",[actor,outsider]);
    await db.query("insert into workspace_members values ($1,$2,'viewer'),($3,$4,'operator')",[team,actor,outside,outsider]);
    await db.query("insert into course_jobs values ($1,$2,'기존 명단',false,null,1),($3,$4,'다른 명단',false,null,1)",[localJob,team,remoteJob,outside]);
    const common = {
      studentName:"명단테스트",courseName:"수업기획키워드",optionName:"마케팅실습심화반",
      memo:"교재수령예정 https://fixture.invalid/private-checkout-token 입장코드: 978625",
      hiddenField:"원본전용메타표본", nested:{value:"미공개메타표본"},
    };
    const next = {...common, optionName:"새기수오후반",memo:"대체자료신청"};
    await db.query("insert into job_enrollments values ($1,$2,$3,'',1),($4,$5,$3,'',1),($6,$2,$7,'',2)",
      [localRow,localJob,common,remoteRow,remoteJob,futureRow,next]);
    await db.exec(await readFile("supabase/migrations/20261217233300_search_enrollment_class_and_memo.sql","utf8"));
    const find = (query:string, person=actor, workspaceId=team) => search(query,"student",person,workspaceId);
    const expectRows = async (query:string, expected:string[], person=actor, workspaceId=team) => {
      const hits = await find(query,person,workspaceId);
      assert.deepEqual(hits.map(row=>row.source_id).sort(),expected.map(row=>"enrollment:"+row).sort(),query);
      for (const hit of hits) {
        assert.equal(hit.title,common.studentName);
        assert.doesNotMatch(hit.title+" "+hit.snippet,/수업기획키워드|마케팅실습심화반|교재수령예정|새기수오후반|대체자료신청|fixture\.invalid|private-checkout-token|978625/);
        assert.ok(hit.url.endsWith("#enrollment-"+hit.source_id.slice("enrollment:".length)));
      }
    };
    for (const term of [common.courseName,"실습심화","교재수령예정"]) {
      await expectRows(term,[localRow]);
      await expectRows(term,[remoteRow],outsider,outside);
      await expectRows(term,[],outsider,team);
    }
    for (const term of ["private-checkout-token","fixture.invalid","978625",common.hiddenField,common.nested.value,next.optionName,next.memo]) {
      await expectRows(term,[]);
    }
    await db.query("update job_enrollments set normalized_values=normalized_values||$1::jsonb where id=$2",
      [{optionName:"현재오전수업반",memo:"수령일변경"},localRow]);
    for (const term of [common.optionName,"교재수령예정"]) await expectRows(term,[]);
    for (const term of ["현재오전수업반","수령일변경"]) await expectRows(term,[localRow]);
    await db.query("update course_jobs set latest_version=2 where id=$1",[localJob]);
    for (const term of ["현재오전수업반","수령일변경"]) await expectRows(term,[]);
    for (const term of [next.courseName,next.optionName,next.memo]) await expectRows(term,[futureRow]);
    await db.query("delete from job_enrollments where id=$1",[futureRow]);
    for (const term of [next.courseName,next.optionName,next.memo]) await expectRows(term,[]);
    await expectRows(common.courseName,[remoteRow],outsider,outside);
  });
  await t.test("강의 커리큘럼 검색 투영은 기존 순위·권한 및 변경된 원본을 보존한다", async () => {
    const ws=id(8701), outside=id(8702), actor=id(8703), outsider=id(8704);
    const first=id(8710), second=id(8711), empty=id(8712), remote=id(8713), inserted=id(8714);
    const common="공통투영표본", giftName="투영부록자료", secret="감춤필드표본";
    const sessions=[{number:3,title:"합성회차표제",format:"온라인",date:"2031-04-06",
      details:"실습내용 https://fixture.invalid/hidden-course-resource",time:"23:47",timeUndecided:true,
      privateDetail:secret}];
    const gifts=[{name:giftName,format:"PDF",valueWon:3456123,metadata:{label:"미표시메타데이터"}}];
    await db.query("insert into workspaces values ($1,false),($2,false)",[ws,outside]);
    await db.query("insert into auth.users(id) values ($1),($2)",[actor,outsider]);
    await db.query("insert into workspace_members values ($1,$2,'viewer'),($3,$4,'operator')",[ws,actor,outside,outsider]);
    async function insertCourse(courseId:string, workspaceId:string, name:string, description:string|null, sessionData:unknown, giftData:unknown, webinarDays:number) {
      await db.query(`insert into courses(id,workspace_id,name,instructor_name,status,free_webinar_at,course_differentiation,paid_course_sessions,paid_course_gifts)
        values ($1,$2,$3,'합성담당자','ongoing',now()+$4::int*interval '1 day',$5,$6::jsonb,$7::jsonb)`,
      [courseId,workspaceId,name,webinarDays,description,JSON.stringify(sessionData),JSON.stringify(giftData)]);
    }
    await insertCourse(first,ws,"기간먼수업",common,sessions,gifts,9);
    await insertCourse(second,ws,"기간가까운수업",common,[],[],3);
    await insertCourse(empty,ws,"빈본문강의",null,[],[],5);
    await insertCourse(remote,outside,"다른작업공간강의",common,sessions,gifts,2);
    const run = (query:string, types:string[]|null=["course_info"], person=actor, team=ws) => db.transaction(async tx=>{
      await tx.exec("set local role service_role");
      return (await tx.query<SearchHit>("select * from public.search_dashboard_keywords($1,$2,$3,$4,20)",[person,team,query,types])).rows;
    });
    const cases:Array<Parameters<typeof run>>=[
      [common],[common,null],[common,["course","course_info"]],[common,["course"]],["실습내용"],[giftName],["3,456,123"],
      ["2031-04-06"],[secret],["미표시메타데이터"],["hidden-course-resource"],["23:47"],["빈본문강의"],["커리큘럼"],
      [common,["course_info"],outsider,ws],[common,["course_info"],outsider,outside],
    ];
    const signals = async () => {
      const replies:SearchHit[][]=[];
      for (const args of cases) replies.push(await run(...args));
      return replies;
    };
    const old=await signals();
    assert.deepEqual(old[0].map(hit=>hit.source_id),["info:"+second,"info:"+first]);
    await db.exec(await readFile("supabase/migrations/20261217235000_search_curriculum_projection.sql","utf8"));
    assert.deepEqual(await signals(),old);
    const projected = async (courseId:string) => (await db.query<{body:string}>(
      "select body from search_private.course_curriculum_keywords where course_id=$1",[courseId])).rows[0]?.body;
    const body=await projected(first);
    assert.ok(body?.includes(common) && body.includes(giftName) && body.includes("합성회차표제"));
    assert.doesNotMatch(body,/hidden-course-resource|fixture\.invalid|감춤필드표본|미표시메타데이터|23:47/);
    assert.equal((await projected(empty)) ?? "","");
    for (const role of ["authenticated","anon"]) {
      await assert.rejects(db.transaction(async tx=>{
        await tx.exec("set local role "+role);
        await tx.query("select body from search_private.course_curriculum_keywords where course_id=$1",[first]);
      }), (err:{code?:string})=>err.code==="42501");
    }
    await insertCourse(inserted,ws,"신규수업",null,[{title:"새회차검색"}],[],4);
    const ids = async (query:string, person=actor, team=ws) => (await run(query,["course_info"],person,team)).map(hit=>hit.source_id);
    assert.deepEqual(await ids("새회차검색"),["info:"+inserted]);
    await db.query("update courses set paid_course_sessions='[]',paid_course_gifts=$1 where id=$2",[[{name:"교체부록"}],inserted]);
    assert.deepEqual(await ids("새회차검색"),[]);
    assert.deepEqual(await ids("교체부록"),["info:"+inserted]);
    await db.query("update courses set paid_course_gifts=$1 where id=$2",[[{secret}],inserted]);
    assert.deepEqual(await ids("교체부록"),[]);
    assert.deepEqual(await ids(secret),[]);
    assert.equal((await projected(inserted)) ?? "","");
    await db.query("update courses set course_differentiation='재등록표본' where id=$1",[inserted]);
    assert.deepEqual(await ids("재등록표본"),["info:"+inserted]);
    await db.query("delete from workspace_members where workspace_id=$1 and user_id=$2",[ws,actor]);
    assert.deepEqual(await ids("재등록표본"),[]);
    await db.query("insert into workspace_members values ($1,$2,'viewer')",[ws,actor]);
    await db.query("update courses set workspace_id=$1 where id=$2",[outside,inserted]);
    assert.deepEqual(await ids("재등록표본"),[]);
    assert.deepEqual(await ids("재등록표본",outsider,outside),["info:"+inserted]);
    await db.query("delete from courses where id=$1",[inserted]);
    assert.equal(await projected(inserted),undefined);
    assert.deepEqual(await ids("재등록표본",outsider,outside),[]);
  });
  await t.test("제외된 원본은 신규 저장·일일 대조·제한된 검색에서 돌아오지 않는다", async () => {
    const migration = await readFile("supabase/migrations/20261218010000_exclude_search_sources.sql","utf8");
    await db.exec(migration.split("-- Dedicated search routes")[0]);
    const term="공통제외검증본문";
    await db.query("insert into instructor_contracts(id,workspace_id,title,rendered_content) values($1,$2,$3,'[]')",[id(3100),workspace,term]);
    await db.query("insert into course_documents(id,workspace_id,title,content) values($1,$2,$3,'[]')",[id(3101),workspace,term]);
    await db.query("insert into workspace_guide_pages(id,workspace_id,title,editor_mode,html_source) values($1,$2,$3,'html',$3)",[id(3102),workspace,term]);
    await db.query("insert into workspace_notes values($1,$2,'유지한 업무 메모',$3)",[id(3103),workspace,term]);
    await db.exec("select search_private.reconcile()");
    assert.equal((await db.query("select from search_private.chunks where kind in ('guide','document','contract')")).rows.length,0);
    assert.deepEqual((await search(term,"document")).map(h=>h.title),["유지한 업무 메모"]);
    assert.equal((await db.query("select from search_private.operational_hits($1,$2,null,1)",[workspace,term])).rows.length,0);
    await db.query("insert into course_phrase_templates(id,workspace_id,title,body) values($1,$2,'공통문구유지검증','합성문구')",[id(3104),workspace]);
    assert.deepEqual((await db.query<{source_id:string}>("select source_id from search_private.operational_hits($1,'공통문구유지검증',array['document'],1)",[workspace])).rows.map(h=>h.source_id),["phrase:"+id(3104)]);
    assert.equal((await db.query("select from search_private.course_link_fields((select c from public.courses c where c.id=$1)) where col in ('payment_guide_link','replay_guide_link','payment_guide_short_link','replay_guide_short_link')",[course])).rows.length,0);
  });

  await t.test("강사 실명·활동명 정확 일치는 본문 언급보다 먼저 찾고 기존 원본 권한을 따른다", async () => {
    await db.exec(await readFile("supabase/migrations/20261218011000_rank_instructor_identities.sql","utf8"));
    const teacherCourse=id(3150), intake=id(3151), distractor=id(3152);
    await db.query(`insert into courses(id,workspace_id,name,instructor_name,instructor_nickname,status,free_webinar_at)
      values($1,$2,'준비된 합성 수업','표본강사 （시험 별칭）','독립닉네임','ongoing',now()+interval '1 month')`,[teacherCourse,workspace]);
    await db.query("insert into instructor_intakes(id,workspace_id,course_id,title,answers) values($1,$2,$3,'운영서류',$4)",
      [intake,workspace,teacherCourse,{realName:"합성실명", nickname:"입력서별칭",phone:"010-0000-9989",availableStudentCandidates:[{nickname:"학생후보별칭"}]}]);
    await db.query("insert into course_phrase_templates(id,workspace_id,title,body) values($1,$2,'시험 별칭 자료','참고 문구')",[distractor,workspace]);
    async function operations(q:string, team=workspace) {
      return (await db.query<SearchHit>("select * from search_private.operational_hits($1,$2,null,1)",[team,q])).rows;
    }
    for (const q of ["시험별칭","시험 별칭","독립닉네임","합성실명","입력서별칭","표본강사"]) {
      const [hit]=await operations(q);
      assert.equal(hit.source_id,"intake:"+intake);
      assert.equal(hit.score,104);
      assert.equal(hit.url,"/services/instructor-intakes/"+intake);
    }
    assert.ok(!(await operations("시험")).some(hit=>hit.score>=104));
    assert.ok(!(await operations("학생후보별칭")).some(hit=>hit.source_id==="intake:"+intake));
    assert.ok(!(await operations("시험별칭",otherWorkspace)).length);
    assert.ok(!(await search("시험별칭","teacher")).some(hit=>hit.source_id===teacherCourse));
    await db.query("update courses set status='completed' where id=$1",[teacherCourse]);
    for (const q of ["시험별칭","독립닉네임","합성실명","입력서별칭"]) {
      const [profile]=await search(q,"teacher");
      assert.equal(profile.source_id,teacherCourse);
      assert.equal(profile.score,104);
    }
    await db.query("update instructor_intakes set answers=answers-'nickname' where id=$1",[intake]);
    assert.ok(!(await search("입력서별칭","teacher")).length);
  });
  await t.test("명단의 한두 글자 검색은 색인 도입 전과 같은 행·순위·권한을 유지한다", () => testShortRosterTerms(db));
  await t.test("강사·강의명과 기수 검색은 정확한 강의를 반환하고 일별 광고 성과를 제외한다", () => testCourseCohortSearch(db));
  await t.test("정규화 최적화가 문자열·검색 순서·기존 명단 색인의 값을 보존한다", () => testTextNormalization(db));

});
