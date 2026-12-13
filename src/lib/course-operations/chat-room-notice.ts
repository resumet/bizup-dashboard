import { formatKoreaWeekday, toKoreaDate, toKoreaTime } from "./schedule";
import { buildDefaultChatRoomFormIntroduction, getChatRoomFormQuestions, type ChatRoomFormContext } from "./chat-room-form-script";

type ChatRoomCourse = {
  courseName: string;
  webinarAt: string | null;
};

type ChatRoomNoticeInput = ChatRoomCourse & {
  registrationUrl: string;
  questionFormUrl: string;
  highlights: string;
};

function noticeTime(instant: string) {
  const [hour, minute] = toKoreaTime(instant).split(":").map(Number);
  let period = "오전";
  if (hour >= 22) period = "밤";
  else if (hour >= 18) period = "저녁";
  else if (hour >= 12) period = "오후";
  return `${period} ${hour % 12 || 12}시${minute ? ` ${minute}분` : ""}`;
}

function noticeSchedule(webinarAt: string | null) {
  const day = toKoreaDate(webinarAt ?? "");
  if (!webinarAt || !day) return { schedule: "[특강 일정]", entryTime: "강의 시작 10분 전" };
  const [, month, date] = day.split("-").map(Number);
  const schedule = `${month}월 ${date}일(${formatKoreaWeekday(webinarAt)}) ${noticeTime(webinarAt)}`;
  const entryAt = new Date(Date.parse(webinarAt) - 10 * 60_000).toISOString();
  const entryDay = toKoreaDate(entryAt) === day ? "강의 당일" : "강의 전날";
  return { schedule, entryTime: `${entryDay} ${noticeTime(entryAt)}` };
}

function buildHighlightsSection(highlights: string) {
  const topics = highlights.split(/\r?\n/u)
    .map(line => line.trim().replace(/^(?:[✔✓✅]\uFE0F?\s*|[-•]\s+)/u, "").trim())
    .filter(Boolean)
    .map(line => `✔ ${line}`);
  return topics.length ? ["이번 특강에서 공개합니다", ...topics].join("\n") : "";
}

export const HIGHLIGHTS_VARIABLE = "{{이번 특강에서 공개할 내용}}";

export function toChatRoomNoticeTemplate(notice: string) {
  if (notice.includes(HIGHLIGHTS_VARIABLE)) return notice;
  const existing = /^이번 특강에서 공개합니다[ \t]*(?=\r?$)(?:(?:\r?\n[ \t]*)+[✔✓✅][^\r\n]*)*/mu.exec(notice);
  if (existing) {
    const before = notice.slice(0, existing.index);
    const after = notice.slice(existing.index + existing[0].length);
    return before + HIGHLIGHTS_VARIABLE + after;
  }
  const anchor = /^이론만 듣고 끝나는 특강이 아닙니다\./mu.exec(notice);
  if (anchor) return notice.slice(0, anchor.index) + HIGHLIGHTS_VARIABLE + "\n\n" + notice.slice(anchor.index);
  return notice ? notice + "\n\n" + HIGHLIGHTS_VARIABLE : HIGHLIGHTS_VARIABLE;
}

export function renderChatRoomNotice(template: string, highlights: string) {
  const section = buildHighlightsSection(highlights);
  if (section) return template.replaceAll(HIGHLIGHTS_VARIABLE, () => section);
  const [before, after] = template.split(HIGHLIGHTS_VARIABLE);
  if (after === undefined) return template;
  if (!after) return before.replace(/(?:\r?\n){1,2}$/u, "");
  return before + after.replace(/^(?:\r?\n){1,2}/u, "");
}

