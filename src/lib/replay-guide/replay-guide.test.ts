import assert from "node:assert/strict";
import test from "node:test";
import { guideSchema, initialGuide } from "./model";
import { registeredReplayType, REPLAY_GUIDE_TYPE_LABEL } from "../short-links/types";
import { issueCourseShortLink } from "../short-links/browser";

test("안내문은 강의명과 일곱 섹션으로 시작하고 위험한 링크와 중복 섹션을 거부한다", () => {
  const guide = initialGuide("테스트 강의");
  assert.deepEqual(guideSchema.parse(guide), guide);
  assert.equal(guide.sections.length, 7);
  assert.ok(guide.sections[2].body.includes("테스트 강의"));
  assert.equal(guideSchema.safeParse({ ...guide, sections: [guide.sections[0], guide.sections[0]] }).success, false);
  guide.sections[1].link = "javascript:alert(1)";
  assert.equal(guideSchema.safeParse(guide).success, false);
});

test("기존 FAQ 템플릿은 첫 질문으로 읽고 사용자 본문과 자료는 보존한다", () => {
  const legacy = {
    id: "step-7", heading: "자주 묻는 질문", body: "강의목차와 자료 탭이 보이지 않아요.\n화면을 아래로 스크롤하거나 브라우저의 화면 배율을 줄여 주세요.",
    note: "메모", link: "https://example.org/guide", images: ["https://example.org/help.webp"],
  };
  const read = (body: string) => guideSchema.parse({ title: "안내", sections: [{ ...legacy, body }] }).sections[0];
  const faq = read(legacy.body);
  assert.equal(faq.body, "");
  assert.equal(faq.questions?.[0].heading + "\n" + faq.questions?.[0].body, legacy.body);
  assert.deepEqual(faq.images, legacy.images);
  assert.equal(faq.note, legacy.note);
  assert.equal(faq.link, legacy.link);
  assert.deepEqual(read("직접 작성한 첫 줄\n둘째 줄"), { ...legacy, body: "직접 작성한 첫 줄\n둘째 줄", questions: [] });
});

test("여러 질문의 독립된 이미지와 링크가 저장되며 잘못된 주소와 중복 질문 ID는 거부한다", () => {
  const guide = initialGuide("테스트");
  const faq = guide.sections.at(-1)!;
  const q = { id: "second", heading: "두 번째 질문", body: "답변", images: ["https://example.org/2.webp"], link: "https://example.org/2" };
  faq.questions!.push(q);
  assert.deepEqual(guideSchema.parse(JSON.parse(JSON.stringify(guide))), guide);
  for (const patch of [{ link: "javascript:alert(1)" }, { images: ["file:///tmp/example"] }, { id: faq.questions![0].id }]) {
    faq.questions![1] = { ...q, ...patch };
    assert.equal(guideSchema.safeParse(guide).success, false);
  }
});

test("안내문은 서버에 등록된 전용 유형 하나만 사용하고 기존 화면의 키는 재사용하지 않는다", () => {
  const type = { key: "provider_test_key", label: REPLAY_GUIDE_TYPE_LABEL, active: true };
  assert.deepEqual(registeredReplayType([type]), type);
  for (const types of [[], [{ ...type, active: false }], [{ ...type, key: "aftersales" }], [type, { ...type, key: "another" }]]) {
    assert.equal(registeredReplayType(types), undefined);
  }
});

test("공통 발급 창구에는 강의와 안내문 용도만 전달한다", async () => {
  const course_id = "00000000-0000-4000-8000-000000000001";
  const result = await issueCourseShortLink({ course_id, purpose: "replay-guide" }, async (url, init) => {
    assert.equal(url, `/api/course-operations/${course_id}/short-links`);
    assert.deepEqual(JSON.parse(String(init?.body)), { purpose: "replay-guide" });
    return Response.json({ short_url: "https://bizup.im/example", existing: true });
  });
  assert.equal(result.short_url, "https://bizup.im/example");
});
