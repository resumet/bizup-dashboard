import assert from "node:assert/strict";
import test from "node:test";
import { courseQuestion, courseQuestions, calendarQuestion, matchesSubject } from "./information-search";

test("웨비나 준비정보와 실적은 같은 강의의 서로 다른 화면으로 연결한다", () => {
  assert.equal(courseQuestion("초코라떼 웨비나 준비정보")?.topic.href("abc"), "/services/course-webinars/abc");
  for (const term of ["웨비나 실적", "웨비나 결과"]) {
    assert.equal(courseQuestion(`초코라떼 ${term}`)?.topic.href("abc"), "/services/course-webinars/abc/results");
  }
});

test("강사 호칭, 기수, 닉네임과 검색 목적을 구분한다", () => {
  const profile = courseQuestion("조은정 대표 강사 정보");
  assert.equal(profile?.subject, "조은정");
  assert.equal(profile?.topic.href("abc"), "/services/instructors/abc");
  const pay = courseQuestion("숏폼대행 2기 결제 링크");
  assert.equal(pay?.cohort, "2기");
  assert.equal(pay?.topic.column, "basic_payment_page_link");
  assert.ok(matchesSubject(pay!.subject, "AI 숏폼 대행 수익화"));
  assert.equal(courseQuestion("숏폼대행 결제 단축링크")?.topic.column, "payment_link");
  const channels = courseQuestion("이프로 유튜브 출연 채널 알려줘");
  assert.equal(channels?.subject, "이프로");
  assert.equal(channels?.topic.href("abc"), "/services/youtube-management/abc");
  assert.ok(courseQuestions("퍼널 강의 메타 광고 성과").every(intent=>intent.topic.kind!=="ads"));
  assert.equal(courseQuestion("그냥메모"), null);
});

test("기본 랜딩 약칭과 전체 이름이 같은 강사의 기본 랜딩페이지를 찾는다", () => {
  for (const query of ["조은정 기본 랜딩", "조은정 기본랜딩", "조은정 기본 랜딩페이지"]) {
    const intent = courseQuestion(query);
    assert.equal(intent?.subject, "조은정");
    assert.equal(intent?.topic.column, "landing_page_link");
    assert.equal(intent?.topic.label, "기본 랜딩페이지");
  }
  assert.equal(courseQuestion("조은정 광고 랜딩")?.topic.kind, "ad-landings");
  for (const label of ["구글/국내매체 전용 랜딩 제작", "광고 랜딩·신청자", "광고/랜딩 신청자"]) {
    const result = courseQuestion(`조은정 ${label}`);
    assert.equal(result?.subject, "조은정");
    assert.equal(result?.topic.label, "구글/국내매체 전용 랜딩 제작");
    assert.equal(result?.topic.href("abc"), "/services/course-operations/abc/ad-landings");
  }
});

test("목적지 별칭만 입력하면 등록된 링크 한 종류를 찾고 일반 검색어의 강사명은 추측하지 않는다", () => {
  for (const [alias, column] of [
    ["웨비나 링크","course_viewing_link"],
    ["결제 주소","basic_payment_page_link"],
    ["앵콜 줌 링크","encore_zoom_url"],
  ]) {
    for (const [query, subject, cohort] of [
      [alias,"",undefined],
      [alias.replaceAll(" ",""),"",undefined],
      ["합성튜터 2기 "+alias,"합성튜터","2기"],
    ]) {
      assert.ok(query);
      const intents = courseQuestions(query).map(intent=>[intent.topic.column,intent.subject,intent.cohort]);
      assert.deepEqual(intents,[[column,subject,cohort]],query);
    }
  }
  assert.deepEqual(courseQuestions("웨비나"),[]);
});

test("팀 일정의 상대 기간은 한국 날짜의 월요일부터 계산한다", () => {
  assert.deepEqual(calendarQuestion("다음 주 팀 촬영 일정 알려줘", "2026-12-27"), {
    from: "2026-12-28", to: "2027-01-03", keyword: "촬영",
  });
});