export function buildChatRoomNoticeTemplate({ courseName, webinarAt, registrationUrl, questionFormUrl }: Omit<ChatRoomNoticeInput, "highlights">) {
  const { schedule, entryTime } = noticeSchedule(webinarAt);
  return [
    `${courseName.trim() || "[강의명]"} 소통 공지방에 오신 걸 환영합니다! ✨`,
    `✅무료특강 신청\n${schedule}\n${registrationUrl.trim() || "[무료특강 신청 링크]"}`,
    `❓사전 질문 접수\n특강에서 궁금한 내용을 미리 남겨주세요.\n${questionFormUrl.trim() || "[사전질문 설문 링크]"}`,
    HIGHLIGHTS_VARIABLE,
    "이론만 듣고 끝나는 특강이 아닙니다.\n바로 실행할 분들을 위한 실전 특강입니다.",
    `⏰ 특강 일정\n${schedule}`,
    `✨ 입장 링크\n${entryTime}\n이 톡방에서만 공개합니다.`,
    "⚠️ 방을 나가면 다시 참여가 어려울 수 있으니\n특강 전까지 방을 유지해 주세요.\n━━━━━━━━━━━━━━\n❎ 운영 안내\n✔광고·홍보·타 강의 언급 금지\n✔사칭 및 공격적 발언 금지\n✔운영 규칙 위반 시 예고 없이 퇴장될 수 있습니다.",
    "누구나 시작할 수 있지만\n아무나 결과를 만드는 것은 아닙니다.",
    "실행할 분만 오세요.",
  ].join("\n\n");
}

export function buildChatRoomNotice(input: ChatRoomNoticeInput) {
  return renderChatRoomNotice(buildChatRoomNoticeTemplate(input), input.highlights);
}

export function buildChatRoomFormPrompt(input: ChatRoomFormContext & { formIntroduction?: string; formTitle?: string }) {
  const { courseName } = input;
  const introduction = input.formIntroduction ?? buildDefaultChatRoomFormIntroduction(input);
  const questionList = getChatRoomFormQuestions(courseName).map(question => {
    const type = question.type === "checkbox" ? "체크박스" : "단답형";
    const lines = [`- ${question.title} (${question.required ? "필수" : "선택"}·${type})`];
    if (question.helpText) lines.push(`  도움말 · ${question.helpText}`);
    if (question.choices) lines.push(`  선택지 · ${question.choices.join(", ")}`);
    return lines.join("\n");
  }).join("\n");
  return `아래 무료특강의 사전질문을 단톡방에서 받으려고 합니다. 제 Google 계정에서 실행할 수 있는 Google Apps Script 코드 전체와 실행 순서를 한국어로 작성해 주세요.

강의명은 ‘${courseName.trim() || "[강의명]"}’입니다.

1. 제목이 ${JSON.stringify(input.formTitle?.trim() || `${courseName} 사전질문`)}인 Google 설문지와 응답용 Google 스프레드시트를 각각 만들어 주세요. 다음 안내문의 문장과 줄바꿈을 그대로 form.setDescription()에 사용해 주세요.

[안내문 시작]
${introduction}
[안내문 끝]

2. 아래 순서, 응답 형식, 필수 여부, 선택지를 그대로 사용해 주세요. 전화번호 문항은 제외하고 이메일 주소 자동 수집을 꺼 주세요.
${questionList}

3. FormApp과 SpreadsheetApp을 사용하고 form.setDestination(FormApp.DestinationType.SPREADSHEET, sheet.getId())으로 설문 응답을 시트에 자동 기록해 주세요. 같은 프로젝트에서 다시 실행하면 기존 폼과 시트를 재사용하고, 완성된 폼에서는 안내문만 갱신해 기존 문항과 응답을 보존해 주세요.
4. 설문을 게시하고 응답을 받도록 설정해 주세요. 참가자에게는 응답 작성 권한만 주고, 응답 시트는 운영자만 열 수 있도록 해 주세요.
5. 생성하거나 다시 연 설문에서 form.getPublishedUrl()로 respondentUrl을 구하고, form.shortenFormUrl(respondentUrl)로 참가자용 단축 주소를 발급해 주세요. sheet.getUrl()로 운영자용 시트 주소를 구해 주세요. 실행 로그에 ‘참가자용 설문 원본 주소’, ‘참가자용 설문 단축 주소’, ‘운영자용 응답 시트’를 구분해 출력하고 함수에서 { respondentUrl, shortRespondentUrl, responseSheetUrl }을 반환해 주세요. 단축에 실패하면 경고를 남기고 원본 주소와 시트 주소를 출력·반환하며 shortRespondentUrl은 null로 두세요.
6. 스크립트 붙여넣기·실행·권한 승인 방법과, 참가자용 링크에서 시험 응답 한 건을 전송해 시트에 기록됐는지 확인하는 방법을 안내해 주세요.`;
}
