import { courseDetailPath, getCourseNavigationItems, isSearchableCourseNavigation, type CourseNavigationKind } from "@/lib/course-operations/course-menu";
import { normalizeDashboardSearchText as compact } from "./menu-search";

const navigationTerms: Record<CourseNavigationKind, string[]> = {
  warmup: ["예열 캠페인", "7일 챌린지"], "email-nurturing": ["이메일 육성", "이메일 발송"],
  "paid-page": ["유료 상세페이지", "유료 강의 상세페이지 제작"],
  detail: ["강의 기본 정보", "강의 상세"], intake: ["강사 정보 수집", "강사 자료 제출"],
  information: ["강의 기획서", "강의 정보"], "chat-room-info": ["단톡방 안내문", "단톡방 공지"],
  "webinar-messages": ["웨비나 문자", "리마인드 메시지"], webinar: ["웨비나 정보", "라이브 시청자", "웨비나 일정"],
  "webinar-results": ["웨비나 결과", "라이브 웨비나 실적"],
  "closing-report": ["종료 보고서", "마감 보고서"], "webinar-brief": ["진행 정보", "진행 브리핑"],
  attendance: ["출석부", "출석자 명단", "출석 코드", "출석 체크"],
  wbs: ["해야 할 일", "작업 일정", "WBS"], youtube: ["유튜브 출연 채널", "유튜브 채널", "출연 채널", "유튜브 어디 나왔어", "유튜브 촬영일", "유튜브 업로드일"],
  instagram: ["인스타그램", "인스타 콘텐츠"], "free-students": ["무료 신청자", "무료 수강생 명단"],
  students: ["유료 수강생", "결제자 명단"], orders: ["주문내역", "결제내역", "수강생 관리 및 정산"],
  costs: ["비용", "정산"], ads: ["메타 광고 성과", "구글 광고 성과", "소재 성과", "광고비", "광고 성과"],
  "ad-landings": ["구글/국내매체 전용 랜딩 제작", "광고 랜딩·신청자", "광고/랜딩 신청자", "광고 랜딩", "광고 신청자", "랜딩페이지 UTM", "국내매체 전용 랜딩 제작", "구글 전용 랜딩 제작"],
};
const linkTerms = {
  basic_payment_page_link: ["결제 링크", "결제 주소", "결제 페이지", "결제하기"],
  payment_link: ["결제 단축링크", "결제 짧은 주소", "결제 QR"],
  landing_page_link: ["기본 랜딩페이지", "랜딩 링크", "신청 링크"],
  free_kakao_room_1_link: ["무료 단톡방 링크", "단톡방 링크"],
  free_kakao_room_2_link: ["무료 단톡방2 링크"],
  communication_room_link: ["소통방 링크"],
  course_viewing_link: ["라이브 링크", "웨비나 시청 링크", "웨비나 링크", "유튜브 라이브", "유튜브 라이브 링크", "유튜브 링크"],
  free_gift_link: ["사후 세일즈 링크", "특강참여 선물받기", "선물받기"],
  pre_question_form_link: ["사전 질문 폼", "사전 질문 링크", "사전질문지 폼주소"],
  inquiry_link: ["플친 문의 링크", "문의 링크", "문의하기"],
  course_canva_link: ["교안 링크", "캔바 링크"],
  course_materials_link: ["강사자료 드라이브", "강의자료 링크"],
  free_gift_folder_link: ["무료선물 폴더", "강의 선물"],
  paid_kakao_room_link: ["유료 단톡방 링크", "유료수강생 단톡방 주소"],
  pre_question_responses_link: ["사전질문지 응답지 주소", "사전질문 응답지", "사전 질문 응답 링크"],
  paid_kakao_room_2_link: ["추가 유료수강생 단톡방 주소", "추가 유료 단톡방", "추가 유료 단톡방 링크", "유료 단톡방2"],
  paid_chat_question_form_link: ["유료수강생 단톡방 질문폼 주소", "유료 질문폼"],
  paid_chat_question_responses_link: ["유료수강생 단톡방 응답지 주소", "유료 질문 응답지"],
  encore_zoom_url: ["앵콜 줌 링크", "앵콜 줌", "앵콜 입장링크"],
  free_kakao_room_1_short_link: ["무료단톡방1 단축주소", "무료단톡방 짧은 주소"],
  free_kakao_room_2_short_link: ["무료단톡방2 단축주소", "무료단톡방2 짧은 주소"],
  landing_page_qr_link: ["기본 랜딩 QR", "기본 랜딩 단축주소"],
  google_landing_page_link: ["구글 전용 랜딩", "구글 전용 랜딩페이지"],
  google_landing_page_qr_link: ["구글 전용 랜딩 QR", "구글 전용 랜딩 단축주소"],
  communication_room_short_link: ["소통방 짧은 주소", "소통방 단축주소"],
  free_gift_short_link: ["사후 세일즈 짧은 주소", "특강참여 선물받기 단축주소"],
  google_ad_link: ["구글 광고 랜딩페이지", "구글 광고 랜딩"],
  kakao_ad_link: ["카카오 광고 랜딩페이지", "카카오 광고 랜딩"],
  naver_ad_link: ["네이버애즈 랜딩페이지", "네이버 광고 랜딩"],
  google_ad_short_link: ["구글 광고 랜딩페이지 짧은 주소", "구글 광고 단축주소"],
  kakao_ad_short_link: ["카카오 광고 랜딩페이지 짧은 주소", "카카오 광고 단축주소"],
  naver_ad_short_link: ["네이버애즈 랜딩페이지 짧은 주소", "네이버 광고 단축주소"],
} as const;
export type LinkColumn = keyof typeof linkTerms;

