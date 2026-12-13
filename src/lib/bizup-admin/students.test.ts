import assert from "node:assert/strict";
import test from "node:test";
import { fetchSystemNovaStudents, parseSystemNovaStudents } from "./students";

const courseId = "11111111-1111-4111-8111-111111111111";
const chunk = "static/chunks/app/(admin)/courses/%5BcourseId%5D/students/page-example.js";
const testStudent = { enrollmentId: "enrollment-1", username: '  테스트 ["]  ', phone: null,
  email: "sample@example.test", course: { id: courseId }, privateProfileData: "discard" };

function roster(rows: unknown[], scope = courseId, routeChunk = chunk) {
  const modules = "29:I" + JSON.stringify([1234, [1, routeChunk], "DownloadCSVButton"]) + "\n";
  const props = { children: [["$", "$L28", null, { courseId: scope }], ["$", "$L29", null, { data: rows }]] };
  const description = '\n7:["$", "$L29", null, {"data":[]}]\n별도 텍스트';
  return modules + "2:T" + Buffer.byteLength(description).toString(16) + "," + description
    + "3:" + JSON.stringify(["$", "div", null, props]) + "\n";
}

test("다운로드 명단의 모든 수강생을 이름·연락처·이메일만 남겨 반환한다", () => {
  const rows = Array.from({ length: 139 }, (_, i) => ({ ...testStudent, enrollmentId: String(i) }));
  const parsed = parseSystemNovaStudents(roster(rows), courseId);
  assert.equal(parsed.length, 139);
  assert.deepEqual(parsed[0], { name: '테스트 ["]', phone: "", email: "sample@example.test" });
  assert.deepEqual(parseSystemNovaStudents(roster([{ ...testStudent, username: "$$이름", email: "$undefined" }]), courseId),
    [{ name: "$이름", phone: "", email: "" }]);
});

test("요청 강의에 속하는 빈 명단만 인정하고 로그인 화면·누락·타 강의·일부 파싱 오류는 실패한다", () => {
  assert.deepEqual(parseSystemNovaStudents(roster([]), courseId), []);
  for (const body of [
    "<html>로그인이 필요합니다</html>", '2:{"data":[]}', roster([], "other"),
    roster([], courseId, chunk.replace("/students/", "/orders/")),
    roster([testStudent, { ...testStudent, course: { id: "other" } }]),
    roster([testStudent, { ...testStudent, username: undefined }]),
    roster([testStudent]).slice(0, -5),
  ]) {
    assert.throws(() => parseSystemNovaStudents(body, courseId), /수강생 목록/);
  }
});

test("같은 관리자 로그인으로 지정된 유료 강의만 조회하고 실패한 인증·리다이렉트는 구분한다", async t => {
  const prevId = process.env.SYSTEMNOVA_ADMIN_ID, prevPassword = process.env.SYSTEMNOVA_ADMIN_PASSWORD;
  t.after(() => {
    if (prevId === undefined) delete process.env.SYSTEMNOVA_ADMIN_ID; else process.env.SYSTEMNOVA_ADMIN_ID = prevId;
    if (prevPassword === undefined) delete process.env.SYSTEMNOVA_ADMIN_PASSWORD; else process.env.SYSTEMNOVA_ADMIN_PASSWORD = prevPassword;
  });
  process.env.SYSTEMNOVA_ADMIN_ID = "test";
  process.env.SYSTEMNOVA_ADMIN_PASSWORD = "test";
  const requests: string[] = [];
  let status = 200;
  const fetchPage: typeof fetch = async (url, init) => {
    requests.push(String(url));
    assert.equal(init?.redirect, "manual");
    assert.equal(init?.cache, "no-store");
    if (String(url).endsWith("/api/login")) {
      assert.equal(init?.method, "POST");
      return new Response(null, { headers: { "Set-Cookie": "AdminSession=test-only; HttpOnly" } });
    }
    assert.equal(new Headers(init?.headers).get("cookie"), "AdminSession=test-only");
    assert.equal(new Headers(init?.headers).get("rsc"), "1");
    return new Response(roster([testStudent]), { status });
  };
  await assert.rejects(fetchSystemNovaStudents("https://example.test", fetchPage), /강의 ID/);
  assert.deepEqual(requests, []);
  assert.equal((await fetchSystemNovaStudents(courseId, fetchPage)).length, 1);
  assert.deepEqual(requests, ["https://admin.systemnova.co.kr/api/login", `https://admin.systemnova.co.kr/courses/${courseId}/students`]);
  status = 307;
  await assert.rejects(fetchSystemNovaStudents(courseId, fetchPage), /권한/);
  await assert.rejects(fetchSystemNovaStudents(courseId, async () => new Response(null, { status: 401 })), /로그인/);
});
