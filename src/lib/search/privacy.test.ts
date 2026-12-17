import assert from "node:assert/strict";
import test from "node:test";
import { createEmbeddingNameMask, embedSearchText, prepareEmbeddingChunks, prepareEmbeddingText, redactSearchText } from "./privacy";

// All examples are synthetic. The embedding callback only records its argument in memory.
const person = "가상테스터";
const email = "qa-emb-fixture@example.invalid";
const phone = "010-0000-2468";
const account = "000-123456-78901";
const url = "https://example.invalid/private/room-fixture?token=secret-test-fixture";
const token = "access_token=synthetic-token-fixture";
const markers = [person,"qa-emb", "example.invalid", "2468", "123456", "78901", "room-fixture",
  "secret-test-fixture", "synthetic-token-fixture"];
function assertNoIdentifiers(text: string, privateMarkers = markers) {
  const normalized = text.normalize("NFKC").replace(/[\u200B-\u200D\uFEFF]/gu,"").toLowerCase();
  for (const marker of privateMarkers) assert.equal(normalized.includes(marker),false,"A synthetic identifier remained");
}

test("식별정보 단독 질의는 외부 임베딩 콜백을 호출하지 않는다", async () => {
  let calls = 0;
  const mock = async () => { calls++; return [1]; };
  for (const q of [person,email,phone,"01000002468",account,url,token,"０１０－００００－２４６８","qa-emb-fixture@exam\u200Bple.invalid","  "]) {
    assert.equal(prepareEmbeddingText(q,[person]),null);
    assert.equal(await embedSearchText(q,[person],mock),null);
  }
  assert.equal(calls,0);
});

test("혼합 질의는 식별정보를 제거한 검색 문맥만 모의 임베딩 함수에 전달한다", async () => {
  const query = `${person} 담당 강의 환불 분석 ${phone} ${email} 계좌번호 ${account} ${url} ${token}`;
  const received: string[] = [];
  const embedding = await embedSearchText(query,[person],async sanitized => {
    received.push(sanitized);
    return [0.25];
  });
  assert.deepEqual(embedding,[0.25]);
  assert.equal(received.length,1);
  assert.match(received[0],/환불\s*분석/);
  assertNoIdentifiers(received[0]);
  assert.equal(received[0],prepareEmbeddingText(query,[person]));
  const display = redactSearchText(query);
  assertNoIdentifiers(display,markers.filter(marker => marker !== person));
});

test("짧은 입장코드·비밀번호·전화번호 뒷자리는 단독 전송을 생략하고 혼합 문구에서는 지운다",async () => {
  const received:string[]=[];
  const embed = async (text:string)=>{received.push(text);return 1;};
  for (const value of ["2468","입장코드 2468","비밀번호는: 7744","전화번호 뒷자리 2468","입장코드=Q9X7"]) {
    assert.equal(await embedSearchText(value,[],embed),null,value);
  }
  assert.deepEqual(received,[]);
  const query = "웨비나 참석 안내 · 입장코드 2468 · 비밀번호는: 7744 · 전화번호 뒷자리 １２３４ · 입장코드=Q9X7";
  assert.equal(await embedSearchText(query,[],embed),1);
  assert.equal(received.length,1);
  assert.match(received[0],/웨비나 참석 안내/);
  assertNoIdentifiers(received[0],["2468","7744","1234","q9x7"]);
  const display = redactSearchText(query);
  assertNoIdentifiers(display,["2468","7744","1234","q9x7"]);
  for (const title of ["비밀번호 재설정","입장코드 확인"]) assert.equal(redactSearchText(title),title);
});

test("전각 또는 제로폭 문자가 섞인 식별정보도 제거하고 날짜와 원화 금액은 보존한다", () => {
  const query = "강의 ２０２６－１２－１７ 매출 １，２３４，５６７원 / ０１０－００００－２４６８ qa-emb-fixture＠exam\u200Bple.invalid 가상테\u200B스터";
  const result = prepareEmbeddingText(query,[person]);
  assert.ok(result);
  const normalized = result.normalize("NFKC");
  assert.ok(normalized.includes("2026-12-17"));
  assert.ok(normalized.includes("1,234,567원"));
  assertNoIdentifiers(normalized);
  const display = redactSearchText("2026-12-17 신청 1,234,567원");
  assert.ok(display.includes("2026-12-17"));
  assert.ok(display.includes("1,234,567원"));
});

test("문서와 작업공간 사전의 이름이 일부 겹쳐도 이름 조각이 전송 문구에 남지 않는다",()=>{
  for (const [documentNames,workspaceNames] of [
    [["합성인물"],["합성인물별칭"]],
    [["합성인물별칭"],["합성인물"]],
    [["합성인물"],["인물별칭"]],
  ]) {
    const safe = prepareEmbeddingText("합 성 인물별칭 수업 안내",documentNames,createEmbeddingNameMask(workspaceNames));
    assert.ok(safe);
    assert.match(safe,/수업 안내/);
    assert.doesNotMatch(safe,/합|성|인물|별칭/);
  }
});

test("문서 경계에 걸친 주소와 이메일의 일부도 개별 임베딩 청크에 남지 않는다", () => {
  const filler = "교안의 일반 본문 설명. ".repeat(2000);
  const sample = prepareEmbeddingChunks(filler,[]);
  assert.ok(sample.length > 1);
  const boundary = sample[0].length;
  for (const value of [email,url]) {
    const text = filler.slice(0,boundary-8) + " " + value + " " + filler;
    const chunks = prepareEmbeddingChunks(text,[]);
    assert.ok(chunks.length > 1);
    for (const chunk of chunks) {
      assertNoIdentifiers(chunk,["qa-emb","fixture@", "example", ".invalid","private","room-fixture","secret-test"]);
    }
    assert.ok(chunks.some(chunk => chunk.includes("일반 본문")));
  }
  assert.deepEqual(prepareEmbeddingChunks(email,[]),[]);
});