const linkAnchors: Partial<Record<LinkColumn, string>> = {
  free_kakao_room_1_link: "switch-destination-chat",
  course_viewing_link: "switch-destination-youtube",
  encore_zoom_url: "switch-destination-zoom",
  free_kakao_room_1_short_link: "free-chat-short-url",
};
function linkAnchor(column: LinkColumn) {
  return linkAnchors[column] ?? "course-link-" + column.replace(/_([a-z0-9])/gu, (_, char: string) => char.toUpperCase());
}
type Topic = { label: string; terms: readonly string[]; href: (id: string) => string; column?: LinkColumn; kind?: string };
const topics: Topic[] = [
  { label: "강사 정보", terms: ["강사 정보", "강사 프로필", "강사 연락처"], kind: "instructor", href: id => `/services/instructors/${id}` },
  ...Object.entries(linkTerms).map(([column, terms]) => ({ label: terms[0], terms, column: column as LinkColumn, href: (id: string) => courseDetailPath(id) + "#" + linkAnchor(column as LinkColumn) })),
  ...getCourseNavigationItems("COURSE_ID").filter(item => isSearchableCourseNavigation(item.kind)).map(item => ({
    label: item.label, terms: [item.label, ...navigationTerms[item.kind]], kind: item.kind,
    href: (id: string) => item.href.replace("COURSE_ID", encodeURIComponent(id)),
  })),
];

export type InformationHit = { title: string; detail: string; href: string; url?: string };
export function cleanQuestion(text: string) {
  return text.normalize("NFKC").trim().replace(/(?:알려\s*주세요|알려\s*줘|보여\s*주세요|보여\s*줘|찾아\s*줘|열어\s*줘|어디(?:에)?\s*있어)[?!.\s]*$/u, "").trim();
}
function questionSubject(text: string, term: string) {
  let subject = text.replace(term, "").replace(/(?:대표님?|강사님?|선생님|강의|의|관련|에서|좀|\?)+$/u, "");
  const cohort = subject.match(/(\d+)기/u)?.[0];
  if (cohort) subject = subject.replace(cohort, "").replace(/(?:대표님?|대표|강사님?|강의|의)+$/u, "");
  return { subject, cohort };
}

const searchTerms = topics.flatMap(topic => topic.terms.map(term => ({ topic, term: compact(term) })));

// Location and action must both match. A question about the audience, price
// or start time can mention the same object without requesting its URL.
const locationWord = "(?:어디(?:에서|서|로|에)?|어느(?:페이지|사이트|링크)(?:에서|로)?)";
const questionEnding = "(?:나요|죠|지|냐|요|어요|아요|을까요|습니까|는건가요|면되나요|면돼요|면될까요|야하나요|야해요)";
const watch = "(?:보|봐|볼수있|시청하|시청해|시청할수있|봐야하)";
const enter = "(?:입장하|참여하|접속하|들어가|들어갈수있|참여할수있)";
const doAction = "(?:하|해|할수있|해야하|되)";
const destinations: { column: LinkColumn; object: string; action: string; to: string }[] = [
  { column: "course_viewing_link", object: "(?:유튜브)?(?:라이브(?:방송)?|생방송|(?:무료)?웨비나)", action: watch, to: "(?:보려면|시청하려면)" },
  { column: "encore_zoom_url", object: "(?:앵콜|앙코르)(?:강의|웨비나)?(?:줌|zoom)?", action: "(?:" + enter + "|" + watch + ")", to: "(?:입장하려면|참여하려면|보려면)" },
  { column: "basic_payment_page_link", object: "(?:수강료|강의료|결제)", action: "(?:결제하|결제할수있|" + doAction + ")", to: "(?:결제하려면|하려면)" },
  { column: "landing_page_link", object: "(?:무료(?:강의|웨비나|수강)(?:신청)?)", action: "(?:신청하|신청해|신청할수있|" + doAction + ")", to: "(?:신청하려면|하려면)" },
  { column: "inquiry_link", object: "(?:수강문의|문의|질문접수)", action: "(?:문의하|" + doAction + ")", to: "(?:문의하려면|하려면)" },
  { column: "free_kakao_room_1_link", object: "무료(?:수강생)?(?:단톡방|채팅방)", action: enter, to: "(?:입장하려면|들어가려면)" },
  { column: "paid_kakao_room_link", object: "유료(?:수강생)?(?:단톡방|채팅방)", action: enter, to: "(?:입장하려면|들어가려면)" },
];
const destinationQuestions = destinations.map(({column, object, action, to}) => {
  const noun = object + "(?:은|는|을|를|에|으로|로)?";
  const verb = action + questionEnding;
  const whereLast = locationWord + "(?:가|가야하|들어가)" + questionEnding;
  return { topic: topics.find(topic => topic.column === column)!,
    pattern: new RegExp("^(.*?)(" + noun + locationWord + verb + "|" + locationWord + noun + verb + "|"
      + noun + to + whereLast + ")$", "u") };
});

