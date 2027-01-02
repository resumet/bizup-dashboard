import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { countMembership, existingRate, membershipByChannel, membershipRate, rosterMembership, totalMembership, type MembershipGroup } from "./membership";

test("매체별 비율의 분모는 해당 광고의 전체 신청이며 제휴와 자연유입은 전체에만 포함한다", () => {
  const groups = [
    { inflowPath: "그로스임팩트", mediaChannel: "메타", isNewUser: true, applications: 15 },
    { inflowPath: "퍼널", mediaChannel: " Meta ", isNewUser: "false", applications: 5 },
    { inflowPath: "자체광고", mediaChannel: "구글광고", isNewUser: "예", applications: 3 },
    { inflowPath: "Google", mediaChannel: null, isNewUser: false, applications: 6 },
    { inflowPath: "bizupclass.net", mediaChannel: "google", isNewUser: null, applications: 1 },
    { inflowPath: "현장속으로_자체MCN", mediaChannel: "현장속으로_메타", isNewUser: false, applications: 7 },
    { inflowPath: "오가닉", mediaChannel: "구글", isNewUser: false, applications: 4 },
  ];
  const result = membershipByChannel(groups);
  const roster = groups.flatMap(({ applications, ...row }) => Array.from({ length: applications }, () => row));
  assert.deepEqual(membershipByChannel(roster), result);
  assert.deepEqual(result.all, rosterMembership(roster));
  assert.deepEqual(result.channels.메타, { total: 20, existing: 5, joined: 15, unknown: 0 });
  assert.deepEqual(result.channels.구글, { total: 10, existing: 6, joined: 3, unknown: 1 });
  assert.equal(existingRate(result.channels.메타), "25.0%");
  assert.equal(membershipRate(result.channels.구글.joined, result.channels.구글.total), "30.0%");
  assert.equal(membershipRate(0, 0), "—");
  assert.equal(membershipByChannel(roster.slice(0, 15)).channels.구글.total, 0);
});

test("명단의 신규회원 표기를 정규화하고 미확인을 분리한다", () => {
  const rows = [false, "아니오", " NO ", true, "1", "예", null, "기타"].map(isNewUser => ({ isNewUser }));
  const counts = rosterMembership(rows);
  assert.deepEqual(counts, { total: 8, existing: 3, joined: 3, unknown: 2 });
  assert.equal(existingRate(counts), "37.5%");
  assert.equal(existingRate(rosterMembership([])), "—");
  assert.equal(existingRate(countMembership({ "": 3 })), "—");
  assert.equal(existingRate(countMembership({ true: 2 })), "0.0%");
});

test("전체 비율은 강의별 비율 평균 대신 모든 신청 건수로 계산한다", () => {
  const aggregate = totalMembership([countMembership({ false: 1 }), countMembership({ true: 999 })]);
  assert.equal(existingRate(aggregate), "0.1%");
  assert.equal(existingRate(countMembership({ false: 9554, true: 34446 })), "21.7%");
});

test("집계 함수는 허용된 강의의 가입 구분 건수만 반환하고 명단과 일치한다", async () => {
  const db = new PGlite();
  const workspace = "00000000-0000-4000-8000-000000000001";
  const ids = [2, 3, 4, 5].map(n => workspace.slice(0, -1) + n);
  const query = "select * from public.free_applicant_membership_counts($1,$2)";
  const params = [workspace, ids.slice(0, 3)];
  const rows = [true, false, "false", "기존", null].map(isNewUser => ({
    isNewUser, username: "테스트", inflowPath: "퍼널", mediaChannel: isNewUser === true ? "구글" : "메타",
  }));
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role;
      create table public.courses(id uuid primary key, workspace_id uuid);
      create table public.course_free_students(course_id uuid primary key, rows jsonb);
      grant select on public.courses, public.course_free_students to service_role;`);
    for (const id of ids) {
      await db.query("insert into courses values ($1,$2)", [id, id === ids[1] ? ids[1] : workspace]);
      await db.query("insert into course_free_students values ($1,$2)", [id, JSON.stringify(id === ids[2] ? [] : rows)]);
    }
    await db.exec(await readFile("supabase/migrations/20270102023831_free_applicant_membership_counts.sql", "utf8"));
    await db.exec(await readFile("supabase/migrations/20270102030835_free_applicant_membership_by_channel.sql", "utf8"));
    const channelQuery = "select * from public.free_applicant_membership_by_channel($1,$2)";
    for (const role of ["anon", "authenticated"]) {
      await db.exec(`reset role; set role ${role}`);
      await assert.rejects(db.query(query, params), /permission denied for function/);
      await assert.rejects(db.query(channelQuery, params), /permission denied for function/);
    }
    await db.exec("reset role; set role service_role");
    const result = await db.query<{ course_id: string; flags: Record<string, number> }>(query, params);
    assert.deepEqual(result.rows, [{ course_id: ids[0], flags: { true: 1, false: 2, 기존: 1, "": 1 } }]);
    assert.deepEqual(countMembership(result.rows[0].flags), rosterMembership(rows));
    const channels = await db.query<{ course_id: string; groups: MembershipGroup[] }>(channelQuery, params);
    assert.deepEqual(channels.rows.map(row => row.course_id), [ids[0]]);
    assert.deepEqual(membershipByChannel(channels.rows[0].groups), membershipByChannel(rows));
    assert.ok(channels.rows[0].groups.every(group => !("username" in group)));
    await db.exec("reset role; drop function public.free_applicant_membership_by_channel(uuid, uuid[])");
    await db.exec("reset role; drop function public.free_applicant_membership_counts(uuid, uuid[])");
    assert.equal((await db.query("select * from course_free_students")).rows.length, 4);
  } finally {
    await db.close();
  }
});
