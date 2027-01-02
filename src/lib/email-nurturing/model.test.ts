import test from "node:test";
import assert from "node:assert/strict";
import { conversions, engagement, deliveryRates, sendKey, emailSummary } from "./analytics";
import { fill, dueAt, welcome, type Job } from "./model";
import { emailVideo, youtubeStartSeconds } from "./video";

test("MP4 본문 재생과 별도 링크를 제공하고 재생 요청은 클릭으로 집계하지 않는다", { skip: process.execArgv.includes("--conditions=react-server") }, async () => {
  const { renderMail } = await import("./render");
  const youtube = "https://youtu.be/abcdefghijk";
  const mp4 = "https://cdn.example.org/example.MP4?v=2";
  for (const value of ["http://example.org/file.mp4", "https://user:pass@example.org/file.mp4", youtube + " https://example.org/page", mp4 + " 설명"]) {
    assert.equal(emailVideo(value), null);
  }
  const content = { ...welcome, body: [youtube + " " + mp4, mp4].join("\n") };
  const sent = await renderMail(content, course, settings, "테스트", "https://example.org", false, "test");
  assert.deepEqual(sent.links, [youtube, mp4]);
  assert.equal(sent.html.match(/<video /g)?.length, 2);
  assert.match(sent.html, /<video [^>]*controls/);
  assert.match(sent.html, /poster="https:\/\/i.ytimg.com/);
  assert.ok(sent.html.includes('<source src="' + mp4 + '"'));
  assert.match(sent.html, /<\/video>\s*<a [^>]*click\/0/);
  assert.match(sent.text, /브라우저에서 영상 보기/);
  assert.doesNotMatch(sent.html, /autoplay/i);
});

test("웰컴의 타임스탬프와 외부 사진, 단톡방, 광고 표시, 클릭 추적", { skip: process.execArgv.includes("--conditions=react-server") }, async () => {
  const { renderMail } = await import("./render");
  const video = "https://youtu.be/abcdefghijk?t=1m25s";
  assert.equal(youtubeStartSeconds(video), 85);
  assert.equal(youtubeStartSeconds("https://www.youtube.com/watch?v=abcdefghijk&start=42"), 42);
  const mail = await renderMail({
    subject: "{{name}}님 환영합니다", preview: "{{instructor_name}} 강사 소개",
    body: ["![강사](https://images.example.org/teacher.jpg)", video, "[버튼:단톡방 입장]({{group_chat_link}})"].join("\n"),
  }, course, settings, "테스트", "https://example.org", true, "test");
  assert.equal(mail.subject, "(광고) 테스트님 환영합니다");
  assert.ok(mail.html.includes("https://images.example.org/teacher.jpg"));
  assert.ok(mail.html.includes("광고 이메일 수신거부"));
  assert.deepEqual(mail.links, [video, settings.chat]);
});

test("단독 유튜브 영상 주소만 카드로 변환한다", () => {
  for (const path of ["youtu.be/abcdefghijk", "www.youtube.com/watch?v=abcdefghijk", "youtube.com/shorts/abcdefghijk", "youtube.com/live/abcdefghijk"]) {
    assert.equal(emailVideo(" https://" + path + " ")?.videoId, "abcdefghijk");
  }
  for (const line of ["영상 https://youtu.be/abcdefghijk", "https://youtube.com.example.org/watch?v=abcdefghijk", "https://youtu.be/bad", "https://youtu.be/abcdefghijk 설명", "[버튼:보기](https://youtu.be/abcdefghijk)"]) {
    assert.equal(emailVideo(line), null);
  }
});

test("영상 썸네일과 발송 추적 링크는 본문 순서와 시작 시각을 유지한다", { skip: process.execArgv.includes("--conditions=react-server") }, async () => {
  const { renderMail } = await import("./render");
  const first = "https://youtu.be/abcdefghijk?t=60";
  const second = "https://youtube.com/shorts/0123456789_";
  const content = { ...welcome, body: [first, "https://example.org/", second].join("\n") };
  const preview = await renderMail(content, course, settings, "테스트", "https://example.org", false);
  assert.ok(preview.html.includes(first));
  assert.ok(preview.html.includes("https://i.ytimg.com/vi/abcdefghijk/hqdefault.jpg"));
  assert.doesNotMatch(preview.html, /<iframe/);
  assert.ok(preview.text.includes(first));
  const sent = await renderMail(content, course, settings, "테스트", "https://example.org", false, "test");
  assert.deepEqual(sent.links, [first, "https://example.org/", second]);
  assert.ok(sent.html.includes("/test/click/2"));
  assert.match(sent.text, /유튜브에서 영상 보기/);
});
const course = {
  id: "1",
  name: "강의",
  instructor_name: "강사",
  free_webinar_at: "2027-01-07T10:30:00Z",
};
const settings = {
  paused: false,
  chat: "https://open.kakao.com/o/free",
  application: "https://www.bizupclass.com/app",
};
test("웨비나 변수는 한국 날짜와 요일, 12시간제 시각으로 표시한다", () => {
  const content = { subject: "{{webinar_date}}", preview: "{{webinar_time}}", body: "{{webinar_date}} {{webinar_time}}" };
  for (const [instant, date, time] of [
    ["2027-01-07T10:30:00Z", "2027-01-07(목)", "저녁 7시 30분"],
    ["2027-01-07T15:00:00Z", "2027-01-08(금)", "오전 12시"],
    ["2027-01-07T03:05:00Z", "2027-01-07(목)", "오후 12시 5분"],
    ["2027-01-07T13:00:00Z", "2027-01-07(목)", "밤 10시"],
  ]) {
    const mail = fill(content, { ...course, free_webinar_at: instant }, settings, "테스트", "");
    assert.deepEqual(mail, { subject: date, preview: time, body: date + " " + time });
  }
  assert.throws(() => fill(content, { ...course, free_webinar_at: null }, settings, "테스트", ""), /webinar_date/);
});
test("한국 시각의 D-15, D-12, 날짜 변경과 미입력 변수 차단", () => {
  assert.equal(
    dueAt(course.free_webinar_at, 15, "10:00"),
    "2026-12-23T01:00:00.000Z",
  );
  assert.equal(
    dueAt(course.free_webinar_at, 12, "10:00"),
    "2026-12-26T01:00:00.000Z",
  );
  assert.equal(
    dueAt("2027-01-07T16:00:00Z", 0, "00:30"),
    "2027-01-07T15:30:00.000Z",
  );
  assert.throws(
    () =>
      fill(
        { ...welcome, body: "{{webinar_link}}" },
        course,
        settings,
        "홍길동",
        "",
      ),
    /webinar_link/,
  );
  assert.throws(
    () => fill(welcome, course, { ...settings, chat: "" }, "홍길동", ""),
    /group_chat_link/,
  );
  assert.throws(() => fill(welcome, course, settings, "", ""), /name/);
});
test("ERP 미매칭, 클릭 ID, 중복 결제, 부분환불, 취소와 시간순서", () => {
  const people = [
    { email: "a@example.org", phone: "010-1234-1234" },
    { email: "b@example.org", phone: "010-3456-5555" },
  ];
  const jobs = [
    { id: "j", email: people[0].email, sent_at: "2026-12-23T01:00:00Z" },
  ] as Job[];
  const events = ["open", "click", "click"].map((kind, i) => ({
    kind,
    job_id: "j",
    id: String(i),
    link: null,
    occurred_at: "2026-12-23T01:01:00Z",
  }));
  const order = {
    record_key: "one",
    email: " A@example.org ",
    phone: "",
    payment_amount: 10000,
    refund_amount: 2000,
    current_amount: 8000,
    status: "부분환불",
    payment_date: "2026-12-23",
    payment_completed_at: "2026-12-23T10:02:00",
    click_id: "1",
  };
  const result = conversions(
    people,
    [
      order,
      order,
      {
        ...order,
        record_key: "two",
        email: "",
        phone: "+821012341234",
        payment_completed_at: "2026-12-23T10:00:30",
      },
      {
        ...order,
        record_key: "three",
        phone: people[1].phone,
        status: "취소",
        current_amount: 0,
        refund_amount: 10000,
      },
    ],
    jobs,
    events,
  );
  assert.equal(result.net, 16000);
  assert.deepEqual(result.bySend[sendKey(jobs[0])], {
    open: 8000,
    click: 8000,
    readers: 1,
    clickers: 1,
  });
  const second = { ...jobs[0], id: "another", campaign_id: "other" };
  assert.deepEqual(deliveryRates([jobs[0], second], events), {
    sent: 2,
    open: 50,
    click: 50,
  });
  assert.deepEqual(deliveryRates([], events), {
    sent: 0,
    open: null,
    click: null,
  });
  assert.equal(result.refund, 4000);
  assert.equal(result.cancel, 10000);
  assert.equal(result.tracked, 8000);
  assert.equal(result.after, 16000);
  assert.equal(result.silent, 8000);
  assert.equal(result.unmatched, 1);
  const split = {
    ...order,
    status: "결제완료 / 입금대기",
    click_id: undefined,
    payment_method: "카드 / 가상계좌",
  };
  const unpaid = {
    ...split,
    record_key: "pending",
    status: "입금대기",
    payment_method: "가상계좌",
  };
  const excluded = {
    ...unpaid,
    record_key: "expired",
    status: "전액환불",
    refund_amount: 0,
    current_amount: 0,
  };
  const combined = conversions(people, [split, unpaid, excluded], jobs, events);
  assert.equal(combined.net, 8000);
  assert.equal(combined.gross, 10000);
  assert.equal(combined.hasTrackingData, false);
  const sharedId = "01234567-1234-4567-8888-0123456789ab";
  const linked = conversions(
    people,
    [
      {
        ...split,
        ad_media: "https://www.bizupclass.com/?bizup_click_id=" + sharedId,
      },
    ],
    jobs,
    [{ ...events[1], id: sharedId }],
  );
  assert.equal(linked.tracked, 8000);
  const ambiguous = conversions(
    people,
    [{ ...split, email: "", phone: "010-****-1234" }],
    jobs,
    events,
  );
  assert.equal(ambiguous.unmatched, 1);
  const identified = conversions(
    [{ ...people[0], applicantId: "A", customerId: "A2" }, people[1]],
    [{ ...split, customer_id: "A2", email: "" }],
    jobs,
    events,
  );
  assert.equal(identified.after, 8000);
  assert.deepEqual(engagement(jobs, events).click, {
    unique: 1,
    total: 2,
    rate: 100,
  });
});
test(
  "React Email 링크와 수신거부, HTML 이스케이프",
  { skip: process.execArgv.includes("--conditions=react-server") },
  async () => {
    const { renderMail } = await import("./render");
    const mail = await renderMail(
      welcome,
      course,
      settings,
      "<script>",
      "https://test.example.org",
      true,
      "token",
    );
    assert.deepEqual(mail.links, [settings.chat, settings.application]);
    assert.match(mail.html, /token\/open/);
    assert.match(mail.html, /token\/click\/0/);
    assert.ok(mail.html.includes("2027-01-07(목) 저녁 7시 30분"));
    assert.ok(mail.text.includes("2027-01-07(목) 저녁 7시 30분"));
    assert.match(mail.html, /token\/unsubscribe/);
    assert.ok(!mail.html.includes("<script>"));
    assert.match(mail.subject, /^\(광고\)/);
    assert.equal(mail.preview, welcome.preview);
  },
);

test("자료집 양식, 링크 추적 및 수신거부 푸터", {skip:process.execArgv.includes("--conditions=react-server")}, async () => {
  const { renderMail } = await import("./render");
  const url = "https://example.org/guide.pdf";
  const body = "## 📖 자료집\n![표지](https://example.org/cover.png)\n- 질문?\n  [19쪽]("+url+"#page=19) | 설명\n[버튼:이어서 보기 →]("+url+")";
  const result = await renderMail({...welcome,body},course,settings,"테스트","https://example.org",true,"abc");
  assert.deepEqual(result.links,[url+"#page=19",url]);
  assert.ok(result.html.includes("📖 자료집"));
  assert.ok(!result.html.includes("## "));
  assert.match(result.html, /background-color:#d6f25b/);
  assert.equal(result.html.split('href="'+result.unsubscribe+'"').length-1,2);
  assert.ok(result.text.includes("Unsubscribe"));
  assert.ok(result.text.includes("19쪽"));
});

test("일정과 참여 혜택 상자의 치환 및 본문 보존", {skip:process.execArgv.includes("--conditions=react-server")}, async () => {
  const {renderMail} = await import("./render");
  const body = "✅ 참여\n[일정]\n**{{course_name}}**\n📅 {{webinar_date}} {{webinar_time}}\n[/상자]\n[혜택]\n**신청 혜택** 자료집\n[/상자]\n다음 문단";
  const mail = await renderMail({...welcome,body},course,settings,"테스트","https://example.org",true);
  assert.match(mail.html, /#f4f6f9/);
  assert.match(mail.html, /#eef3ff/);
  assert.ok(mail.text.includes("저녁 7시 30분") && mail.text.includes("다음 문단"));
  assert.doesNotMatch(mail.html, /\[(일정|혜택|\/상자)\]/);
});

test("발송 요약은 반복 이벤트와 예약 취소, 반송 후 제외를 구분한다",()=>{
 const jobs=[
   {id:"a",status:"delivered",sent_at:"2027-01-01"},
   {id:"b",status:"bounced",sent_at:"2027-01-01"},
   {id:"c",status:"failed",error:"웰컴 단계 중지 또는 재승인으로 예약 취소"},
   {id:"d",status:"failed",error:"bounced"},
   {id:"e",status:"failed",error:"MessageRejected"},
   {id:"f",status:"unsubscribed",error:"unsubscribed"},
 ].map(job=>({email:"test@example.org",error:null,sent_at:null,...job}));
 const events=["open","open","click","delivered","delivered","bounced","bounced"].map((kind,i)=>({
   id:String(i),job_id:kind==="bounced"?"b":"a",kind,link:null,occurred_at:"2027-01-01"
 }));
 assert.deepEqual(emailSummary(jobs,events),{sent:2,delivered:1,bounced:1,failed:1,excluded:2,canceled:1,queued:0,sending:0,accepted:0,
   bounceDomains:[["example.org",1]],opens:2,clicks:1,unsubscribed:0,complained:0,openRate:50,clickRate:50,bounceRate:50,deliveryRate:50});
 assert.equal(emailSummary([],events).deliveryRate,null);
});

test("반송 도메인은 발송별로 한 번만 집계하고 상위 다섯 곳만 표시한다", () => {
  const jobs = ["z", "b", "c", "d", "a", "e", "Z", "z"].map((domain, i) => ({
    id: String(i), email: "user@" + domain + ".org ", status: i ? "bounced" : "accepted",
    sent_at: "2027-01-01", error: null,
  }));
  const event = {id:"1", job_id:"0", kind:"bounced", link:null, occurred_at:"2027-01-02"};
  assert.deepEqual(emailSummary(jobs, [event, event]).bounceDomains, [
    ["z.org", 3], ["a.org", 1], ["b.org", 1], ["c.org", 1], ["d.org", 1],
  ]);
});
