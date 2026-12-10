import assert from "node:assert/strict";
import test from "node:test";
import { analyzeCourseChannels, summarizeChannels, type ChannelFacts, type Expense } from "./performance";

const order = { id:"1",status:"결제완료",payment_amount:200000,refund_amount:0,current_amount:200000,rs:"",ad_media:"",inflow_type:"",lead:null };
const fixed:Expense={ name:"유튜브 출연료(채널A)",categoryCode:"YOUTUBE_FIXED",managerName:"",grossAmount:100000 };
function run(facts: Partial<ChannelFacts>,costs:Expense[]=[fixed],closed=true) {
  return analyzeCourseChannels({ facts:{hasLeads:true,hasOrders:true,orders:[],leads:[],...facts},
    costs,aliases:new Map(),appearances:["채널A"],closed,ads:null });
}
test("출연료·RS 원가와 주문 실적을 중복 없이 연결하고 환불 후 금액을 쓴다",()=>{
  const rs:Expense={...fixed,categoryCode:"YOUTUBE_RS",grossAmount:20000,calculationDetails:{kind:"YOUTUBE_RS",version:1,calculatedAt:"",channels:[
    {appearanceId:"a",channelName:"채널 A",channelUrl:"",rsPercent:10,payers:[{orderId:"1",name:"",rsLabel:"",included:true,feeAmount:20000,paymentAmount:200000}]}]}};
  const result=run({ leads:[{source:"채널A",medium:"유튜브",count:10}],orders:[{...order,status:"부분환불",refund_amount:10000,current_amount:190000},
    {...order,id:"2",status:"전액환불",refund_amount:200000},{...order,id:"3",status:"입금대기"}]},[fixed,rs]);
  const a=result.rows[0];
  assert.deepEqual([a.leads,a.spend,a.orders,a.revenue,a.canCompare],[10,120000,1,190000,true]);
});
test("같은 강의의 유일한 연락처 유입을 보완하고 누락 자료·불분명한 비용으로 재출연을 판단하지 않는다",()=>{
  const tagged=run({orders:[{...order,lead:["채널A","유튜브"]}]});
  assert.equal(tagged.rows[0].revenue,200000);
  assert.equal(run({orders:[order]}).rows[0].canCompare,false);
  assert.equal(run({hasOrders:false}).rows[0].orders,null);
  assert.equal(run({hasLeads:false}).rows[0].leads,null);
  assert.equal(run({},[fixed,{...fixed,name:"유튜브 출연료"}]).rows[0].canCompare,false);
  assert.equal(run({},[fixed],false).rows[0].canCompare,false);
  assert.equal(run({}).rows[0].canCompare,true);
  const combined=summarizeChannels([tagged,run({hasOrders:false})])[0];
  assert.equal(combined.multiple,2); assert.equal(combined.comparableCourses,1); assert.equal(combined.partial,true);
});
test("광고 정산과 광고 원장 중복을 제외하고 무료 명단을 우선 사용한다",()=>{
  const result=analyzeCourseChannels({facts:{hasOrders:true,hasLeads:true,leads:[{source:"그로스임팩트",medium:"메타",count:5}],orders:[{...order,ad_media:"메타"}]},
    costs:[{...fixed,name:"메타광고비",categoryCode:"META_AD",grossAmount:50000}],ads:{meta:{spend:60000,leads:9},google:{spend:0,leads:0}},closed:true,appearances:[],aliases:new Map()});
  const meta=result.rows.find(r=>r.name==="메타")!;
  assert.deepEqual([meta.spend,meta.leads,meta.orders,meta.revenue],[60000,5,1,200000]);
  assert.equal(result.rows.find(r=>r.name==="구글")!.canCompare,false);
});

test("무료 명단이 없으면 내부광고 유튜브 DB를 출연 채널 및 별칭과 연결한다", () => {
  const input = {
    facts: { hasLeads: false, hasOrders: true, leads: [], orders: [] },
    ads: null, costs: [], closed: true, appearances: ["정식 채널", "기록 없는 채널"],
    aliases: new Map([["별칭", "정식 채널"]]),
    ledgerLeads: new Map([["별칭", 12], ["정식채널", 3], ["실제 0건", 0], ["유튜브", 4]]),
  };
  const result = analyzeCourseChannels(input);
  assert.deepEqual(result.rows.map(r => [r.name, r.leads]), [
    ["정식 채널", 15], ["기록 없는 채널", null], ["실제 0건", 0], ["채널 미확인", 4],
  ]);
  const roster = analyzeCourseChannels({ ...input, facts: { ...input.facts, hasLeads: true,
    leads: [{source: "별칭", medium: "유튜브", count: 8}] } });
  assert.deepEqual(roster.rows.map(r => [r.name, r.leads]), [["정식 채널", 8], ["기록 없는 채널", 0]]);
  assert.equal(summarizeChannels([roster, result]).find(r => r.name === "정식 채널")?.leads, 23);
});

test("동일한 유입경로에서 유튜브와 다른 매체를 구분하고 채널명이 매체 칸에 있어도 집계한다", () => {
  const result = run({ leads: [
    {source: "현장속으로_자체MCN", medium: "유튜브", count: 5},
    {source: "현장속으로_자체MCN", medium: "현장속으로_메타", count: 7},
    {source: "유튜브", medium: "채널A", count: 3},
  ] });
  assert.equal(result.rows.find(r => r.name === "현장속으로")?.leads, 5);
  assert.equal(result.rows.find(r => r.name === "채널A")?.leads, 3);
  assert.equal(result.rows.reduce((sum, r) => sum + (r.leads ?? 0), 0), 15);
});

test("강사 분석의 유입 매체와 RS 대상 없는 채널의 비용 표시는 기존 기준을 유지한다", () => {
  const result = run({ leads: [{ source: "현장속으로_자체MCN", medium: "채널A", count: 3 }] }, [
    { ...fixed, categoryCode: "YOUTUBE_RS", calculationDetails: { kind: "YOUTUBE_RS", version: 1, calculatedAt: "", channels: [
      { appearanceId: "a", channelName: "채널A", channelUrl: "", rsPercent: 10, payers: [] },
    ] } },
  ]);
  const appearance = result.rows.find(row => row.name === "채널A");
  assert.deepEqual([appearance?.leads, appearance?.spend], [0, null]);
  assert.equal(result.rows.find(row => row.medium === "기타")?.leads, 3);
});
