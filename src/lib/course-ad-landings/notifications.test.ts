import assert from "node:assert/strict";
import test from "node:test";
import { messageInfo, sendCompletion } from "./notifications";
import { previewCompletion } from "./notification-preview";
import { MissingChatLink } from "./notification-content";

const course = {
  name: "무료 강의🎁", free_webinar_at: "2027-01-01T10:30:00Z",
  free_kakao_room_1_short_link: "https://bizup.im/example", free_kakao_room_1_link: "https://open.kakao.com/o/test",
};
const person = { applicant_name: "테스트", phone: "+82 10-0000-0000" };

function mockTemplate(url: string, valid: boolean) {
  const link = valid ? "#{링크명}" : "bizup.im/example";
  if (url.endsWith("/templates/detail")) return Response.json({ data: {
    inspectionStatus: "APR", status: "A", block: false, dormant: false, templateContent: "신청 안내",
    buttons: [{ name: "단톡방", linkMo: "https://" + link }],
  } });
  if (url.endsWith("/send-templates/search")) return Response.json({ data: [{templateId:"test",templateCode:"lms_biz_comp_info"}] });
  if (url.endsWith("/send-templates/detail")) return Response.json({ data: {
    templateCode:"lms_biz_comp_info", isAdvertise:false, content:{lms:{subject:"신청 안내",message:link}},
  } });
}

test("단톡방 변수가 없는 고정 주소 템플릿은 미리보기와 발송 모두 차단한다", async t => {
  process.env.SHOONG_API_KEY = "mock";
  process.env.SHOONG_SENDER_KEY = "mock";
  let sends = 0;
  t.mock.method(globalThis, "fetch", async (url: string) => {
    const result = mockTemplate(url,false);
    if (!result) sends++;
    return result;
  });
  const info = messageInfo(course,"1234");
  for (const channel of ["alimtalk","lms"] as const) {
    await assert.rejects(previewCompletion(channel,info), /단톡방 링크 변수 #\{링크명\}/);
    await assert.rejects(sendCompletion(channel,person,info), MissingChatLink);
  }
  assert.equal(sends,0);
});

test("신청 안내는 실제 강의 시간과 단톡방 정보가 있어야 한다", () => {
  assert.throws(() => messageInfo(course, ""), /입장코드/);
  assert.throws(() => messageInfo({ ...course, free_webinar_at: null }, "없음"), /웨비나/);
  assert.throws(() => messageInfo({ ...course, free_kakao_room_1_short_link: "" }, "없음"), /짧은 주소/);
});

test("신청 직후 직접 입력한 알림톡 코드로 검증하고 발송한다", async t => {
  process.env.SHOONG_API_KEY = "mock";
  process.env.SHOONG_SENDER_KEY = "mock";
  const codes: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    codes.push(body.templateCode ?? body["channelConfig.templatecode"]);
    return mockTemplate(url,true) ?? Response.json({ success: true }, { status: 201 });
  });
  assert.equal(await sendCompletion("alimtalk",person,messageInfo(course,"1234"),"custom_notice"),"accepted");
  assert.deepEqual(codes,["custom_notice","custom_notice"]);
});

test("슝 채널별 템플릿과 링크를 구분하고 응답 불명 시 재전송하지 않는다", async t => {
  process.env.SHOONG_API_KEY = "mock";
  process.env.SHOONG_SENDER_KEY = "mock";
  process.env.SHOONG_CALLBACK_NUMBER = "07000000000";
  const payloads: Record<string, string>[] = [];
  t.mock.method(globalThis, "fetch", async (_url: string, init: RequestInit) => {
    const result = mockTemplate(_url,true);
    if (result) return result;
    payloads.push(JSON.parse(String(init.body)));
    return Response.json({ success: true }, { status: payloads.length > 2 ? 503 : 201 });
  });
  const info = messageInfo(course, "0123");
  assert.match(info.강의시간, /오후 7:30/);
  assert.equal(await sendCompletion("alimtalk", person, info), "accepted");
  assert.equal(await sendCompletion("lms", person, info), "accepted");
  const [talk, sms] = payloads;
  assert.equal(talk.sendType, "at");
  assert.equal(talk["channelConfig.templatecode"], "new_free_comp");
  assert.equal(talk["variables.링크명"], "bizup.im/example");
  assert.equal(sms.sendType, "lms");
  assert.equal(sms["channelConfig.templateCode"], "lms_biz_comp_info");
  assert.equal(sms["variables.링크명"], course.free_kakao_room_1_short_link);
  assert.equal(sms["variables.강좌명"], "무료 강의");
  assert.equal(sms["variables.입장코드"], "0123");
  assert.equal(sms.phone, "01000000000");
  assert.equal(await sendCompletion("lms", person, info), "unknown");
  assert.equal(await sendCompletion("lms", { ...person, phone: "" }, info), "failed");
  assert.equal(payloads.length, 3);
});