test("한국어로 링크 용도를 묻는 질문은 강사·기수를 보존하고 숫자·일정 질문과 구별한다", () => {
  for (const [q,col] of [
    ["라이브를 어디서 보나요?","course_viewing_link"],
    ["어디서 결제하나요?","basic_payment_page_link"],
    ["무료 강의는 어디서 신청하나요?","landing_page_link"],
    ["앵콜 줌은 어디로 들어가나요?","encore_zoom_url"],
    ["어디로 문의하면 되나요?","inquiry_link"],
  ]) {
    const links = courseQuestions(q).filter(intent=>intent.topic.column);
    assert.deepEqual(links.map(intent=>[intent.topic.column,intent.subject]),[[col,""]],q);
  }
  const scoped = courseQuestions("합성강사 2기 라이브는 어디서 볼 수 있어요?").map(intent=>[intent.topic.column,intent.subject,intent.cohort]);
  assert.deepEqual(scoped,[["course_viewing_link","합성강사","2기"]]);
  for (const q of ["결제금액은 얼마인가요?","라이브 최고 동시 시청자 수는 몇 명인가요?","라이브 일정은 언제인가요?","무료 강의 신청자 수가 몇 명인가요?"]) {
    assert.deepEqual(courseQuestions(q).filter(intent=>intent.topic.column),[],q);
  }
});

test("부분 입력은 강사명을 유지하고 일치하는 모든 항목을 중복 없이 추천한다", () => {
  for (const query of ["조은정 무료단톡", "조은정 무료단톡방", "조은정 무료 단톡방"]) {
    const results = courseQuestions(query);
    assert.deepEqual(results.map(item => item.topic.column).sort(), ["free_kakao_room_1_link", "free_kakao_room_2_link"]);
    assert.ok(results.every(item => item.subject === "조은정"));
  }
  assert.equal(courseQuestion("조은정 무료단톡방 링크")?.topic.column, "free_kakao_room_1_link");
  assert.equal(courseQuestion("조은정 무료단톡방2")?.topic.column, "free_kakao_room_2_link");
  assert.equal(courseQuestion("조은정 기본 랜딩페이")?.subject, "조은정");
});

test("기수가 명시된 링크 질문은 각각의 강의 상세 입력란을 가리킨다", () => {
  const fields = [
    ["무료단톡방 링크","free_kakao_room_1_link","switch-destination-chat"],
    ["무료 단톡방2 링크","free_kakao_room_2_link","course-link-freeKakaoRoom2Link"],
    ["무료 단톡방 짧은 주소","free_kakao_room_1_short_link","free-chat-short-url"],
    ["유튜브 라이브 링크","course_viewing_link","switch-destination-youtube"],
    ["앵콜 줌 링크","encore_zoom_url","switch-destination-zoom"],
    ["추가 유료 단톡방 링크","paid_kakao_room_2_link","course-link-paidKakaoRoom2Link"],
    ["사전질문 응답지","pre_question_responses_link","course-link-preQuestionResponsesLink"],
    ["유료 질문폼","paid_chat_question_form_link","course-link-paidChatQuestionFormLink"],
    ["유료 질문 응답지","paid_chat_question_responses_link","course-link-paidChatQuestionResponsesLink"],
    ["결제 주소","basic_payment_page_link","course-link-basicPaymentPageLink"],
  ];
  for (const [label,column,anchor] of fields) {
    const intent = courseQuestion("테스트튜터 2기 "+label+" 알려줘");
    assert.ok(intent,label);
    assert.equal(intent.topic.column,column,label);
    assert.equal(intent.subject,"테스트튜터",label);
    assert.equal(intent.cohort,"2기",label);
    assert.equal(intent.topic.href("course-id"),"/services/course-operations/course-id#"+anchor,label);
  }
});
