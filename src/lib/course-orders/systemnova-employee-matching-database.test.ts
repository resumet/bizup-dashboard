import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import test from "node:test";

import { createPersonnelFixture, personnelFixtureIds } from "@/lib/personnel/fixture";

test("직원 표시용 RPC는 같은 워크스페이스 재직자의 이름과 전화번호가 일치하는 후보 위치만 반환한다", async () => {
  const db = await createPersonnelFixture();
  try {
    const migrations = (await readdir("supabase/migrations")).filter(name => name.endsWith("_match_paid_roster_employees.sql"));
    assert.equal(migrations.length, 1);
    await db.exec(await readFile(`supabase/migrations/${migrations[0]}`, "utf8"));

    const workspace = personnelFixtureIds.workspace;
    const other = "00000000-0000-4000-8000-000000000099";
    await db.query("insert into public.workspaces (id) values ($1)", [other]);
    await db.query(`insert into personnel_private.employees (workspace_id, email, name, phone, employment_start_date, status)
      values ($1, 'active@example.test', '가 나다', '+82 (0)10-1234-5678', '2026-01-01', 'employed'),
             ($1, 'duplicate@example.test', '가나다', '01012345678', '2026-01-01', 'employed'),
             ($1, 'left@example.test', '퇴사자', '01012345679', '2026-01-01', 'resigned'),
             ($1, 'dismissed@example.test', '퇴직자', '01012345680', '2026-01-01', 'dismissed'),
             ($1, 'masked@example.test', '가*다', '01012345678', '2026-01-01', 'employed'),
             ($1, 'blank@example.test', '공백', '', '2026-01-01', 'employed'),
             ($1, 'local@example.test', '유선', '02-1234-5678', '2026-01-01', 'employed'),
             ($1, 'regional@example.test', '지역', '0082-31-234-5678', '2026-01-01', 'employed'),
             ($1, 'legacy@example.test', '구형', '011-234-5678', '2026-01-01', 'employed'),
             ($1, 'intl@example.test', '국제', '+1 (202) 555-0100', '2026-01-01', 'employed'),
             ($2, 'outside@example.test', '다른직원', '01012345681', '2026-01-01', 'employed')`, [workspace, other]);

    for (const role of ["anon", "authenticated", "service_role"]) {
      for (const schema of ["public", "personnel_private"]) {
        const result = await db.query<{ allowed: boolean }>(
          "select has_function_privilege($1, $2, 'EXECUTE') as allowed", [role, `${schema}.match_paid_roster_employees(uuid,jsonb)`]);
        assert.equal(result.rows[0].allowed, role === "service_role");
      }
      const table = await db.query<{ allowed: boolean }>(
        "select has_table_privilege($1, 'personnel_private.employees', 'SELECT') as allowed", [role]);
      assert.equal(table.rows[0].allowed, false);
    }

    await db.exec("set role service_role");
    const match = async (id: string, contacts: unknown[]) => (await db.query<{ indices: number[] }>(
      "select public.match_paid_roster_employees($1, $2::jsonb) as indices", [id, JSON.stringify(contacts)])).rows[0].indices;
    const candidates = [
      { name: "가\u00a0나\u3000다", phone: "０１０　１２３４　５６７８" },
      { name: "다른이름", phone: "010-1234-5678" },
      { name: "가나다", phone: "010-1234-0000" },
      { name: "가나다", phone: "010-****-5678" },
      { name: "가나다", phone: "abc01012345678" },
      { name: "가나다", phone: "0101234567" },
      { name: "가*다", phone: "01012345678" },
      { name: "퇴사자", phone: "01012345679" },
      { name: "퇴직자", phone: "01012345680" },
      { name: "다른직원", phone: "01012345681" },
      { name: "공백", phone: "" },
      { name: "가\u2028나\ufeff다", phone: "0082-10-1234-5678" },
      { name: "", phone: "01012345678" },
      { name: "가나다", phone: null },
      { name: "가나다", phone: "1012345678" },
    ];
    assert.deepEqual(await match(workspace, candidates), [0, 11, 14]);
    assert.deepEqual(await match(other, candidates), [9]);
    const otherNumbers = [
      { name: "유선", phone: "+82 2 1234 5678" },
      { name: "지역", phone: "031-234-5678" },
      { name: "구형", phone: "82-11-234-5678" },
      { name: "국제", phone: "+12025550100" },
      { name: "국제", phone: "12025550100" },
      { name: "유선", phone: "+82 2 **** 5678" },
    ];
    assert.deepEqual(await match(workspace, otherNumbers), [0, 1, 2, 3]);
    assert.deepEqual(await match(workspace, []), []);
    const large = Array.from({ length: 1100 }, () => candidates[0]);
    assert.deepEqual(await match(workspace, large), large.map((_, index) => index));
  } finally {
    await db.close();
  }
});
