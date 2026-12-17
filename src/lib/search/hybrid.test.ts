import assert from "node:assert/strict";
import test from "node:test";
import { hybridSearch } from "./hybrid";
import type { SearchHit } from "./model";

const exact: SearchHit = {source_type:"course",source_id:"a",title:"일치 강의",snippet:"안내",url:"/services/course-operations/a",score:100};
const partial: SearchHit = {...exact,source_id:"b",title:"부분 일치",url:"/services/course-operations/b",score:65};
const similar = {source_type:"document" as const,source_id:"c",title:"관련 문서",snippet:"안내",url:"/services/tools/notes/c",similarity:0.99};

test("의미 검색 미설정 및 식별정보 단독 검색은 키워드 결과를 유지한다",async () => {
  assert.deepEqual((await hybridSearch([exact],"일치 강의",10)).results,[exact]);
  let calls = 0;
  for (const q of ["qa-hybrid@example.invalid","010-0000-0246"]) {
    const response = await hybridSearch([exact],q,10,async () => { calls++; return [similar]; });
    assert.equal(calls,0);
    assert.deepEqual(response.results,[exact]);
  }
});

test("의미 조회 실패 시 키워드 검색 결과와 일시 장애 상태를 반환한다",async () => {
  const response = await hybridSearch([exact,partial],"일치 강의",2,async () => { throw new Error("합성 오류"); });
  assert.deepEqual(response.results,[exact,partial]);
  assert.equal(response.degraded,true);
});

test("조회에는 마스킹한 질의만 전달하고 정확 일치·원본 중복·결과 상한을 유지한다",async () => {
  const received:string[] = [];
  const lookup = async (text:string) => {
    received.push(text);
    return [similar,{...partial,similarity:0.95},{...similar,similarity:0.90}];
  };
  const mixed = "강의 요약 qa-hybrid@example.invalid 010-0000-0246";
  const {results} = await hybridSearch([partial,exact],mixed,8,lookup);
  assert.equal(received.length,1);
  assert.match(received[0],/강의\s*요약/);
  assert.doesNotMatch(received[0],/qa-hybrid|example\.invalid|0246/);
  assert.equal(results[0].source_id,exact.source_id);
  assert.deepEqual(results.map(hit=>hit.source_type+":"+hit.source_id).sort(),["course:a","course:b","document:c"]);
  const limited = await hybridSearch([partial,exact],mixed,1,lookup);
  assert.deepEqual(limited.results.map(hit=>hit.source_id),[exact.source_id]);
});
