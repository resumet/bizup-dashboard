import test from "node:test";
import assert from "node:assert/strict";
import { kakaoApplicant, readIntent, startIntent } from "./oauth";

test("광고 유입과 동의 상태는 인증 왕복 후 유지되며 변경된 쿠키와 다른 state를 거절한다", t => {
  const original = process.env.COURSE_AD_KAKAO_CLIENT_SECRET;
  process.env.COURSE_AD_KAKAO_CLIENT_SECRET = "local-test-secret";
  t.after(() => { if (original === undefined) delete process.env.COURSE_AD_KAKAO_CLIENT_SECRET; else process.env.COURSE_AD_KAKAO_CLIENT_SECRET = original; });
  const input = { courseId:"17b29aa2-f89f-4813-83dd-d0f062a7bc08", variant:"domestic", source:"naver", medium:"paid", campaign:"winter", placement:"feed", marketing:false } as const;
  const origin = "https://bizupclass.net";
  const {cookie,url} = startIntent({ ...input, origin });
  assert.equal(url.searchParams.get("redirect_uri"), origin + "/api/kakao/callback");
  const state = url.searchParams.get("state")!;
  const intent = readIntent(cookie,state);
  assert.equal(intent?.origin, origin);
  assert.equal(intent?.source,"naver");
  assert.equal(intent?.marketing,false);
  assert.equal(intent?.placement,"feed");
  assert.equal(readIntent(cookie,"other-state"),null);
  assert.equal(readIntent("A" + cookie,state),null);
  t.mock.method(Date,"now",() => intent!.expires + 1);
  assert.equal(readIntent(cookie,state),null);
});

test("카카오 프로필에서 이름과 번호만 신청 정보로 옮긴다", async t => {
  const responses = [{access_token:"test"}, {id:123,kakao_account:{name:" 테스트 ",phone_number:"+82 10-1234-5678"}}];
  t.mock.method(globalThis,"fetch",async () => Response.json(responses.shift()));
  assert.deepEqual(await kakaoApplicant("test-code"),{kakao_id:"123",applicant_name:"테스트",phone:"+82 10-1234-5678"});
});
