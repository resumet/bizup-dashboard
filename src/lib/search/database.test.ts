import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import type { SearchHit } from "./model";

const id = (n: number) => "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
const workspace = id(1), otherWorkspace = id(2), user = id(3), otherUser = id(4);
const course = id(5), guide = id(6), note = id(7), event = id(8);

test("키워드 검색 마이그레이션과 PostgreSQL 원본 동기화", async (t) => {
  const db = new PGlite({ extensions: { pg_trgm } });
  t.after(() => db.close());
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; create schema extensions;
    create table auth.users(id uuid primary key, raw_app_meta_data jsonb, banned_until timestamptz);
    create table workspaces(id uuid primary key, is_primary boolean default false);
    create table workspace_members(workspace_id uuid, user_id uuid, role text);
    create table guide_readers(workspace_id uuid, user_id uuid);
    create function personnel_access(w uuid,u uuid) returns boolean language sql stable as $$
      select exists(select from public.guide_readers where workspace_id=w and user_id=u)
    $$;
    create function personnel_directory(uuid) returns jsonb language sql stable as $$select '[]'::jsonb$$;
    create table courses(id uuid primary key, workspace_id uuid, name text, instructor_name text, instructor_nickname text,
      status text, cohort text, free_webinar_at timestamptz, starts_at timestamptz, course_differentiation text, paid_course_sessions jsonb, paid_course_gifts jsonb,
      free_kakao_room_1_link text, free_kakao_room_2_link text, basic_payment_page_link text, payment_link text, landing_page_link text,
      communication_room_link text, course_viewing_link text, webinar_youtube_live_url text, free_gift_link text, pre_question_form_link text,
      inquiry_link text, course_canva_link text, course_materials_link text, free_gift_folder_link text, paid_kakao_room_link text);
    create table course_options(id uuid, course_id uuid, name text, list_price numeric, sale_price numeric);
    create table instructor_intakes(id uuid, workspace_id uuid, course_id uuid, answers jsonb, updated_at timestamptz);
    create table course_free_students(course_id uuid primary key, rows jsonb);
    create table workspace_guide_pages(id uuid primary key, workspace_id uuid, title text, editor_mode text, html_source text, content jsonb);
    create table course_documents(id uuid primary key, workspace_id uuid, title text, content jsonb, deleted_at timestamptz);
    create table workspace_notes(id uuid primary key, workspace_id uuid, summary text, search_text text);
    create table shared_calendar_meeting_types(id uuid primary key, name text);
    create table shared_calendar_events(id uuid primary key, workspace_id uuid, meeting_type_id uuid, course_id uuid,
      title text, event_date date, notes text, location_text text, participant_ids uuid[]);
    create table instructor_directory_profiles(workspace_id uuid, instructor_key text, name text, email text, phone text);
    create table course_youtube_appearances(id uuid, course_id uuid, channel_name text, request_status text);
    create table course_costs(id uuid, course_id uuid, name text, category_code text, gross_amount numeric, paid_date date);
    create table instructor_contracts(id uuid, workspace_id uuid, title text, instructor_name text, lecture_name text, template_name text);
    create table course_jobs(id uuid, workspace_id uuid, name text, is_order_roster boolean, course_id uuid, latest_version integer);
    create table job_enrollments(id uuid, job_id uuid, normalized_values jsonb, normalized_phone text, version integer);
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
  async function search(q: string, type: string, actor = user, team = workspace) {
    return db.transaction(async tx => {
      await tx.exec("set local role service_role");
      return (await tx.query<SearchHit>("select * from public.search_dashboard_keywords($1,$2,$3,$4,20)", [actor, team, q, [type]])).rows;
    });
  }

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
    assert.equal(links[0].url, "/services/course-operations/" + course + "#course-links");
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
      assert.equal(hit.url,"/services/course-operations/"+courseA+"#course-links");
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
  await t.test("기존 무료 명단의 전화번호·이메일 정규화 및 검색 결과 원문 제외", async () => {
    for (const q of ["0123", "01000000123", "010-0000-0123", "QA-STUDENT@EXAMPLE.INVALID"]) {
      const hits = await search(q, "student");
      assert.equal(hits.length, 1);
      assert.equal(hits[0].title, "합성신청자");
      assert.doesNotMatch(JSON.stringify(hits), /example\.invalid|0100000|010-0000/i);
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
  await t.test("서버 측 호출 제한은 사용자별로 동작하고 시간이 지나면 갱신된다", async () => {
    const consume = (actor: string) => db.query<{allowed: boolean}>(
      "select public.consume_dashboard_search_request($1) allowed", [actor]);
    for (let i = 0; i < 90; i++) assert.equal((await consume(user)).rows[0].allowed,true);
    assert.equal((await consume(user)).rows[0].allowed,false);
    assert.equal((await consume(otherUser)).rows[0].allowed,true);
    await db.query("update search_private.request_windows set started=now()-interval '2 minutes' where user_id=$1", [user]);
    assert.equal((await consume(user)).rows[0].allowed,true);
  });
});