export function courseQuestions(query: string) {
  const cleaned = cleanQuestion(query);
  const text = compact(cleaned);
  const question = text.replace(/[?？!.]+$/u, "");
  for (const { topic, pattern } of destinationQuestions) {
    const match = question.match(pattern);
    if (!match) continue;
    // Recover the original word boundaries: a name ending in 강사 is distinct
    // from the separate honorific in "김민정 강사 2기".
    const normalized = cleaned.toLocaleLowerCase("ko-KR");
    const end = [...normalized.matchAll(/\S/gu)][Array.from(match[1]).length]?.index ?? normalized.length;
    const prefix = normalized.slice(0,end).trim();
    const cohort = prefix.match(/(\d+)\s*기(?:의)?$/u);
    const name = (cohort ? prefix.slice(0,cohort.index) : prefix).trim()
      .replace(/(?:대표님|강사님|선생님|\s+(?:대표|강사|강의)|의)+$/u, "");
    return [{ topic, subject: compact(name), cohort: cohort ? cohort[1] + "기" : undefined, length: match[2].length, exact: true }];
  }
  const standaloneLinks = searchTerms.filter(({topic, term}) => topic.column && term === question);
  if (standaloneLinks.length) {
    return standaloneLinks.map(({topic, term}) => ({ topic, subject: "", cohort: undefined, length: term.length, exact: true }));
  }
  // A standalone topic or its prefix has no course subject to look up.
  if (!question || searchTerms.some(({term}) => term.startsWith(question))) return [];

  const lastWord = compact(cleaned.split(/\s+/u).at(-1) ?? "");
  const candidates: Array<ReturnType<typeof questionSubject> & { topic: Topic; length: number; exact: boolean }> = [];
  for (const { topic, term } of searchTerms) {
    if (topic.column && /(?:_short_link|_qr_link)$/.test(topic.column) && !/(?:짧|단축|qr)/u.test(text)) continue;
    let fragment = text.includes(term) ? term : "";
    // Match the part typed after the course name, including incomplete words.
    for (let length = Math.min(term.length, text.length - 1); length > fragment.length; length--) {
      const suffix = text.slice(-length);
      if (length === 1 && suffix !== lastWord) continue;
      if (term.includes(suffix)) { fragment = suffix; break; }
    }
    if (!fragment) continue;
    const { subject, cohort } = questionSubject(text, fragment);
    if (subject) candidates.push({ topic, subject, cohort, length: fragment.length, exact: fragment === term });
  }
  candidates.sort((a,b) => b.length - a.length || Number(b.exact) - Number(a.exact));
  const best = candidates[0];
  return candidates.filter((item,index) => item.length === best.length && item.subject === best.subject
    && candidates.findIndex(other => other.topic === item.topic) === index);
}

export function courseQuestion(query: string) {
  return courseQuestions(query)[0] ?? null;
}
export function matchesSubject(subject: string, ...names: (string | null | undefined)[]) {
  return names.some(name => name && compact(name).includes(subject));
}

export function calendarQuestion(query: string, today: string) {
  const text = compact(cleanQuestion(query));
  const match = text.match(/^(이번주|다음주|지난주|오늘|내일)(?:팀)?(.*?)(?:일정|스케줄)$/u);
  if (!match) return null;
  const day = new Date(today + "T00:00:00Z");
  const week = match[1].endsWith("주");
  const offset = week ? -(day.getUTCDay() + 6) % 7 + (match[1] === "다음주" ? 7 : match[1] === "지난주" ? -7 : 0) : Number(match[1] === "내일");
  const date = (n: number) => new Date(day.getTime() + (offset+n)*86400000).toISOString().slice(0,10);
  return { from: date(0), to: date(week ? 6 : 0), keyword: match[2] };
}
