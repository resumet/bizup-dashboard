import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { guideHtmlSearchFields, prepareSourceChunks } from "./document-input";

test("HTML 지문은 원문 UTF-8과 실제로 표시할 문구를 각각 해시한다",async () => {
  const hash = (value:string) => createHash("sha256").update(value,"utf8").digest("hex");
  const visible = "자료 & 일정 📆";
  const plain = "<p>자료 &amp; 일정 📆</p>";
  const decorated = '<div data-note="메모"><b>자료</b> &amp; <a href="https://example.invalid/fixture">일정 📆</a></div><span hidden>숨김</span><script>fixture()</script>';
  for (const html of [plain,decorated]) assert.equal(guideHtmlSearchFields(html).html_search_fingerprint,hash(html)+":"+hash(visible));
  const changed = plain.replace("일정","수업");
  assert.equal(guideHtmlSearchFields(changed).html_search_fingerprint,hash(changed)+":"+hash("자료 & 수업 📆"));
  assert.equal(guideHtmlSearchFields("").html_search_fingerprint,hash("")+":"+hash(""));
});

test("HTML 안내문에서는 보이는 본문·제목만 남기고 엔티티를 해석한 뒤 식별정보를 제거한다", () => {
  const chunks = prepareSourceChunks({ format:"html", title:"가상작성 자료집", identifiers:["가상작성"], body:`
    <style>.fixture{color:stylemarker}</style><script>scriptmarker</script><!--commentmarker-->
    <p data-fixture="attrmarker">공개 &amp; 안내 &#54620;글&nbsp;수업</p>
    <div hidden>hiddenmarker</div><span aria-hidden="true">ariamarker</span>
    <span style="display:none">displaymarker</span><span style="visibility: hidden">visibilitymarker</span>
    <a href="https://example.invalid/linkmarker">링크문구</a>
    <p>가상작성 qa-contact&#64;example.invalid 연락처 ０１０－００００－０１０１</p>` });
  const text = chunks.join(" ");
  assert.match(text,/자료집/);
  assert.match(text,/공개\s*&\s*안내\s*한글\s*수업/);
  assert.match(text,/링크문구/);
  assert.doesNotMatch(text,/stylemarker|scriptmarker|commentmarker|attrmarker|hiddenmarker|ariamarker|displaymarker|visibilitymarker|linkmarker|가상작성|qa-contact|example\.invalid|0101|<\/?(?:span|p|div|script)\b/iu);
});

test("긴 문서 본문 끝까지 청크에 보존하며 일반 텍스트와 HTML을 구분한다", () => {
  const chunks = prepareSourceChunks({format:"html",title:"운영 가이드",identifiers:[],
    body:"<p>" + "강의 운영 참고 자료입니다. ".repeat(400) + "</p><p>마지막질문답변</p>"});
  assert.ok(chunks.length > 1);
  assert.ok(chunks.some(chunk=>chunk.includes("운영 가이드")));
  assert.ok(chunks.at(-1)?.includes("마지막질문답변"));
  const plain = prepareSourceChunks({format:"text",title:"",identifiers:[],body:"기초 강의 내용"});
  assert.ok(plain.join(" ").includes("기초 강의 내용"));
  assert.deepEqual(prepareSourceChunks({format:"html",title:"",identifiers:[],body:"<script>fixtureonly</script>"}),[]);
});
