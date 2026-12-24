import assert from "node:assert/strict";
import test from "node:test";
import { channelLandingUtm, resolveLandingUtm, youtubeLandingUtms } from "./utm";
import { appearanceSchema, emptyAppearance, publicAppearanceSchema } from "./model";
import type { LandingUtm } from "@/lib/course-landing-utms/model";

const item: LandingUtm = { id: "one", channel: "제휴", referral_code: "테스트 채널", medium: "유튜브", url: "https://example.test/landing?code=one", short_url: "https://example.test/one" };

test("유튜브 출연 관리에는 진행 매체가 유튜브인 UTM만 제공한다", () => {
  assert.deepEqual(youtubeLandingUtms([
    item,
    {...item,id:"two",medium:"인스타그램"},
    {...item,id:"three",medium:"YouTube"},
    {...item,id:"four",medium:" 유튜브 "},
  ]).map(value=>value.id),["one","four"]);
});
test("오가닉 유튜브 링크는 비즈업클래스 대신 채널명으로 선택한다", () => {
  const organic = { ...item, channel: "오가닉", referral_code: "비즈업클래스", medium: "유튜브-오늘의사장님" };
  const links = youtubeLandingUtms([organic, { ...organic, medium: "xwFZU2", short_url: "", url: "https://example.test/two" }]);
  assert.equal(channelLandingUtm("오늘의 사장님", links), item.short_url);
  assert.equal(channelLandingUtm("퇴근후부업", links), "https://example.test/two");
  assert.equal(channelLandingUtm("비즈업클래스", links), "");
});
test("UTM auto-fill matches normalized referral names and prefers YouTube", () => {
  assert.equal(channelLandingUtm(" 테스트채널 ", [item, {...item,id:"two",medium:"인스타그램",short_url:"https://example.test/two"}]), item.short_url);
  assert.equal(channelLandingUtm("다른 채널", [item]), "");
  assert.equal(channelLandingUtm("", [item]), "");
  assert.equal(channelLandingUtm("테스트 채널", [item,{...item,id:"two",channel:"다른 제휴"}]), "");
});
test("UTM refresh uses updated links and preserves an explicit saved choice or legacy URL", () => {
  assert.equal(resolveLandingUtm("테스트 채널", "https://example.test/old", [item]), item.short_url);
  assert.equal(resolveLandingUtm("테스트 채널", "https://example.test/two", [item,{...item,id:"two",referral_code:"별도 채널",short_url:"https://example.test/two"}]), "https://example.test/two");
  assert.equal(resolveLandingUtm("기존 채널", "https://example.test/legacy", [item]), "https://example.test/legacy");
  assert.equal(resolveLandingUtm("테스트 채널", "", [{...item,short_url:""}]), item.url);
});
test("both API schemas enforce appearance confirmation before filming and upload dates", () => {
  const row={...emptyAppearance(),id:"00000000-0000-4000-8000-000000000001",channel_name:"채널"};
  assert.equal(row.is_internal,false);
  assert.equal(appearanceSchema.parse({...row,is_internal:true}).is_internal,true);
  assert.equal("is_internal" in publicAppearanceSchema.parse({...row,request_status:"confirmed",is_internal:true}),false);
  for(const schema of [appearanceSchema,publicAppearanceSchema]) {
    assert.equal(schema.safeParse(row).success,schema===appearanceSchema);
    assert.equal(schema.safeParse({...row,filming_confirmed:true,filming_date:"2026-11-03"}).success,false);
    assert.equal(schema.safeParse({...row,request_status:"confirmed",filming_confirmed:true}).success,false);
    assert.equal(schema.safeParse({...row,request_status:"confirmed",filming_date:"2026-11-03"}).success,false);
    assert.equal(schema.safeParse({...row,request_status:"confirmed",upload_date:"2026-11-10"}).success,true);
    assert.equal(schema.safeParse({...row,upload_date:"2026-11-10"}).success,false);
    assert.equal(schema.safeParse({...row,request_status:"confirmed",filming_confirmed:true,filming_date:"2026-11-03",upload_date:"2026-11-10"}).success,true);
    assert.equal(schema.safeParse({...row,request_status:"confirmed",filming_confirmed:true,filming_date:"2026-02-30"}).success,false);
  }
});

test("UTM matches channel names with taglines and cautious near-matches", () => {
  const story={...item,referral_code:"초월스토리"};
  assert.equal(channelLandingUtm("초월스토리 - 돈버는 사장님들",[story,{...item,id:"two",referral_code:"돈버는사람들",short_url:"https://example.test/two"}]),story.short_url);
  assert.equal(channelLandingUtm("초월스토리TV",[story]),story.short_url);
  assert.equal(channelLandingUtm("초월스토리 | 다른채널",[story,{...story,id:"two",referral_code:"다른채널"}]),"");
  assert.equal(channelLandingUtm("실전부업클럽TV",[{...item,referral_code:"실전부업클럽티비"}]),"");
  assert.equal(channelLandingUtm("머니인사이트채널",[{...item,referral_code:"머니인사이트체널"}]),item.short_url);
});
test("public saves only accept decided status and safe optional video URLs",()=>{
  const row={...emptyAppearance(),id:"00000000-0000-4000-8000-000000000001",request_status:"confirmed"};
  for(const status of ["planned","requested"]) assert.equal(publicAppearanceSchema.safeParse({...row,request_status:status}).success,false);
  assert.equal(publicAppearanceSchema.safeParse({...row,request_status:"declined"}).success,true);
  assert.equal(publicAppearanceSchema.safeParse({...row,video_url:"https://youtu.be/example"}).success,true);
  assert.equal(publicAppearanceSchema.safeParse({...row,video_url:"javascript:alert(1)"}).success,false);
});
