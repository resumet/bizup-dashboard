import assert from "node:assert/strict";
import test from "node:test";
import {withCommonLinkAnchors} from "../admin/common-link-anchors";
import {searchCommonLinks} from "./common-links";

test("공통링크는 이름으로 찾고 같은 이름과 주소가 반복돼도 카드마다 고유한 내부 링크로 이동한다",async()=>{
  const same = {label:"ＱＡ 등록 안내",url:"https://example.invalid/private-destination?token=fixture-a"};
  const separate = {...same,url:"https://example.invalid/second-private-destination"};
  const links = [same,separate,same,{label:"개별 자료실",url:"https://example.invalid/third-private-destination"}];
  const anchored = await withCommonLinkAnchors(links);
  assert.equal(new Set(anchored.map(item=>item.anchor)).size,links.length);
  const rearranged = await withCommonLinkAnchors([links[3],...links.slice(0,3)]);
  assert.deepEqual(rearranged.map(item=>item.anchor),[anchored[3].anchor,...anchored.slice(0,3).map(item=>item.anchor)]);
  let reads = 0;
  const load = async()=>{reads++;return links;};
  const found = await searchCommonLinks("qa등록 안","fixture-a",load);
  assert.equal(found.length,3);
  assert.ok(found.every(hit=>hit.source_type==="link"));
  assert.equal(new Set(found.map(hit=>hit.source_id)).size,3);
  assert.deepEqual(found.map(hit=>hit.url).sort(),anchored.slice(0,3).map(item=>"/services/tools/links#"+item.anchor).sort());
  assert.doesNotMatch(JSON.stringify(found),/example\.invalid|private-destination|fixture-a|token=|https?:/);
  assert.deepEqual(await searchCommonLinks("private-destination","fixture-a",load),[]);
  assert.equal(reads,1);
  assert.deepEqual(await searchCommonLinks("등록 안내","fixture-deleted",async()=>[]),[]);
});

test("저장소 일시 오류 후 같은 버전의 링크를 다시 조회할 수 있다",async()=>{
  let reads = 0;
  const load = async()=>{
    if (++reads===1) throw new Error("fixture unavailable");
    return [{label:"복구자료실",url:"https://example.invalid/recovered"}];
  };
  await assert.rejects(searchCommonLinks("복구자료실","fixture-retry",load),/fixture unavailable/);
  const hits = await searchCommonLinks("복구자료실","fixture-retry",load);
  assert.deepEqual(hits.map(hit=>hit.title),["복구자료실"]);
  assert.equal(reads,2);
});
