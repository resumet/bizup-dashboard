import assert from "node:assert/strict";
import test from "node:test";
import { materialsFolderName, provisionMaterialsDrive } from "./materials-drive";

test("폴더명은 한국 웨비나 날짜와 저장된 강의 정보를 사용한다", () => {
  const course = { free_webinar_at: "2026-12-06T16:00:00Z", name: "글쓰기", instructor_name: "신예영", cohort: "1기" };
  assert.equal(materialsFolderName(course), "20261207-신예영-글쓰기-1기");
  assert.throws(() => materialsFolderName({ ...course, cohort: "" }), /기수/);
});

test("시트 복사가 실패해도 재시도 시 같은 강의 폴더와 하위 폴더를 재사용한다", async () => {
  const rootId = "0AFFTxUqZJAVlUk9PVA";
  const templateId = "1Vusq2Mu3TTsv8KaXAgzF2y8lFW7LFczq4Tcb7ccYzWk";
  type Item = { id: string; parents: string[]; name: string; mimeType: string; appProperties?: Record<string, string> };
  const files: Item[] = [];
  let failCopy = true;
  const request: typeof fetch = async (input, init) => {
    const url = new URL(String(input));
    assert.equal(url.searchParams.get("supportsAllDrives"), "true");
    if (init?.method === "GET") {
      assert.equal(url.searchParams.get("driveId"), rootId);
      const q = url.searchParams.get("q")!;
      const parent = q.match(/^'([^']+)' in parents/u)![1];
      if (parent === rootId) assert.match(q, /key='courseId' and value='course-1'/);
      return Response.json({ files: files.filter(item => item.parents.includes(parent)) });
    }
    const item = JSON.parse(String(init?.body)) as Item;
    if (url.pathname.endsWith("/copy")) {
      assert.ok(url.pathname.endsWith("/" + templateId + "/copy"));
      if (failCopy) return new Response(null, { status: 403 });
      item.mimeType = "application/vnd.google-apps.spreadsheet";
    }
    item.id = String(files.length + 1);
    files.push(item);
    return Response.json(item);
  };
  const name = "20261207-신예영-글쓰기-1기";
  const run = () => provisionMaterialsDrive("course-1", name, "token", request);
  await assert.rejects(run, /복사 권한/);
  failCopy = false;
  assert.equal(await run(), "https://drive.google.com/drive/folders/1");
  await run();
  assert.equal(files.length, 11);
  assert.equal(files[0].name, name);
  assert.deepEqual(files[0].parents, [rootId]);
  assert.equal(files[0].appProperties?.courseId, "course-1");
  assert.ok(files.slice(1).every(item => item.parents[0] === files[0].id));
  assert.deepEqual(files.slice(1, 10).map(item => item.name), [
    "01_프로필사진", "02_이전강의자료", "03_무료강의PPT", "04_무료강의영상",
    "05_무료웨비나선물", "06_매출자료(수익인증)", "07_강의영상", "08_상세페이지", "09_수강생후기",
  ]);
  assert.equal(files[10].name, name);
});
