import test from "node:test";
import assert from "node:assert/strict";
import { landingMetrics, metricRate, novaSource } from "./metrics";
import type { Applicant } from "../free-students/model";

test("UTM은 유입경로와 매체를 함께 확인하며 대행사와 오가닉은 제외한다",()=>{
  assert.equal(novaSource({inflowPath:"자체광고",mediaChannel:"구글"}),"google");
  assert.equal(novaSource({inflowPath:"그로스임팩트",mediaChannel:"구글"}),undefined);
  assert.equal(novaSource({inflowPath:"오가닉",mediaChannel:"카카오모먼트"}),undefined);
  assert.equal(novaSource({inflowPath:"ownpaid",mediaChannel:"f8eeLc"}),"kakao");
});
test("측정 전 신청자는 전체에만 포함하고 합산 전환율은 인원과 클릭 합계로 계산한다",()=>{
  const started_at = "2026-12-31T00:00:00Z";
  const rows = [null,"2026-12-31 08:59:59","2026-12-31 09:00:00"].map(appliedAt=>
    ({appliedAt,inflowPath:"자체광고",mediaChannel:"네이버"} as Applicant));
  const {sum} = landingMetrics([{source:"naver",visits:5,clicks:2,started_at},{source:"google",visits:10,clicks:3,started_at}],rows);
  assert.deepEqual(sum,{visits:15,clicks:5,conversions:1,total:3});
  assert.equal(metricRate(sum.conversions,sum.clicks),"20%");
  assert.equal(metricRate(0,0),"—");
});
